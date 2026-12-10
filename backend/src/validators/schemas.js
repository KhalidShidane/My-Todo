import { z } from 'zod';
import {
  ACCENT_COLORS, DATE_FORMATS, LEAD_HOURS, PRIORITIES, PROJECT_STATUSES, TASK_STATUSES, THEMES, TIME_FORMATS, LIMITS,
} from '../config/constants.js';
import {
  booleanString, csvEnum, email, hexColor, idParam, isoDateTime, localDate, nonEmpty, nullableObjectId, objectId,
  objectIdOrNone, pagination, password, searchQuery, sortParam, timezone,
} from './common.js';
import { diffDaysBetweenKeys } from '../utils/dates.js';

// Route schemas: { params?, query?, body? }. Every object is strict (unknown keys → 400).

const empty = z.object({}).strict();
const name = z.string().trim().min(2, 'Use at least 2 characters.').max(60, 'Use at most 60 characters.');
const resetToken = z.string().regex(/^[A-Za-z0-9_-]{43}$/, 'Invalid reset token.');
const avatarDataUrl = z.string().max(7_000_000).superRefine((value, ctx) => {
  const match = /^data:image\/(jpeg|png|webp);base64,([A-Za-z0-9+/]+={0,2})$/.exec(value);
  if (!match) {
    ctx.addIssue({ code: 'custom', message: 'Use a JPEG, PNG or WebP image.' });
    return;
  }
  const [, mime, encoded] = match;
  const bytes = Buffer.from(encoded, 'base64');
  if (!bytes.length || bytes.length > 5 * 1024 * 1024) {
    ctx.addIssue({ code: 'custom', message: 'The image must be 5 MB or smaller.' });
    return;
  }
  const validSignature = mime === 'jpeg'
    ? bytes.length >= 4 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff && bytes.at(-2) === 0xff && bytes.at(-1) === 0xd9
    : mime === 'png'
      ? bytes.length >= 24 && bytes.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) && bytes.toString('ascii', 12, 16) === 'IHDR'
      : bytes.length >= 12 && bytes.toString('ascii', 0, 4) === 'RIFF' && bytes.toString('ascii', 8, 12) === 'WEBP';
  if (!validSignature) ctx.addIssue({ code: 'custom', message: 'The file content does not match its image type.' });
});

// ---------------------------------------------------------------- Auth
export const auth = {
  register: {
    body: z
      .object({ name, email, password, confirmPassword: z.string().optional(), timezone: timezone.optional() })
      .strict()
      .refine((b) => b.confirmPassword === undefined || b.confirmPassword === b.password, { path: ['confirmPassword'], message: 'Passwords do not match.' }),
  },
  login: { body: z.object({ email, password: z.string().min(1, 'Password is required.').max(72), rememberMe: z.boolean().optional() }).strict() },
  forgot: { body: z.object({ email }).strict() },
  verifyReset: { body: z.object({ token: resetToken }).strict() },
  reset: {
    body: z
      .object({ token: resetToken, password, confirmPassword: z.string().optional() })
      .strict()
      .refine((b) => b.confirmPassword === undefined || b.confirmPassword === b.password, { path: ['confirmPassword'], message: 'Passwords do not match.' }),
  },
};

// ---------------------------------------------------------------- Users
const settingsPatch = z
  .object({
    theme: z.enum(THEMES),
    accentColor: z.enum(ACCENT_COLORS),
    weekStartsOn: z.union([z.literal(0), z.literal(1)]),
    timeFormat: z.enum(TIME_FORMATS),
    dateFormat: z.enum(DATE_FORMATS),
    defaultPriority: z.enum(PRIORITIES),
    defaultTaskView: z.enum(['all','open','today','overdue','upcoming','completed']),
    notifications: z
      .object({
        enabled: z.boolean(),
        dueSoon: z.boolean(),
        overdue: z.boolean(),
        reminders: z.boolean(),
        projectDeadlines: z.boolean(),
        dueSoonLeadHours: z.union(LEAD_HOURS.map((h) => z.literal(h))),
      })
      .partial()
      .strict(),
  })
  .partial()
  .strict();

