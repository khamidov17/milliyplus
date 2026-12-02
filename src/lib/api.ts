/**
 * Shared fetch client for the real backend (see docs/API_CONTRACT.md).
 *
 * The access token lives in memory only (module-level variable, not
 * localStorage/sessionStorage) — an XSS in any teacher/superadmin-authored
 * question HTML must not be able to steal a long-lived credential. It is
 * lost on a full page reload by design; `initSession()` recovers it via the
 * httpOnly refresh cookie on app start.
 */

let accessToken: string | null = null;
let isPreviewReadOnly = false;
let refreshPromise: Promise<boolean> | null = null;

export function setAccessToken(token: string | null): void {
  accessToken = token;
}

export function getAccessToken(): string | null {
  return accessToken;
}

/** Keep role previews from reusing the real superadmin session. */
export function setApiPreviewReadOnly(enabled: boolean): void {
  isPreviewReadOnly = enabled;
}

export class ApiError extends Error {
  constructor(
    public status: number,
    public code: string,
    message?: string,
    /** Full parsed JSON body — some errors carry recovery data (e.g. the stale attemptId on a 409). */
    public body?: Record<string, unknown>
  ) {
    super(message ?? code);
  }
}

interface RequestOptions {
  method?: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE';
  body?: unknown;
  /** Internal — prevents infinite retry loops when the refresh call itself 401s. */
  _isRetry?: boolean;
}

const REFRESH_LOCK = 'ms-auth-refresh';

async function postRefresh(): Promise<boolean> {
  // keepalive lets the request (and its Set-Cookie) finish even if this page
  // unloads mid-flight — the reload-during-rotation case that used to strand
  // the browser on an already-rotated cookie. The server recovers from that
  // case too (rotate_refresh_token); this just makes it rarer.
  const res = await fetch('/api/auth/refresh', { method: 'POST', credentials: 'include', keepalive: true });
  if (!res.ok) {
    setAccessToken(null);
    return false;
  }
  const data = await res.json();
  setAccessToken(data.accessToken);
  return true;
}

/**
 * One refresh at a time per tab (refreshPromise) and across tabs (a Web
 * Lock). All tabs share one cookie jar, so two tabs refreshing together
 * present the same token: the second lands in the server's grace window and
 * gets no new cookie. Serialized, the second tab starts only after the first
 * tab's Set-Cookie is stored and simply rotates the new token. Browsers
 * without navigator.locks fall back to per-tab single flight; the server's
 * grace + lost-cookie recovery keeps that path safe too.
 */
async function refreshAccessToken(): Promise<boolean> {
  if (refreshPromise) return refreshPromise;

  const locks = typeof navigator !== 'undefined' ? navigator.locks : undefined;
  refreshPromise = locks ? locks.request(REFRESH_LOCK, postRefresh) : postRefresh();

  try {
    return await refreshPromise;
  } finally {
    refreshPromise = null;
  }
}

export async function apiFetch<T = unknown>(path: string, options: RequestOptions = {}): Promise<T> {
  if (isPreviewReadOnly && path !== '/api/auth/refresh') {
    throw new ApiError(409, 'preview_read_only', 'Preview mode is read-only and uses local placeholder data.');
  }
  // FormData (file uploads) must NOT be JSON-stringified, and the browser
  // needs to set its own Content-Type (with the multipart boundary) — never
  // set it ourselves for a FormData body.
  const isFormData = typeof FormData !== 'undefined' && options.body instanceof FormData;

  const res = await fetch(path, {
    method: options.method ?? 'GET',
    credentials: 'include', // sends the httpOnly refresh cookie on /api/auth/* calls
    headers: {
      ...(options.body !== undefined && !isFormData ? { 'Content-Type': 'application/json' } : {}),
      ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
    },
    body: options.body === undefined ? undefined : isFormData ? (options.body as FormData) : JSON.stringify(options.body),
  });

  if (res.status === 401 && !options._isRetry && path !== '/api/auth/refresh') {
    const refreshed = await refreshAccessToken();
    if (refreshed) {
      return apiFetch<T>(path, { ...options, _isRetry: true });
    }
  }

  if (res.status === 204) {
    return undefined as T;
  }

  const contentType = res.headers.get('content-type') ?? '';
  const data = contentType.includes('application/json') ? await res.json() : undefined;

  if (!res.ok) {
    // Prefer the server's human-readable `message` over the raw `error`
    // code — callers that need the code specifically still get it via
    // `.code`, this only affects what's shown as `.message`.
    throw new ApiError(res.status, data?.error ?? 'unknown_error', data?.message ?? data?.error, data);
  }

  return data as T;
}

export const api = {
  get: <T = unknown>(path: string) => apiFetch<T>(path),
  post: <T = unknown>(path: string, body?: unknown) => apiFetch<T>(path, { method: 'POST', body }),
  put: <T = unknown>(path: string, body?: unknown) => apiFetch<T>(path, { method: 'PUT', body }),
  patch: <T = unknown>(path: string, body?: unknown) => apiFetch<T>(path, { method: 'PATCH', body }),
  delete: <T = unknown>(path: string, body?: unknown) => apiFetch<T>(path, { method: 'DELETE', body }),
};

/**
 * Called once on app start: tries to recover a session from the refresh
 * cookie (silent — a logged-out visitor just gets `false` back, no error
 * surfaced) so a page reload doesn't force a re-login.
 */
export async function initSession(): Promise<boolean> {
  return refreshAccessToken();
}
