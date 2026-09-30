// database/api.js
// Vite API middleware bridge delegating directly to server/app.js
import { handleApiRequest } from '../server/app.js';
import { getDb } from '../server/db.js';

export { handleApiRequest, getDb };
export default handleApiRequest;
