import { useEffect, useRef, useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { useNavigate } from 'react-router-dom';
import { Camera, CalendarDays, Clock, KeyRound, Mail, Trash2 } from 'lucide-react';
import { Avatar, Button, Card, CardContent, CardHeader, Field, Input, Select, Textarea, fieldA11y } from '@/components/ui';
import { PageHeader } from '@/components/common/PageHeader';
import { profileUpdated } from '@/features/auth/authSlice';
import { toastShown } from '@/state/toastSlice';
import { LIMITS } from '@/lib/constants';
import { formatDate, formatRelativeTime } from '@/lib/dates';
import { isValid, validateMaxLength, validateName, validatePassword } from '@/lib/validation';
import { changePassword, updateProfile } from '@/services/workspaceApi';
import { errorMessage } from '@/services/apiClient';

const TIMEZONES = (() => {
  try {
    return Intl.supportedValuesOf('timeZone');
  } catch {
    return ['UTC'];
  }
})();

export function PasswordChangeForm() {
  const dispatch = useDispatch();
  const navigate = useNavigate();
  const [values, setValues] = useState({ current: '', next: '', confirm: '' });
  const [errors, setErrors] = useState({});
  const [loading, setLoading] = useState(false);

  const validate = (v) => ({
    current: v.current ? '' : 'Enter your current password.',
    next: validatePassword(v.next) || (v.next && v.next === v.current ? 'Choose a password different from the current one.' : ''),
    confirm: v.confirm === v.next ? '' : 'Passwords do not match.',
  });

  const submit = async (e) => {
    e.preventDefault();
    const result = validate(values);
    setErrors(result);
    if (!isValid(result)) return;
    setLoading(true);
    try {
      await changePassword(values.current, values.next, values.confirm);
      setValues({ current: '', next: '', confirm: '' });
      dispatch(toastShown({ title: 'Password updated', description: 'Other signed-in devices have been signed out.', variant: 'success' }));
      dispatch({ type: 'auth/signedOut' });
      navigate('/login', { replace: true });
    } catch (error) { setErrors((current) => ({ ...current, current: errorMessage(error) })); }
    finally { setLoading(false); }
  };
  const set = (field) => (e) => setValues((v) => ({ ...v, [field]: e.target.value }));

  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-4">
      <Field id="pw-current" label="Current password" error={errors.current}>
        <Input {...fieldA11y('pw-current', errors.current)} type="password" autoComplete="current-password" value={values.current} onChange={set('current')} />
      </Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field id="pw-next" label="New password" error={errors.next} hint="8+ characters, a letter and a number.">
          <Input {...fieldA11y('pw-next', errors.next, true)} type="password" autoComplete="new-password" value={values.next} onChange={set('next')} />
        </Field>
        <Field id="pw-confirm" label="Confirm new password" error={errors.confirm}>
          <Input {...fieldA11y('pw-confirm', errors.confirm)} type="password" autoComplete="new-password" value={values.confirm} onChange={set('confirm')} />
        </Field>
      </div>
      <p className="text-small text-muted-foreground">Changing your password signs you out of your other devices.</p>
      <div>
        <Button type="submit" loading={loading}>
          <KeyRound /> Update password
        </Button>
      </div>
    </form>
  );
}

