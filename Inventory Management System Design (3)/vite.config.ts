import { defineConfig, type Plugin } from 'vite'
import type { IncomingMessage, ServerResponse } from 'node:http'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import path from 'node:path'

// Vite config — https://vitejs.dev/config/
export default defineConfig({
  plugins: [react(), tailwindcss(), feltaApiPlugin()],
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
    },
  },
  // The development server listens on this computer only (Vite's default). It serves the sign-in page and
  // the API, so it must not be reachable from the rest of the network.
  server: { host: '127.0.0.1' },
  preview: { host: '127.0.0.1' },
})

/**
 * Mounts the Felta API (server/app.js) on /api inside the Vite development and preview servers, so `npm run dev`
 * is one server with live reload. The real, standalone server is server/main.js; it does NOT run under Vite,
 * so its extras (Host check, security headers, automatic backups) only exist when you run `npm start`.
 */
function feltaApiPlugin(): Plugin {
  const middleware = async (req: IncomingMessage, res: ServerResponse, next: () => void) => {
    const url = req.url || ''
    if (url !== '/api' && !url.startsWith('/api/') && !url.startsWith('/api?')) return next()

    try {
      const { handleApiRequest } = await import('./server/app.js')
      await handleApiRequest(req, res)
    } catch (err) {
      console.error('API middleware error:', err)
      if (!res.headersSent) {
        res.statusCode = 500
        res.setHeader('Content-Type', 'application/json')
        res.end(JSON.stringify({ error: 'Internal Server Error' }))
      } else {
        res.destroy()
      }
    }
  }

  return {
    name: 'felta-api-plugin',
    configureServer(server) {
      server.middlewares.use(middleware)
    },
    configurePreviewServer(server) {
      server.middlewares.use(middleware)
    },
  }
}
