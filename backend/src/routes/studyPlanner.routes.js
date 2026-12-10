import { Router } from 'express';
import { authorize } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import { limiters } from '../middleware/security.js';
import { studyPlanSchemas as s } from '../validators/studyPlanner.js';
import { studyPlanner as c } from '../controllers/studyPlanner.controller.js';

// Mounted after authenticate + platformAvailability + tenantContext (routes/index.js).
export const studyPlannerRouter = Router();
const base = '/study-plans/:planId';

studyPlannerRouter.get('/study-plans/ai-status', c.aiStatus);
studyPlannerRouter.get('/study-plans/stats', c.stats);
studyPlannerRouter.get('/study-plans', validate(s.list), c.list);
studyPlannerRouter.post('/study-plans', limiters.ai, validate(s.create), c.create);
studyPlannerRouter.get(base, validate(s.byId), c.get);
studyPlannerRouter.patch(base, validate(s.update), c.update);
studyPlannerRouter.delete(base, validate(s.remove), c.remove);

studyPlannerRouter.post(`${base}/regenerate`, limiters.ai, validate(s.regenerate), c.regenerate);
studyPlannerRouter.post(`${base}/adjust`, limiters.ai, validate(s.adjust), c.adjust);
studyPlannerRouter.post(`${base}/adjust/apply`, validate(s.applyAdjustment), c.applyAdjustment);
studyPlannerRouter.delete(`${base}/adjust`, validate(s.byId), c.discardAdjustment);

studyPlannerRouter.post(`${base}/topics`, validate(s.createTopic), c.createTopic);
studyPlannerRouter.patch(`${base}/topics/:topicId`, validate(s.updateTopic), c.updateTopic);
studyPlannerRouter.delete(`${base}/topics/:topicId`, validate(s.topicById), c.removeTopic);

studyPlannerRouter.post(`${base}/sessions`, validate(s.createSession), c.createSession);
studyPlannerRouter.post(`${base}/sessions/reorder`, validate(s.reorder), c.reorder);
studyPlannerRouter.post(`${base}/sessions/reschedule-missed`, validate(s.byId), c.rescheduleMissed);
studyPlannerRouter.patch(`${base}/sessions/:sessionId`, validate(s.updateSession), c.updateSession);
studyPlannerRouter.delete(`${base}/sessions/:sessionId`, validate(s.sessionById), c.removeSession);
studyPlannerRouter.patch(`${base}/sessions/:sessionId/status`, validate(s.sessionStatus), c.sessionStatus);
studyPlannerRouter.post(`${base}/sessions/:sessionId/reschedule`, validate(s.reschedule), c.reschedule);
studyPlannerRouter.post(`${base}/sessions/:sessionId/task`, validate(s.sessionById), c.addSessionTask);
studyPlannerRouter.post(`${base}/tasks`, validate(s.addTasks), c.addTasks);

studyPlannerRouter.get('/admin/ai-usage', authorize('super_admin'), c.adminUsage);
