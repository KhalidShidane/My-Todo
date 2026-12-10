// Demo workspace: projects, tasks and notifications, generated relative to "now"
// so Today / Overdue / Upcoming always contain realistic items.

import { addDays, endOfDay, startOfDay } from '@/lib/dates';

const at = (base, dayOffset, hours, minutes = 0) => {
  const d = startOfDay(addDays(base, dayOffset));
  d.setHours(hours, minutes, 0, 0);
  return d.toISOString();
};
const allDay = (base, dayOffset) => endOfDay(addDays(base, dayOffset)).toISOString();

export function createMockProjects(now = new Date()) {
  return [
    {
      id: 'prj_website',
      name: 'Website Redesign',
      description: 'Refresh the marketing site with the new brand system and a faster, accessible layout.',
      color: '#3B82F6',
      status: 'active',
      startDate: allDay(now, -24),
      deadline: allDay(now, 18),
      completedAt: null,
    },
    {
      id: 'prj_mobile',
      name: 'Mobile App Launch',
      description: 'Coordinate beta feedback, store listings and launch communications.',
      color: '#F97316',
      status: 'active',
      startDate: allDay(now, -40),
      deadline: allDay(now, 6),
      completedAt: null,
    },
    {
      id: 'prj_home',
      name: 'Home Renovation',
      description: 'Kitchen refresh: quotes, materials and scheduling contractors.',
      color: '#14B8A6',
      status: 'planning',
      startDate: null,
      deadline: allDay(now, 45),
      completedAt: null,
    },
    {
      id: 'prj_course',
      name: 'Data Visualization Course',
      description: 'Finish the 8-module online course and publish a portfolio piece.',
      color: '#A855F7',
      status: 'on_hold',
      startDate: allDay(now, -60),
      deadline: allDay(now, -3),
      completedAt: null,
    },
  ].map((p) => ({ ...p, createdAt: addDays(now, -30).toISOString(), updatedAt: addDays(now, -2).toISOString() }));
}

let subtaskSeq = 0;
const subtasks = (items) =>
  items.map(([title, isCompleted], position) => ({
    id: `sub_${++subtaskSeq}`,
    title,
    isCompleted,
    completedAt: isCompleted ? new Date().toISOString() : null,
    position,
  }));

