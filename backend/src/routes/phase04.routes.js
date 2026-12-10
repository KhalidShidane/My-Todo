import { Router } from 'express';
import { z } from 'zod';
import { authorize } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import { phase04 } from '../controllers/phase04.controller.js';

const oid = z.string().regex(/^[a-f\d]{24}$/i);
const page = { page: z.coerce.number().int().min(1).default(1), limit: z.coerce.number().int().min(1).max(100).default(20) };
const idParam = (key) => ({ params: z.object({ [key]: oid }).strict() });
const admin = authorize('super_admin');
export const phase04Router = Router();

phase04Router.get('/system/announcement', phase04.system.announcement);
phase04Router.get('/workspace', phase04.workspace.get);
phase04Router.patch('/workspace', validate({ body: z.object({ name: z.string().trim().min(2).max(100).optional(), preferences: z.object({ defaultTaskView: z.enum(['all','open','today','overdue','upcoming','completed']).optional() }).strict().optional() }).strict().refine((b) => Object.keys(b).length > 0) }), phase04.workspace.update);

phase04Router.get('/saved-views', phase04.views.list);
phase04Router.post('/saved-views', validate({ body: z.object({ name: z.string().trim().min(1).max(60), filters: z.record(z.string(), z.unknown()).default({}) }).strict() }), phase04.views.create);
phase04Router.patch('/saved-views/:viewId', validate({ ...idParam('viewId'), body: z.object({ name: z.string().trim().min(1).max(60).optional(), filters: z.record(z.string(), z.unknown()).optional() }).strict().refine((x) => Object.keys(x).length > 0) }), phase04.views.update);
phase04Router.delete('/saved-views/:viewId', validate(idParam('viewId')), phase04.views.remove);

phase04Router.get('/notifications', validate({ query: z.object({ ...page, unread: z.enum(['true','false']).default('false').transform((v) => v === 'true') }).strict() }), phase04.notifications.list);
phase04Router.patch('/notifications/read-all', phase04.notifications.readAll);
phase04Router.delete('/notifications/clear', validate({ query: z.object({ readOnly: z.enum(['true','false']).default('false').transform((v) => v === 'true') }).strict() }), phase04.notifications.clear);
phase04Router.patch('/notifications/:notificationId/read', validate({ ...idParam('notificationId'), body: z.object({ isRead: z.boolean().optional() }).strict() }), phase04.notifications.read);
phase04Router.delete('/notifications/:notificationId', validate(idParam('notificationId')), phase04.notifications.remove);

phase04Router.post('/tasks/:taskId/duplicate', validate(idParam('taskId')), phase04.taskExtras.duplicate);
phase04Router.post('/tasks/bulk', validate({ body: z.object({ taskIds: z.array(oid).min(1).max(100), action: z.enum(['delete','status','priority','project']), value: z.union([z.enum(['todo','in_progress','completed','low','medium','high','urgent']), oid, z.null()]).optional() }).strict().refine((b) => b.action === 'delete' || b.value !== undefined) }), phase04.taskExtras.bulk);
phase04Router.get('/tasks/:taskId/activity', validate({ ...idParam('taskId'), query: z.object(page).strict() }), phase04.taskExtras.activity);
phase04Router.get('/tasks/:taskId/dependencies', validate(idParam('taskId')), phase04.taskExtras.dependencies);

phase04Router.get('/admin/overview', admin, phase04.admin.overview);
phase04Router.get('/admin/users', admin, validate({ query: z.object({ ...page, q: z.string().trim().max(100).optional(), status: z.enum(['active','suspended']).optional(), role: z.enum(['user','super_admin']).optional(), sort: z.enum(['createdAt','-createdAt','name','-name','email','-email','lastActiveAt','-lastActiveAt']).default('-createdAt') }).strict() }), phase04.admin.users);
phase04Router.get('/admin/users/:userId/activity', admin, validate({ ...idParam('userId'), query: z.object(page).strict() }), phase04.admin.userActivity);
phase04Router.patch('/admin/users/:userId/status', admin, validate({ ...idParam('userId'), body: z.object({ status: z.enum(['active','suspended']), reason: z.string().trim().min(10).max(500).optional() }).strict().refine((b) => b.status !== 'suspended' || Boolean(b.reason)) }), phase04.admin.status);
phase04Router.delete('/admin/users/:userId', admin, validate(idParam('userId')), phase04.admin.removeUser);
phase04Router.get('/admin/tenants', admin, validate({ query: z.object({ ...page, q: z.string().trim().max(100).optional(), status: z.enum(['active','suspended']).optional(), sort: z.enum(['createdAt','-createdAt','name','-name','slug','-slug','status','-status']).default('-createdAt') }).strict() }), phase04.admin.tenants);
phase04Router.get('/admin/tenants/:tenantId', admin, validate(idParam('tenantId')), phase04.admin.tenantDetails);
phase04Router.patch('/admin/tenants/:tenantId/status', admin, validate({ ...idParam('tenantId'), body: z.object({ status: z.enum(['active','suspended']) }).strict() }), phase04.admin.tenantStatus);
phase04Router.get('/admin/activity', admin, validate({ query: z.object({ ...page, q: z.string().trim().max(100).optional(), action: z.string().trim().max(80).optional(), from: z.string().datetime().optional(), to: z.string().datetime().optional() }).strict() }), phase04.admin.audit);

const platformSettings = z.object({
  registrationEnabled: z.boolean().optional(),
  maintenance: z.object({ enabled: z.boolean().optional(), message: z.string().max(300).optional() }).strict().optional(),
  announcement: z.object({ enabled: z.boolean().optional(), message: z.string().max(300).optional(), variant: z.enum(['info','warning','success']).optional() }).strict().optional(),
  limits: z.object({ maxTasksPerUser: z.number().int().min(100).max(50000).optional(), maxProjectsPerUser: z.number().int().min(10).max(1000).optional() }).strict().optional(),
  ai: z.object({ enabled: z.boolean().optional(), dailyRequestsPerUser: z.number().int().min(1).max(1000).optional() }).strict().optional(),
}).strict().refine((x) => Object.keys(x).length > 0);
phase04Router.get('/admin/settings', admin, phase04.admin.settingsGet);
phase04Router.patch('/admin/settings', admin, validate({ body: platformSettings }), phase04.admin.settingsUpdate);
