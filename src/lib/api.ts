import { auth } from './firebase';

export interface ApiError extends Error {
  requestId?: string;
}

export async function apiFetch<T>(path: string, init: RequestInit = {}): Promise<T> {
  const currentUser = auth.currentUser;
  if (!currentUser) {
    throw new Error('Please sign in with Google to continue.');
  }

  const token = await currentUser.getIdToken();
  const headers = new Headers(init.headers);
  headers.set('Authorization', `Bearer ${token}`);
  if (init.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  const response = await fetch(path, {
    ...init,
    headers,
  });

  const payload = (await response.json().catch(() => ({}))) as {
    error?: string;
    requestId?: string;
  } & T;

  if (!response.ok) {
    const err = new Error(payload.error || `Request failed (${response.status})`) as ApiError;
    if (payload.requestId) {
      err.requestId = payload.requestId;
    }
    throw err;
  }
  return payload;
}
