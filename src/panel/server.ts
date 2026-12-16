// Standalone Panel server for `deskset ui`: loopback only, reuses a running deskset Panel, shifts past busy ports.
// Copied from sideby src/panel/server.ts (sideby ADR-0006: the Kit starts as a copy), without sideby's detached mode.
import { createServer, type Server } from 'node:http'
import type { Runtime } from '../runtime.ts'
import { createPanelHandler } from './handler.ts'

const PORT_ATTEMPTS = 20
const LOOPBACK = '127.0.0.1'

export interface PanelServerOptions {
  runtime: Runtime | (() => Runtime | Promise<Runtime>)
  port?: number
  version?: string
  /** Told when the first port is busy and another one is used. */
  log?: (s: string) => void
}

export interface PanelServer {
  url: string
  /** True when a deskset Panel already answered on the port; `close` then does nothing. */
  reused: boolean
  close(): Promise<void>
}

function listen(server: Server, port: number): Promise<'ok' | 'busy'> {
  return new Promise((resolve, reject) => {
    const onError = (err: NodeJS.ErrnoException) => {
      server.off('listening', onListening)
      if (err.code === 'EADDRINUSE') resolve('busy')
      else reject(err)
    }
    const onListening = () => {
      server.off('error', onError)
      resolve('ok')
    }
    server.once('error', onError)
    server.once('listening', onListening)
    server.listen(port, LOOPBACK)
  })
}

/** True when a deskset Panel answers on this port. */
async function isDesksetPanel(port: number): Promise<boolean> {
  try {
    const res = await fetch(`http://${LOOPBACK}:${port}/api/health`, {
      signal: AbortSignal.timeout(1500),
      redirect: 'error',
    })
    if (!res.ok) return false
    const body = (await res.json()) as { app?: unknown }
    return body?.app === 'deskset'
  } catch {
    return false
  }
}

export async function startPanelServer(opts: PanelServerOptions): Promise<PanelServer> {
  const first = opts.port ?? 0
  const last = first ? Math.min(65535, first + PORT_ATTEMPTS - 1) : 0
  for (let port = first; port <= last; port++) {
    const server = createServer()
    if ((await listen(server, port)) === 'ok') {
      const address = server.address()
      if (!address || typeof address === 'string') {
        server.close()
        throw new Error('No local server address. Retry `deskset ui`.')
      }
      const boundPort = address.port
      const url = `http://${LOOPBACK}:${boundPort}/`
      const handler = createPanelHandler({
        runtime: opts.runtime,
        allowedHosts: [`${LOOPBACK}:${boundPort}`, `localhost:${boundPort}`],
        ...(opts.version ? { version: opts.version } : {}),
      })
      server.on('request', (req, res) => {
        handler(req, res)
          .then((handled) => {
            // With no basePath the handler answers every path; it returns false only for a request target that is not
            // a valid URL, which still needs an answer.
            if (!handled) {
              res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' })
              res.end('not found')
            }
          })
          .catch(() => {
            if (!res.headersSent) res.writeHead(500)
            res.end()
          })
      })
      if (port !== first) opts.log?.(`port ${first} is busy; using ${port}`)
      return {
        url,
        reused: false,
        close: () =>
          new Promise<void>((resolve, reject) => {
            server.close((err) => (err ? reject(err) : resolve()))
            server.closeAllConnections()
          }),
      }
    }
    const url = `http://${LOOPBACK}:${port}/`
    if (port && (await isDesksetPanel(port))) return { url, reused: true, close: async () => {} }
  }
  throw new Error(`ports ${first}-${last} are all busy; pick another with \`deskset ui --port <n>\``)
}
