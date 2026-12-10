import { apiClient, responseData } from './apiClient';

export async function fetchNotifications() {
  const response = await apiClient.get('/notifications', { params: { limit: 100 } });
  return response.data.data.map((n) => ({ ...n, type: n.type === 'due_soon' ? 'task_due_soon' : n.type === 'overdue' ? 'task_overdue' : n.type === 'reminder' ? 'task_reminder' : n.type }));
}

export async function fetchWorkspace() {
  const allPages = async (path) => {
    const first = await apiClient.get(path, { params: { limit: 100 } });
    const items = [...first.data.data];
    for (let page = 2; page <= first.data.meta.totalPages; page += 1) {
      const next = await apiClient.get(path, { params: { limit: 100, page } });
      items.push(...next.data.data);
    }
    return items;
  };
  const [tasks, projects, notifications] = await Promise.all([allPages('/tasks'), allPages('/projects'), fetchNotifications()]);
  return { tasks, projects, notifications };
}

export const signIn = (credentials) => responseData(apiClient.post('/auth/login', {
  email: credentials.email.trim().toLowerCase(),
  password: credentials.password,
}));
export const signUp = (form) => responseData(apiClient.post('/auth/register', { name: form.name, email: form.email, password: form.password, confirmPassword: form.confirm }));
export const signOut = () => responseData(apiClient.post('/auth/logout'));
export const getMe = () => responseData(apiClient.get('/users/me'));
export const forgotPassword = (email) => responseData(apiClient.post('/auth/forgot-password', { email }));
export const resetPassword = (token, password, confirmPassword) => responseData(apiClient.post('/auth/reset-password', { token, password, confirmPassword }));
export const changePassword = (currentPassword, newPassword, confirmPassword) => responseData(apiClient.patch('/users/me/password', { currentPassword, newPassword, confirmPassword }));
export const updateProfile = (fields) => responseData(apiClient.patch('/users/me', fields));
export const getSessions = () => responseData(apiClient.get('/users/me/sessions'));
export const revokeSession = (id) => responseData(apiClient.delete(`/users/me/sessions/${id}`));
export const logoutAll = () => responseData(apiClient.post('/auth/logout-all'));
export const deleteAccount = (password) => apiClient.delete('/users/me', { data: { password, confirmation: 'DELETE' } });
export const exportAccountData = () => responseData(apiClient.get('/users/me/export'));

