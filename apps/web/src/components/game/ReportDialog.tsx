'use client';

import { REPORT_REASONS, type ReportReason } from '@longtail/shared';
import { useEffect, useState, type FormEvent } from 'react';
import { Button } from '@/components/ui/Button';
import { Field, inputClass } from '@/components/ui/Field';
import { Modal } from '@/components/ui/Modal';
import { api } from '@/lib/api';
import { useSession } from '@/lib/session';
import { useUi } from '@/lib/ui';

export function ReportDialog({
  open,
  onClose,
  questionId,
  suggestion,
}: {
  open: boolean;
  onClose: () => void;
  questionId: string;
  /** A guess the player thinks should have counted. */
  suggestion?: string;
}) {
  const { token } = useSession();
  const { toast } = useUi();
  const [reason, setReason] = useState<ReportReason>('missing-answer');
  const [answerText, setAnswerText] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open) return;
    setReason(suggestion ? 'missing-answer' : 'other');
    setAnswerText(suggestion ?? '');
    setNote('');
  }, [open, suggestion]);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    try {
      await api('/reports', {
        token,
        body: { questionId, reason, ...(answerText.trim() ? { answerText: answerText.trim() } : {}), ...(note.trim() ? { note: note.trim() } : {}) },
      });
      toast('Thanks. A person will look at it.', 'success');
      onClose();
    } catch (err) {
      toast((err as Error).message, 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal open={open} onClose={onClose} title="Report a problem">
      <form onSubmit={submit} className="space-y-4">
        <fieldset className="space-y-1">
          <legend className="label mb-2">What is wrong?</legend>
          {REPORT_REASONS.map((r) => (
            <label key={r.id} className="flex cursor-pointer items-center gap-3 py-1">
              <input type="radio" name="reason" checked={reason === r.id} onChange={() => setReason(r.id)} className="h-4 w-4 accent-signal" />
              {r.label}
            </label>
          ))}
        </fieldset>
        {(reason === 'missing-answer' || reason === 'wrong-answer') && (
          <Field label="Which answer?">
            <input className={inputClass} value={answerText} onChange={(e) => setAnswerText(e.target.value)} maxLength={80} required />
          </Field>
        )}
        <Field label="Anything else" hint="optional">
          <textarea className={inputClass} rows={3} value={note} onChange={(e) => setNote(e.target.value)} maxLength={500} />
        </Field>
        <div className="flex justify-end gap-3">
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" busy={busy}>
            Send report
          </Button>
        </div>
      </form>
    </Modal>
  );
}
