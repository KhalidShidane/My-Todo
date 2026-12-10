import { BookOpen, BrainCircuit, CircleAlert, ClipboardCheck, Dumbbell, GraduationCap, Loader2, RefreshCw, RotateCcw, Sparkles } from 'lucide-react';
import { Badge, Button, Card } from '@/components/ui';
import { cn } from '@/lib/cn';
import { PLAN_STATUS_LABELS, SESSION_TYPES, TOPIC_STATUS_LABELS, labelOf } from '../planUtils';

export const SESSION_TYPE_ICONS = { learning: BookOpen, practice: Dumbbell, revision: RotateCcw, quiz: ClipboardCheck, mock_exam: GraduationCap };

export function SessionTypeBadge({ type }) {
  return <Badge variant="outline" icon={SESSION_TYPE_ICONS[type] ?? BookOpen}>{labelOf(SESSION_TYPES, type)}</Badge>;
}

export function PlanStatusBadge({ status }) {
  const variant = { draft: 'neutral', active: 'primary', completed: 'success', archived: 'outline' }[status] ?? 'neutral';
  return <Badge variant={variant}>{PLAN_STATUS_LABELS[status] ?? status}</Badge>;
}

export function TopicStatusBadge({ status }) {
  const variant = { not_started: 'neutral', in_progress: 'primary', completed: 'success' }[status] ?? 'neutral';
  return <Badge variant={variant}>{TOPIC_STATUS_LABELS[status] ?? status}</Badge>;
}

/** Explains why AI generation is unavailable (not configured, disabled, or daily quota used). */
export function AiStatusNotice({ aiStatus, className }) {
  if (!aiStatus) return null;
  let message = null;
  if (!aiStatus.configured) message = 'AI plan generation is not set up on this server yet. Ask your administrator to configure an AI provider. You can still view and edit existing plans.';
  else if (!aiStatus.enabled) message = 'AI plan generation is currently turned off by the administrator. Existing plans keep working.';
  else if (aiStatus.usedToday >= aiStatus.dailyLimit) message = `You have used all ${aiStatus.dailyLimit} AI requests for the last 24 hours. Please try again later.`;
  if (!message) return null;
  return (
    <div role="status" className={cn('flex items-start gap-3 rounded-xl border border-warning/40 bg-warning-soft px-4 py-3 text-sm text-warning-text', className)}>
      <CircleAlert className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
      <p>{message}</p>
    </div>
  );
}

export const aiAvailable = (aiStatus) => Boolean(aiStatus?.configured && aiStatus.enabled && aiStatus.usedToday < aiStatus.dailyLimit);

const RUNNING_COPY = {
  study_plan_create: 'The AI is building your personalised schedule.',
  study_plan_regenerate: 'The AI is regenerating the rest of your schedule.',
  study_plan_adjust: 'The AI is preparing an adjusted schedule for you to review.',
};

// Title per failure type; the server supplies the user-safe explanation (generation.errorMessage).
const FAILURE_TITLES = {
  AI_UNAVAILABLE: 'The AI models are busy right now',
  AI_TIMEOUT: 'The AI took too long to respond',
  AI_RATE_LIMITED: 'Too many AI requests right now',
  AI_QUOTA_EXCEEDED: 'AI quota used up',
  AI_NETWORK_ERROR: 'Could not reach the AI provider',
  AI_AUTH_FAILED: 'AI API key problem',
  AI_BAD_REQUEST: 'AI configuration problem',
  AI_NOT_CONFIGURED: 'AI is not set up',
  AI_INVALID_OUTPUT: 'The AI returned an unusable plan',
  AI_OUTPUT_TRUNCATED: 'The plan was too large',
  AI_REFUSED: 'The AI declined this request',
  NO_STUDY_DAYS: 'No study days left',
};
// Retrying cannot fix these; an administrator (or a plan change) has to.
const NOT_RETRYABLE = new Set(['AI_AUTH_FAILED', 'AI_BAD_REQUEST', 'AI_NOT_CONFIGURED', 'AI_QUOTA_EXCEEDED']);

/** Background AI job state for a plan: running, or failed with a retry. */
export function GenerationBanner({ generation, onRetry, retrying }) {
  if (generation?.state === 'running') {
    return (
      <Card className="mb-6 flex items-center gap-4 border-primary/30 bg-primary-soft/40 p-5" aria-live="polite">
        <span className="relative flex size-10 shrink-0 items-center justify-center rounded-xl bg-primary-soft text-primary-text">
          <BrainCircuit className="size-5" aria-hidden="true" />
          <Loader2 className="absolute -right-1 -bottom-1 size-4 animate-spin text-primary" aria-hidden="true" />
        </span>
        <div className="min-w-0">
          <p className="font-medium text-foreground">{RUNNING_COPY[generation.kind] ?? 'The AI is working on your plan.'}</p>
          <p className="text-small text-muted-foreground">This usually takes under two minutes. You can leave this page; the plan keeps generating.</p>
        </div>
      </Card>
    );
  }
  if (generation?.state === 'failed') {
    return (
      <Card role="alert" className="mb-6 flex flex-wrap items-center gap-4 border-destructive/30 bg-destructive-soft/40 p-5">
        <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-destructive-soft text-destructive-text"><CircleAlert className="size-5" aria-hidden="true" /></span>
        <div className="min-w-0 flex-1">
          <p className="font-medium text-foreground">{FAILURE_TITLES[generation.errorCode] ?? 'The last AI request did not finish'}</p>
          <p className="text-small text-muted-foreground">{generation.errorMessage ?? 'Please try again.'}</p>
        </div>
        {onRetry && !NOT_RETRYABLE.has(generation.errorCode) && <Button variant="outline" onClick={onRetry} loading={retrying}><RefreshCw /> Try again</Button>}
      </Card>
    );
  }
  return null;
}

export function AiBadge() {
  return <Badge variant="primary" icon={Sparkles}>AI</Badge>;
}
