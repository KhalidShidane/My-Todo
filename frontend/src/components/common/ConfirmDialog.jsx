import { useState } from 'react';
import { Button, Dialog, Field, Input } from '@/components/ui';

/**
 * Standard destructive confirmation. Optional typed confirmation and radio choices.
 * @param {{ open: boolean, onClose: () => void, onConfirm: (choice?: string) => void, title: string,
 *   description?: React.ReactNode, confirmLabel?: string, requireText?: string, requirePassword?: boolean, extraContent?: React.ReactNode,
 *   choices?: Array<{ value: string, label: string, description?: string }>, defaultChoice?: string }} props
 */
export function ConfirmDialog({
  open,
  onClose,
  onConfirm,
  title,
  description,
  confirmLabel = 'Delete',
  requireText,
  requirePassword = false,
  extraContent,
  choices,
  defaultChoice,
  variant = 'destructive',
}) {
  return (
    <Dialog open={open} onClose={onClose} title={title} size="sm">
      {open && (
        <ConfirmBody
          onClose={onClose}
          onConfirm={onConfirm}
          description={description}
          confirmLabel={confirmLabel}
          requireText={requireText}
          requirePassword={requirePassword}
          extraContent={extraContent}
          choices={choices}
          defaultChoice={defaultChoice}
          variant={variant}
        />
      )}
    </Dialog>
  );
}

function ConfirmBody({ onClose, onConfirm, description, confirmLabel, requireText, requirePassword, extraContent, choices, defaultChoice, variant }) {
  const [typed, setTyped] = useState('');
  const [password, setPassword] = useState('');
  const [choice, setChoice] = useState(defaultChoice ?? choices?.[0]?.value);
  const blocked = (requireText && typed !== requireText) || (requirePassword && !password);

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (!blocked) onConfirm(choice, password);
      }}
      className="flex flex-col gap-4"
    >
      {description && <div className="text-body text-muted-foreground">{description}</div>}
      {extraContent}
      {requirePassword && <Field id="confirm-password" label="Current password"><Input id="confirm-password" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} /></Field>}
      {choices && (
        <fieldset className="flex flex-col gap-2">
          <legend className="sr-only">Choose an option</legend>
          {choices.map((c) => (
            <label
              key={c.value}
              className="flex cursor-pointer items-start gap-3 rounded-lg border border-border p-3 has-[:checked]:border-primary has-[:checked]:bg-primary-soft/50"
            >
              <input
                type="radio"
                name="confirm-choice"
                value={c.value}
                checked={choice === c.value}
                onChange={() => setChoice(c.value)}
                className="mt-1 accent-[var(--primary)]"
              />
              <span>
                <span className="block text-sm font-medium text-foreground">{c.label}</span>
                {c.description && <span className="block text-small text-muted-foreground">{c.description}</span>}
              </span>
            </label>
          ))}
        </fieldset>
      )}
      {requireText && (
        <Field id="confirm-text" label={`Type ${requireText} to confirm`}>
          <Input id="confirm-text" value={typed} onChange={(e) => setTyped(e.target.value)} autoComplete="off" />
        </Field>
      )}
      <div className="flex flex-col-reverse gap-2 pt-2 sm:flex-row sm:justify-end">
        <Button variant="outline" onClick={onClose}>
          Cancel
        </Button>
        <Button type="submit" variant={variant} disabled={blocked}>
          {confirmLabel}
        </Button>
      </div>
    </form>
  );
}
