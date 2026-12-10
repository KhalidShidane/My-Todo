import bcrypt from 'bcrypt';
import { randomBytes } from 'node:crypto';
import mongoose from 'mongoose';
import { User, Tenant, Task, Project, Goal, Budget, Session, AuditLog, TaskActivity, SavedView, Notification, PlatformSetting, StudyPlan, StudyTopic, StudySession, AiUsage } from '../services/models.repository.js';
import { syncSessionsFromTasks, unlinkDeletedTasks } from '../services/studyPlanner/studyTasks.service.js';
import { getConfig } from '../config/env.js';
import { clearAuthCookies, setAuthCookies } from '../config/cookies.js';
import { COOKIE_NAMES, LOCKOUT } from '../config/constants.js';
import { signAccessToken, hashToken, createOpaqueToken } from '../services/token.service.js';
import { ApiError, notFound } from '../utils/ApiError.js';
import { sendSuccess, sendCreated, sendPaginated, paginationMeta } from '../utils/http.js';
import { escapeRegex } from '../utils/http.js';
import { todayRange, startOfLocalDate, endOfLocalDate, toDateKey, addDaysToKey, startOfWeekKey, diffDaysBetweenKeys } from '../utils/dates.js';
import { logger } from '../utils/logger.js';
import { withTransaction } from '../utils/transaction.js';
import { maskIp } from '../utils/http.js';
import { mapTask } from '../services/taskMapper.js';

/* The Phase 03 API keeps the small CRUD use cases together while the feature surface is stabilising.
 * Model queries are always owner scoped here; the model ownership guard fails closed if one is missed. */

const publicUser = (u) => {
  const data = u.toJSON();
  delete data.passwordHash;
  data.avatarUrl = data.avatar?.url ?? null;
  delete data.avatar;
  return data;
};
const userById = (id) => new mongoose.Types.ObjectId(id);
const tenantIdOf = (req) => userById(req.tenant.id);
const issueSession = async (req, res, user, rememberMe = false) => {
  const refreshToken = createOpaqueToken();
  const days = rememberMe ? getConfig().REFRESH_TOKEN_REMEMBER_TTL_DAYS : getConfig().REFRESH_TOKEN_TTL_DAYS;
  const session = await Session.create({ user: user._id, tokenHash: hashToken(refreshToken), rememberMe, expiresAt: new Date(Date.now() + days * 86_400_000), userAgent: req.get('user-agent') ?? '', ip: req.ip ?? '' });
  setAuthCookies(res, { accessToken: signAccessToken(user, session._id), refreshToken, rememberMe });
};
const workspaceSlug = (name, userId) => `${name.toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 45) || 'workspace'}-${String(userId).slice(-8).toLowerCase()}`;

