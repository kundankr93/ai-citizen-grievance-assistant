
const API_BASE_URL = (import.meta.env.VITE_API_URL ?? '').replace(/\/+$/, '');

const TOKEN_KEY = 'civicconnect_access_token';

export class ApiError extends Error {
  status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
  }
}

function getStoredToken(): string | null {
  return sessionStorage.getItem(TOKEN_KEY);
}

function storeToken(token: string): void {
  sessionStorage.setItem(TOKEN_KEY, token);
}

function clearToken(): void {
  sessionStorage.removeItem(TOKEN_KEY);
}

export async function api<T>(
  path: string,
  options: RequestInit = {}
): Promise<T> {
  const headers = new Headers(options.headers ?? {});

  if (
    options.body &&
    !(options.body instanceof FormData) &&
    !headers.has('Content-Type')
  ) {
    headers.set('Content-Type', 'application/json');
  }

  // Attach the JWT to every API request.
  const token = getStoredToken();

  if (token) {
    headers.set('Authorization', `Bearer ${token}`);
  }

  const normalizedPath = path.startsWith('/') ? path : `/${path}`;

  const response = await fetch(
    `${API_BASE_URL}/api${normalizedPath}`,
    {
      ...options,
      headers,
      credentials: 'include'
    }
  );

  const payload = await response.json().catch(() => ({})) as {
    error?: string;
    token?: string;
  } & T;

  if (!response.ok) {
    // A rejected token should not remain stored.
    if (response.status === 401) {
      clearToken();
    }

    throw new ApiError(
      payload.error ?? `Request failed (${response.status})`,
      response.status
    );
  }

  // Login, registration, profile update and password change
  // can return a refreshed token.
  if (typeof payload.token === 'string' && payload.token.length > 0) {
    storeToken(payload.token);
  }

  // Clear the token after a successful logout.
  if (normalizedPath === '/auth/logout') {
    clearToken();
  }

  return payload as T;
}
