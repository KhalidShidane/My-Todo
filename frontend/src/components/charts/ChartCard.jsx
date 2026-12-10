import { useState, useSyncExternalStore } from 'react';
import { Table2, ChartColumn } from 'lucide-react';
import { Card, Skeleton } from '@/components/ui';

function readColors() {
  const style = getComputedStyle(document.documentElement);
  const v = (name) => style.getPropertyValue(name).trim();
  return {
    series1: v('--chart-1'),
    series2: v('--chart-2'),
    low: v('--chart-low'),
    medium: v('--chart-medium'),
    high: v('--chart-high'),
    urgent: v('--chart-urgent'),
    success: v('--success'),
    destructive: v('--destructive'),
    grid: v('--chart-grid'),
    text: v('--muted-foreground'),
    foreground: v('--foreground'),
    surface: v('--card'),
    popover: v('--popover'),
    border: v('--border'),
    primary: v('--primary'),
    theme: document.documentElement.classList.contains('dark') ? 'dark' : 'light',
  };
}

// The theme class is applied to <html> in an effect, i.e. after React renders. Reading CSS
// variables during render would lag one theme behind, so colours are re-read whenever the
// <html> class / data-accent attributes actually change.
let cache = { key: null, value: null };
function getSnapshot() {
  const root = document.documentElement;
  const key = `${root.className}|${root.getAttribute('data-accent')}`;
  if (cache.key !== key) cache = { key, value: readColors() };
  return cache.value;
}
function subscribe(callback) {
  const observer = new MutationObserver(callback);
  observer.observe(document.documentElement, { attributes: true, attributeFilter: ['class', 'data-accent'] });
  return () => observer.disconnect();
}

/** Chart colours resolved from the validated CSS variables in styles/index.css, kept in sync with the theme. */
export function useChartColors() {
  return useSyncExternalStore(subscribe, getSnapshot);
}

/** Shared Recharts prop presets: recessive axes/grid, themed tooltip. */
export function chartDefaults(colors) {
  return {
    axis: { stroke: colors.grid, tick: { fill: colors.text, fontSize: 12 }, tickLine: false, axisLine: false },
    grid: { stroke: colors.grid, strokeDasharray: '0', vertical: false },
    tooltip: {
      cursor: { fill: colors.grid, opacity: 0.5 },
      contentStyle: {
        background: colors.popover,
        border: `1px solid ${colors.border}`,
        borderRadius: 10,
        boxShadow: '0 8px 24px -8px rgb(0 0 0 / 0.25)',
        fontSize: 12,
        color: colors.foreground,
      },
      labelStyle: { color: colors.foreground, fontWeight: 600, marginBottom: 4 },
      itemStyle: { color: colors.foreground, padding: 0 },
    },
    legend: { iconType: 'circle', iconSize: 8, wrapperStyle: { fontSize: 12, color: colors.text, paddingTop: 8 } },
  };
}

/**
 * Card wrapper for every chart: title, a one-line text summary (screen readers and quick reading),
 * and a "View as table" toggle (accessible alternative — NFR-A11Y-08).
 * @param {{ title: string, description?: string, summary: string, table: { columns: string[], rows: Array<Array<React.ReactNode>> },
 *   action?: React.ReactNode, loading?: boolean, height?: number }} props
 */
export function ChartCard({ title, description, summary, table, action, loading, height = 260, children, className }) {
  const [asTable, setAsTable] = useState(false);
  return (
    <Card className={className}>
      <div className="flex items-start justify-between gap-3 px-5 pt-5">
        <div className="min-w-0">
          <h2 className="text-section-title text-foreground">{title}</h2>
          {description && <p className="mt-0.5 text-small text-muted-foreground">{description}</p>}
        </div>
        <div className="flex shrink-0 items-center gap-2">
          {action}
          {table && (
            <button
              type="button"
              onClick={() => setAsTable((v) => !v)}
              aria-pressed={asTable}
              aria-label={asTable ? `Show ${title} as chart` : `Show ${title} as table`}
              className="inline-flex size-8 items-center justify-center rounded-md text-muted-foreground hover:bg-accent hover:text-foreground"
            >
              {asTable ? <ChartColumn className="size-4" /> : <Table2 className="size-4" />}
            </button>
          )}
        </div>
      </div>
      <div className="px-3 pt-3 pb-4 sm:px-4">
        {loading ? (
          <Skeleton className="mx-2" style={{ height }} />
        ) : asTable ? (
          <div className="scrollbar-thin overflow-auto px-2" style={{ maxHeight: height + 40 }}>
            <table className="w-full text-sm">
              <caption className="sr-only">{title}</caption>
              <thead>
                <tr className="border-b border-border text-left">
                  {table.columns.map((c, i) => (
                    <th key={c} scope="col" className={`py-2 text-xs font-medium text-muted-foreground ${i > 0 ? 'text-right' : ''}`}>
                      {c}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {table.rows.map((row) => (
                  <tr key={String(row[0])}>
                    {row.map((cell, i) => (
                      <td key={i} className={`py-1.5 ${i > 0 ? 'text-right tabular' : 'text-foreground'}`}>
                        {cell}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <figure className="m-0">
            <div style={{ height }} role="img" aria-label={`${title}. ${summary}`}>
              {children}
            </div>
            <figcaption className="sr-only">{summary}</figcaption>
          </figure>
        )}
        {!loading && summary && <p className="mt-2 px-2 text-small text-muted-foreground" aria-hidden="true">{summary}</p>}
      </div>
    </Card>
  );
}
