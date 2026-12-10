import { memo } from 'react';
import { Area, AreaChart, Bar, BarChart, CartesianGrid, Cell, Legend, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { PRIORITY_LABELS } from '@/lib/constants';
import { chartDefaults, useChartColors } from './ChartCard';

// Mark specs (dataviz guidance): thin marks, 4px rounded data ends, 2px lines, recessive grid,
// legend for ≥ 2 series, hover tooltips, colours from the validated palette.

/** Created vs completed per bucket. @param {{ data: Array<{ label, created, completed }> }} props */
function CreatedCompletedBarsBase({ data }) {
  const colors = useChartColors();
  const d = chartDefaults(colors);
  return (
    <ResponsiveContainer width="100%" height="100%">
      <BarChart data={data} margin={{ top: 8, right: 8, left: -18, bottom: 0 }} barGap={2} barCategoryGap="28%">
        <CartesianGrid {...d.grid} />
        <XAxis dataKey="label" {...d.axis} interval="preserveStartEnd" minTickGap={12} />
        <YAxis {...d.axis} allowDecimals={false} width={44} />
        <Tooltip {...d.tooltip} />
        <Legend {...d.legend} />
        <Bar dataKey="completed" name="Completed" fill={colors.series1} radius={[4, 4, 0, 0]} maxBarSize={18} />
        <Bar dataKey="created" name="Created" fill={colors.series2} radius={[4, 4, 0, 0]} maxBarSize={18} />
      </BarChart>
    </ResponsiveContainer>
  );
}

/** Single-series trend (tasks completed over time). */
function CompletedTrendAreaBase({ data, dataKey = 'completed', name = 'Completed', unit = '' }) {
  const colors = useChartColors();
  const d = chartDefaults(colors);
  const gradientId = `fill-${dataKey}-${colors.theme}`;
  return (
    <ResponsiveContainer width="100%" height="100%">
      <AreaChart data={data} margin={{ top: 8, right: 8, left: -18, bottom: 0 }}>
        <defs>
          <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={colors.series1} stopOpacity={0.22} />
            <stop offset="100%" stopColor={colors.series1} stopOpacity={0} />
          </linearGradient>
        </defs>
        <CartesianGrid {...d.grid} />
        <XAxis dataKey="label" {...d.axis} interval="preserveStartEnd" minTickGap={16} />
        <YAxis {...d.axis} allowDecimals={false} width={44} unit={unit} />
        <Tooltip {...d.tooltip} cursor={{ stroke: colors.text, strokeWidth: 1, strokeDasharray: '3 3' }} />
        <Area
          type="monotone"
          dataKey={dataKey}
          name={name}
          unit={unit}
          stroke={colors.series1}
          strokeWidth={2}
          fill={`url(#${gradientId})`}
          dot={false}
          activeDot={{ r: 4, strokeWidth: 2, stroke: colors.surface }}
        />
      </AreaChart>
    </ResponsiveContainer>
  );
}

/** Priority mix as a donut with a centre total. Priority colours are validated for both themes. */
function PriorityDonutBase({ data }) {
  const colors = useChartColors();
  const d = chartDefaults(colors);
  const total = data.reduce((sum, x) => sum + x.count, 0);
  const rows = data.map((x) => ({ name: PRIORITY_LABELS[x.key], value: x.count, color: colors[x.key] }));
  return (
    <div className="flex h-full flex-col items-center gap-4 sm:flex-row">
      <div className="relative h-full min-h-40 w-full flex-1">
        <ResponsiveContainer width="100%" height="100%">
          <PieChart>
            <Tooltip {...d.tooltip} />
            <Pie data={rows} dataKey="value" nameKey="name" innerRadius="62%" outerRadius="90%" paddingAngle={2} stroke={colors.surface} strokeWidth={2}>
              {rows.map((r) => (
                <Cell key={r.name} fill={r.color} />
              ))}
            </Pie>
          </PieChart>
        </ResponsiveContainer>
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
          <span className="text-2xl font-semibold text-foreground tabular">{total}</span>
          <span className="text-xs text-muted-foreground">tasks</span>
        </div>
      </div>
      {/* Direct labels (relief for the light-mode contrast warning) */}
      <ul className="grid w-full grid-cols-2 gap-2 sm:w-36 sm:grid-cols-1">
        {rows.map((r) => (
          <li key={r.name} className="flex items-center gap-2 text-sm">
            <span className="size-2.5 shrink-0 rounded-full" style={{ backgroundColor: r.color }} aria-hidden="true" />
            <span className="flex-1 text-muted-foreground">{r.name}</span>
            <span className="font-medium text-foreground tabular">{r.value}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

function AccountStatusDonutBase({ data }) {
  const colors = useChartColors();
  const d = chartDefaults(colors);
  const total = data.reduce((sum, row) => sum + row.value, 0);
  return (
    <div className="flex h-full flex-col items-center gap-4 sm:flex-row">
      <div className="relative h-full min-h-40 w-full flex-1">
        <ResponsiveContainer width="100%" height="100%">
          <PieChart>
            <Tooltip {...d.tooltip} />
            <Pie data={data} dataKey="value" nameKey="name" innerRadius="62%" outerRadius="90%" paddingAngle={2} stroke={colors.surface} strokeWidth={2}>
              {data.map((row) => <Cell key={row.name} fill={row.color} />)}
            </Pie>
          </PieChart>
        </ResponsiveContainer>
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
          <span className="text-2xl font-semibold text-foreground tabular">{total}</span>
          <span className="text-xs text-muted-foreground">accounts</span>
        </div>
      </div>
      <ul className="grid w-full grid-cols-2 gap-2 sm:w-36 sm:grid-cols-1">
        {data.map((row) => <li key={row.name} className="flex items-center gap-2 text-sm"><span className="size-2.5 shrink-0 rounded-full" style={{ backgroundColor: row.color }} aria-hidden="true" /><span className="flex-1 text-muted-foreground">{row.name}</span><span className="font-medium text-foreground tabular">{row.value}</span></li>)}
      </ul>
    </div>
  );
}

/** Horizontal bars for project distributions. Bars use each entity's own colour. */
function DistributionBarsBase({ data, seriesName = 'Tasks' }) {
  const colors = useChartColors();
  const d = chartDefaults(colors);
  return (
    <ResponsiveContainer width="100%" height="100%">
      <BarChart data={data} layout="vertical" margin={{ top: 0, right: 16, left: 0, bottom: 0 }} barCategoryGap="30%">
        <CartesianGrid {...d.grid} horizontal={false} vertical />
        <XAxis type="number" {...d.axis} allowDecimals={false} />
        <YAxis type="category" dataKey="name" {...d.axis} width={110} />
        <Tooltip {...d.tooltip} />
        <Bar dataKey="count" name={seriesName} radius={[0, 4, 4, 0]} maxBarSize={16}>
          {data.map((row) => (
            <Cell key={row.name} fill={row.color ?? colors.series1} />
          ))}
        </Bar>
      </BarChart>
    </ResponsiveContainer>
  );
}

/** Weekly completion rate (%) bars — single series, no legend. */
function CompletionRateBarsBase({ data }) {
  const colors = useChartColors();
  const d = chartDefaults(colors);
  return (
    <ResponsiveContainer width="100%" height="100%">
      <BarChart data={data} margin={{ top: 8, right: 8, left: -18, bottom: 0 }} barCategoryGap="30%">
        <CartesianGrid {...d.grid} />
        <XAxis dataKey="label" {...d.axis} />
        <YAxis {...d.axis} domain={[0, 100]} unit="%" width={48} />
        <Tooltip {...d.tooltip} />
        <Bar dataKey="rate" name="Completion rate" unit="%" fill={colors.series1} radius={[4, 4, 0, 0]} maxBarSize={22} />
      </BarChart>
    </ResponsiveContainer>
  );
}

// Memoised so charts whose data did not change skip re-rendering (e.g. switching analytics granularity).
export const CreatedCompletedBars = memo(CreatedCompletedBarsBase);
export const CompletedTrendArea = memo(CompletedTrendAreaBase);
export const PriorityDonut = memo(PriorityDonutBase);
export const AccountStatusDonut = memo(AccountStatusDonutBase);
export const DistributionBars = memo(DistributionBarsBase);
export const CompletionRateBars = memo(CompletionRateBarsBase);
