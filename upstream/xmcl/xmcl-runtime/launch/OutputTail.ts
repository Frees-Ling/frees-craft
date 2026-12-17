/** A bounded diagnostic tail. Flush into blocks so high-volume output
 * neither retains one object per tiny write nor recopies a full MiB per write. */
export class OutputTail {
  private blocks: string[] = []
  private length = 0
  private truncated = false

  constructor(private readonly limit: number) {}

  append(value: string, separator = '') {
    if (this.blocks.length) value = separator + value
    if (value.length >= this.limit) {
      this.truncated ||= this.length > 0 || value.length > this.limit
      this.blocks = [value.slice(-this.limit)]
      this.length = this.limit
      return
    }
    const last = this.blocks.length - 1
    if (last >= 0 && this.blocks[last].length < 16_384) this.blocks[last] += value
    else this.blocks.push(value)
    this.length += value.length
    while (this.length > this.limit) {
      this.truncated = true
      const excess = this.length - this.limit
      const first = this.blocks[0]
      if (first.length <= excess) {
        this.blocks.shift()
        this.length -= first.length
      } else {
        this.blocks[0] = first.slice(excess)
        this.length -= excess
      }
    }
  }

  clear() {
    this.blocks = []
    this.length = 0
    this.truncated = false
  }

  toString() {
    return (this.truncated ? '[earlier output truncated]\n' : '') + this.blocks.join('')
  }
}
