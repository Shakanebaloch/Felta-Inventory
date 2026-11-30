// Types for server/app.js (plain JavaScript), so vite.config.ts can import it.
import type { IncomingMessage, ServerResponse } from 'node:http'

export function handleApiRequest(req: IncomingMessage, res: ServerResponse): Promise<void>