export const auth = {
  register: async (req, res) => {
    const platform = await PlatformSetting.findById('platform');
    if (platform?.registrationEnabled === false) throw new ApiError(403, 'REGISTRATION_CLOSED', 'New account registration is temporarily unavailable.');
    const { name, email, password, timezone } = req.validated.body;
    const userId = new mongoose.Types.ObjectId();
    const tenantId = new mongoose.Types.ObjectId();
    const tenantName = `${name.trim().slice(0, 90)}'s Workspace`;
    let user;
    try {
      await withTransaction(async (session) => {
        const options = session ? { session } : {};
        await Tenant.create([{ _id: tenantId, owner: userId, name: tenantName, slug: workspaceSlug(name, userId) }], options);
        [user] = await User.create([{ _id: userId, tenantId, name, email, passwordHash: await bcrypt.hash(password, getConfig().BCRYPT_COST), timezone }], options);
      });
    } catch (error) {
      await Tenant.deleteOne({ _id: tenantId, owner: userId }).setOptions({ ownershipGuard: 'bypass:registration-rollback' }).catch(() => {});
      throw error;
    }
    await issueSession(req, res, user, true);
    await AuditLog.create({ actor: user._id, tenantId, action: 'auth.register', ip: req.ip ?? '', userAgent: req.get('user-agent') ?? '' });
    await AuditLog.create({ actor: user._id, tenantId, action: 'tenant.created', metadata: { tenantId: String(tenantId) }, ip: req.ip ?? '', userAgent: req.get('user-agent') ?? '' });
    return sendCreated(res, publicUser(user));
  },
  login: async (req, res) => {
    const { email, password, rememberMe } = req.validated.body;
    const user = await User.findOne({ email }).select('+passwordHash');
    const valid = user && !(user.lockUntil && user.lockUntil > new Date()) && await bcrypt.compare(password, user.passwordHash);
    if (!valid || user.status !== 'active') {
      if (user && user.status === 'active') {
        user.failedLoginAttempts += 1;
        if (user.failedLoginAttempts >= LOCKOUT.maxFailures) { user.lockUntil = new Date(Date.now() + LOCKOUT.lockMinutes * 60_000); user.failedLoginAttempts = 0; }
        await user.save();
      }
      throw new ApiError(401, 'INVALID_CREDENTIALS', 'Email or password is incorrect.');
    }
    user.failedLoginAttempts = 0; user.lockUntil = null; user.lastLoginAt = new Date(); await user.save();
    await issueSession(req, res, user, Boolean(rememberMe));
    await AuditLog.create({ actor: user._id, tenantId: user.tenantId, action: 'auth.login', ip: req.ip ?? '', userAgent: req.get('user-agent') ?? '' });
    return sendSuccess(res, publicUser(user));
  },
  logout: async (req, res) => {
    const token = req.cookies?.[COOKIE_NAMES.refresh];
    if (token) await Session.updateOne({ tokenHash: hashToken(token), revokedAt: null }, { $set: { revokedAt: new Date(), revokedReason: 'logout' } }).setOptions({ ownershipGuard: 'bypass:hashed-refresh-token-lookup' });
    clearAuthCookies(res); return sendSuccess(res, { ok: true });
  },
  logoutAll: async (req,res) => {
    const user=await User.findById(req.user.id); user.tokenVersion+=1; await user.save();
    await Session.updateMany({user:user._id,revokedAt:null},{$set:{revokedAt:new Date(),revokedReason:'logout_all'}}); clearAuthCookies(res); return sendSuccess(res,{ok:true});
  },
  refresh: async (req, res) => {
    const raw = req.cookies?.[COOKIE_NAMES.refresh];
    const hash = raw ? hashToken(raw) : '';
    const session = await Session.findOne({ tokenHash: hash, revokedAt: null, expiresAt: { $gt: new Date() } }).setOptions({ ownershipGuard: 'bypass:hashed-refresh-token-lookup' });
    if (!session) { clearAuthCookies(res); throw new ApiError(401, 'UNAUTHENTICATED', 'Please sign in again.'); }
    const user = await User.findById(session.user);
    if (!user || user.status !== 'active') { clearAuthCookies(res); throw new ApiError(401, 'UNAUTHENTICATED', 'Please sign in again.'); }
    const next = createOpaqueToken(), days = session.rememberMe ? getConfig().REFRESH_TOKEN_REMEMBER_TTL_DAYS : getConfig().REFRESH_TOKEN_TTL_DAYS;
    session.previousTokenHash = session.tokenHash; session.tokenHash = hashToken(next); session.rotatedAt = new Date(); session.lastUsedAt = new Date(); session.expiresAt = new Date(Date.now() + days * 86_400_000); await session.save();
    setAuthCookies(res, { accessToken: signAccessToken(user, session._id), refreshToken: next, rememberMe: session.rememberMe }); return sendSuccess(res, { refreshed: true });
  },
  me: async (req, res) => sendSuccess(res, publicUser(await User.findById(req.user.id))),
  sessions: async (req,res) => { const items=await Session.find({user:req.user.id,revokedAt:null,expiresAt:{$gt:new Date()}}).sort({lastUsedAt:-1}); sendSuccess(res,items.map(s=>({id:String(s._id),userAgent:s.userAgent,ipMasked:maskIp(s.ip),lastUsedAt:s.lastUsedAt,isCurrent:String(s._id)===req.user.sessionId}))); },
  revokeSession: async (req,res) => { const s=await Session.findOneAndUpdate({ _id:req.validated.params.sessionId,user:req.user.id,revokedAt:null },{$set:{revokedAt:new Date(),revokedReason:'user_revoked'}},{new:true}); if(!s) throw notFound('Session'); if(String(s._id)===req.user.sessionId) clearAuthCookies(res); return sendSuccess(res,{ok:true,current:String(s._id)===req.user.sessionId}); },
  exportData: async (req,res) => { const owner=req.user.id,scope={tenantId:tenantIdOf(req)},[user,tasks,projects,goals,budget,notifications,savedViews,taskActivity,studyPlans,studyTopics,studySessions]=await Promise.all([User.findById(owner),Task.find(scope),Project.find(scope),Goal.find(scope),Budget.findOne(scope),Notification.find(scope),SavedView.find(scope),TaskActivity.find(scope),StudyPlan.find(scope),StudyTopic.find(scope),StudySession.find(scope)]); return sendSuccess(res,{format:'my-todo-export',formatVersion:1,exportedAt:new Date().toISOString(),user,tasks:tasks.map(mapTask),projects,goals,budget,notifications,savedViews,taskActivity,studyPlans,studyTopics,studySessions}); },
  deleteMe: async (req,res) => { const user=await User.findById(req.user.id).select('+passwordHash'); if(user.role==='super_admin') throw new ApiError(403,'PROTECTED_SUPER_ADMIN','The Super Admin account cannot be deleted through self-service.'); if(!(await bcrypt.compare(req.validated.body.password,user.passwordHash))) throw new ApiError(400,'INVALID_PASSWORD','Current password is incorrect.'); const owner=user._id,tenantId=user.tenantId; if(await User.countDocuments({tenantId})>1) throw new ApiError(409,'WORKSPACE_HAS_MEMBERS','Transfer workspace ownership before deleting this account.'); await withTransaction(async(session)=>{const options=session?{session}:{};await Task.deleteMany({tenantId},options);await Project.deleteMany({tenantId},options);await Goal.deleteMany({tenantId},options);await Budget.deleteOne({tenantId},options);await Session.deleteMany({user:owner},options);await SavedView.deleteMany({tenantId},options);await Notification.deleteMany({tenantId},options);await TaskActivity.deleteMany({tenantId},options);await StudySession.deleteMany({tenantId},options);await StudyTopic.deleteMany({tenantId},options);await StudyPlan.deleteMany({tenantId},options);await AiUsage.deleteMany({tenantId},options);await Tenant.deleteOne({_id:tenantId,owner},options);await AuditLog.create([{actor:null,targetUser:owner,tenantId,action:'user.account_deleted',ip:req.ip??'',userAgent:req.get('user-agent')??''}],options);await User.deleteOne({_id:owner},options);}); clearAuthCookies(res); return res.status(204).end(); },
  updateMe: async (req, res) => {
    const body = req.validated.body ?? {};
    const allowed = ['name', 'jobTitle', 'bio', 'timezone', 'avatarUrl'];
    if (Object.keys(body).some((k) => !allowed.includes(k))) throw new ApiError(400, 'VALIDATION_ERROR', 'Only profile fields may be changed.');
    const fields = { ...body };
    if ('avatarUrl' in fields) {
      fields.avatar = fields.avatarUrl ? { url: fields.avatarUrl, storageKey: null } : null;
      delete fields.avatarUrl;
    }
    const user = await User.findByIdAndUpdate(req.user.id, { $set: fields }, { returnDocument: 'after', runValidators: true }); return sendSuccess(res, publicUser(user));
  },
  updateSettings: async (req, res) => {
    const fields = req.validated.body ?? {};
    const user = await User.findById(req.user.id);
    for (const [k, v] of Object.entries(fields)) {
      if (k === 'notifications') Object.assign(user.settings.notifications, v);
      else if (['theme','accentColor','weekStartsOn','timeFormat','dateFormat','defaultPriority','defaultTaskView'].includes(k)) user.settings[k] = v;
      else throw new ApiError(400, 'VALIDATION_ERROR', `Unknown setting: ${k}`);
    }
    await user.save(); return sendSuccess(res, user.settings);
  },
  changePassword: async (req, res) => {
    const { currentPassword, newPassword } = req.validated.body;
    const user = await User.findById(req.user.id).select('+passwordHash');
    if (!currentPassword || !newPassword || !(await bcrypt.compare(currentPassword, user.passwordHash))) throw new ApiError(400, 'INVALID_PASSWORD', 'Current password is incorrect.');
    user.passwordHash = await bcrypt.hash(newPassword, getConfig().BCRYPT_COST); user.tokenVersion += 1; user.passwordChangedAt = new Date(); await user.save();
    await Session.updateMany({ user: user._id, revokedAt: null }, { $set: { revokedAt: new Date(), revokedReason: 'password_change' } }); clearAuthCookies(res);
    return sendSuccess(res, { ok: true });
  },
 
forgot: async (req, res) => {
  const user = await User.findOne({
    email: req.validated.body.email,
  }).select('+passwordResetTokenHash');

  if (user) {
    const token = randomBytes(32).toString('base64url');

    user.passwordResetTokenHash = hashToken(token);
    user.passwordResetExpiresAt = new Date(
      Date.now() + getConfig().PASSWORD_RESET_TTL_MINUTES * 60_000
    );

    await user.save();

    const url = `${getConfig().CLIENT_URL}/reset-password?token=${token}`;

    if (getConfig().EMAIL_TRANSPORT === 'log') {
      logger.info(
        { email: user.email, resetUrl: url },
        'Password reset email (development transport)'
      );
    } else {
      const response = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${process.env.RESEND_API_KEY}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          from: 'Taskly <onboarding@resend.dev>',
          to: [user.email],
          subject: 'Reset your Taskly password',
          text: `Reset your password using this link: ${url}`,
        }),
      });

      if (!response.ok) {
        const errorData = await response.json().catch(() => ({}));

        logger.error(
          {
            status: response.status,
            error: errorData.message,
          },
          'Resend password reset email failed'
        );

        throw new ApiError(
          502,
          'EMAIL_SEND_FAILED',
          'Password reset email could not be sent.'
        );
      }
    }
  }

  return sendSuccess(res, { accepted: true });
},

  reset: async (req, res) => {
    const { token, password } = req.validated.body;
    const user = await User.findOne({ passwordResetTokenHash: hashToken(token), passwordResetExpiresAt: { $gt: new Date() } }).select('+passwordHash +passwordResetTokenHash +passwordResetExpiresAt');
    if (!user) throw new ApiError(400, 'INVALID_RESET_TOKEN', 'This password reset link is invalid or expired.');
    user.passwordHash = await bcrypt.hash(password, getConfig().BCRYPT_COST); user.passwordResetTokenHash = null; user.passwordResetExpiresAt = null; user.tokenVersion += 1; user.passwordChangedAt = new Date(); await user.save();
    await Session.updateMany({ user: user._id, revokedAt: null }, { $set: { revokedAt: new Date(), revokedReason: 'password_reset' } }); return sendSuccess(res, { ok: true });
  },
};

