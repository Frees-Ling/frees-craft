import { write } from 'fs'
import { Dispatcher, util } from 'undici'
import { decorateHttpError } from './error'

export class DownloadWriteError extends Error {
  readonly code = 'ERR_DOWNLOAD_WRITE'

  constructor(cause: Error) {
    super('Cannot write downloaded content: ' + cause.message, { cause })
  }
}

export class FileHandler implements Dispatcher.DispatchHandler {
  private abort?: (err?: Error) => void

  protected context?: {
    history?: URL[]
  }
  start = 0
  position: number = 0
  contentLength: number = 0
  protected statusCode = 0
  protected signal: AbortSignal | undefined
  protected resolvers = Promise.withResolvers<void>()
  protected terminated = false
  protected pending = 0
  protected writeError?: Error
  private completedEarly = false
  protected listener = () => this.resolvers.reject(this.signal?.reason)

  constructor(
    signal: AbortSignal | undefined,
    readonly fd: number,
    private readonly requestUrl?: string,
    protected readonly destinationExtension?: string,
    private readonly requestedRange?: { start: number; end: number; total: number },
  ) {
    this.signal = signal
    this.resolvers.promise
      .catch((e) => {
        this.abort?.(e)
      })
      .finally(() => {
        this.signal?.removeEventListener('abort', this.listener)
      })
    this.signal?.addEventListener('abort', this.listener)
  }

  onConnect(...args: any[]): void {
    const [abort, context] = args
    this.context = context
    if (this.signal?.reason) {
      abort(this.signal?.reason)
      return
    }

    this.abort = abort
  }

  onHeaders(
    statusCode: number,
    rawHeaders: Buffer[],
    resume: () => void,
    statusText: string,
  ): boolean {
    const headers = util.parseHeaders(rawHeaders) as Record<string, string>

    this.statusCode = statusCode

    if (statusCode < 200) {
      return false
    }

    if (statusCode !== 200 && statusCode !== 206) {
      const err = new Error(`HTTP Error: ${statusCode} ${statusText}`)
      ;(err as any).statusCode = statusCode
      decorateHttpError(err, this.requestUrl, this.context?.history, this.destinationExtension)
      this.resolvers.reject(err)
      return false
    }

    // Check if server supports range requests
    // 206 Partial Content indicates range request was accepted
    // Accept-Ranges: bytes header indicates server supports range requests
    const acceptRanges = headers['accept-ranges']
    const contentRange = headers['content-range']
    const contentLength = headers['content-length']

    let acceptRangesFlag = false
    let total = 0

    if (statusCode === 206) {
      // Server returned partial content, it supports range requests
      acceptRangesFlag = true
      // Defensive: a misbehaving server can return 206 without a
      // Content-Range header. Without this guard, the next line would
      // throw a raw TypeError ("Cannot read property 'match' of
      // undefined") instead of a clean HTTP error.
      if (!contentRange) {
        this.resolvers.reject(
          new Error(
            `HTTP Error: 206 Partial Content with no Content-Range header (statusText=${statusText})`,
          ),
        )
        return false
      }
      const match = /^bytes\s+(\d+)-(\d+)\/(\d+|\*)$/i.exec(contentRange)
      const start = Number(match?.[1])
      const end = Number(match?.[2])
      total = match?.[3] === '*' ? 0 : Number(match?.[3])
      if (
        !Number.isSafeInteger(start) || !Number.isSafeInteger(end) || !Number.isSafeInteger(total) ||
        end < start || (match?.[3] !== '*' && end >= total) ||
        (contentLength !== undefined && Number(contentLength) !== end - start + 1)
      ) {
        this.resolvers.reject(new Error('Invalid HTTP Content-Range'))
        return false
      }
      this.position = start
      this.contentLength = end - start + 1
    } else if (statusCode === 200) {
      // Full content returned
      if (acceptRanges && acceptRanges.toLowerCase() === 'bytes') {
        acceptRangesFlag = true
      }
      if (contentLength) {
        this.contentLength = parseInt(contentLength, 10)
        total = this.contentLength
      }
    }

    const range = this.requestedRange
    if (range && (
      statusCode !== 206 || this.position !== range.start ||
      this.contentLength !== range.end - range.start + 1 ||
      (total > 0 && total !== range.total)
    )) {
      this.resolvers.reject(new Error('Unexpected response for download segment'))
      return false
    }
    this.start = this.position

    this.onHeaderParsed(acceptRangesFlag, total)

    resume()

    return true
  }

  protected onHeaderParsed(acceptRanges: boolean, total: number) {}

  protected checkTermination() {
    if (this.pending === 0) {
      if (this.writeError) {
        this.resolvers.reject(this.writeError)
      } else {
        this.resolvers.resolve()
        if (this.completedEarly) {
          const abort = this.abort
          this.abort = undefined
          abort?.()
        }
      }
    }
  }

  protected completeEarly() {
    if (this.terminated) return
    this.terminated = true
    this.completedEarly = true
    this.checkTermination()
  }

  onData(chunk: Buffer): boolean {
    if (this.terminated || this.writeError) {
      return false
    }

    if (this.statusCode === 206 && this.position + chunk.length > this.start + this.contentLength) {
      this.terminated = true
      this.resolvers.reject(new Error('Response exceeds requested segment'))
      return false
    }

    this.pending++

    write(this.fd, chunk, 0, chunk.length, this.position, (err, written) => {
      this.pending--
      if (this.pending === 0) this.drained?.resolve()

      if (err || written !== chunk.length) {
        err ??= new Error('Incomplete file write')
        Error.captureStackTrace(err)
        this.writeError = new DownloadWriteError(err)
        this.resolvers.reject(this.writeError)
        return
      }

      this.onWritten?.(written)

      if (this.terminated) {
        this.checkTermination()
      }
    })

    this.position += chunk.length
    return true
  }

  onWritten?(bytesWritten: number): void

  onComplete(trailers: string[] | null): void {
    this.terminated = true
    if (this.statusCode === 206 && this.position !== this.start + this.contentLength) {
      this.resolvers.reject(new Error('Incomplete HTTP range response'))
      return
    }
    this.checkTermination()
  }

  onError(err: Error): void {
    this.terminated = true
    this.resolvers.reject(err)
  }

  private drained?: ReturnType<typeof Promise.withResolvers<void>>

  async wait(): Promise<void> {
    try {
      await this.resolvers.promise
    } catch (error) {
      // Never close or rewind a file descriptor with writes in flight.
      this.terminated = true
      if (this.pending > 0) {
        this.drained ??= Promise.withResolvers<void>()
        await this.drained.promise
      }
      throw this.writeError ?? error
    }
  }
}
