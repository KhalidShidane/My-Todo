import { Monitor, Moon, Sun } from 'lucide-react';
import { DropdownMenu } from '@/components/ui';
import { useTheme } from '@/hooks/useTheme';
import { cn } from '@/lib/cn';

const LABELS = { light: 'Light', dark: 'Dark', system: 'System' };

/** Top-bar theme menu: Light / Dark / System. Applies instantly and persists. */
export function ThemeToggle({ className }) {
  const { theme, resolvedTheme, setTheme } = useTheme();
  const Icon = resolvedTheme === 'dark' ? Moon : Sun;
  return (
    <DropdownMenu
      className={className}
      widthClass="w-40"
      trigger={(props) => (
        <button
          type="button"
          {...props}
          className="inline-flex size-9 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
          aria-label={`Theme: ${LABELS[theme]}. Change theme`}
        >
          <Icon className="size-[18px]" />
        </button>
      )}
      items={[
        { label: 'Light', icon: Sun, onSelect: () => setTheme('light') },
        { label: 'Dark', icon: Moon, onSelect: () => setTheme('dark') },
        { label: 'System', icon: Monitor, onSelect: () => setTheme('system') },
      ].map((item) => ({ ...item, description: theme === item.label.toLowerCase() ? 'Current' : undefined }))}
    />
  );
}

/** Three-option theme picker used in Settings → Appearance. */
export function ThemePicker() {
  const { theme, setTheme } = useTheme();
  const options = [
    { value: 'light', label: 'Light', icon: Sun, preview: 'bg-white border-zinc-200', bar: 'bg-zinc-200' },
    { value: 'dark', label: 'Dark', icon: Moon, preview: 'bg-zinc-900 border-zinc-700', bar: 'bg-zinc-700' },
    { value: 'system', label: 'System', icon: Monitor, preview: 'bg-gradient-to-r from-white from-50% to-zinc-900 to-50% border-zinc-300', bar: 'bg-zinc-400' },
  ];
  return (
    <div role="radiogroup" aria-label="Theme" className="grid grid-cols-1 gap-3 sm:grid-cols-3">
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="radio"
          aria-checked={theme === o.value}
          onClick={() => setTheme(o.value)}
          className={cn(
            'rounded-xl border p-3 text-left transition-[border-color,box-shadow]',
            theme === o.value ? 'border-primary ring-3 ring-primary/15' : 'border-border hover:border-input',
          )}
        >
          <span className={cn('flex h-16 flex-col gap-1.5 rounded-lg border p-2.5', o.preview)} aria-hidden="true">
            <span className={cn('h-1.5 w-1/2 rounded-full', o.bar)} />
            <span className={cn('h-1.5 w-3/4 rounded-full', o.bar)} />
          </span>
          <span className="mt-2.5 flex items-center gap-2 text-sm font-medium text-foreground">
            <o.icon className="size-4 text-muted-foreground" aria-hidden="true" />
            {o.label}
          </span>
        </button>
      ))}
    </div>
  );
}
