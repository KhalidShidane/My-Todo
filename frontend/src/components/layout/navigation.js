import {
  CalendarCheck,
  Bell,
  Banknote,
  CalendarClock,
  CalendarDays,
  ChartColumn,
  FolderKanban,
  GraduationCap,
  LayoutDashboard,
  ListTodo,
  Target,
} from 'lucide-react';

/** Primary workspace navigation (sidebar + mobile drawer). `count` keys map to live counters. */
export const MAIN_NAV = [
  { to: '/dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { to: '/goals', label: 'My Goals', icon: Target },
  { to: '/budget', label: 'Budget', icon: Banknote },
  { to: '/tasks', label: 'My Tasks', icon: ListTodo, count: 'open' },
  { to: '/upcoming', label: 'Upcoming', icon: CalendarClock },
  { to: '/completed', label: 'Completed', icon: CalendarCheck },
  { to: '/calendar', label: 'Calendar', icon: CalendarDays },
  { to: '/projects', label: 'Projects', icon: FolderKanban },
  { to: '/study-planner', label: 'AI Study Planner', icon: GraduationCap },
  { to: '/analytics', label: 'Analytics', icon: ChartColumn },
  { to: '/notifications', label: 'Notifications', icon: Bell },
];

/** Mobile bottom tab bar with the most-used destinations. */
export const MOBILE_TABS = [
  { to: '/dashboard', label: 'Home', icon: LayoutDashboard },
  { to: '/tasks', label: 'Tasks', icon: ListTodo },
  { to: '/calendar', label: 'Calendar', icon: CalendarDays },
];
