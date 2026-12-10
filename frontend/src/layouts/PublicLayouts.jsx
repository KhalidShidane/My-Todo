import { Suspense } from 'react';
import { Outlet, useLocation } from 'react-router-dom';
import { CalendarDays, ChartColumn, CircleCheck, Star, TrendingUp, Zap } from 'lucide-react';
import { Logo } from '@/components/common/Logo';
import { ThemeToggle } from '@/components/common/ThemeToggle';
import { APP_TAGLINE } from '@/lib/constants';
import { PageFallback } from '@/routes/PageFallback';
import loginIllustration from '@/assets/login-illustration.webp';
import { AuthBrand } from '@/components/common/AuthBrand';
import { APP_NAME } from '@/lib/constants';

/** Wrapper for the marketing landing page (the page renders its own header and footer). */
export function PublicLayout() {
  return (
    <Suspense fallback={<PageFallback />}>
      <Outlet />
    </Suspense>
  );
}

const POINTS = [
  { icon: CircleCheck, text: 'Capture tasks in seconds and finish them with one click.' },
  { icon: CalendarDays, text: 'See every deadline in day, week and month views.' },
  { icon: ChartColumn, text: 'Understand your week with clear productivity trends.' },
];

/** Split-screen layout for sign-in, registration and password recovery. */
export function AuthLayout() {
  const { pathname } = useLocation();

  if (pathname === '/login') {
    return (
      <main className="login-shell">
        <div className="login-card">
          <section className="login-form-panel" aria-label="Sign in">
            <Suspense fallback={<PageFallback />}>
              <Outlet />
            </Suspense>
          </section>
          {/* Decorative illustration (desktop only). */}
          <div className="login-art" aria-hidden="true">
            <img src={loginIllustration} alt="" width="825" height="776" decoding="async" fetchPriority="high" />
          </div>
        </div>
      </main>
    );
  }

  if (pathname === '/register') {
    return (
      <main className="login-shell">
        <div className="login-card register-card">
          <aside className="register-art">
            <AuthBrand />
            <h2 className="register-title">
              Start Your Productivity Journey{' '}
              <span className="register-title-accent">
                Today
                <svg viewBox="0 0 120 12" preserveAspectRatio="none" aria-hidden="true"><path d="M3 8c26-6 68-8 114-3" /></svg>
              </span>
            </h2>
            <p className="register-lead">Organize your tasks, manage your projects, and achieve your goals with {APP_NAME}.</p>
            <img className="register-illustration" src={loginIllustration} alt="" width="825" height="776" decoding="async" />
            <ul className="register-features">
              <li><Zap className="text-[#6d3df5]" aria-hidden="true" /> Boost Productivity</li>
              <li><TrendingUp className="text-[#2f7cf6]" aria-hidden="true" /> Track Progress</li>
              <li><Star className="text-[#f5a524]" aria-hidden="true" /> Reach Your Goals</li>
            </ul>
          </aside>
          <section className="register-form-panel" aria-label="Create account">
            <Suspense fallback={<PageFallback />}>
              <Outlet />
            </Suspense>
          </section>
        </div>
      </main>
    );
  }

  return (
    <div className="grid min-h-dvh lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
      <aside className="relative hidden overflow-hidden border-r border-border bg-sidebar p-10 lg:flex lg:flex-col">
        <Logo />
        <div className="my-auto max-w-md">
          <p className="text-overline text-primary-text">Personal productivity</p>
          <h2 className="mt-3 text-[2.25rem] leading-[1.1] font-semibold tracking-[-0.03em] text-foreground">{APP_TAGLINE}</h2>
          <ul className="mt-8 flex flex-col gap-4">
            {POINTS.map((p) => (
              <li key={p.text} className="flex items-start gap-3 text-body text-muted-foreground">
                <span className="flex size-7 shrink-0 items-center justify-center rounded-lg bg-primary-soft text-primary-text">
                  <p.icon className="size-4" aria-hidden="true" />
                </span>
                {p.text}
              </li>
            ))}
          </ul>
        </div>
        <p className="text-small text-muted-foreground">© {new Date().getFullYear()} Taskly</p>
        <div aria-hidden="true" className="pointer-events-none absolute -right-24 -bottom-24 size-72 rounded-full bg-primary/10 blur-3xl" />
      </aside>
      <div className="flex flex-col">
        <div className="flex items-center justify-between p-4 sm:p-6">
          <Logo className="lg:invisible" />
          <ThemeToggle />
        </div>
        <main className="flex flex-1 items-center justify-center px-4 pb-12 sm:px-6">
          <div className="w-full max-w-[400px]">
            <Suspense fallback={<PageFallback />}>
              <Outlet />
            </Suspense>
          </div>
        </main>
      </div>
    </div>
  );
}