export function ProfilePage() {
  const dispatch = useDispatch();
  const user = useSelector((s) => s.auth.user);
  const { dateFormat } = useSelector((s) => s.settings);
  const fileRef = useRef(null);
  const [values, setValues] = useState({ name: user.name, jobTitle: user.jobTitle ?? '', bio: user.bio ?? '', timezone: user.timezone ?? 'UTC' });
  const [avatarDraft, setAvatarDraft] = useState(user.avatarUrl ?? null);
  const [errors, setErrors] = useState({});
  const [avatarError, setAvatarError] = useState('');
  const [saveError, setSaveError] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setValues({ name: user.name, jobTitle: user.jobTitle ?? '', bio: user.bio ?? '', timezone: user.timezone ?? 'UTC' });
    setAvatarDraft(user.avatarUrl ?? null);
  }, [user.name, user.jobTitle, user.bio, user.timezone, user.avatarUrl]);

  const validate = (v) => ({
    name: validateName(v.name),
    jobTitle: validateMaxLength(v.jobTitle, 'Job title', LIMITS.jobTitle),
    bio: validateMaxLength(v.bio, 'Bio', LIMITS.bio),
  });
  const dirty = values.name !== user.name || values.jobTitle !== (user.jobTitle ?? '') || values.bio !== (user.bio ?? '') || values.timezone !== (user.timezone ?? 'UTC') || avatarDraft !== (user.avatarUrl ?? null);
  const set = (field) => (e) => setValues((v) => ({ ...v, [field]: e.target.value }));

  const save = async (e) => {
    e.preventDefault();
    const result = validate(values);
    setErrors(result);
    if (!isValid(result)) return;
    setSaving(true);
    setSaveError('');
    try {
      const changes = {
        name: values.name.trim(),
        jobTitle: values.jobTitle.trim(),
        bio: values.bio.trim(),
        timezone: values.timezone,
      };
      if (avatarDraft !== (user.avatarUrl ?? null)) changes.avatarUrl = avatarDraft;
      const savedProfile = await updateProfile(changes);
      dispatch(profileUpdated(savedProfile));
      dispatch(toastShown({ title: 'Profile updated', variant: 'success' }));
    } catch (error) {
      setSaveError(errorMessage(error));
    } finally {
      setSaving(false);
    }
  };

  const onAvatar = (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
      setAvatarError('Use a JPEG, PNG or WebP image.');
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setAvatarError('The image must be 5 MB or smaller.');
      return;
    }
    setAvatarError('');
    const reader = new FileReader();
    reader.onload = () => setAvatarDraft(typeof reader.result === 'string' ? reader.result : null);
    reader.onerror = () => setAvatarError('The image could not be read. Please try another file.');
    reader.readAsDataURL(file);
  };

  return (
    <>
      <PageHeader title="Profile" description="How you appear in Taskly." />
      <div className="grid gap-6 lg:grid-cols-3">
        <Card className="h-fit p-6 text-center">
          <div className="relative mx-auto w-fit">
            <Avatar name={user.name} src={user.avatarUrl} size="xl" />
            <button
              type="button"
              onClick={() => fileRef.current?.click()}
              className="absolute -right-1 -bottom-1 flex size-8 items-center justify-center rounded-full border-2 border-card bg-primary text-primary-foreground shadow-sm hover:bg-primary/90"
              aria-label="Upload a new avatar"
            >
              <Camera className="size-4" />
            </button>
            <input ref={fileRef} type="file" accept="image/jpeg,image/png,image/webp" className="sr-only" tabIndex={-1} aria-hidden="true" onChange={onAvatar} />
          </div>
          <h2 className="mt-4 text-section-title">{user.name}</h2>
          <p className="text-small text-muted-foreground">{user.jobTitle || 'No job title'}</p>
          {avatarError && <p role="alert" className="mt-2 text-small text-destructive-text">{avatarError}</p>}
          {avatarDraft && (
            <Button variant="ghost" size="sm" className="mt-2" onClick={() => setAvatarDraft(null)}>
              <Trash2 /> Remove avatar
            </Button>
          )}
          <dl className="mt-5 space-y-2.5 border-t border-border pt-5 text-left text-small">
            <div className="flex items-center gap-2 text-muted-foreground">
              <Mail className="size-4" aria-hidden="true" />
              <dt className="sr-only">Email</dt>
              <dd className="truncate text-foreground">{user.email}</dd>
            </div>
            <div className="flex items-center gap-2 text-muted-foreground">
              <CalendarDays className="size-4" aria-hidden="true" />
              <dt>Member since</dt>
              <dd className="ml-auto text-foreground">{formatDate(user.createdAt, dateFormat)}</dd>
            </div>
            <div className="flex items-center gap-2 text-muted-foreground">
              <Clock className="size-4" aria-hidden="true" />
              <dt>Last sign-in</dt>
              <dd className="ml-auto text-foreground">{formatRelativeTime(user.lastLoginAt)}</dd>
            </div>
          </dl>
        </Card>

        <div className="flex flex-col gap-6 lg:col-span-2">
          <Card>
            <CardHeader title="Personal information" description="Your name and details are only visible to you." />
            <CardContent>
              <form onSubmit={save} noValidate className="flex flex-col gap-4">
                <div className="grid gap-4 sm:grid-cols-2">
                  <Field id="profile-name" label="Full name" required error={errors.name}>
                    <Input {...fieldA11y('profile-name', errors.name)} value={values.name} onChange={set('name')} autoComplete="name" />
                  </Field>
                  <Field id="profile-email" label="Email" hint="Email changes will require verification (not available yet).">
                    <Input {...fieldA11y('profile-email', null, true)} value={user.email} readOnly disabled />
                  </Field>
                  <Field id="profile-job" label="Job title" error={errors.jobTitle}>
                    <Input {...fieldA11y('profile-job', errors.jobTitle)} value={values.jobTitle} onChange={set('jobTitle')} placeholder="e.g. Product designer" />
                  </Field>
                  <Field id="profile-tz" label="Time zone">
                    <Select id="profile-tz" value={values.timezone} onChange={set('timezone')} options={TIMEZONES.map((t) => ({ value: t, label: t.replaceAll('_', ' ') }))} />
                  </Field>
                </div>
                <Field id="profile-bio" label="Bio" error={errors.bio} hint={`${values.bio.length}/${LIMITS.bio}`}>
                  <Textarea {...fieldA11y('profile-bio', errors.bio, true)} rows={3} value={values.bio} onChange={set('bio')} />
                </Field>
                <div className="flex gap-2">
                  <Button type="submit" loading={saving} disabled={!dirty}>
                    Save changes
                  </Button>
                  <Button variant="ghost" disabled={!dirty || saving} onClick={() => { setValues({ name: user.name, jobTitle: user.jobTitle ?? '', bio: user.bio ?? '', timezone: user.timezone ?? 'UTC' }); setAvatarDraft(user.avatarUrl ?? null); setAvatarError(''); setSaveError(''); setErrors({}); }}>
                    Cancel
                  </Button>
                </div>
                {saveError && <p role="alert" className="text-small text-destructive-text">{saveError}</p>}
              </form>
            </CardContent>
          </Card>

          <Card>
            <CardHeader title="Change password" description="Use a strong password you don’t use anywhere else." />
            <CardContent>
              <PasswordChangeForm />
            </CardContent>
          </Card>
        </div>
      </div>
    </>
  );
}
