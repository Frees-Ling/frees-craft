import type { Server } from 'node:net'

/** OAuth and local launcher callbacks must never open a LAN listener. */
export async function listen(server: Server, port: number, nextPort: (cur: number) => number) {
  while (Number.isInteger(port) && port >= 0 && port <= 65535) {
    const bound = await new Promise<number | null>((resolve, reject) => {
      function cleanup() {
        server.off('error', onError)
        server.off('listening', onListening)
      }
      function onError(error: NodeJS.ErrnoException) {
        cleanup()
        if (error.code === 'EADDRINUSE') resolve(null)
        else reject(error)
      }
      function onListening() {
        cleanup()
        const address = server.address()
        if (address && typeof address !== 'string') resolve(address.port)
        else reject(new Error('localhost_address_unavailable'))
      }
      server.once('error', onError)
      server.once('listening', onListening)
      try {
        server.listen({ port, host: '127.0.0.1', exclusive: true })
      } catch (error) {
        cleanup()
        reject(error)
      }
    })
    if (bound !== null) return bound
    const next = nextPort(port)
    if (port === 0 || (next !== 0 && next <= port)) break
    port = next
  }
  throw new Error('localhost_port_unavailable')
}
