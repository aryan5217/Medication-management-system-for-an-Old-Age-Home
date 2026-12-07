import axios from 'axios';

export const api = axios.create({
  baseURL: '/api',
  headers: {
    'Content-Type': 'application/json',
  },
});

export function getStoredToken(): string | null {
  return localStorage.getItem('medicare_token') || sessionStorage.getItem('medicare_token');
}

export function setStoredToken(token: string, rememberMe: boolean) {
  localStorage.removeItem('medicare_token');
  sessionStorage.removeItem('medicare_token');
  if (rememberMe) {
    localStorage.setItem('medicare_token', token);
  } else {
    sessionStorage.setItem('medicare_token', token);
  }
}

export function clearStoredToken() {
  localStorage.removeItem('medicare_token');
  sessionStorage.removeItem('medicare_token');
}

api.interceptors.request.use((config) => {
  const token = getStoredToken();
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

api.interceptors.response.use(
  (response) => response,
  (error) => {
    if (error.response?.status === 401) {
      const currentPath = window.location.pathname;
      if (currentPath.startsWith('/app')) {
        clearStoredToken();
        window.location.href = '/login';
      }
    }
    return Promise.reject(error);
  }
);
