import { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useDispatch, useSelector } from 'react-redux';
import { ArrowLeft, ArrowRight, Eye, EyeOff, Lock, Mail, MailCheck, ShieldAlert, User, UserPlus } from 'lucide-react';
import { Button, ButtonLink, Checkbox, Field, Input, fieldA11y } from '@/components/ui';
import { useDocumentTitle } from '@/hooks/useUtils';
import { isValid, passwordStrength, safeRedirect, validateEmail, validateName, validatePassword } from '@/lib/validation';
import { forgotPassword, resetPassword, signIn, signUp } from '@/services/workspaceApi';
import { errorMessage } from '@/services/apiClient';
import { workspaceReset } from '@/state/workspaceSlice';
import { cn } from '@/lib/cn';
import { APP_NAME } from '@/lib/constants';
import { AuthBrand } from '@/components/common/AuthBrand';
import { signedIn, signOutAcknowledged } from './authSlice';

function AuthHeading({ title, description }) {
  return (
    <div className="auth-heading mb-7">
      <h1 className="text-page-title text-foreground">{title}</h1>
      {description && <p className="mt-1.5 text-body text-muted-foreground">{description}</p>}
    </div>
  );
}

function PasswordInput({ id, value, onChange, error, hint, autoComplete, placeholder = '••••••••' }) {
  const [visible, setVisible] = useState(false);
  return (
    <Input
      {...fieldA11y(id, error, hint)}
      icon={Lock}
      type={visible ? 'text' : 'password'}
      value={value}
      onChange={onChange}
      autoComplete={autoComplete}
      placeholder={placeholder}
      inputSize="lg"
      trailing={
        <button
          type="button"
          onClick={() => setVisible((v) => !v)}
          aria-label={visible ? 'Hide password' : 'Show password'}
          aria-pressed={visible}
          className="inline-flex size-9 items-center justify-center rounded-md text-muted-foreground hover:text-foreground"
        >
          {visible ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
        </button>
      }
    />
  );
}

/** Generic form-state helper: validates on submit, then live after the first submit. */
function useForm(initial, validator) {
  const [values, setValues] = useState(initial);
  const [errors, setErrors] = useState({});
  const [submitted, setSubmitted] = useState(false);
  const [serverError, setServerError] = useState('');
  const set = (field) => (e) => {
    const value = e.target.type === 'checkbox' ? e.target.checked : e.target.value;
    const next = { ...values, [field]: value };
    setValues(next);
    setServerError('');
    if (submitted) setErrors(validator(next));
  };
  const check = () => {
    setSubmitted(true);
    const result = validator(values);
    setErrors(result);
    if (!isValid(result)) {
      const first = Object.keys(result).find((k) => result[k]);
      document.getElementById(first)?.focus();
    }
    return isValid(result);
  };
  return { values, setValues, errors, set, check, serverError, setServerError };
}

// ---------------------------------------------------------------- Login
export function LoginPage() {
  useDocumentTitle('Sign in');
  const dispatch = useDispatch();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const notice = useSelector((s) => s.auth.notice);
  const [loading, setLoading] = useState(false);
  useEffect(() => {
    dispatch(signOutAcknowledged());
  }, [dispatch]);
  const form = useForm({ email: '', password: '' }, (v) => ({
    email: validateEmail(v.email),
    password: v.password ? '' : 'Password is required.',
  }));

  const submit = async (e) => {
    e.preventDefault();
    if (!form.check()) return;
    setLoading(true);
    try {
      const user = await signIn(form.values);
      dispatch(workspaceReset()); dispatch(signedIn(user));
      navigate(safeRedirect(params.get('redirect'), user.role === 'super_admin' ? '/admin' : '/dashboard'), { replace: true });
    } catch (error) {
      const details = error.response?.data?.error?.details;
      const detailMessage = Array.isArray(details) && details.length
        ? details.map(({ field, message }) => `${field}: ${message}`).join(' ')
        : '';
      form.setServerError(detailMessage || errorMessage(error));
    }
    finally { setLoading(false); }
  };

  return (
    <>
      <AuthBrand />
      <div className="login-heading">
        <h1>Welcome back</h1>
        <p>Please enter your details</p>
      </div>
      {notice && (
        <p role="alert" className="mb-5 flex items-center gap-2 rounded-lg bg-warning-soft px-3 py-2 text-small text-warning-text">
          <ShieldAlert className="size-4" aria-hidden="true" /> {notice}
        </p>
      )}
      {form.serverError && <p role="alert" className="mb-4 text-small text-destructive-text">{form.serverError}</p>}
      <form onSubmit={submit} noValidate className="login-form">
        <Field id="email" label="Email" error={form.errors.email} className="login-field">
          <Input {...fieldA11y('email', form.errors.email)} icon={Mail} type="email" inputSize="lg" autoComplete="email" placeholder="mail@example.com" value={form.values.email} onChange={form.set('email')} />
        </Field>
        <Field
          id="password"
          label="Password"
          error={form.errors.password}
          className="login-field"
        >
          <PasswordInput id="password" value={form.values.password} onChange={form.set('password')} error={form.errors.password} autoComplete="current-password" />
        </Field>
        <Link to="/forgot-password" className="login-forgot">Forgot password?</Link>
        <Button type="submit" size="lg" loading={loading} className="login-submit w-full">
          Log In {!loading && <ArrowRight aria-hidden="true" />}
        </Button>
      </form>
      <p className="login-register">
        Don’t have an account?<Link to="/register">Sign Up <ArrowRight aria-hidden="true" /></Link>
      </p>
    </>
  );
}

// ---------------------------------------------------------------- Register
function StrengthMeter({ password }) {
  const score = passwordStrength(password);
  const labels = ['Too weak', 'Weak', 'Fair', 'Good', 'Strong'];
  const colors = ['bg-destructive', 'bg-destructive', 'bg-warning', 'bg-success', 'bg-success'];
  if (!password) return null;
  return (
    <div className="mt-1 flex items-center gap-2" aria-live="polite">
      <div className="flex flex-1 gap-1" aria-hidden="true">
        {[0, 1, 2, 3].map((i) => (
          <span key={i} className={cn('h-1 flex-1 rounded-full', i < score ? colors[score] : 'bg-muted')} />
        ))}
      </div>
      <span className="w-16 text-right text-xs text-muted-foreground">{labels[score]}</span>
    </div>
  );
}

export function RegisterPage() {
  useDocumentTitle('Create account');
  const dispatch = useDispatch();
  const navigate = useNavigate();
  const registrationEnabled = useSelector((s) => s.admin.platformSettings.registrationEnabled);
  const [loading, setLoading] = useState(false);
  const form = useForm({ name: '', email: '', password: '', confirm: '', terms: false }, (v) => ({
    name: validateName(v.name),
    email: validateEmail(v.email),
    password: validatePassword(v.password),
    confirm: !v.confirm ? 'Confirm your password.' : v.confirm !== v.password ? 'Passwords do not match.' : '',
    terms: v.terms ? '' : 'Please accept the terms to continue.',
  }));

  const submit = async (e) => {
    e.preventDefault();
    if (!form.check()) return;
    setLoading(true);
    try { const user = await signUp(form.values); dispatch(workspaceReset()); dispatch(signedIn(user)); navigate('/dashboard', { replace: true }); }
    catch (error) { form.setServerError(errorMessage(error)); }
    finally { setLoading(false); }
  };

  if (!registrationEnabled) {
    return (
      <>
        <AuthHeading title="Registration is paused" description="New sign-ups are temporarily closed by the administrators. Please try again later." />
        <ButtonLink to="/login" variant="outline" className="w-full">
          Back to sign in
        </ButtonLink>
      </>
    );
  }

  return (
    <>
      <AuthBrand className="register-mobile-brand" />
      <div className="register-heading">
        <h1>Create Your Account</h1>
        <p>Join {APP_NAME} and start organizing your life</p>
      </div>
      {form.serverError && <p role="alert" className="mb-3 text-small text-destructive-text">{form.serverError}</p>}
      <form onSubmit={submit} noValidate className="register-form">
        <BoxField id="name" label="Full Name" icon={User} error={form.errors.name}>
          <input {...fieldA11y('name', form.errors.name)} className="reg-input" autoComplete="name" placeholder="Enter your full name" value={form.values.name} onChange={form.set('name')} />
        </BoxField>
        <BoxField id="email" label="Email Address" icon={Mail} error={form.errors.email}>
          <input {...fieldA11y('email', form.errors.email)} className="reg-input" type="email" autoComplete="email" placeholder="you@example.com" value={form.values.email} onChange={form.set('email')} />
        </BoxField>
        <BoxPasswordField id="password" label="Password" placeholder="Create a strong password" value={form.values.password} onChange={form.set('password')} error={form.errors.password} hint="At least 8 characters with a letter and a number." autoComplete="new-password">
          <StrengthMeter password={form.values.password} />
        </BoxPasswordField>
        <BoxPasswordField id="confirm" label="Confirm Password" placeholder="Confirm your password" value={form.values.confirm} onChange={form.set('confirm')} error={form.errors.confirm} autoComplete="new-password" />
        <div className="register-terms">
          <Checkbox
            id="terms"
            checked={form.values.terms}
            onChange={form.set('terms')}
            aria-invalid={form.errors.terms ? true : undefined}
            aria-describedby={form.errors.terms ? 'terms-error' : undefined}
            label="I agree to the Terms of Service and Privacy Policy"
          />
          {form.errors.terms && <p id="terms-error" role="alert" className="reg-error">{form.errors.terms}</p>}
        </div>
        <Button type="submit" size="lg" loading={loading} className="register-submit w-full">
          {!loading && <UserPlus aria-hidden="true" />} Create Account
        </Button>
      </form>
      <p className="login-register">
        Already have an account?<Link to="/login">Sign In <ArrowRight aria-hidden="true" /></Link>
      </p>
    </>
  );
}

/** Registration input box: icon, divider, then the label above the input (as in the design). */
function BoxField({ id, label, icon: Icon, error, hint, trailing, children }) {
  return (
    <div className="reg-field">
      <div
        className={cn('reg-box', error && 'reg-box-invalid')}
        onMouseDown={(e) => { if (!e.target.closest('input, button, label')) { e.preventDefault(); document.getElementById(id)?.focus(); } }}
      >
        <Icon className="reg-box-icon" aria-hidden="true" />
        <span className="reg-box-divider" aria-hidden="true" />
        <div className="reg-box-body">
          <label htmlFor={id}>{label}</label>
          {children}
        </div>
        {trailing}
      </div>
      {hint && !error && <p id={`${id}-hint`} className="reg-hint">{hint}</p>}
      {error && <p id={`${id}-error`} role="alert" className="reg-error">{error}</p>}
    </div>
  );
}

function BoxPasswordField({ id, label, placeholder, value, onChange, error, hint, autoComplete, children }) {
  const [visible, setVisible] = useState(false);
  return (
    <div>
      <BoxField
        id={id}
        label={label}
        icon={Lock}
        error={error}
        hint={hint}
        trailing={
          <button type="button" onClick={() => setVisible((v) => !v)} aria-label={visible ? `Hide ${label.toLowerCase()}` : `Show ${label.toLowerCase()}`} aria-pressed={visible} className="reg-eye">
            {visible ? <EyeOff /> : <Eye />}
          </button>
        }
      >
        <input {...fieldA11y(id, error, hint)} className="reg-input" type={visible ? 'text' : 'password'} autoComplete={autoComplete} placeholder={placeholder} value={value} onChange={onChange} />
      </BoxField>
      {children}
    </div>
  );
}

// ---------------------------------------------------------------- Forgot password
export function ForgotPasswordPage() {
  useDocumentTitle('Forgot password');
  const [loading, setLoading] = useState(false);
  const [sentTo, setSentTo] = useState('');
  const form = useForm({ email: '' }, (v) => ({ email: validateEmail(v.email) }));

  const submit = async (e) => {
    e.preventDefault();
    if (!form.check()) return;
    setLoading(true);
    try { await forgotPassword(form.values.email.trim()); setSentTo(form.values.email.trim()); }
    catch { setSentTo(form.values.email.trim()); }
    finally { setLoading(false); }
  };

  if (sentTo) {
    return (
      <div className="text-center">
        <span className="mx-auto mb-5 flex size-12 items-center justify-center rounded-2xl bg-success-soft text-success-text">
          <MailCheck className="size-6" aria-hidden="true" />
        </span>
        <AuthHeading
          title="Check your inbox"
          description={`If an account exists for ${sentTo}, a password reset link is on its way. The link expires in 30 minutes.`}
        />
        <p className="mb-6 text-small text-muted-foreground">If the email matches an account, a reset link has been sent.</p>
        <ButtonLink to="/login" variant="outline" className="w-full">
          <ArrowLeft /> Back to sign in
        </ButtonLink>
      </div>
    );
  }

  return (
    <>
      <AuthHeading title="Forgot your password?" description="Enter the email you signed up with and we'll send you a reset link." />
      <form onSubmit={submit} noValidate className="flex flex-col gap-4">
        <Field id="email" label="Email" error={form.errors.email}>
          <Input {...fieldA11y('email', form.errors.email)} icon={Mail} type="email" inputSize="lg" autoComplete="email" placeholder="you@example.com" value={form.values.email} onChange={form.set('email')} />
        </Field>
        <Button type="submit" size="lg" loading={loading} className="mt-2 w-full">
          Send reset link
        </Button>
      </form>
      <p className="mt-6 text-center">
        <Link to="/login" className="inline-flex items-center gap-1.5 text-body font-medium text-muted-foreground hover:text-foreground">
          <ArrowLeft className="size-4" /> Back to sign in
        </Link>
      </p>
    </>
  );
}

// ---------------------------------------------------------------- Reset password (UI only)
export function ResetPasswordPage() {
  useDocumentTitle('Reset password');
  const [done, setDone] = useState(false);
  const [loading, setLoading] = useState(false);
  const form = useForm({ password: '', confirm: '' }, (v) => ({
    password: validatePassword(v.password),
    confirm: v.confirm !== v.password ? 'Passwords do not match.' : '',
  }));

  const submit = async (e) => {
    e.preventDefault();
    if (!form.check()) return;
    setLoading(true);
    try { const params = new URLSearchParams(window.location.search); await resetPassword(params.get('token') ?? '', form.values.password, form.values.confirm); setDone(true); }
    catch (error) { form.setServerError(errorMessage(error)); }
    finally { setLoading(false); }
  };

  if (done) {
    return (
      <>
        <AuthHeading title="Password updated" description="Your password has been reset. Sign in with your new password." />
        <ButtonLink to="/login" className="w-full">
          Go to sign in
        </ButtonLink>
      </>
    );
  }

  return (
    <>
      <AuthHeading title="Choose a new password" description="Use at least 8 characters with a letter and a number." />
      {form.serverError && <p role="alert" className="mb-4 text-small text-destructive-text">{form.serverError}</p>}
      <form onSubmit={submit} noValidate className="flex flex-col gap-4">
        <Field id="password" label="New password" error={form.errors.password}>
          <PasswordInput id="password" value={form.values.password} onChange={form.set('password')} error={form.errors.password} autoComplete="new-password" />
          <StrengthMeter password={form.values.password} />
        </Field>
        <Field id="confirm" label="Confirm new password" error={form.errors.confirm}>
          <PasswordInput id="confirm" value={form.values.confirm} onChange={form.set('confirm')} error={form.errors.confirm} autoComplete="new-password" />
        </Field>
        <Button type="submit" size="lg" loading={loading} className="mt-2 w-full">
          Reset password
        </Button>
      </form>
    </>
  );
}
