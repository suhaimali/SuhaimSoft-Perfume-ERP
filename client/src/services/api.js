import axios from 'axios';
import { isTokenExpired } from '../utils/token';

const api = axios.create({
  baseURL: '/api/v1',
  headers: {
    'Content-Type': 'application/json',
  },
});

let refreshPromise = null;

function clearAuthStorage() {
  localStorage.removeItem('access_token');
  localStorage.removeItem('refresh_token');
  localStorage.removeItem('user');
}

function runSharedRefresh(refreshToken) {
  if (!refreshPromise) {
    refreshPromise = axios
      .post('/api/v1/auth/refresh', { refreshToken })
      .then((res) => {
        const newTokens = res.data.data.tokens;
        localStorage.setItem('access_token', newTokens.access);
        localStorage.setItem('refresh_token', newTokens.refresh);
        return newTokens.access;
      })
      .catch((err) => {
        if (err.response?.status === 401 || err.response?.status === 403) {
          clearAuthStorage();
        }
        return null;
      })
      .finally(() => {
        refreshPromise = null;
      });
  }
  return refreshPromise;
}

// Request interceptor: check if access token is expired and proactively refresh it
api.interceptors.request.use(async (config) => {
  let token = localStorage.getItem('access_token');
  const refreshToken = localStorage.getItem('refresh_token');
  const isPublicAuth = config.url?.includes('/auth/login') || config.url?.includes('/auth/refresh');

  if (token && isTokenExpired(token) && !isPublicAuth) {
    if (refreshToken && !isTokenExpired(refreshToken)) {
      const refreshedToken = await runSharedRefresh(refreshToken);
      token = refreshedToken || null;
    } else {
      token = null;
    }
  }

  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  } else if (config.headers?.Authorization) {
    delete config.headers.Authorization;
  }
  return config;
});

// Response interceptor: handle 401 fallback gracefully using shared refresh promise
api.interceptors.response.use(
  (res) => res,
  async (error) => {
    const original = error.config;
    if (
      error.response?.status === 401 &&
      !original?._retry &&
      !original?.url?.includes('/auth/login') &&
      !original?.url?.includes('/auth/refresh')
    ) {
      original._retry = true;
      const refreshToken = localStorage.getItem('refresh_token');
      if (refreshToken && !isTokenExpired(refreshToken)) {
        const newAccess = await runSharedRefresh(refreshToken);
        if (newAccess) {
          original.headers.Authorization = `Bearer ${newAccess}`;
          return api(original);
        }
      }
      clearAuthStorage();
      if (window.location.pathname !== '/login') {
        window.location.href = '/login';
      }
    }
    return Promise.reject(error);
  }
);

export default api;