export const users = {
  updateMe: {
    body: nonEmpty(
      z.object({
        name,
        jobTitle: z.string().trim().max(100),
        bio: z.string().trim().max(280),
        timezone,
        avatarUrl: z.union([avatarDataUrl, z.null()]),
      }).partial().strict(),
    ),
  },
  deleteMe: { body: z.object({ password: z.string().min(1).max(72), confirmation: z.literal('DELETE') }).strict() },
  changePassword: {
    body: z
      .object({ currentPassword: z.string().min(1, 'Enter your current password.').max(72), newPassword: password, confirmPassword: z.string().optional() })
      .strict()
      .refine((b) => b.newPassword !== b.currentPassword, { path: ['newPassword'], message: 'Choose a password different from the current one.' })
      .refine((b) => b.confirmPassword === undefined || b.confirmPassword === b.newPassword, { path: ['confirmPassword'], message: 'Passwords do not match.' }),
  },
  updateSettings: { body: nonEmpty(settingsPatch) },
  sessionParam: { params: idParam('sessionId') },
};

// ---------------------------------------------------------------- Tasks
const tag = z.string().trim().toLowerCase().min(1).max(30).regex(/^[a-z0-9][a-z0-9 _-]*$/, 'Tags may contain letters, numbers, spaces, - and _.');
const subtaskInput = z.object({ title: z.string().trim().min(1).max(200), isCompleted: z.boolean().optional() }).strict();

const taskFields = {
  title: z.string().trim().min(1, 'Title is required.').max(200, 'Title must be 200 characters or fewer.'),
  description: z.string().max(5000, 'Description must be 5,000 characters or fewer.'),
  status: z.enum(TASK_STATUSES),
  priority: z.enum(PRIORITIES),
  startDate: isoDateTime.nullable(),
  dueDate: isoDateTime.nullable(),
  allDay: z.boolean(),
  reminderAt: isoDateTime.nullable(),
  notes: z.string().max(10000),
  recurrence: z.object({ frequency: z.enum(['daily','weekly','monthly','yearly','custom']), interval: z.number().int().min(1).max(365).default(1), weekdays: z.array(z.number().int().min(0).max(6)).max(7).optional(), dayOfMonth: z.number().int().min(1).max(31).optional(), until: isoDateTime.nullable().optional() }).strict().nullable(),
  dependencyIds: z.array(objectId).max(50),
  checklist: z.array(z.object({ title: z.string().trim().min(1).max(200), isCompleted: z.boolean().optional() }).strict()).max(100),
  projectId: nullableObjectId,
  tags: z.array(tag).max(LIMITS.tagsPerTask, `Use at most ${LIMITS.tagsPerTask} tags.`).transform((t) => [...new Set(t)]),
};

const startBeforeDue = (b) => !b.startDate || !b.dueDate || Date.parse(b.startDate) <= Date.parse(b.dueDate);

export const TASK_VIEWS = ['all', 'today', 'overdue', 'upcoming', 'completed'];
export const TASK_SORT_FIELDS = ['createdAt', 'updatedAt', 'dueDate', 'startDate', 'priority', 'title', 'completedAt'];

