// Enum values mirror docs/DATABASE-DESIGN.md and docs/API-SPECIFICATION.md exactly.

export const APP_NAME = 'Taskly';
export const APP_TAGLINE = 'Plan smarter. Get things done.';

export const TASK_STATUSES = ['todo', 'in_progress', 'completed'];
export const STATUS_LABELS = { todo: 'Todo', in_progress: 'In progress', completed: 'Completed' };

export const PRIORITIES = ['low', 'medium', 'high', 'urgent'];
export const PRIORITY_LABELS = { low: 'Low', medium: 'Medium', high: 'High', urgent: 'Urgent' };
export const PRIORITY_RANK = { low: 1, medium: 2, high: 3, urgent: 4 };

export const PROJECT_STATUSES = ['planning', 'active', 'on_hold', 'completed', 'archived'];
export const PROJECT_STATUS_LABELS = {
  planning: 'Planning',
  active: 'Active',
  on_hold: 'On hold',
  completed: 'Completed',
  archived: 'Archived',
};

export const ACCENT_COLORS = ['purple', 'blue', 'cyan'];
export const ACCENT_SWATCHES = {
  purple: '#A922EE',
  blue: '#493FEA',
  cyan: '#16B9E4',
};

/** Brand palette offered for projects. */
export const COLOR_PALETTE = [
  '#A922EE', '#8A2CEB', '#6C35EB', '#493FEA', '#3E5FEC', '#347DEB',
  '#2998E8', '#20ACE5', '#16B9E4', '#3FC5E7', '#72D5EA', '#B0EAF3',
];

export const LIMITS = {
  title: 200,
  description: 5000,
  tags: 20,
  tagLength: 30,
  subtasks: 50,
  projectName: 100,
  projectDescription: 2000,
  name: { min: 2, max: 60 },
  bio: 280,
  jobTitle: 100,
  searchQuery: 100,
};

export const DATE_FORMATS = [
  { value: 'medium', label: 'Nov 26, 2026' },
  { value: 'dmy', label: '26/11/2026' },
  { value: 'mdy', label: '11/26/2026' },
  { value: 'iso', label: '2026-11-26' },
];

export const LEAD_TIME_OPTIONS = [1, 3, 6, 12, 24, 48];

export const TASK_SORT_OPTIONS = [
  { value: '-createdAt', label: 'Newest first' },
  { value: 'createdAt', label: 'Oldest first' },
  { value: 'dueDate', label: 'Due date (soonest)' },
  { value: '-dueDate', label: 'Due date (latest)' },
  { value: '-priority', label: 'Priority (highest)' },
  { value: 'priority', label: 'Priority (lowest)' },
  { value: 'title', label: 'Title (A–Z)' },
];
