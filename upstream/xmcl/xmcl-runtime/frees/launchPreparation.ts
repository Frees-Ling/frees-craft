import { randomUUID } from 'node:crypto'
import type { FreesLaunchPreparation } from '@xmcl/runtime-api'

export interface LaunchPreparation {
  id: string
  check(): void
  beginSpawn(): void
}

/** Cancellation belongs to a single caller, never to a shared installation. */
export class LaunchPreparations {
  private readonly pending = new Map<string, FreesLaunchPreparation>()
  constructor(private readonly publish: (items: FreesLaunchPreparation[]) => void) {}

  cancel(id: string) {
    const item = this.pending.get(id)
    if (!item) return false
    this.pending.set(id, { ...item, cancelling: true })
    this.publish([...this.pending.values()])
    return true
  }

  async run(label: string, prepare: (control: LaunchPreparation) => Promise<number>) {
    const id = 'frees-launch-' + randomUUID()
    const check = () => {
      if (this.pending.get(id)?.cancelling) throw new Error('game_launch_cancelled')
    }
    const finish = () => {
      if (this.pending.delete(id)) this.publish([...this.pending.values()])
    }
    this.pending.set(id, { id, label, cancelling: false })
    try {
      this.publish([...this.pending.values()])
      return await prepare({
        id, check,
        beginSpawn: () => {
          check()
          finish()
        },
      })
    } catch (error) {
      check()
      throw error
    } finally {
      finish()
    }
  }
}