function taskFilter(_owner, tenantId, query) {
  const filter = { tenantId };
  if (query.status) filter.status = { $in: query.status };
  if (query.priority) filter.priority = { $in: query.priority };
  if (query.projectId) filter.project = query.projectId === 'none' ? null : query.projectId;
  if (query.q) { const re = new RegExp(escapeRegex(query.q), 'i'); filter.$or = [{ title: re }, { description: re }, { tags: re }]; }
  const { start, end } = todayRange(query.timezone ?? 'UTC');
  if (query.view === 'today' || query.due === 'today') filter.dueDate = { $gte: start, $lte: end };
  if (query.view === 'overdue' || query.due === 'overdue') filter.dueDate = { $lt: start };
  if (query.view === 'completed') filter.status = 'completed';
  if (query.view === 'upcoming' || query.due === 'week' || query.due === 'next7') filter.dueDate = { $gt: end, $lte: endOfLocalDate(addDaysToKey(todayRange(query.timezone ?? 'UTC').key, query.upcomingDays ?? 7), query.timezone ?? 'UTC') };
  if (query.due === 'none' || query.hasDueDate === false) filter.dueDate = null;
  if (query.dueFrom || query.dueTo) filter.dueDate = { ...(query.dueFrom ? { $gte: startOfLocalDate(query.dueFrom, query.timezone ?? 'UTC') } : {}), ...(query.dueTo ? { $lte: endOfLocalDate(query.dueTo, query.timezone ?? 'UTC') } : {}) };
  return filter;
}
export const tasks = {
  list: async (req, res) => {
    const q = { ...req.validated.query, timezone: req.user.timezone }, tenantId = tenantIdOf(req), filter = taskFilter(userById(req.user.id), tenantId, q), sort = q.sort?.reduce((a, x) => { const field = x.replace(/^-/, ''); a[field === 'priority' ? 'priorityRank' : field] = x.startsWith('-') ? -1 : 1; return a; }, {}) ?? { createdAt: -1 };
    if (q.q) {
      const re = new RegExp(escapeRegex(q.q), 'i');
      const projectIds = await Project.find({ tenantId, name: re }).distinct('_id');
      if (projectIds.length) filter.$or.push({ project: { $in: projectIds } });
    }
    const [rows, totalItems] = await Promise.all([Task.find(filter).sort(sort).skip((q.page - 1) * q.limit).limit(q.limit), Task.countDocuments(filter)]);
    sendPaginated(res, rows.map(mapTask), paginationMeta(q.page, q.limit, totalItems));
  },
  create: async (req, res) => {
    const b = req.validated.body, owner = userById(req.user.id), tenantId = tenantIdOf(req), platform = await PlatformSetting.findById('platform').select('limits');
    if (await Task.countDocuments({ tenantId }) >= (platform?.limits?.maxTasksPerUser ?? 10000)) throw new ApiError(409, 'TASK_LIMIT_REACHED', 'Your task limit has been reached.');
    if (b.projectId && !(await Project.exists({ _id: b.projectId, tenantId }))) throw notFound('Project');
    const dependencies = b.dependencyIds ?? [];
    if (dependencies.length && await Task.countDocuments({ tenantId, _id: { $in: dependencies } }) !== new Set(dependencies).size) throw notFound('Dependency task');
    const recurrence = b.recurrence ? { ...b.recurrence, nextAt: b.dueDate ? new Date(b.dueDate) : new Date() } : null;
    const subtasks = (b.subtasks ?? []).map((subtask, position) => ({ ...subtask, position }));
    const task = await Task.create({ ...b, recurrence, dependencies, checklist: b.checklist ?? [], subtasks, startDate: b.startDate ? new Date(b.startDate) : null, dueDate: b.dueDate ? new Date(b.dueDate) : null, reminderAt: b.reminderAt ? new Date(b.reminderAt) : null, project: b.projectId, owner, tenantId });
    await TaskActivity.create({ owner, tenantId, task: task._id, action: 'created' }); sendCreated(res, mapTask(task));
  },
  get: async (req, res) => { const t = await Task.findOne({ _id: req.validated.params.taskId, tenantId: tenantIdOf(req) }); if (!t) throw notFound('Task'); sendSuccess(res, mapTask(t)); },
  update: async (req, res) => {
    const b = { ...req.validated.body }, owner = userById(req.user.id), tenantId = tenantIdOf(req);
    const previous = await Task.findOne({ _id: req.validated.params.taskId, tenantId }); if (!previous) throw notFound('Task');
    if (b.subtasks) b.subtasks = b.subtasks.map(({ id, ...subtask }, position) => ({ ...subtask, position, ...(id ? { _id: id } : {}) }));
    if ('projectId' in b) { if (b.projectId && !(await Project.exists({ _id: b.projectId, tenantId }))) throw notFound('Project'); b.project = b.projectId; delete b.projectId; }
    for (const key of ['dueDate','startDate','reminderAt']) if (key in b) b[key] = b[key] ? new Date(b[key]) : null;
    if ('dependencyIds' in b) {
      const ids = [...new Set(b.dependencyIds)];
      if (ids.includes(String(previous._id))) throw new ApiError(400, 'INVALID_DEPENDENCY', 'A task cannot depend on itself.');
      if (ids.length && await Task.countDocuments({ tenantId, _id: { $in: ids } }) !== ids.length) throw notFound('Dependency task');
      const queue = [...ids], visited = new Set();
      while (queue.length) { const id = queue.shift(); if (visited.has(id)) continue; visited.add(id); if (id === String(previous._id)) throw new ApiError(400, 'DEPENDENCY_CYCLE', 'This dependency would create a cycle.'); const node = await Task.findOne({ tenantId, _id: id }).select('dependencies'); if (node) queue.push(...node.dependencies.map(String)); }
      b.dependencies = ids; delete b.dependencyIds;
    }
    if ('recurrence' in b) {
      if (!b.recurrence) b.recurrence = null;
      else {
        const old = previous.recurrence?.toObject?.() ?? previous.recurrence ?? {};
        const sameRule = old.frequency === b.recurrence.frequency && old.interval === b.recurrence.interval && JSON.stringify(old.weekdays ?? []) === JSON.stringify(b.recurrence.weekdays ?? []) && old.dayOfMonth === b.recurrence.dayOfMonth;
        b.recurrence = { ...b.recurrence, nextAt: sameRule ? old.nextAt : (b.dueDate ?? previous.dueDate ?? new Date()) };
      }
    }
    if (b.status) b.completedAt = b.status === 'completed' ? new Date() : null;
    const t = await Task.findOneAndUpdate({ _id: req.validated.params.taskId, tenantId }, { $set: b }, { returnDocument: 'after', runValidators: true }); if (!t) throw notFound('Task');
    const changes = {}; for (const key of ['status','priority','dueDate','title','description','notes','project','checklist','subtasks','dependencies','recurrence']) if (JSON.stringify(previous[key] ?? null) !== JSON.stringify(t[key] ?? null)) changes[key] = { from: previous[key] ?? null, to: t[key] ?? null };
    if (Object.keys(changes).length) { const action = changes.status ? (t.status === 'completed' ? 'completed' : previous.status === 'completed' ? 'reopened' : 'status_changed') : changes.priority ? 'priority_changed' : changes.dueDate ? 'due_date_changed' : 'updated'; await TaskActivity.create({ owner, tenantId, task: t._id, action, changes }); }
    if (previous.status !== 'completed' && t.status === 'completed') await createCompletionNotification(owner, tenantId, t);
    if (previous.status !== t.status) await syncSessionsFromTasks(tenantId, [t]);
    sendSuccess(res, mapTask(t));
  },
  status: async (req, res) => { const owner = userById(req.user.id), tenantId = tenantIdOf(req), before = await Task.findOne({ _id: req.validated.params.taskId, tenantId }); if (!before) throw notFound('Task'); const t = await Task.findOneAndUpdate({ _id: before._id, tenantId }, { $set: { status: req.validated.body.status, completedAt: req.validated.body.status === 'completed' ? new Date() : null } }, { returnDocument: 'after', runValidators: true }); if (before.status !== t.status) { await TaskActivity.create({ owner, tenantId, task: t._id, action: t.status === 'completed' ? 'completed' : before.status === 'completed' ? 'reopened' : 'status_changed', changes: { status: { from: before.status, to: t.status } } }); if (t.status === 'completed') await createCompletionNotification(owner, tenantId, t); await syncSessionsFromTasks(tenantId, [t]); } sendSuccess(res, mapTask(t)); },
  remove: async (req, res) => { const owner = userById(req.user.id), tenantId = tenantIdOf(req), t = await Task.findOneAndDelete({ _id: req.validated.params.taskId, tenantId }); if (!t) throw notFound('Task'); await TaskActivity.create({ owner, tenantId, task: t._id, action: 'deleted', changes: { title: t.title } }); await Task.updateMany({ tenantId, dependencies: t._id }, { $pull: { dependencies: t._id } }); await unlinkDeletedTasks(tenantId, [t._id]); res.status(204).end(); },
};

