import { Check } from 'lucide-react';
import { Input } from '@/components/ui';
import { COLOR_PALETTE } from '@/lib/constants';
import { readableTextColor } from '@/lib/format';
import { cn } from '@/lib/cn';

/**
 * Palette swatches plus a custom hex input.
 * @param {{ value: string, onChange: (hex: string) => void, id: string, invalid?: boolean }} props
 */
export function ColorPicker({ value, onChange, id, invalid, describedBy }) {
  const normalized = value?.toUpperCase();
  return (
    <div className="flex flex-col gap-3">
      <div role="radiogroup" aria-label="Colour palette" className="flex flex-wrap gap-2">
        {COLOR_PALETTE.map((color) => {
          const selected = normalized === color;
          return (
            <button
              key={color}
              type="button"
              role="radio"
              aria-checked={selected}
              aria-label={color}
              onClick={() => onChange(color)}
              className={cn(
                'flex size-8 items-center justify-center rounded-full ring-offset-2 ring-offset-popover transition-transform hover:scale-110',
                selected && 'ring-2 ring-foreground/70',
              )}
              style={{ backgroundColor: color }}
            >
              {selected && <Check className="size-4" style={{ color: readableTextColor(color) }} aria-hidden="true" />}
            </button>
          );
        })}
      </div>
      <div className="flex items-center gap-2">
        <span className="size-9 shrink-0 rounded-lg border border-border" style={{ backgroundColor: /^#[0-9A-F]{6}$/i.test(value) ? value : 'transparent' }} aria-hidden="true" />
        <Input
          id={id}
          value={value}
          onChange={(e) => onChange(e.target.value.trim())}
          maxLength={7}
          placeholder="#4F46E5"
          aria-invalid={invalid || undefined}
          aria-describedby={describedBy}
          className="font-mono uppercase sm:max-w-40"
        />
      </div>
    </div>
  );
}
