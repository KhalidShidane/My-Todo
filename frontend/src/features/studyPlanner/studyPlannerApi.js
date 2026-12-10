import { apiClient, responseData } from '@/services/apiClient';

// REST client for /api/v1/study-plans (docs/API-SPECIFICATION.md, AI Study Planner).
// AI generation runs in the background on the server, so these calls return quickly; the detail
// page polls while `plan.generation.state === 'running'`.

const plan = (id) => `/study-plans/${id}`;

export const plannerApi = {
  aiStatus: () => responseData(apiClient.get('/study-plans/ai-status')),
  stats: () => responseData(apiClient.get('/study-plans/stats')),
  async listAll() {
    const items = [];
    for (let page = 1; ; page += 1) {
      const { data } = await apiClient.get('/study-plans', { params: { page, limit: 100 } });
      items.push(...data.data);
      if (page >= data.meta.totalPages) return items;
    }
  },
  get: (id) => responseData(apiClient.get(plan(id))),
  create: (body) => responseData(apiClient.post('/study-plans', body)),
  update: (id, body) => responseData(apiClient.patch(plan(id), body)),
  remove: (id, taskStrategy) => responseData(apiClient.delete(plan(id), { params: { taskStrategy } })),
  regenerate: (id, preserveEdits) => responseData(apiClient.post(`${plan(id)}/regenerate`, { preserveEdits })),
  adjust: (id, body) => responseData(apiClient.post(`${plan(id)}/adjust`, body)),
  applyAdjustment: (id, proposalId) => responseData(apiClient.post(`${plan(id)}/adjust/apply`, { proposalId })),
  discardAdjustment: (id) => responseData(apiClient.delete(`${plan(id)}/adjust`)),
  createTopic: (id, body) => responseData(apiClient.post(`${plan(id)}/topics`, body)),
  updateTopic: (id, topicId, body) => responseData(apiClient.patch(`${plan(id)}/topics/${topicId}`, body)),
  removeTopic: (id, topicId) => responseData(apiClient.delete(`${plan(id)}/topics/${topicId}`)),
  createSession: (id, body) => responseData(apiClient.post(`${plan(id)}/sessions`, body)),
  updateSession: (id, sessionId, body) => responseData(apiClient.patch(`${plan(id)}/sessions/${sessionId}`, body)),
  setSessionStatus: (id, sessionId, body) => responseData(apiClient.patch(`${plan(id)}/sessions/${sessionId}/status`, body)),
  rescheduleSession: (id, sessionId, date) => responseData(apiClient.post(`${plan(id)}/sessions/${sessionId}/reschedule`, { date })),
  reorderSessions: (id, date, sessionIds) => responseData(apiClient.post(`${plan(id)}/sessions/reorder`, { date, sessionIds })),
  rescheduleMissed: (id) => responseData(apiClient.post(`${plan(id)}/sessions/reschedule-missed`)),
  removeSession: (id, sessionId) => responseData(apiClient.delete(`${plan(id)}/sessions/${sessionId}`)),
  addTasks: (id, sessionIds) => responseData(apiClient.post(`${plan(id)}/tasks`, sessionIds ? { sessionIds } : {})),
  addSessionTask: (id, sessionId) => responseData(apiClient.post(`${plan(id)}/sessions/${sessionId}/task`)),
};