async function createCompletionNotification(owner, tenantId, task) {
  const user = await User.findById(owner).select('settings.notifications');
  if (!user?.settings?.notifications?.enabled) return;
  try { await Notification.create({ owner, tenantId, type: 'task_completed', title: 'Task completed', message: task.title, resourceType: 'task', resourceId: task._id, dedupeKey: `completed:${task._id}:${task.completedAt?.toISOString()}` }); } catch (error) { if (error.code !== 11000) throw error; }
}

const projectView = async (p, tenantId) => { const tasks = await Task.find({ tenantId, project: p._id }).select('status'); const total = tasks.length; return { ...p.toJSON(), progress: total ? Math.round(tasks.filter((t) => t.status === 'completed').length * 100 / total) : 0, taskBreakdown: { total, completed: tasks.filter((t) => t.status === 'completed').length, open: tasks.filter((t) => t.status !== 'completed').length } }; };
export const projects = {
  list: async (req, res) => { const q = req.validated.query, tenantId = tenantIdOf(req); const f = { tenantId }; if (q.status) f.status = { $in: q.status }; if (q.q) f.name = new RegExp(escapeRegex(q.q), 'i'); const sort=q.sort?.reduce((a,x)=>{a[x.replace(/^-/, '')]=x.startsWith('-')?-1:1;return a;},{})??{createdAt:-1}; const [items, totalItems] = await Promise.all([Project.find(f).sort(sort).skip((q.page-1)*q.limit).limit(q.limit), Project.countDocuments(f)]); const progress=items.length?await Task.aggregate([{$match:{tenantId,project:{$in:items.map(p=>p._id)}}},{$group:{_id:'$project',total:{$sum:1},completed:{$sum:{$cond:[{$eq:['$status','completed']},1,0]}}}}]):[]; const byId=new Map(progress.map(x=>[String(x._id),x])); sendPaginated(res,items.map(p=>{const s=byId.get(String(p._id))??{total:0,completed:0}; return {...p.toJSON(),progress:s.total?Math.round(100*s.completed/s.total):0,taskBreakdown:{total:s.total,completed:s.completed,open:s.total-s.completed}};}),paginationMeta(q.page,q.limit,totalItems)); },
  create: async (req,res) => { const owner = userById(req.user.id), tenantId = tenantIdOf(req), settings = await PlatformSetting.findById('platform').select('limits'); if (await Project.countDocuments({ tenantId }) >= (settings?.limits?.maxProjectsPerUser ?? 200)) throw new ApiError(409, 'PROJECT_LIMIT_REACHED', 'Your project limit has been reached.'); return sendCreated(res, await Project.create({ ...req.validated.body, owner, tenantId })); },
  get: async (req,res) => { const tenantId = tenantIdOf(req), p=await Project.findOne({ _id:req.validated.params.projectId, tenantId }); if(!p) throw notFound('Project'); sendSuccess(res,await projectView(p,tenantId)); },
  update: async (req,res) => { const tenantId = tenantIdOf(req), p=await Project.findOneAndUpdate({ _id:req.validated.params.projectId,tenantId },{ $set:req.validated.body },{new:true,runValidators:true}); if(!p) throw notFound('Project'); sendSuccess(res,await projectView(p,tenantId)); },
  remove: async (req,res) => { const { projectId }=req.validated.params, tenantId=tenantIdOf(req), {taskStrategy}=req.validated.query; const p=await Project.findOne({ _id:projectId,tenantId }); if(!p) throw notFound('Project'); const filter={ tenantId,project:projectId }; let affectedTaskCount=0; await withTransaction(async(session)=>{ const options=session?{session}:{}; affectedTaskCount=await Task.countDocuments(filter).setOptions(options); if(taskStrategy==='delete') await Task.deleteMany(filter,options); else await Task.updateMany(filter,{ $set:{project:null} },options); await Project.deleteOne({ _id:projectId,tenantId },options); }); sendSuccess(res,{ id:projectId,taskStrategy,affectedTaskCount }); },
};

