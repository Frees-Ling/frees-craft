import { Dispatcher } from 'undici'
import { ProgressTracker, ProgressTrackerSingle } from './progress'
import { DownloadWriteError, FileHandler } from './file_handler'
import { RangePolicy } from './range_policy'

export class RangeRequestHandler extends FileHandler {
  rangeInfo: ProgressTracker = {
    total: 0,
    progress: 0,
    url: '',
  }

  private readonly group = new AbortController()
  private children: FileHandler[] = []
  private childRequestFailed = false

  constructor(
    readonly options: Dispatcher.DispatchOptions & {
      signal?: AbortSignal
    },
    readonly dispatcher: Dispatcher,
    fd: number,
    readonly rangePolicy: RangePolicy,
    tracker?: ProgressTrackerSingle,
    destinationExtension?: string,
  ) {
    super(options.signal, fd, `${options.origin}${options.path}`, destinationExtension)
    if (tracker) {
      tracker.setAccessor(this.rangeInfo)
      this.rangeInfo.url = options.origin + options.path
    }
  }

  protected override onHeaderParsed(acceptRanges: boolean, total: number): void {
    const requestedStart = Number(/^bytes=(\d+)-/i.exec(
      (this.options.headers as Record<string, string>)?.Range ?? '',
    )?.[1] ?? 0)
    if (this.statusCode === 206 && this.start !== requestedStart) {
      this.resolvers.reject(new Error('content-range mismatch'))
      return
    }
    const [origin, path] = [
      this.context?.history?.[0]?.origin ?? this.options.origin,
      this.options.path,
    ]
    this.rangeInfo.total = total
    this.rangeInfo.url = origin + path

    if (!acceptRanges || total === this.contentLength) {
      return
    }

    const remainingStart = this.start + this.contentLength
    const remainingEnd = total - 1
    if (remainingStart > remainingEnd) {
      return
    }

    const ranges = this.rangePolicy.computeRangesInRange(remainingStart, remainingEnd)

    const signal = this.options.signal
      ? AbortSignal.any([this.options.signal, this.group.signal])
      : this.group.signal

    for (const range of ranges) {
      const handler = new FileHandler(
        signal, this.fd, `${origin}${path}`, this.destinationExtension, { ...range, total },
      )
      this.children.push(handler)
      handler.onWritten = this.onWritten
      handler.wait().catch((error) => {
        this.childRequestFailed = true
        this.group.abort(error)
        this.resolvers.reject(error)
      })
      const childOptions = {
        ...this.options,
        signal,
        origin,
        path,
        headers: {
          ...this.options.headers,
          Range: `bytes=${range.start}-${range.end}`,
        },
      }
      this.dispatcher.dispatch(childOptions, handler)
    }
  }

  onWritten = () => {
    this.rangeInfo.progress =
      this.position + this.children.reduce((a, b) => a + b.position - b.start, 0)
  }

  override async wait(): Promise<void> {
    try {
      await super.wait()
      await Promise.all(this.children.map((handler) => handler.wait()))
    } catch (error) {
      this.group.abort(error)
      const settled = await Promise.allSettled(this.children.map((handler) => handler.wait()))
      for (const result of settled) {
        if (result.status === 'rejected' && result.reason instanceof DownloadWriteError) throw result.reason
      }
      throw error
    }
  }

  get childFailed() {
    return this.childRequestFailed
  }
}
