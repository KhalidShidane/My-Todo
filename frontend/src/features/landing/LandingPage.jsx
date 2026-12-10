import { Link } from 'react-router-dom';
import {
  ArrowRight,
  Bell,
  CalendarDays,
  ChartColumn,
  Check,
  ChevronsUp,
  FolderKanban,
  Keyboard,
  ListChecks,
  Moon,
  Search,
  ShieldCheck,
  SignalHigh,
  SignalMedium,
  Smartphone,
  Sun,
  Tag,
  Target,
} from 'lucide-react';
import { ButtonLink } from '@/components/ui';
import { Logo } from '@/components/common/Logo';
import { ThemeToggle } from '@/components/common/ThemeToggle';
import { useDocumentTitle } from '@/hooks/useUtils';
import { APP_TAGLINE } from '@/lib/constants';
import { cn } from '@/lib/cn';

const FEATURES = [
  { icon: ListChecks, title: 'Tasks that stay organised', text: 'Priorities, due dates, tags and subtasks — with search, filters and sorting that keep up with you.' },
  { icon: FolderKanban, title: 'Projects with real progress', text: 'Group related work, set deadlines and watch progress update as you complete tasks.' },
  { icon: CalendarDays, title: 'A calendar for your deadlines', text: 'Switch between day, week and month views and create tasks straight from a date.' },
  { icon: Bell, title: 'Reminders that respect you', text: 'Due-soon and overdue alerts in one notification centre, tuned by your own preferences.' },
  { icon: ChartColumn, title: 'Insight, not vanity metrics', text: 'Daily, weekly and monthly trends, completion rate and priority mix — from your own data.' },
  { icon: ShieldCheck, title: 'Private by design', text: 'Your workspace is yours alone. Every request is checked for ownership on the server.' },
];

const BENEFITS = [
  { icon: Target, title: 'Focus on today', text: 'Today and Upcoming views answer one question: what should I do next?' },
  { icon: Keyboard, title: 'Built for speed', text: 'Quick-add from anywhere, keyboard shortcuts and one-click completion with undo.' },
  { icon: Smartphone, title: 'Comfortable everywhere', text: 'A layout designed for phones, tablets and wide desktop screens — not just shrunk.' },
  { icon: Moon, title: 'Light and dark', text: 'Carefully tuned themes that follow your system or your preference.' },
];

function PreviewTask({ title, meta, icon: Icon, tone, done }) {
  return (
    <div className="flex items-center gap-3 border-b border-border px-4 py-2.5 last:border-0">
      <span className={cn('flex size-4 shrink-0 items-center justify-center rounded-full border-[1.5px]', done ? 'border-success bg-success' : 'border-input')}>
        {done && <Check className="size-2.5 stroke-[3] text-white" />}
      </span>
      <span className={cn('flex-1 truncate text-[13px] text-foreground', done && 'text-muted-foreground line-through')}>{title}</span>
      <span className={cn('hidden items-center gap-1 text-[11px] sm:inline-flex', tone)}>
        <Icon className="size-3" />
        {meta}
      </span>
    </div>
  );
}

