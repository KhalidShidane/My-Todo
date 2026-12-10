import mongoose from 'mongoose';
import { User, Tenant, Task, Project, Goal, Budget, Session, AuditLog, TaskActivity, SavedView, Notification, PlatformSetting, StudyPlan, StudyTopic, StudySession, AiUsage } from '../services/models.repository.js';
import { syncSessionsFromTasks, unlinkDeletedTasks } from '../services/studyPlanner/studyTasks.service.js';
import { withTransaction } from '../utils/transaction.js';
import { ApiError, notFound } from '../utils/ApiError.js';
import { sendSuccess, sendCreated, sendPaginated, paginationMeta, escapeRegex, maskIp } from '../utils/http.js';

const ownerId = (req) => new mongoose.Types.ObjectId(req.user.id);
const tenantIdOf = (req) => new mongoose.Types.ObjectId(req.tenant.id);
const mapNotification = (n) => ({ ...n.toJSON(), id: String(n._id) });
const logAdmin = (req, action, targetUser = null, metadata = {}) => AuditLog.create({ actor: req.user.id, tenantId: tenantIdOf(req), targetUser, action, ip: req.ip ?? '', userAgent: req.get('user-agent') ?? '', metadata });

export const phase04 = {
  workspace: {
    get: async (req, res) => sendSuccess(res, { ...req.tenant.toJSON(), ownerId: String(req.tenant.owner) }),
    update: async (req, res) => {
      const changes = req.validated.body;
      Object.assign(req.tenant, changes);
      await req.tenant.save();
      await AuditLog.create({ actor: req.user.id, tenantId: req.tenant._id, action: 'tenant.settings_updated', metadata: { changedKeys: Object.keys(changes) }, ip: req.ip ?? '', userAgent: req.get('user-agent') ?? '' });
      sendSuccess(res, { ...req.tenant.toJSON(), ownerId: String(req.tenant.owner) });
    },
  },
  system: {
    announcement: async (_req, res) => { const setting = await PlatformSetting.findById('platform').select('announcement'); sendSuccess(res, setting?.announcement ?? { enabled: false, message: '', variant: 'info' }); },
  },
  views: {
    list: async (req, res) => sendSuccess(res, await SavedView.find({ tenantId: tenantIdOf(req) }).sort({ name: 1 })),
    create: async (req, res) => sendCreated(res, await SavedView.create({ owner: ownerId(req), tenantId: tenantIdOf(req), ...req.validated.body })),
    update: async (req, res) => { const item = await SavedView.findOneAndUpdate({ _id: req.validated.params.viewId, tenantId: tenantIdOf(req) }, { $set: req.validated.body }, { returnDocument: 'after', runValidators: true }); if (!item) throw notFound('Saved view'); sendSuccess(res, item); },
    remove: async (req, res) => { const item = await SavedView.findOneAndDelete({ _id: req.validated.params.viewId, tenantId: tenantIdOf(req) }); if (!item) throw notFound('Saved view'); res.status(204).end(); },
  },
  notifications: {
    list: async (req, res) => { const { page, limit, unread } = req.validated.query, filter = { tenantId: tenantIdOf(req), ...(unread ? { isRead: false } : {}) }; const [items, total] = await Promise.all([Notification.find(filter).sort({ createdAt: -1 }).skip((page - 1) * limit).limit(limit), Notification.countDocuments(filter)]); sendPaginated(res, items.map(mapNotification), paginationMeta(page, limit, total)); },
    read: async (req, res) => { const isRead = req.validated.body?.isRead ?? true; const n = await Notification.findOneAndUpdate({ _id: req.validated.params.notificationId, tenantId: tenantIdOf(req) }, { $set: { isRead, readAt: isRead ? new Date() : null } }, { returnDocument: 'after' }); if (!n) throw notFound('Notification'); sendSuccess(res, mapNotification(n)); },
    readAll: async (req, res) => { const result = await Notification.updateMany({ tenantId: tenantIdOf(req), isRead: false }, { $set: { isRead: true, readAt: new Date() } }); sendSuccess(res, { modifiedCount: result.modifiedCount }); },
    remove: async (req, res) => { const n = await Notification.findOneAndDelete({ _id: req.validated.params.notificationId, tenantId: tenantIdOf(req) }); if (!n) throw notFound('Notification'); res.status(204).end(); },
    clear: async (req, res) => { const result = await Notification.deleteMany({ tenantId: tenantIdOf(req), ...(req.validated.query.readOnly ? { isRead: true } : {}) }); sendSuccess(res, { deletedCount: result.deletedCount }); },
  },
  taskExtras: {
    duplicate: async (req, res) => { const owner = ownerId(req), tenantId=tenantIdOf(req), source = await Task.findOne({ _id: req.validated.params.taskId, tenantId }); if (!source) throw notFound('Task'); const copy = source.toObject(); delete copy._id; delete copy.createdAt; delete copy.updatedAt; delete copy.completedAt; copy.title = `${source.title} (copy)`; copy.status = 'todo'; copy.completedAt = null; copy.owner = owner; copy.tenantId=tenantId; copy.dependencies = []; copy.notificationState = {}; copy.studyLink = { plan: null, session: null, topic: null }; copy.subtasks = source.subtasks.map((s) => ({ title: s.title, position: s.position })); const created = await Task.create(copy); await TaskActivity.create({ owner, tenantId, task: created._id, action: 'created', changes: { duplicatedFrom: String(source._id) } }); sendCreated(res, created); },
    bulk: async (req, res) => {
      const owner = ownerId(req), tenantId=tenantIdOf(req), { taskIds, action, value } = req.validated.body;
      if (action === 'delete') { const result = await Task.deleteMany({ tenantId, _id: { $in: taskIds } }); await Task.updateMany({ tenantId }, { $pull: { dependencies: { $in: taskIds } } }); await unlinkDeletedTasks(tenantId, taskIds); return sendSuccess(res, { affectedCount: result.deletedCount }); }
      const set = action === 'status' ? { status: value, completedAt: value === 'completed' ? new Date() : null } : action === 'priority' ? { priority: value } : { project: value || null };
      if (action === 'project' && value && !(await Project.exists({ _id: value, tenantId }))) throw notFound('Project');
      const result = await Task.updateMany({ tenantId, _id: { $in: taskIds } }, { $set: set });
      const matched = await Task.find({ tenantId, _id: { $in: taskIds } }).select('_id');
      if (matched.length) await TaskActivity.insertMany(matched.map((t) => ({ owner, tenantId, task: t._id, action: action === 'status' ? (value === 'completed' ? 'completed' : 'status_changed') : 'updated', changes: { [action]: value } })));
      if (action === 'status') await syncSessionsFromTasks(tenantId, await Task.find({ tenantId, _id: { $in: taskIds }, 'studyLink.session': { $type: 'objectId' } }));
      sendSuccess(res, { affectedCount: result.modifiedCount });
    },
    activity: async (req, res) => { const tenantId=tenantIdOf(req),task = await Task.exists({ _id: req.validated.params.taskId, tenantId }); if (!task) throw notFound('Task'); const { page, limit } = req.validated.query; const filter = { tenantId, task: req.validated.params.taskId }; const [items, total] = await Promise.all([TaskActivity.find(filter).sort({ createdAt: -1 }).skip((page - 1) * limit).limit(limit), TaskActivity.countDocuments(filter)]); sendPaginated(res, items, paginationMeta(page, limit, total)); },
    dependencies: async (req, res) => { const tenantId=tenantIdOf(req),task = await Task.findOne({ _id: req.validated.params.taskId, tenantId }).populate({ path: 'dependencies', select: 'title status dueDate', match: { tenantId } }); if (!task) throw notFound('Task'); sendSuccess(res, task.dependencies); },
  },
  admin: {
    overview: async (_req, res) => {
      const bypass = { ownershipGuard: 'bypass:admin-global-statistics' };
      const weekAgo = new Date(Date.now() - 7 * 86_400_000);
      const [users, activeUsers, suspendedUsers, tenants, activeTenants, suspendedTenants, tenantTrend, taskStats, projects, newUsersWeek, tasksCreatedWeek, registrations, activeTrend, taskTrend, completionTrend, activity] = await Promise.all([
        User.countDocuments({}).setOptions(bypass), User.countDocuments({ status: 'active' }).setOptions(bypass), User.countDocuments({ status: 'suspended' }).setOptions(bypass),
        Tenant.countDocuments({}).setOptions(bypass), Tenant.countDocuments({ status: 'active' }).setOptions(bypass), Tenant.countDocuments({ status: 'suspended' }).setOptions(bypass),
        Tenant.aggregate([{ $match: {} }, { $group: { _id: { $dateToString: { format: '%Y-%m-%d', date: '$createdAt' } }, count: { $sum: 1 } } }, { $sort: { _id: 1 } }, { $limit: 90 }]).option(bypass),
        Task.aggregate([{ $match: {} }, { $group: { _id: '$status', count: { $sum: 1 } } }]).option(bypass), Project.countDocuments({}).setOptions(bypass),
        User.countDocuments({ createdAt: { $gte: weekAgo } }).setOptions(bypass), Task.countDocuments({ createdAt: { $gte: weekAgo } }).setOptions(bypass),
        User.aggregate([{ $match: {} }, { $group: { _id: { $dateToString: { format: '%Y-%m-%d', date: '$createdAt' } }, count: { $sum: 1 } } }, { $sort: { _id: 1 } }, { $limit: 90 }]).option(bypass),
        User.aggregate([{ $match: { lastActiveAt: { $type: 'date' } } }, { $group: { _id: { $dateToString: { format: '%Y-%m-%d', date: '$lastActiveAt' } }, count: { $sum: 1 } } }, { $sort: { _id: 1 } }, { $limit: 90 }]).option(bypass),
        Task.aggregate([{ $match: {} }, { $group: { _id: { day: { $dateToString: { format: '%Y-%m-%d', date: '$createdAt' } }, status: '$status' }, count: { $sum: 1 } } }, { $sort: { '_id.day': 1 } }, { $limit: 270 }]).option(bypass),
        Task.aggregate([{ $match: { completedAt: { $type: 'date' } } }, { $group: { _id: { $dateToString: { format: '%Y-%m-%d', date: '$completedAt' } }, count: { $sum: 1 } } }, { $sort: { _id: 1 } }, { $limit: 90 }]).option(bypass),
        AuditLog.find({}).sort({ createdAt: -1 }).limit(10).populate('actor', 'name email').populate('targetUser', 'name email'),
      ]);
      const statuses = Object.fromEntries(taskStats.map((x) => [x._id, x.count]));
      sendSuccess(res, { users: { total: users, activeAccounts: activeUsers, suspended: suspendedUsers, superAdmins: await User.countDocuments({ role: 'super_admin' }).setOptions(bypass), newLast7Days: newUsersWeek }, tenants: { total: tenants, active: activeTenants, suspended: suspendedTenants, trend: tenantTrend.map((x) => ({ date: x._id, count: x.count })) }, tasks: { total: Object.values(statuses).reduce((a,b)=>a+b,0), completed: statuses.completed ?? 0, pending: (statuses.todo ?? 0) + (statuses.in_progress ?? 0), createdLast7Days: tasksCreatedWeek, byStatus: statuses }, projects, registrations: registrations.map((x) => ({ date: x._id, count: x.count })), activeTrend: activeTrend.map((x) => ({ date: x._id, count: x.count })), taskTrend: taskTrend.map((x) => ({ date: x._id.day, status: x._id.status, count: x.count })), completionTrend: completionTrend.map((x) => ({ date: x._id, count: x.count })), activity: activity.map((x) => ({ ...x.toJSON(), id: String(x._id), actor: x.actor?.name ?? 'System', targetUser: x.targetUser?.name ?? null, ipMasked: maskIp(x.ip) })) });
    },
    users: async (req, res) => {
      const { page, limit, q, status, role, sort } = req.validated.query;
      const filter = { ...(status ? { status } : {}), ...(role ? { role } : {}), ...(q ? { $or: [{ name: new RegExp(escapeRegex(q), 'i') }, { email: new RegExp(escapeRegex(q), 'i') }] } : {}) };
      const order = sort.startsWith('-') ? -1 : 1, sortBy = { [sort.replace(/^-/, '')]: order, _id: 1 };
      const [items, total] = await Promise.all([
        User.find(filter).select('name email role status tenantId createdAt lastLoginAt lastActiveAt suspension').sort(sortBy).skip((page - 1) * limit).limit(limit).setOptions({ ownershipGuard: 'bypass:admin-user-management' }),
        User.countDocuments(filter).setOptions({ ownershipGuard: 'bypass:admin-user-management' }),
      ]);
      const ids = items.map((u) => u._id);
      const tenantIds = items.map((u) => u.tenantId).filter(Boolean);
      const [taskCounts, projectCounts, sessionCounts, tenants] = ids.length ? await Promise.all([
        Task.aggregate([{ $match: { tenantId: { $in: tenantIds } } }, { $group: { _id: '$tenantId', total: { $sum: 1 }, completed: { $sum: { $cond: [{ $eq: ['$status', 'completed'] }, 1, 0] } } } }]).option({ ownershipGuard: 'bypass:admin-user-counts' }),
        Project.aggregate([{ $match: { tenantId: { $in: tenantIds } } }, { $group: { _id: '$tenantId', total: { $sum: 1 } } }]).option({ ownershipGuard: 'bypass:admin-project-counts' }),
        Session.aggregate([{ $match: { user: { $in: ids }, revokedAt: null, expiresAt: { $gt: new Date() } } }, { $group: { _id: '$user', total: { $sum: 1 } } }]).option({ ownershipGuard: 'bypass:admin-session-counts' }),
        Tenant.find({ _id: { $in: tenantIds } }).select('name slug status createdAt owner').setOptions({ ownershipGuard: 'bypass:admin-user-tenants' }),
      ]) : [[], [], [], []];
      const tasksBy = new Map(taskCounts.map((x) => [String(x._id), x])), projectsBy = new Map(projectCounts.map((x) => [String(x._id), x.total])), sessionsBy = new Map(sessionCounts.map((x) => [String(x._id), x.total])), tenantById = new Map(tenants.map((t) => [String(t._id), t]));
      sendPaginated(res, items.map((u) => { const id = String(u._id), tenantId = String(u.tenantId), tasks = tasksBy.get(tenantId) ?? { total: 0, completed: 0 }, tenant = tenantById.get(tenantId); return { ...u.toJSON(), tenant: tenant ? { id: String(tenant._id), name: tenant.name, slug: tenant.slug, status: tenant.status, createdAt: tenant.createdAt } : null, taskCount: tasks.total, counts: { completedTasks: tasks.completed, projects: projectsBy.get(tenantId) ?? 0 }, activeSessionCount: sessionsBy.get(id) ?? 0 }; }), paginationMeta(page, limit, total));
    },
    userActivity: async (req, res) => { const { userId } = req.validated.params; if (!(await User.exists({ _id: userId }).setOptions({ ownershipGuard: 'bypass:admin-user-details' }))) throw notFound('User'); const { page, limit } = req.validated.query, filter = { $or: [{ actor: userId }, { targetUser: userId }] }; const [items, total] = await Promise.all([AuditLog.find(filter).sort({ createdAt: -1 }).skip((page-1)*limit).limit(limit).populate('actor', 'name email').populate('targetUser', 'name email'), AuditLog.countDocuments(filter)]); sendPaginated(res, items, paginationMeta(page, limit, total)); },
    status: async (req, res) => { const { userId } = req.validated.params, { status, reason } = req.validated.body; if (userId === req.user.id) throw new ApiError(400, 'SELF_ADMIN_ACTION', 'You cannot change your own account status.'); const user = await User.findById(userId).setOptions({ ownershipGuard: 'bypass:admin-account-status' }); if (!user) throw notFound('User'); if (user.role === 'super_admin') throw new ApiError(400, 'PROTECTED_SUPER_ADMIN', 'The Super Admin account cannot be modified here.'); if (user.status !== status) { user.status = status; user.suspension = status === 'suspended' ? { reason, suspendedAt: new Date(), suspendedBy: req.user.id } : null; if (status === 'suspended') user.tokenVersion += 1; await user.save(); if (status === 'suspended') await Session.updateMany({ user: user._id, revokedAt: null }, { $set: { revokedAt: new Date(), revokedReason: 'suspended' } }); await logAdmin(req, status === 'suspended' ? 'admin.user_suspended' : 'admin.user_activated', user._id, status === 'suspended' ? { reason } : {}); } sendSuccess(res, user); },
    removeUser: async (req, res) => {
      const { userId } = req.validated.params;
      if (userId === req.user.id) throw new ApiError(400, 'SELF_ADMIN_ACTION', 'You cannot change your own account.');
      const user = await User.findById(userId).setOptions({ ownershipGuard: 'bypass:admin-user-deletion' });
      if (!user) throw notFound('User');
      if (user.role === 'super_admin') throw new ApiError(400, 'PROTECTED_SUPER_ADMIN', 'The Super Admin account cannot be deleted here.');
      const tenantId = user.tenantId;
      if (tenantId && await User.countDocuments({ tenantId }) > 1) throw new ApiError(409, 'WORKSPACE_HAS_MEMBERS', 'Remove this user from their workspace before deleting the account.');
      await withTransaction(async (session) => {
        const options = session ? { session } : {};
        await Task.deleteMany({ tenantId }, options); await Project.deleteMany({ tenantId }, options); await Budget.deleteOne({ tenantId }, options);
        await Goal.deleteMany({ tenantId }, options);
        await Session.deleteMany({ user: userId }, options); await SavedView.deleteMany({ tenantId }, options);
        await Notification.deleteMany({ tenantId }, options); await TaskActivity.deleteMany({ tenantId }, options);
        await StudySession.deleteMany({ tenantId }, options); await StudyTopic.deleteMany({ tenantId }, options); await StudyPlan.deleteMany({ tenantId }, options); await AiUsage.deleteMany({ tenantId }, options);
        await Tenant.deleteOne({ _id: tenantId, owner: userId }, options);
        await AuditLog.create([{ actor: req.user.id, targetUser: userId, tenantId, action: 'admin.user_deleted', ip: req.ip ?? '', userAgent: req.get('user-agent') ?? '', metadata: { email: user.email } }], options);
        await User.deleteOne({ _id: userId }).setOptions({ ownershipGuard: 'bypass:admin-user-deletion', ...options });
      });
      sendSuccess(res, { id: userId, deleted: true });
    },
    tenants: async (req, res) => {
      const { page, limit, q, status, sort } = req.validated.query;
      const bypass = { ownershipGuard: 'bypass:admin-tenant-list' };
      const filter = { ...(status ? { status } : {}), ...(q ? { $or: [{ name: new RegExp(escapeRegex(q), 'i') }, { slug: new RegExp(escapeRegex(q), 'i') }] } : {}) };
      const order = sort.startsWith('-') ? -1 : 1, sortBy = { [sort.replace(/^-/, '')]: order, _id: 1 };
      const [items, total] = await Promise.all([Tenant.find(filter).sort(sortBy).skip((page - 1) * limit).limit(limit).setOptions(bypass), Tenant.countDocuments(filter).setOptions(bypass)]);
      const ids = items.map((tenant) => tenant._id);
      const [owners, userCounts, taskCounts, projectCounts] = ids.length ? await Promise.all([
        User.find({ tenantId: { $in: ids } }).select('name email status role tenantId').setOptions({ ownershipGuard: 'bypass:admin-tenant-owners' }),
        User.aggregate([{ $match: { tenantId: { $in: ids } } }, { $group: { _id: '$tenantId', count: { $sum: 1 } } }]).option({ ownershipGuard: 'bypass:admin-tenant-user-counts' }),
        Task.aggregate([{ $match: { tenantId: { $in: ids } } }, { $group: { _id: '$tenantId', count: { $sum: 1 }, completed: { $sum: { $cond: [{ $eq: ['$status', 'completed'] }, 1, 0] } } } }]).option({ ownershipGuard: 'bypass:admin-tenant-task-counts' }),
        Project.aggregate([{ $match: { tenantId: { $in: ids } } }, { $group: { _id: '$tenantId', count: { $sum: 1 } } }]).option({ ownershipGuard: 'bypass:admin-tenant-project-counts' }),
      ]) : [[], [], [], []];
      const ownerByTenant = new Map(owners.map((user) => [String(user.tenantId), user])), usersByTenant = new Map(userCounts.map((x) => [String(x._id), x.count])), tasksByTenant = new Map(taskCounts.map((x) => [String(x._id), x])), projectsByTenant = new Map(projectCounts.map((x) => [String(x._id), x.count]));
      sendPaginated(res, items.map((tenant) => { const id = String(tenant._id), owner = ownerByTenant.get(id), task = tasksByTenant.get(id) ?? { count: 0, completed: 0 }; return { ...tenant.toJSON(), owner: owner ? { id: String(owner._id), name: owner.name, email: owner.email, role: owner.role, status: owner.status } : null, counts: { users: usersByTenant.get(id) ?? 0, tasks: task.count, completedTasks: task.completed, projects: projectsByTenant.get(id) ?? 0 } }; }), paginationMeta(page, limit, total));
    },
    tenantDetails: async (req, res) => {
      const bypass = { ownershipGuard: 'bypass:admin-tenant-details' };
      const tenant = await Tenant.findById(req.validated.params.tenantId).setOptions(bypass);
      if (!tenant) throw notFound('Tenant');
      const [owner, users, tasks, projects, completedTasks] = await Promise.all([
        User.findOne({ _id: tenant.owner, tenantId: tenant._id }).select('name email status role createdAt lastLoginAt').setOptions({ ownershipGuard: 'bypass:admin-tenant-owner' }),
        User.countDocuments({ tenantId: tenant._id }).setOptions({ ownershipGuard: 'bypass:admin-tenant-user-count' }),
        Task.countDocuments({ tenantId: tenant._id }).setOptions(bypass), Project.countDocuments({ tenantId: tenant._id }).setOptions(bypass), Task.countDocuments({ tenantId: tenant._id, status: 'completed' }).setOptions(bypass),
      ]);
      sendSuccess(res, { ...tenant.toJSON(), owner: owner ? { id: String(owner._id), name: owner.name, email: owner.email, role: owner.role, status: owner.status, createdAt: owner.createdAt, lastLoginAt: owner.lastLoginAt } : null, counts: { users, tasks, completedTasks, pendingTasks: tasks - completedTasks, projects } });
    },
    tenantStatus: async (req, res) => {
      const { tenantId } = req.validated.params, { status } = req.validated.body;
      const tenant = await Tenant.findById(tenantId).setOptions({ ownershipGuard: 'bypass:admin-tenant-status' });
      if (!tenant) throw notFound('Tenant');
      const owner = await User.findById(tenant.owner).setOptions({ ownershipGuard: 'bypass:admin-tenant-status-owner' });
      if (owner?.role === 'super_admin' && status === 'suspended') throw new ApiError(400, 'PROTECTED_SUPER_ADMIN_WORKSPACE', 'The Super Admin workspace cannot be suspended.');
      if (tenant.status !== status) {
        tenant.status = status;
        await tenant.save();
        await AuditLog.create({ actor: req.user.id, tenantId: tenant._id, action: status === 'suspended' ? 'admin.tenant_suspended' : 'admin.tenant_activated', metadata: { tenantId: String(tenant._id), ownerId: String(tenant.owner) }, ip: req.ip ?? '', userAgent: req.get('user-agent') ?? '' });
      }
      sendSuccess(res, { id: String(tenant._id), status: tenant.status });
    },
    audit: async (req, res) => { const { page, limit, q, action, from, to } = req.validated.query, filter = { ...(action ? { action } : {}), ...(q ? { $or: [{ action: new RegExp(escapeRegex(q), 'i') }] } : {}), ...(from || to ? { createdAt: { ...(from ? { $gte: new Date(from) } : {}), ...(to ? { $lte: new Date(to) } : {}) } } : {}) }; const [items, total] = await Promise.all([AuditLog.find(filter).sort({ createdAt: -1 }).skip((page-1)*limit).limit(limit).populate('actor', 'name email').populate('targetUser', 'name email'), AuditLog.countDocuments(filter)]); sendPaginated(res, items.map((x) => ({ ...x.toJSON(), id: String(x._id), actor: x.actor?.name ?? 'System', targetUser: x.targetUser?.name ?? null, ipMasked: maskIp(x.ip) })), paginationMeta(page, limit, total)); },
    settingsGet: async (_req, res) => sendSuccess(res, await PlatformSetting.findOneAndUpdate({ _id: 'platform' }, { $setOnInsert: { _id: 'platform' } }, { returnDocument: 'after', upsert: true, setDefaultsOnInsert: true })),
    settingsUpdate: async (req, res) => { const current = await PlatformSetting.findOneAndUpdate({ _id: 'platform' }, { $setOnInsert: { _id: 'platform' } }, { returnDocument: 'after', upsert: true, setDefaultsOnInsert: true }); const patch = req.validated.body; const changedKeys = Object.keys(patch).filter((k) => JSON.stringify(current[k]?.toObject?.() ?? current[k]) !== JSON.stringify(patch[k])); for (const [key, value] of Object.entries(patch)) current[key] = value && typeof value === 'object' ? { ...current[key]?.toObject?.(), ...value } : value; await current.save(); if (changedKeys.length) await logAdmin(req, 'admin.settings_updated', null, { changedKeys }); sendSuccess(res, current); },
  },
};
