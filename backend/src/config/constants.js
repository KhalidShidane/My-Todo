// Enums and limits — mirror docs/DATABASE-DESIGN.md (and frontend src/lib/constants.js).

export const ROLES = ['user', 'super_admin'];
export const USER_STATUSES = ['active', 'suspended'];
export const TASK_STATUSES = ['todo', 'in_progress', 'completed'];
export const PRIORITIES = ['low', 'medium', 'high', 'urgent'];
export const PRIORITY_RANK = { low: 1, medium: 2, high: 3, urgent: 4 };
export const PROJECT_STATUSES = ['planning', 'active', 'on_hold', 'completed', 'archived'];
export const THEMES = ['light', 'dark', 'system'];
export const ACCENT_COLORS = ['purple', 'blue', 'cyan'];
export const TIME_FORMATS = ['12h', '24h'];
export const DATE_FORMATS = ['medium', 'dmy', 'mdy', 'iso'];
export const LEAD_HOURS = [1, 3, 6, 12, 24, 48];

export const SESSION_REVOKE_REASONS = [
  'logout', 'logout_all', 'password_change', 'password_reset', 'suspended', 'reuse_detected', 'user_revoked', 'account_deleted',
];

export const AUDIT_ACTIONS = [
  'auth.register', 'auth.login', 'auth.login_failed', 'auth.logout', 'auth.logout_all', 'auth.lockout',
  'tenant.created', 'tenant.settings_updated', 'admin.tenant_activated', 'admin.tenant_suspended',
  'auth.password_reset_requested', 'auth.password_reset_completed', 'auth.refresh_reuse_detected',
  'user.password_changed', 'user.account_deleted',
  'admin.user_suspended', 'admin.user_activated', 'admin.settings_updated',
  'admin.role_changed', 'admin.user_deleted',
];

/** Per-user limits (BR-12). Admin-adjustable platform settings arrive in a later phase. */
export const LIMITS = {
  maxTasksPerUser: 10000,
  maxProjectsPerUser: 200,
  subtasksPerTask: 50,
  tagsPerTask: 20,
};

// AI Study Planner (docs/DATABASE-DESIGN.md §study planner).
export const STUDY_PLAN_STATUSES = ['draft', 'active', 'completed', 'archived'];
export const STUDY_SESSION_STATUSES = ['pending', 'in_progress', 'completed'];
export const STUDY_SESSION_TYPES = ['learning', 'practice', 'revision', 'quiz', 'mock_exam'];
export const STUDY_TOPIC_STATUSES = ['not_started', 'in_progress', 'completed'];
export const STUDY_PRIORITIES = ['low', 'medium', 'high'];
export const STUDY_DIFFICULTIES = ['easy', 'medium', 'hard'];
export const KNOWLEDGE_LEVELS = ['beginner', 'intermediate', 'advanced'];
export const LEARNING_GOALS = ['pass', 'high_grade', 'master', 'upcoming_exam', 'custom'];
export const PREFERRED_TIMES = ['morning', 'afternoon', 'evening', 'night', 'flexible'];
export const AI_FEATURES = ['study_plan_create', 'study_plan_regenerate', 'study_plan_adjust'];
export const STUDY_LIMITS = {
  maxTopics: 40,
  maxPlanDays: 120,
  maxSessionsPerPlan: 600,
  maxPlansPerUser: 100,
  minSessionMinutes: 5,
  maxSessionMinutes: 300,
  defaultDailyAiRequests: 30,
};

export const LOCKOUT ={ maxFailures: 5, lockMinutes: 15 };

export const COOKIE_NAMES = { access: 'mt_access', refresh: 'mt_refresh' };