/** A miniature, static rendition of the dashboard made from design-system tokens (not a screenshot). */
function DashboardPreview() {
  const bars = [38, 62, 45, 80, 58, 30, 70];
  return (
    <div aria-hidden="true" className="overflow-hidden rounded-2xl border border-border bg-background shadow-lg">
      <div className="flex h-9 items-center gap-1.5 border-b border-border bg-muted/60 px-4">
        <span className="size-2.5 rounded-full bg-border" />
        <span className="size-2.5 rounded-full bg-border" />
        <span className="size-2.5 rounded-full bg-border" />
        <span className="ml-3 h-4 w-40 rounded bg-border/70" />
      </div>
      <div className="flex">
        <div className="hidden w-44 shrink-0 flex-col gap-1 border-r border-border bg-sidebar p-3 md:flex">
          {['Dashboard', 'My Tasks', 'Today', 'Upcoming', 'Calendar', 'Projects', 'Analytics'].map((item, i) => (
            <span key={item} className={cn('rounded-md px-2 py-1.5 text-[12px]', i === 0 ? 'bg-sidebar-accent font-medium text-foreground' : 'text-muted-foreground')}>
              {item}
            </span>
          ))}
        </div>
        <div className="min-w-0 flex-1 p-4 sm:p-5">
          <p className="text-[15px] font-semibold text-foreground">Good morning, Amina</p>
          <p className="text-[11px] text-muted-foreground">You have 4 tasks due today</p>
          <div className="mt-4 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
            {[['Total', '25'], ['Completed', '8'], ['Pending', '13'], ['Overdue', '3']].map(([label, value]) => (
              <div key={label} className="rounded-lg border border-border bg-card p-2.5">
                <p className="text-[10px] text-muted-foreground">{label}</p>
                <p className="text-lg font-semibold text-foreground tabular">{value}</p>
              </div>
            ))}
          </div>
          <div className="mt-3 grid gap-2.5 sm:grid-cols-5">
            <div className="rounded-lg border border-border bg-card sm:col-span-3">
              <PreviewTask title="Prepare sprint review demo" meta="15:30" icon={SignalHigh} tone="text-priority-high" />
              <PreviewTask title="Finalize homepage hero copy" meta="Today" icon={ChevronsUp} tone="text-priority-urgent" />
              <PreviewTask title="Pay electricity bill" meta="Today" icon={SignalMedium} tone="text-priority-medium" />
              <PreviewTask title="Morning yoga" meta="Done" icon={Check} tone="text-success-text" done />
            </div>
            <div className="flex flex-col rounded-lg border border-border bg-card p-3 sm:col-span-2">
              <p className="text-[11px] font-medium text-foreground">This week</p>
              <div className="mt-2 flex flex-1 items-end gap-1.5">
                {bars.map((h, i) => (
                  <span key={i} className="flex-1 rounded-t-[3px] bg-[var(--chart-1)]" style={{ height: `${h}%`, minHeight: 6 }} />
                ))}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

export function LandingPage() {
  useDocumentTitle(null);
  return (
    <div className="min-h-dvh overflow-x-clip">
      <header className="sticky top-0 z-30 border-b border-border/70 bg-background/80 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-6xl items-center gap-6 px-4 sm:px-6">
          <Logo />
          <nav aria-label="Main" className="hidden items-center gap-6 text-sm text-muted-foreground md:flex">
            <a href="#features" className="hover:text-foreground">Features</a>
            <a href="#benefits" className="hover:text-foreground">Why Taskly</a>
            <a href="#how" className="hover:text-foreground">How it works</a>
          </nav>
          <div className="ml-auto flex items-center gap-2">
            <ThemeToggle />
            <ButtonLink to="/login" variant="ghost" size="sm" className="max-sm:hidden">
              Sign in
            </ButtonLink>
            <ButtonLink to="/register" size="sm">
              Get started
            </ButtonLink>
          </div>
        </div>
      </header>

      <main>
        {/* Hero */}
        <section className="relative">
          <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 top-0 -z-10 h-[520px] bg-[radial-gradient(60%_60%_at_50%_0%,var(--primary-soft),transparent)]" />
          <div className="mx-auto max-w-6xl px-4 pt-16 pb-12 text-center sm:px-6 sm:pt-24">
            <p className="mx-auto inline-flex items-center gap-2 rounded-full border border-border bg-card px-3 py-1 text-xs font-medium text-muted-foreground shadow-xs">
              <span className="size-1.5 rounded-full bg-success" aria-hidden="true" /> Personal task management, done calmly
            </p>
            <h1 className="mx-auto mt-6 max-w-3xl text-display text-foreground">{APP_TAGLINE}</h1>
            <p className="mx-auto mt-5 max-w-xl text-[17px] leading-7 text-muted-foreground">
              Taskly brings your tasks, projects, deadlines and progress into one clean workspace — so you always know what to do next.
            </p>
            <div className="mt-8 flex flex-col justify-center gap-3 sm:flex-row">
              <ButtonLink to="/register" size="lg">
                Create your account <ArrowRight />
              </ButtonLink>
              <ButtonLink to="/login" size="lg" variant="outline">
                Explore the demo
              </ButtonLink>
            </div>
          </div>
          <div className="mx-auto max-w-5xl px-4 pb-20 sm:px-6">
            <DashboardPreview />
          </div>
        </section>

        {/* Product introduction + features */}
        <section id="features" className="scroll-mt-20 border-t border-border bg-sidebar py-20">
          <div className="mx-auto max-w-6xl px-4 sm:px-6">
            <div className="max-w-2xl">
              <p className="text-overline text-primary-text">Everything in one place</p>
              <h2 className="mt-3 text-[1.875rem] leading-tight font-semibold tracking-[-0.025em] text-foreground">
                The structure you need, without the clutter you don’t
              </h2>
              <p className="mt-3 text-body text-muted-foreground">
                Start with a single task. Add projects and deadlines when they help — Taskly grows with the way you work.
              </p>
            </div>
            <div className="mt-12 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {FEATURES.map((f) => (
                <article key={f.title} className="rounded-xl border border-border bg-card p-6 shadow-xs">
                  <span className="flex size-10 items-center justify-center rounded-lg bg-primary-soft text-primary-text">
                    <f.icon className="size-5" aria-hidden="true" />
                  </span>
                  <h3 className="mt-4 text-section-title text-foreground">{f.title}</h3>
                  <p className="mt-1.5 text-body text-muted-foreground">{f.text}</p>
                </article>
              ))}
            </div>
          </div>
        </section>

        {/* Benefits */}
        <section id="benefits" className="scroll-mt-20 py-20">
          <div className="mx-auto grid max-w-6xl items-center gap-12 px-4 sm:px-6 lg:grid-cols-2">
            <div>
              <p className="text-overline text-primary-text">Why Taskly</p>
              <h2 className="mt-3 text-[1.875rem] leading-tight font-semibold tracking-[-0.025em] text-foreground">Less managing your list. More finishing it.</h2>
              <dl className="mt-8 grid gap-6 sm:grid-cols-2">
                {BENEFITS.map((b) => (
                  <div key={b.title}>
                    <dt className="flex items-center gap-2 text-sm font-semibold text-foreground">
                      <b.icon className="size-4 text-primary-text" aria-hidden="true" />
                      {b.title}
                    </dt>
                    <dd className="mt-1.5 text-body text-muted-foreground">{b.text}</dd>
                  </div>
                ))}
              </dl>
            </div>
            <div aria-hidden="true" className="rounded-2xl border border-border bg-card p-6 shadow-sm">
              <div className="flex items-center gap-2 rounded-lg border border-border bg-muted/50 px-3 py-2 text-sm text-muted-foreground">
                <Search className="size-4" /> Search tasks…
              </div>
              <div className="mt-4 flex flex-wrap gap-2">
                {[['Work', '#6366F1'], ['Health', '#10B981'], ['Learning', '#A855F7'], ['Finance', '#EAB308']].map(([name, color]) => (
                  <span key={name} className="inline-flex items-center gap-1.5 rounded-md border border-border px-2 py-1 text-xs text-muted-foreground">
                    <Tag className="size-3" style={{ color }} /> {name}
                  </span>
                ))}
              </div>
              <div className="mt-5 space-y-3">
                {[['Website Redesign', 64, '#3B82F6'], ['Mobile App Launch', 38, '#F97316'], ['Home Renovation', 12, '#14B8A6']].map(([name, value, color]) => (
                  <div key={name}>
                    <div className="flex justify-between text-xs">
                      <span className="font-medium text-foreground">{name}</span>
                      <span className="text-muted-foreground tabular">{value}%</span>
                    </div>
                    <div className="mt-1.5 h-1.5 rounded-full bg-muted">
                      <div className="h-full rounded-full" style={{ width: `${value}%`, backgroundColor: color }} />
                    </div>
                  </div>
                ))}
              </div>
              <div className="mt-6 flex items-center gap-3 rounded-lg bg-primary-soft px-3 py-2.5 text-sm text-primary-text">
                <Sun className="size-4" /> 4 tasks due today · 2 completed
              </div>
            </div>
          </div>
        </section>

        {/* How it works */}
        <section id="how" className="scroll-mt-20 border-t border-border py-20">
          <div className="mx-auto max-w-6xl px-4 sm:px-6">
            <h2 className="text-center text-[1.875rem] font-semibold tracking-[-0.025em] text-foreground">Up and running in a minute</h2>
            <ol className="mt-12 grid gap-6 md:grid-cols-3">
              {[
                ['Create your account', 'Sign up with your name and email. Your workspace is ready immediately — no approval step.'],
                ['Capture what’s on your mind', 'Add tasks in seconds, then give them a due date, priority or project.'],
                ['Plan, focus, review', 'Work from Today, plan with the calendar, and review your week in analytics.'],
              ].map(([title, text], i) => (
                <li key={title} className="rounded-xl border border-border bg-card p-6">
                  <span className="flex size-8 items-center justify-center rounded-full bg-primary text-sm font-semibold text-primary-foreground">{i + 1}</span>
                  <h3 className="mt-4 text-section-title text-foreground">{title}</h3>
                  <p className="mt-1.5 text-body text-muted-foreground">{text}</p>
                </li>
              ))}
            </ol>
          </div>
        </section>

        {/* CTA */}
        <section className="px-4 pb-20 sm:px-6">
          <div className="mx-auto max-w-6xl overflow-hidden rounded-2xl bg-primary px-6 py-14 text-center sm:px-12">
            <h2 className="text-[1.875rem] font-semibold tracking-[-0.025em] text-primary-foreground">Ready to plan smarter?</h2>
            <p className="mx-auto mt-3 max-w-lg text-[15px] text-primary-foreground/85">Create your account and turn today’s to-do list into done.</p>
            <div className="mt-8 flex flex-col justify-center gap-3 sm:flex-row">
              <Link
                to="/register"
                className="inline-flex h-11 items-center justify-center gap-2 rounded-lg bg-white px-5 text-[15px] font-medium text-zinc-900 shadow-sm hover:bg-white/90"
              >
                Get started <ArrowRight className="size-4" />
              </Link>
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t border-border">
        <div className="mx-auto flex max-w-6xl flex-col items-center justify-between gap-4 px-4 py-8 sm:flex-row sm:px-6">
          <Logo />
          <nav aria-label="Footer" className="flex flex-wrap justify-center gap-x-6 gap-y-2 text-sm text-muted-foreground">
            <a href="#features" className="hover:text-foreground">Features</a>
            <Link to="/login" className="hover:text-foreground">Sign in</Link>
            <Link to="/register" className="hover:text-foreground">Create account</Link>
          </nav>
          <p className="text-small text-muted-foreground">© {new Date().getFullYear()} Taskly</p>
        </div>
      </footer>
    </div>
  );
}