const taskListQuery = z
  .object({
    ...pagination,
    q: searchQuery.optional(),
    view: z.enum(TASK_VIEWS).default('all'),
    status: csvEnum(TASK_STATUSES).optional(),
    priority: csvEnum(PRIORITIES).optional(),
    projectId: objectIdOrNone.optional(),
    tags: z.string().transform((v) => v.split(',').map((t) => t.trim().toLowerCase()).filter(Boolean)).refine((t) => t.length <= 10, 'At most 10 tags.').optional(),
    due: z.enum(['overdue', 'today', 'week', 'next7', 'none']).optional(),
    dueFrom: localDate.optional(),
    dueTo: localDate.optional(),
    hasDueDate: booleanString.optional(),
    completedFrom: localDate.optional(),
    completedTo: localDate.optional(),
    upcomingDays: z.coerce.number().int().min(1).max(30).default(7),
    sort: sortParam(TASK_SORT_FIELDS).optional(),
  })
  .strict()
  .refine((q) => !q.dueFrom || !q.dueTo || q.dueFrom <= q.dueTo, { path: ['dueTo'], message: 'dueTo must be on or after dueFrom.' })
  .refine((q) => !q.completedFrom || !q.completedTo || q.completedFrom <= q.completedTo, { path: ['completedTo'], message: 'completedTo must be on or after completedFrom.' });

export const tasks = {
  list: { query: taskListQuery },
  create: {
    body: z
      .object({
        ...taskFields,
        subtasks: z.array(subtaskInput).max(LIMITS.subtasksPerTask, `Use at most ${LIMITS.subtasksPerTask} subtasks.`),
      })
      .partial()
      .required({ title: true })
      .strict()
      .refine(startBeforeDue, { path: ['startDate'], message: 'Start date must be on or before the due date.' })
      .refine((b) => !b.reminderAt || !b.dueDate || Date.parse(b.reminderAt) <= Date.parse(b.dueDate), { path: ['reminderAt'], message: 'The reminder must be on or before the due date.' }),
  },
  update: {
    params: idParam('taskId'),
    body: nonEmpty(
      z
        .object({
          ...taskFields,
          // Full replacement of the subtask list from the edit dialog (existing ids keep their identity).
          subtasks: z
            .array(z.object({ id: objectId.optional(), title: z.string().trim().min(1).max(200), isCompleted: z.boolean().optional() }).strict())
            .max(LIMITS.subtasksPerTask),
        })
        .partial()
        .strict(),
    ).refine(startBeforeDue, { path: ['startDate'], message: 'Start date must be on or before the due date.' }),
  },
  status: { params: idParam('taskId'), body: z.object({ status: z.enum(TASK_STATUSES) }).strict() },
  byId: { params: idParam('taskId'), body: empty.optional() },
  tags: { query: z.object({ q: z.string().trim().min(1).max(30).optional() }).strict() },
  addSubtask: { params: idParam('taskId'), body: z.object({ title: z.string().trim().min(1).max(200) }).strict() },
  subtask: {
    params: z.object({ taskId: objectId, subtaskId: objectId }).strict(),
    body: nonEmpty(z.object({ title: z.string().trim().min(1).max(200), isCompleted: z.boolean() }).partial().strict()),
  },
  subtaskDelete: { params: z.object({ taskId: objectId, subtaskId: objectId }).strict() },
  reorder: { params: idParam('taskId'), body: z.object({ subtaskIds: z.array(objectId).max(LIMITS.subtasksPerTask) }).strict() },
};

// ---------------------------------------------------------------- Goals
const goalFields = {
  title: z.string().trim().min(1, 'Goal is required.').max(120),
  description: z.string().trim().max(500),
  period: z.enum(['weekly', 'monthly', 'yearly', 'long-term']),
  targetDate: z.union([localDate, z.literal('')]),
  status: z.enum(['active', 'completed']),
};

export const goals = {
  list: { query: empty },
  create: { body: z.object(goalFields).partial({ description: true, targetDate: true, status: true }).strict() },
  byId: { params: idParam('goalId') },
  update: { params: idParam('goalId'), body: nonEmpty(z.object(goalFields).partial().strict()) },
};

