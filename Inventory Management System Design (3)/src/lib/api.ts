// src/lib/api.ts
// Client-side API client connecting React features to SQLite backend with JWT authentication
import { saveBlob } from './utils';

function getApiRoot(): string {
  const explicit = (import.meta.env.VITE_API_BASE as string | undefined) || '';
  if (explicit) return explicit.replace(/\/$/, '');
  const base = import.meta.env.BASE_URL || '/';
  // Absolute CDN/asset bases (FIGMA_PUBLIC_URL) must not prefix /api — talk to the page origin.
  if (/^https?:\/\//i.test(base)) return '';
  return base.replace(/\/$/, '');
}

const BASE_URL = getApiRoot();

/** Fired whenever the stored user (or its flags) changes, so the layout can re-render. */
export const USER_UPDATED_EVENT = 'felta-user-updated';

export interface AuthUser {
  id: string;
  full_name: string;
  email: string;
  contact_number?: string;
  /** True while the account still uses the shipped default password. */
  using_default_password?: boolean;
}

export function getToken(): string | null {
  try {
    return localStorage.getItem('token');
  } catch {
    return null;
  }
}

export function setToken(token: string | null): void {
  try {
    if (token) {
      localStorage.setItem('token', token);
    } else {
      localStorage.removeItem('token');
      localStorage.removeItem('user');
    }
  } catch (err) {
    console.warn('Failed to persist auth token:', err);
  }
}

export function getCurrentUser(): AuthUser | null {
  try {
    const stored = localStorage.getItem('user');
    return stored ? (JSON.parse(stored) as AuthUser) : null;
  } catch {
    return null;
  }
}

function setCurrentUser(user: AuthUser): void {
  try {
    localStorage.setItem('user', JSON.stringify(user));
  } catch (err) {
    console.warn('Failed to persist user:', err);
  }
  window.dispatchEvent(new Event(USER_UPDATED_EVENT));
}

export function isAuthenticated(): boolean {
  return Boolean(getToken());
}

/** Path of the login page, honouring the router's base path. */
function loginPath(): string {
  const base = import.meta.env.BASE_URL || '/';
  if (/^https?:\/\//i.test(base)) return '/login';
  return `${base.replace(/\/$/, '')}/login`;
}

/** Drop the session and send the user to the login page (full reload clears all in-memory state). */
function handleSessionExpired(): void {
  setToken(null);
  if (window.location.pathname !== loginPath()) {
    window.location.assign(loginPath());
  }
}

function apiUrl(endpoint: string): string {
  return `${BASE_URL}/api${endpoint.startsWith('/') ? endpoint : `/${endpoint}`}`;
}

/** Turn a failed response into an Error with the server's own message. */
async function throwForResponse(res: Response, endpoint: string): Promise<never> {
  // An expired/invalid token means the session is over. A failed login is also a 401,
  // but that is a normal "wrong password" error and must be shown on the login form.
  if (res.status === 401 && endpoint !== '/auth/login') {
    handleSessionExpired();
    throw new Error('Your session has expired. Please sign in again.');
  }

  const errorBody = await res.json().catch(() => ({}));
  // A generic 500 keeps the real reason in `message`; show that instead of "Internal Server Error".
  const generic = errorBody.error === 'Internal Server Error';
  const message =
    errorBody.details && Array.isArray(errorBody.details)
      ? errorBody.details.map((d: any) => `${d.field}: ${d.message}`).join(', ')
      : (generic ? errorBody.message : errorBody.error) ||
        errorBody.message ||
        errorBody.error ||
        `Request failed with status ${res.status}`;
  throw new Error(message);
}

export interface ExtractedPart {
  id?: number
  name: string
  category: string
  quantity: number
  sortOrder: number
  included: boolean
  serialNumber: string
}

export interface UploadedSet {
  id: string
  name: string
  brand: string
  sourceFileName: string
  extractionStatus: 'draft' | 'reviewed'
  notes: string
  uploadedByName: string
  createdAt: string
  updatedAt: string
  partCount?: number
  coresetCount?: number
}

export interface SetDetail {
  set: UploadedSet
  parts: ExtractedPart[]
  coresets: any[]
}

export async function fetchApi<T = any>(endpoint: string, options: RequestInit = {}): Promise<T> {
  const token = getToken();

  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    ...((options.headers as Record<string, string>) || {}),
  };

  const res = await fetch(apiUrl(endpoint), {
    ...options,
    headers,
  });

  if (!res.ok) await throwForResponse(res, endpoint);

  return res.json();
}

/** Fetch an authenticated file as a Blob without saving it (used for inline PDF viewing). */
async function fetchBlob(endpoint: string): Promise<Blob> {
  const token = getToken();
  const res = await fetch(apiUrl(endpoint), {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  });
  if (!res.ok) await throwForResponse(res, endpoint);
  return res.blob();
}

export const api = {
  get: <T = any>(endpoint: string) => fetchApi<T>(endpoint, { method: 'GET' }),
  post: <T = any>(endpoint: string, body?: any) =>
    fetchApi<T>(endpoint, { method: 'POST', body: body ? JSON.stringify(body) : undefined }),
  put: <T = any>(endpoint: string, body?: any) =>
    fetchApi<T>(endpoint, { method: 'PUT', body: body ? JSON.stringify(body) : undefined }),
  delete: <T = any>(endpoint: string) => fetchApi<T>(endpoint, { method: 'DELETE' }),

  /** Send a file as the raw request body (used to import a backup file). */
  upload: async <T = any>(endpoint: string, file: Blob): Promise<T> => {
    const token = getToken();
    const res = await fetch(apiUrl(endpoint), {
      method: 'POST',
      headers: { 'Content-Type': 'application/octet-stream', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      body: file,
    });
    if (!res.ok) await throwForResponse(res, endpoint);
    return res.json();
  },

  /** Fetch a file (with the session token) as a Blob, e.g. for an inline viewer. */
  fetchBlob,

  /** Fetch a file (with the session token) and hand it to the browser to save. */
  download: async (endpoint: string, filename: string): Promise<void> => {
    saveBlob(filename, await fetchBlob(endpoint));
  },

  // ─── PDF-defined sets ────────────────────────────────────────────────────────
  uploadSet: async (file: File, brand?: string) => fetchApi<{ success: boolean; set: UploadedSet }>(
    `/sets?name=${encodeURIComponent(file.name)}&brand=${encodeURIComponent(brand || '')}`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/pdf', 'x-file-name': file.name },
      body: file,
    }
  ),

  listSets: () => fetchApi<UploadedSet[]>('/sets'),

  /** Create a set by hand, for kits that have no PDF to upload. */
  createSet: (payload: { name: string; brand?: string }) =>
    fetchApi<{ success: boolean; set: UploadedSet }>('/sets', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  renameSet: (id: string, name: string) =>
    fetchApi<{ success: boolean; set: UploadedSet }>(`/sets/${encodeURIComponent(id)}`, {
      method: 'PUT',
      body: JSON.stringify({ name }),
    }),

  getSet: (id: string) => fetchApi<SetDetail>(`/sets/${encodeURIComponent(id)}`),

  saveSetParts: (id: string, parts: ExtractedPart[]) =>
    fetchApi<{ success: boolean; parts: ExtractedPart[] }>(
      `/sets/${encodeURIComponent(id)}/parts`,
      { method: 'PUT', body: JSON.stringify({ parts }) }
    ),

  addSetCoreset: (id: string, payload: any) =>
    fetchApi<{ success: boolean; coreset: any }>(
      `/sets/${encodeURIComponent(id)}/coresets`,
      { method: 'POST', body: JSON.stringify(payload) }
    ),

  addCoresetComponent: (id: string, coresetId: string, partId: number) =>
    fetchApi<{ success: boolean; coreset: any }>(
      `/sets/${encodeURIComponent(id)}/coresets/${encodeURIComponent(coresetId)}/components`,
      { method: 'POST', body: JSON.stringify({ partId }) }
    ),

  deleteSet: (id: string) =>
    fetchApi<{ success: boolean }>(`/sets/${encodeURIComponent(id)}`, { method: 'DELETE' }),

  downloadSetDocument: (id: string, filename: string) =>
    api.download(`/sets/${encodeURIComponent(id)}/document`, filename),

  // Auth helpers
  login: async (email: string, password: string) => {
    const res = await fetchApi<{
      success: boolean;
      token: string;
      user: AuthUser;
      using_default_password?: boolean;
    }>('/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    });
    if (res.token) {
      setToken(res.token);
      setCurrentUser({ ...res.user, using_default_password: Boolean(res.using_default_password) });
    }
    return res;
  },

  logout: () => {
    setToken(null);
  },

  /** Re-validate the session with the server and refresh the stored user + default-password flag. */
  me: async () => {
    const res = await fetchApi<{ user: AuthUser; using_default_password?: boolean }>('/auth/me');
    // Don't resurrect the stored user if the session was ended while this request was in flight
    if (getToken()) {
      setCurrentUser({ ...res.user, using_default_password: Boolean(res.using_default_password) });
    }
    return res;
  },

  changePassword: async (currentPassword: string, newPassword: string) => {
    const res = await fetchApi<{ success: boolean }>('/auth/password', {
      method: 'PUT',
      body: JSON.stringify({ current_password: currentPassword, new_password: newPassword }),
    });
    const user = getCurrentUser();
    if (user) setCurrentUser({ ...user, using_default_password: false });
    return res;
  },
};

export default api;
