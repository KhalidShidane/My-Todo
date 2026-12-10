import { StrictMode, useEffect } from 'react';
import { createRoot } from 'react-dom/client';
import { Provider } from 'react-redux';
import { RouterProvider } from 'react-router-dom';
import { store } from '@/app/store';
import { router } from '@/app/router';
import { Toaster } from '@/components/ui';
import { useApplyTheme } from '@/hooks/useTheme';
import { getMe } from '@/services/workspaceApi';
import { sessionChecked } from '@/features/auth/authSlice';
import { apiClient } from '@/services/apiClient';
import '@/styles/index.css';

function Root() {
  useApplyTheme();
  useEffect(() => {
    getMe().then((user) => store.dispatch(sessionChecked(user))).catch(() => store.dispatch(sessionChecked(null)));
    const onUnauthorized = () => store.dispatch(sessionChecked(null));
    apiClient.interceptors.response.use((r) => r, (error) => { if (error.response?.status === 401) onUnauthorized(); return Promise.reject(error); });
  }, []);
  return (
    <>
      <RouterProvider router={router} />
      <Toaster />
    </>
  );
}

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <Provider store={store}>
      <Root />
    </Provider>
  </StrictMode>,
);