// ---------------------------------------------------------------- Budget
export const budget = {
  get: { query: empty },
  update: {
    body: z.object({
      income: z.number().finite().min(0).max(999_999_999_999),
      currency: z.enum(['USD', 'SOS', 'KES']),
      allocations: z.array(z.object({
        name: z.string().trim().min(1).max(100),
        amount: z.number().finite().min(0).max(999_999_999_999),
      }).strict()).max(100),
    }).strict(),
  },
};

// ---------------------------------------------------------------- Projects
const projectFields = {
  name: z.string().trim().min(1, 'Name is required.').max(100, 'Name must be 100 characters or fewer.'),
  description: z.string().trim().max(2000),
  color: hexColor,
  status: z.enum(PROJECT_STATUSES),
  startDate: z.union([localDate, isoDateTime]).nullable(),
  deadline: z.union([localDate, isoDateTime]).nullable(),
};
const deadlineAfterStart = (b) => !b.startDate || !b.deadline || b.startDate <= b.deadline;

export const projects = {
  list: {
    query: z
      .object({ ...pagination, q: searchQuery.optional(), status: csvEnum(PROJECT_STATUSES).optional(), sort: sortParam(['createdAt', 'updatedAt', 'name', 'deadline']).optional() })
      .strict(),
  },
  create: {
    body: z
      .object(projectFields)
      .partial()
      .required({ name: true })
      .strict()
      .refine(deadlineAfterStart, { path: ['deadline'], message: 'The deadline must be on or after the start date.' }),
  },
  byId: { params: idParam('projectId') },
  update: {
    params: idParam('projectId'),
    body: nonEmpty(z.object(projectFields).partial().strict()).refine(deadlineAfterStart, { path: ['deadline'], message: 'The deadline must be on or after the start date.' }),
  },
  remove: { params: idParam('projectId'), query: z.object({ taskStrategy: z.enum(['unassign', 'delete']).default('unassign') }).strict() },
  tasks: { params: idParam('projectId'), query: taskListQuery },
};

// ---------------------------------------------------------------- Calendar & analytics
export const calendar = {
  range: {
    query: z
      .object({
        from: localDate,
        to: localDate,
        include: csvEnum(['tasks', 'projects']).default('tasks,projects'),
        dateField: z.enum(['dueDate', 'startDate', 'both']).default('both'),
        showCompleted: booleanString.default('true'),
        projectId: objectId.optional(),
        priority: csvEnum(PRIORITIES).optional(),
      })
      .strict()
      .refine((q) => q.from <= q.to, { path: ['to'], message: '"to" must be on or after "from".' }),
  },
  upcoming: { query: z.object({ days: z.coerce.number().int().min(1).max(30).default(7), limit: z.coerce.number().int().min(1).max(100).default(50) }).strict() },
};

export const analytics = {
  overview: { query: empty },
  productivity: {
    query: z
      .object({ granularity: z.enum(['day', 'week', 'month']).default('day'), from: localDate.optional(), to: localDate.optional() })
      .strict()
      .refine((q) => !q.from || !q.to || q.from <= q.to, { path: ['to'], message: '"to" must be on or after "from".' })
      .refine((q) => !q.from || !q.to || (q.granularity === 'day' ? diffDaysBetweenKeys(q.to, q.from) <= 90 : q.granularity === 'week' ? diffDaysBetweenKeys(q.to, q.from) <= 364 : ((Number(q.to.slice(0,4))-Number(q.from.slice(0,4)))*12 + Number(q.to.slice(5,7))-Number(q.from.slice(5,7))) <= 24), { path: ['to'], message: 'The requested productivity range is too large.' }),
  },
  distribution: { query: z.object({ scope: z.enum(['all', 'open']).default('all') }).strict() },
  completion: {
    query: z
      .object({ from: localDate.optional(), to: localDate.optional() })
      .strict()
      .refine((q) => !q.from || !q.to || q.from <= q.to, { path: ['to'], message: '"to" must be on or after "from".' }),
  },
};

export const schemas = { auth, users, tasks, goals, budget, projects, calendar, analytics };