export function createMockTasks(now = new Date()) {
  subtaskSeq = 0;
  const created = (daysAgo) => addDays(now, -daysAgo).toISOString();
  const done = (daysAgo, hour = 16) => at(now, -daysAgo, hour, 20);

  const tasks = [
    // Overdue
    { title: 'Send Q4 budget review to finance', priority: 'urgent', status: 'in_progress', dueDate: allDay(now, -2), allDay: true, projectId: null, tags: ['budget'], createdAt: created(9) },
    { title: 'Reply to beta tester feedback thread', priority: 'high', status: 'todo', dueDate: at(now, -1, 17), allDay: false, projectId: 'prj_mobile', tags: ['feedback'], createdAt: created(5) },
    { title: 'Submit course module 4 quiz', priority: 'medium', status: 'todo', dueDate: allDay(now, -4), allDay: true, projectId: 'prj_course', tags: [], createdAt: created(14) },
    // Today
    { title: 'Prepare sprint review demo', description: 'Collect demo items from the team and rehearse the flow once.', priority: 'high', status: 'in_progress', dueDate: at(now, 0, 15, 30), allDay: false, projectId: 'prj_website', tags: ['sprint', 'review'], subtasks: subtasks([['Collect demo items', true], ['Book the meeting room', true], ['Rehearse walkthrough', false]]), createdAt: created(3) },
    { title: 'Finalize homepage hero copy', priority: 'urgent', status: 'todo', dueDate: allDay(now, 0), allDay: true, projectId: 'prj_website', tags: ['copy'], createdAt: created(4) },
    { title: '30-minute run', priority: 'low', status: 'todo', dueDate: at(now, 0, 18, 0), allDay: false, projectId: null, tags: ['routine'], createdAt: created(1) },
    { title: 'Pay electricity bill', priority: 'medium', status: 'todo', dueDate: allDay(now, 0), allDay: true, projectId: null, tags: ['bills'], createdAt: created(6) },
    // Upcoming
    { title: 'App Store screenshots review', priority: 'high', status: 'todo', dueDate: at(now, 1, 11), allDay: false, projectId: 'prj_mobile', tags: ['launch'], subtasks: subtasks([['iPhone 6.7" set', true], ['iPad set', false], ['Localized captions', false]]), createdAt: created(7) },
    { title: 'Dentist appointment', priority: 'medium', status: 'todo', dueDate: at(now, 2, 9, 30), allDay: false, projectId: null, tags: [], createdAt: created(12) },
    { title: 'Get three kitchen contractor quotes', priority: 'medium', status: 'todo', dueDate: allDay(now, 3), allDay: true, projectId: 'prj_home', tags: ['quotes'], createdAt: created(10) },
    { title: 'Write launch announcement draft', priority: 'high', status: 'todo', dueDate: allDay(now, 4), allDay: true, projectId: 'prj_mobile', tags: ['launch', 'copy'], createdAt: created(2) },
    { title: 'Accessibility audit of new navigation', priority: 'urgent', status: 'in_progress', dueDate: allDay(now, 5), allDay: true, projectId: 'prj_website', tags: ['a11y'], subtasks: subtasks([['Keyboard pass', true], ['Screen reader pass', false], ['Contrast check', false]]), createdAt: created(8) },
    { title: 'Read "Storytelling with Data" ch. 5', priority: 'low', status: 'todo', dueDate: allDay(now, 6), allDay: true, projectId: 'prj_course', tags: ['reading'], createdAt: created(11) },
    { title: 'Renew passport', priority: 'medium', status: 'todo', dueDate: allDay(now, 9), allDay: true, projectId: null, tags: ['admin'], createdAt: created(20) },
    { title: 'Migrate blog posts to new CMS', priority: 'medium', status: 'todo', dueDate: allDay(now, 12), allDay: true, projectId: 'prj_website', tags: ['cms'], createdAt: created(6) },
    // No due date
    { title: 'Research standing desk options', priority: 'low', status: 'todo', dueDate: null, allDay: false, projectId: null, tags: ['ideas'], createdAt: created(15) },
    { title: 'Outline portfolio case study', priority: 'medium', status: 'todo', dueDate: null, allDay: false, projectId: 'prj_course', tags: [], createdAt: created(18) },
    // Completed
    { title: 'Design system color audit', priority: 'high', status: 'completed', dueDate: allDay(now, -1), allDay: true, projectId: 'prj_website', tags: ['design'], completedAt: done(1), createdAt: created(10) },
    { title: 'Morning yoga', priority: 'low', status: 'completed', dueDate: at(now, 0, 7), allDay: false, projectId: null, tags: ['routine'], completedAt: at(now, 0, 7, 40), createdAt: created(1) },
    { title: 'Book flights for conference', priority: 'medium', status: 'completed', dueDate: allDay(now, -3), allDay: true, projectId: null, tags: ['travel'], completedAt: done(4, 10), createdAt: created(12) },
    { title: 'Beta build 0.9 smoke test', priority: 'urgent', status: 'completed', dueDate: allDay(now, -2), allDay: true, projectId: 'prj_mobile', tags: ['qa'], completedAt: done(2, 14), createdAt: created(6) },
    { title: 'Wireframes for pricing page', priority: 'medium', status: 'completed', dueDate: allDay(now, -6), allDay: true, projectId: 'prj_website', tags: ['design'], completedAt: done(7, 11), createdAt: created(16) },
    { title: 'Monthly budget reconciliation', priority: 'medium', status: 'completed', dueDate: allDay(now, -8), allDay: true, projectId: null, tags: ['budget'], completedAt: done(9, 19), createdAt: created(13) },
    { title: 'Complete course module 3', priority: 'medium', status: 'completed', dueDate: allDay(now, -12), allDay: true, projectId: 'prj_course', tags: [], completedAt: done(13, 21), createdAt: created(25) },
    { title: 'Collect app store review guidelines', priority: 'low', status: 'completed', dueDate: null, allDay: false, projectId: 'prj_mobile', tags: ['launch'], completedAt: done(3, 9), createdAt: created(9) },
  ];

  return tasks.map((t, i) => ({
    id: `tsk_${String(i + 1).padStart(3, '0')}`,
    description: '',
    subtasks: [],
    completedAt: null,
    ...t,
    updatedAt: t.completedAt ?? t.createdAt,
  }));
}

export function createMockNotifications(now = new Date()) {
  const minutesAgo = (m) => new Date(now.getTime() - m * 60_000).toISOString();
  return [
    { id: 'ntf_1', type: 'task_due_soon', title: 'Task due soon', message: '"Prepare sprint review demo" is due today at 15:30.', resourceType: 'task', resourceId: 'tsk_004', isRead: false, createdAt: minutesAgo(12) },
    { id: 'ntf_2', type: 'task_overdue', title: 'Task overdue', message: '"Send Q4 budget review to finance" is 2 days overdue.', resourceType: 'task', resourceId: 'tsk_001', isRead: false, createdAt: minutesAgo(95) },
    { id: 'ntf_3', type: 'project_due_soon', title: 'Project deadline approaching', message: '"Mobile App Launch" is due in 6 days.', resourceType: 'project', resourceId: 'prj_mobile', isRead: false, createdAt: minutesAgo(240) },
    { id: 'ntf_4', type: 'task_reminder', title: 'Reminder', message: 'Pay electricity bill.', resourceType: 'task', resourceId: 'tsk_007', isRead: true, createdAt: minutesAgo(60 * 20) },
    { id: 'ntf_5', type: 'account_security', title: 'Password changed', message: 'Your password was changed. If this was not you, reset it now.', resourceType: null, resourceId: null, isRead: true, createdAt: minutesAgo(60 * 24 * 6) },
  ];
}