export const goals = {
  list: async (req, res) => sendSuccess(res, await Goal.find({ tenantId: tenantIdOf(req) }).sort({ createdAt: -1 })),
  create: async (req, res) => sendCreated(res, await Goal.create({ ...req.validated.body, owner: userById(req.user.id), tenantId: tenantIdOf(req) })),
  update: async (req, res) => {
    const { status, ...fields } = req.validated.body;
    if (status) fields.status = status;
    if (status) fields.completedAt = status === 'completed' ? new Date() : null;
    const goal = await Goal.findOneAndUpdate(
      { _id: req.validated.params.goalId, tenantId: tenantIdOf(req) },
      { $set: fields },
      { new: true, runValidators: true },
    );
    if (!goal) throw notFound('Goal');
    sendSuccess(res, goal);
  },
  remove: async (req, res) => {
    const goal = await Goal.findOneAndDelete({ _id: req.validated.params.goalId, tenantId: tenantIdOf(req) });
    if (!goal) throw notFound('Goal');
    res.status(204).end();
  },
};

export const budget = {
  get: async (req, res) => {
    const current = await Budget.findOne({ tenantId: tenantIdOf(req) });
    sendSuccess(res, current ?? { income: 0, currency: 'USD', allocations: [] });
  },
  save: async (req, res) => {
    const tenantId = tenantIdOf(req);
    const saved = await Budget.findOneAndUpdate(
      { tenantId },
      { $set: req.validated.body, $setOnInsert: { owner: userById(req.user.id), tenantId } },
      { upsert: true, new: true, runValidators: true, setDefaultsOnInsert: true },
    );
    sendSuccess(res, saved);
  },
};

