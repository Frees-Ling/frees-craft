import { createServer } from 'node:net'
import { describe, expect, it } from 'vitest'
import { listen } from './server'

describe('launcher callback listener', () => {
  it('binds only IPv4 loopback and removes retry listeners after a busy port', async () => {
    const first = createServer()
    const second = createServer()
    try {
      const busy = await listen(first, 0, () => 0)
      const port = await listen(second, busy, () => 0)
      expect(port).not.toBe(busy)
      expect(second.address()).toMatchObject({ address: '127.0.0.1', port })
      expect(second.listenerCount('error')).toBe(0)
      expect(second.listenerCount('listening')).toBe(0)
    } finally {
      first.close()
      second.close()
    }
  })

  it('reports exhaustion instead of returning an invalid port', async () => {
    const first = createServer()
    const second = createServer()
    try {
      const busy = await listen(first, 0, () => 0)
      await expect(listen(second, busy, () => 65536)).rejects.toThrow('localhost_port_unavailable')
      expect(second.listening).toBe(false)
      expect(second.listenerCount('error')).toBe(0)
      expect(second.listenerCount('listening')).toBe(0)
    } finally {
      first.close()
      second.close()
    }
  })
})
