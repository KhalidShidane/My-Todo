import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Bot, CircleAlert, CircleCheck, Cpu, GraduationCap, Timer } from 'lucide-react';
import { Badge, Button, Card, CardContent, CardHeader, EmptyState, Skeleton, Table, TBody, TD, TH, THead, TR } from '@/components/ui';
import { StatCard } from '@/components/common/StatCard';
import { ChartCard } from '@/components/charts/ChartCard';
import { CompletedTrendArea } from '@/components/charts/Charts';
import { apiClient, errorMessage } from '@/services/apiClient';
import { formatRelativeTime } from '@/lib/dates';
import { AdminHeader } from './AdminPages';

const FEATURE_LABELS = { study_plan_create: 'Plan generation', study_plan_regenerate: 'Regeneration', study_plan_adjust: 'Adjustment' };
const fmt = (n) => (n ?? 0).toLocaleString('en-US');

/**
 * AI operations for the Super Admin: provider status, request volume, errors and tokens. Only
 * aggregate metadata is shown; students' plan content is never loaded here.
 */
export function AdminAiPage() {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const load = useCallback(() => {
    setError('');
    apiClient.get('/admin/ai-usage').then(({ data: body }) => setData(body.data)).catch((e) => setError(errorMessage(e)));
  }, []);
  useEffect(() => { load(); }, [load]);
  const loading = !data && !error;
  const series = (data?.trend ?? []).map((d) => ({ ...d, label: new Date(`${d.date}T00:00:00`).toLocaleDateString('en-US', { month: 'short', day: 'numeric' }) }));
  const provider = data?.provider;

  return (
    <>
      <AdminHeader title="AI usage" crumb="AI usage" description="Provider status and aggregate AI Study Planner usage. Plan contents stay private to each user." />
      {error && (
        <Card className="mb-6 flex flex-wrap items-center justify-between gap-3 p-5">
          <p role="alert" className="text-small text-destructive-text">Could not load AI usage: {error}</p>
          <Button variant="outline" onClick={load}>Try again</Button>
        </Card>
      )}
      <Card className="mb-6">
        <CardHeader title="Provider" icon={Bot} description="Configured on the server through environment variables. Keys are never sent to the browser." />
        <CardContent className="flex flex-wrap items-center gap-3">
          {loading ? <Skeleton className="h-6 w-64" /> : provider && (
            <>
              <Badge variant={provider.configured ? 'success' : 'warning'} icon={provider.configured ? CircleCheck : CircleAlert}>{provider.configured ? 'Configured' : 'Not configured'}</Badge>
              <Badge variant={provider.enabled ? 'primary' : 'neutral'}>{provider.enabled ? 'Enabled for users' : 'Disabled by admin'}</Badge>
              {provider.provider && <span className="text-small text-muted-foreground">Provider: <span className="font-medium text-foreground">{provider.provider}</span></span>}
              {provider.model && <span className="text-small text-muted-foreground">Model: <span className="font-mono text-foreground">{provider.model}</span></span>}
              <span className="text-small text-muted-foreground">Limit: {fmt(provider.dailyRequestsPerUser)} requests per user per 24 h</span>
              <Link to="/admin/settings" className="text-small font-medium text-primary-text hover:underline">Change AI settings</Link>
            </>
          )}
          {!loading && provider && !provider.configured && (
            <p className="w-full text-small text-muted-foreground">
              {provider.keyVariable
                ? <>Set <code className="font-mono">{provider.keyVariable}</code> in the API environment and restart the server.</>
                : <>AI is switched off with <code className="font-mono">AI_PROVIDER=none</code>.</>}
              {' '}To choose a provider, set <code className="font-mono">AI_PROVIDER</code> to <code className="font-mono">gemini</code> or <code className="font-mono">anthropic</code>. See docs/STUDY-PLANNER.md.
            </p>
          )}
        </CardContent>
      </Card>
      <section aria-label="AI statistics" className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        <StatCard label="Study plans" value={data && fmt(data.studyPlans.total)} icon={GraduationCap} tone="primary" loading={loading} hint={data && `${fmt(data.studyPlans.active)} active`} />
        <StatCard label="AI requests" value={data && fmt(data.requests.total)} icon={Cpu} loading={loading} hint={data && `${fmt(data.requests.last7Days)} in the last 7 days`} />
        <StatCard label="AI errors" value={data && fmt(data.requests.errors)} icon={CircleAlert} tone={data?.requests.errors ? 'destructive' : 'neutral'} loading={loading} hint={data && (data.requests.total ? `${Math.round((data.requests.errors / data.requests.total) * 100)}% of requests` : 'No requests yet')} />
        <StatCard label="Average latency" value={data && `${(data.requests.avgLatencyMs / 1000).toFixed(1)} s`} icon={Timer} loading={loading} hint={data && `${fmt(data.requests.inputTokens + data.requests.outputTokens)} tokens in total`} />
      </section>
      <div className="mt-6 grid gap-6 lg:grid-cols-3">
        <ChartCard className="lg:col-span-2" title="AI requests" description="Requests per day, last 30 days" loading={loading} summary={`${fmt(series.reduce((n, d) => n + d.requests, 0))} requests and ${fmt(series.reduce((n, d) => n + d.errors, 0))} errors in the last 30 days.`} table={{ columns: ['Day', 'Requests', 'Errors'], rows: series.map((d) => [d.label, d.requests, d.errors]) }}>
          {series.length ? <CompletedTrendArea data={series} dataKey="requests" name="Requests" /> : <EmptyState compact icon={Cpu} title="No AI requests yet" description="Requests appear here once users generate study plans." />}
        </ChartCard>
        <Card className="overflow-hidden">
          <CardHeader title="By feature" description="All-time requests and errors" />
          <CardContent>
            {loading ? <Skeleton className="h-32" /> : data.byFeature.length ? (
              <ul className="flex flex-col gap-3">
                {data.byFeature.map((f) => (
                  <li key={f.feature} className="flex items-center justify-between gap-3 text-sm">
                    <span className="text-foreground">{FEATURE_LABELS[f.feature] ?? f.feature}</span>
                    <span className="tabular text-muted-foreground">{fmt(f.requests)} <span className="text-destructive-text">{f.errors ? `· ${fmt(f.errors)} errors` : ''}</span></span>
                  </li>
                ))}
              </ul>
            ) : <p className="text-small text-muted-foreground">No requests yet.</p>}
          </CardContent>
        </Card>
        <Card className="overflow-hidden lg:col-span-3">
          <CardHeader title="Recent AI errors" description="Error codes only; no prompts or plan content are stored." />
          <CardContent className="p-0 pt-3">
            {loading ? <Skeleton className="m-5 h-24" /> : data.recentErrors.length ? (
              <Table>
                <THead><TR><TH>When</TH><TH>Feature</TH><TH>Code</TH><TH>Model</TH><TH className="text-right">Latency</TH></TR></THead>
                <TBody>
                  {data.recentErrors.map((e) => (
                    <TR key={e.id}>
                      <TD>{formatRelativeTime(e.createdAt)}</TD>
                      <TD>{FEATURE_LABELS[e.feature] ?? e.feature}</TD>
                      <TD><Badge variant="destructive">{e.code}</Badge></TD>
                      <TD className="font-mono text-xs">{e.model ?? '—'}</TD>
                      <TD className="text-right tabular">{(e.latencyMs / 1000).toFixed(1)} s</TD>
                    </TR>
                  ))}
                </TBody>
              </Table>
            ) : <p className="px-5 pb-5 text-small text-muted-foreground">No AI errors recorded.</p>}
            {!loading && data.errorsByCode.length > 0 && (
              <p className="border-t border-border px-5 py-3 text-small text-muted-foreground">Last 30 days: {data.errorsByCode.map((x) => `${x.code} (${x.count})`).join(', ')}</p>
            )}
          </CardContent>
        </Card>
      </div>
    </>
  );
}
