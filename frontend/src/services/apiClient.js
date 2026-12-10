import axios from 'axios';

export const apiClient = axios.create({
  baseURL: import.meta.env.VITE_API_URL || '/api/v1',
  withCredentials: true,
  headers: { 'Content-Type': 'application/json' },
  timeout: 15_000,
});

let refreshing;
apiClient.interceptors.response.use(
  (response) => response,
  async (error) => {
    const request = error.config;
    if (error.response?.status === 401 && request && !request._retried && !request.url?.includes('/auth/')) {
      request._retried = true;
      refreshing ??= apiClient.post('/auth/refresh').finally(() => { refreshing = null; });
      try { await refreshing; return apiClient(request); } catch { /* auth state is cleared by the caller */ }
    }
    return Promise.reject(error);
  },
);

export const responseData = (promise) => promise.then((r) => r.data.data);
export function errorMessage(error) {
  return error?.response?.data?.error?.message || error?.message || 'The request could not be completed.';
}
