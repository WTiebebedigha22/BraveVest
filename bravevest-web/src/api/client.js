import axios from 'axios';

const DEVELOPMENT_API = 'http://localhost:3001/api';
const PRODUCTION_API = 'https://api.bravevest.com/api';
const API_BASE =
  import.meta.env.VITE_API_BASE_URL ||
  (import.meta.env.PROD ? PRODUCTION_API : DEVELOPMENT_API);

export const connectionState = {
  online: typeof navigator !== 'undefined' ? navigator.onLine : true,
  listeners: new Set(),
  set(online) { if (this.online === online) return; this.online = online; this.listeners.forEach((fn) => fn(online)); },
  subscribe(fn) { this.listeners.add(fn); return () => this.listeners.delete(fn); },
};

if (typeof window !== 'undefined') {
  window.addEventListener('online', () => connectionState.set(true));
  window.addEventListener('offline', () => connectionState.set(false));
}

export const api = axios.create({
  baseURL: API_BASE,
  headers: { 'Content-Type': 'application/json' },
  timeout: 20000,
});

const storage = {
  get(key) {
    try { return typeof window === 'undefined' ? null : window.localStorage.getItem(key); }
    catch { return null; }
  },
  set(key, value) {
    try { if (typeof window !== 'undefined') window.localStorage.setItem(key, value); }
    catch { /* Storage can be unavailable in private or restricted contexts. */ }
  },
  remove(key) {
    try { if (typeof window !== 'undefined') window.localStorage.removeItem(key); }
    catch { /* Storage can be unavailable in private or restricted contexts. */ }
  },
};

export const tokens = {
  get access() { return storage.get('bv_access'); },
  get refresh() { return storage.get('bv_refresh'); },
  set({ accessToken, refreshToken }) {
    if (accessToken) storage.set('bv_access', accessToken);
    if (refreshToken) storage.set('bv_refresh', refreshToken);
  },
  clear() { storage.remove('bv_access'); storage.remove('bv_refresh'); },
};

const RETRYABLE = [408, 425, 429, 500, 502, 503, 504];
const MAX_RETRIES = 2;

api.interceptors.request.use((config) => {
  const token = tokens.access;
  if (token) config.headers.Authorization = 'Bearer ' + token;
  if (!connectionState.online && config.method !== 'get') {
    return Promise.reject(Object.assign(new Error('You are offline'), { isOffline: true }));
  }
  return config;
});

let refreshing = null;

api.interceptors.response.use(
  (response) => response,
  async (error) => {
    const original = error.config;
    const isCancelled = error.code === 'ERR_CANCELED' || original?.signal?.aborted;
    const isRetryable =
      !original?.skipRetry &&
      !isCancelled &&
      !error.isOffline &&
      (!error.response || RETRYABLE.includes(error.response.status));

    if (isRetryable && original && (original._retryCount || 0) < MAX_RETRIES) {
      original._retryCount = (original._retryCount || 0) + 1;
      await new Promise((resolve) => setTimeout(resolve, 400 * Math.pow(3, original._retryCount - 1)));
      if (original.signal?.aborted) return Promise.reject(error);
      return api(original);
    }

    const isAuth = original?.url?.includes('/auth/');
    if (error.response?.status === 401 && !original?._retry && !isAuth && tokens.refresh) {
      original._retry = true;
      try {
        if (!refreshing) {
          refreshing = axios.post(API_BASE + '/auth/refresh', { refreshToken: tokens.refresh }, { timeout: 15000 })
            .then((response) => { tokens.set(response.data.data); return response.data.data.accessToken; })
            .finally(() => { refreshing = null; });
        }
        const newAccess = await refreshing;
        original.headers.Authorization = 'Bearer ' + newAccess;
        return api(original);
      } catch {
        tokens.clear();
        if (typeof window !== 'undefined') window.location.href = '/#/login';
        return Promise.reject(error);
      }
    }

    return Promise.reject(error);
  }
);
