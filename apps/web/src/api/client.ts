const API_URL = import.meta.env.VITE_API_URL ?? 'http://localhost:4000/api/v1';
let accessToken: string | null = null;
export const tokenStore = { get: () => accessToken, set: (token: string | null) => { accessToken = token; } };

export class ApiError extends Error {
  constructor(public status: number, message: string) { super(message); }
}

export async function api<T>(path: string, options: RequestInit = {}, retryRefresh = true): Promise<T> {
  const headers = new Headers(options.headers);
  if (options.body && !headers.has('Content-Type')) headers.set('Content-Type', 'application/json');
  if (accessToken) headers.set('Authorization', `Bearer ${accessToken}`);
  const response = await fetch(`${API_URL}${path}`, { ...options, headers, credentials: 'include' });
  if (response.status === 401 && retryRefresh && path !== '/auth/refresh') {
    const refreshed = await fetch(`${API_URL}/auth/refresh`, { method: 'POST', credentials: 'include' });
    if (refreshed.ok) {
      const data = await refreshed.json() as { accessToken: string };
      tokenStore.set(data.accessToken);
      return api<T>(path, options, false);
    }
  }
  if (!response.ok) {
    const data = await response.json().catch(() => ({ message: 'Request failed' })) as { message?: string | string[] };
    const message = Array.isArray(data.message) ? data.message.join(', ') : data.message ?? 'Request failed';
    throw new ApiError(response.status, message);
  }
  if (response.status === 204) return undefined as T;
  return response.json() as Promise<T>;
}
