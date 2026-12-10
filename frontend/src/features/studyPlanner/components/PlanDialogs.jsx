import { useState } from 'react';
import { RefreshCw } from 'lucide-react';
import { Button, Checkbox, Dialog } from '@/components/ui';
import { ConfirmDialog } from '@/components/common/ConfirmDialog';

/** Confirmation before replacing the remaining schedule with a new AI generation. */
export function RegenerateDialog({ plan, onClose, onConfirm }) {
  const [preserveEdits, setPreserveEdits] = useState(true);
  const [busy, setBusy] = useState(false);
  const confirm = async () => {
    setBusy(true);
    await onConfirm(preserveEdits);
    setBusy(false);
  };
  return (
    <Dialog
      open={Boolean(plan)}
      onClose={onClose}
      title="Regenerate this plan?"
      description={plan?.title}
      footer={<><Button variant="outline" onClick={onClose}>Cancel</Button><Button onClick={confirm} loading={busy}><RefreshCw /> Regenerate</Button></>}
    >
      <div className="flex flex-col gap-4 text-body text-muted-foreground">
        <p>The AI will rebuild the remaining schedule from your current inputs. Pending sessions may be replaced with new ones.</p>
        <ul className="list-disc space-y-1 pl-5 text-small">
          <li>Completed and in-progress sessions are always kept.</li>
          <li>Sessions you added to My Tasks are kept, and no tasks are deleted.</li>
        </ul>
        <Checkbox
          id="preserve-edits"
          checked={preserveEdits}
          onChange={(e) => setPreserveEdits(e.target.checked)}
          label={<span className="text-sm font-medium text-foreground">Keep sessions I edited, added or wrote notes on</span>}
          description="Turn this off to let the AI replace your manual changes too."
        />
      </div>
    </Dialog>
  );
}

/** Destructive confirmation that lets the user decide what happens to linked tasks. */
export function DeletePlanDialog({ plan, onClose, onConfirm }) {
  return (
    <ConfirmDialog
      open={Boolean(plan)}
      onClose={onClose}
      onConfirm={(choice) => onConfirm(choice)}
      title="Delete this study plan?"
      description={<>“{plan?.title}” and all of its sessions and topics will be permanently deleted.</>}
      choices={[
        { value: 'keep', label: 'Keep tasks in My Tasks', description: 'Tasks created from this plan stay as regular tasks.' },
        { value: 'delete', label: 'Delete tasks too', description: 'Tasks created from this plan are deleted as well.' },
      ]}
      defaultChoice="keep"
      confirmLabel="Delete plan"
    />
  );
}