export const analytics = {
  overview: async (req,res) => { const tenantId=tenantIdOf(req),tz=req.user.timezone||'UTC', {start,end,key}=todayRange(tz),weekStart=startOfLocalDate(startOfWeekKey(key,req.user.settings?.weekStartsOn??1),tz); const [total,todo,inProgress,completed,overdue,dueToday,completedToday,completedThisWeek]=await Promise.all([Task.countDocuments({tenantId}),Task.countDocuments({tenantId,status:'todo'}),Task.countDocuments({tenantId,status:'in_progress'}),Task.countDocuments({tenantId,status:'completed'}),Task.countDocuments({tenantId,status:{$ne:'completed'},dueDate:{$lt:start}}),Task.countDocuments({tenantId,status:{$ne:'completed'},dueDate:{$gte:start,$lte:end}}),Task.countDocuments({tenantId,status:'completed',completedAt:{$gte:start,$lte:end}}),Task.countDocuments({tenantId,status:'completed',completedAt:{$gte:weekStart}})]); sendSuccess(res,{totals:{total,todo,inProgress,completed,open:todo+inProgress,overdue,dueToday},completionRate:total?Math.round(completed*100/total):0,completedToday,completedThisWeek,key}); },
  distribution: async (req, res) => {
    const tenantId = tenantIdOf(req);
    const match = { tenantId, ...(req.validated.query.scope === 'open' ? { status: { $in: ['todo', 'in_progress'] } } : {}) };
    const [byStatus, byPriority, byProject] = await Promise.all([
      Task.aggregate([{ $match: match }, { $group: { _id: '$status', count: { $sum: 1 } } }]),
      Task.aggregate([{ $match: match }, { $group: { _id: '$priority', count: { $sum: 1 } } }]),
      Task.aggregate([{ $match: match }, { $group: { _id: '$project', count: { $sum: 1 } } }, { $lookup: { from: 'projects', let: { projectId: '$_id', tenantId }, pipeline: [{ $match: { $expr: { $and: [{ $eq: ['$_id', '$$projectId'] }, { $eq: ['$tenantId', '$$tenantId'] }] } } }, { $project: { name: 1, color: 1 } }], as: 'project' } }, { $unwind: { path: '$project', preserveNullAndEmptyArrays: true } }]),
    ]);
    sendSuccess(res, {
      byStatus: byStatus.map((item) => ({ key: item._id, count: item.count })),
      byPriority: byPriority.map((item) => ({ key: item._id, count: item.count })),
      byProject: byProject.map((item) => ({ id: item._id ? String(item._id) : null, name: item.project?.name ?? 'No project', color: item.project?.color ?? null, count: item.count })),
    });
  },
  productivity: async (req,res) => {
    const q=req.validated.query,tz=req.user.timezone||'UTC',today=todayRange(tz).key;
    const defaults=q.granularity==='day'?{from:addDaysToKey(today,-13),to:today}:q.granularity==='week'?{from:addDaysToKey(today,-77),to:today}:{from:`${today.slice(0,4)}-01-01`,to:today};
    let from=q.from??defaults.from,to=q.to??defaults.to;
    if(q.granularity==='week'){from=startOfWeekKey(from,req.user.settings?.weekStartsOn??1);to=startOfWeekKey(to,req.user.settings?.weekStartsOn??1);}
    if(q.granularity==='month'){from=`${from.slice(0,7)}-01`;to=`${to.slice(0,7)}-01`;}
    const fromDate=startOfLocalDate(from,tz),toDate=endOfLocalDate(to,tz),tasks=await Task.find({tenantId:tenantIdOf(req),$or:[{createdAt:{$gte:fromDate,$lte:toDate}},{completedAt:{$gte:fromDate,$lte:toDate}}]}).select('createdAt completedAt');
    const buckets=new Map();
    for(let key=from;key<=to;key=q.granularity==='day'?addDaysToKey(key,1):q.granularity==='week'?addDaysToKey(key,7):`${String(Number(key.slice(0,4))+(Number(key.slice(5,7))===12?1:0)).padStart(4,'0')}-${String(Number(key.slice(5,7))===12?1:Number(key.slice(5,7))+1).padStart(2,'0')}-01`) buckets.set(key,{period:key,created:0,completed:0});
    const period=(date)=>{const key=toDateKey(date,tz);return q.granularity==='day'?key:q.granularity==='week'?startOfWeekKey(key,req.user.settings?.weekStartsOn??1):`${key.slice(0,7)}-01`;};
    for(const task of tasks){const c=buckets.get(period(task.createdAt));if(c)c.created++;if(task.completedAt){const d=buckets.get(period(task.completedAt));if(d)d.completed++;}}
    sendSuccess(res,{granularity:q.granularity,from,to,timezone:tz,series:[...buckets.values()],totals:[...buckets.values()].reduce((a,p)=>({created:a.created+p.created,completed:a.completed+p.completed}),{created:0,completed:0})});
  },
};

export const calendar = {
  range: async (req, res) => { const q = req.validated.query, tz = req.user.timezone || 'UTC', tenantId = tenantIdOf(req), from = startOfLocalDate(q.from, tz), to = endOfLocalDate(q.to, tz); if (diffDaysBetweenKeys(q.to, q.from) > 41) throw new ApiError(400, 'VALIDATION_ERROR', 'Calendar ranges may not exceed 42 days.'); const filter = { tenantId, ...(q.showCompleted ? {} : { status: { $ne: 'completed' } }), ...(q.projectId ? { project: q.projectId } : {}), ...(q.priority ? { priority: { $in: q.priority } } : {}) }; const fields = q.dateField === 'both' ? ['dueDate', 'startDate'] : [q.dateField]; if (q.include.includes('tasks')) filter.$or = fields.map((key) => ({ [key]: { $gte: from, $lte: to } })); const rows = q.include.includes('tasks') ? await Task.find(filter).sort({ dueDate: 1 }) : []; const taskItems = rows.map((task) => ({ type: 'task', id: String(task._id), date: toDateKey(task.dueDate || task.startDate, tz), title: task.title, dueDate: task.dueDate, allDay: task.allDay, status: task.status, priority: task.priority, color: null, projectId: task.project ? String(task.project) : null })); const projects = q.include.includes('projects') ? await Project.find({ tenantId, deadline: { $gte: from, $lte: to }, ...(q.projectId ? { _id: q.projectId } : {}) }).select('name color status deadline') : []; const projectItems = projects.map((project) => ({ type: 'project_deadline', id: String(project._id), date: toDateKey(project.deadline, tz), title: project.name, deadline: project.deadline, status: project.status, color: project.color })); sendSuccess(res, { from: q.from, to: q.to, timezone: tz, items: [...taskItems, ...projectItems].sort((a, b) => new Date(a.dueDate ?? a.deadline) - new Date(b.dueDate ?? b.deadline)) }); },
  upcoming: async (req,res) => { const tz=req.user.timezone||'UTC',tenantId=tenantIdOf(req),{start,key}=todayRange(tz),to=endOfLocalDate(addDaysToKey(key,req.validated.query.days),tz); const [overdue,items]=await Promise.all([Task.countDocuments({tenantId,status:{$ne:'completed'},dueDate:{$lt:start}}),Task.find({tenantId,status:{$ne:'completed'},dueDate:{$gte:new Date(),$lte:to}}).sort({dueDate:1}).limit(req.validated.query.limit)]); const grouped={}; for(const t of items){const d=toDateKey(t.dueDate,tz);(grouped[d]??=[]).push({type:'task',id:String(t._id),title:t.title,dueDate:t.dueDate,priority:t.priority});} sendSuccess(res,{timezone:tz,overdueCount:overdue,days:Object.entries(grouped).map(([date,items])=>({date,items})),today:key}); },
};
