'use client';

import { REPORT_REASONS, TIERS, type AdminQuestion, type AdminReport, type TierId } from '@longtail/shared';
import { useState } from 'react';
import { Button } from '@/components/ui/Button';
import { inputClass } from '@/components/ui/Field';
import { Modal } from '@/components/ui/Modal';
import { Empty, ErrorState, Loading } from '@/components/ui/States';
import { formatDate } from '@/lib/format';
import { useLoad } from '@/lib/hooks';
import { useUi } from '@/lib/ui';
import type { AdminCall } from './adminApi';
import { QuestionEditor } from './QuestionEditor';

function ReportRow({ report, call, done, edit }: { report: AdminReport; call: AdminCall; done: () => void; edit: (id: string) => void }) {
  const { toast } = useUi();
  const [tier, setTier] = useState<TierId>(4);
  const reason = REPORT_REASONS.find((r) => r.id === report.reason)?.label ?? report.reason;

  const close = (status: 'resolved' | 'dismissed') => call(`/reports/${report.id}`, { method: 'PATCH', body: { status } });
  const run = async (work: () => Promise<unknown>, message: string) => {
    try {
      await work();
      toast(message, 'success');
      done();
    } catch (err) {
      toast((err as Error).message, 'error');
    }
  };

  /** Rewrites the answer list, then closes the report. */
  const amend = (change: (answers: AdminQuestion['answers']) => AdminQuestion['answers'], message: string) =>
    run(async () => {
      const q = await call<AdminQuestion>(`/questions/${report.questionId}`);
      await call(`/questions/${q.id}`, {
        method: 'PUT',
        body: { category: q.category, difficulty: q.difficulty, prompt: q.prompt, explanation: q.explanation, answers: change(q.answers) },
      });
      await close('resolved');
    }, message);

  return (
    <li className="border-b border-line py-4">
      <p className="label !text-cult">{reason}</p>
      <p className="mt-1 font-semibold">{report.prompt}</p>
      {report.answerText && (
        <p className="mt-1">
          Answer: <span className="num text-signal">{report.answerText}</span>
        </p>
      )}
      {report.note && <p className="mt-1 text-mute">“{report.note}”</p>}
      <p className="label mt-1">
        {report.reporter} · {formatDate(report.createdAt)}
      </p>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        {report.reason === 'missing-answer' && report.answerText && (
          <>
            <select aria-label="Tier" className={`${inputClass} w-auto py-1 text-sm`} value={tier} onChange={(e) => setTier(Number(e.target.value) as TierId)}>
              {TIERS.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name} · {t.points}
                </option>
              ))}
            </select>
            <Button size="sm" onClick={() => void amend((answers) => [...answers, { answer: report.answerText!, aliases: [], tier }], 'Answer added')}>
              Accept this answer
            </Button>
          </>
        )}
        {report.reason === 'wrong-answer' && report.answerText && (
          <Button size="sm" onClick={() => void amend((answers) => answers.filter((a) => a.answer.toLowerCase() !== report.answerText!.toLowerCase()), 'Answer removed')}>
            Remove that answer
          </Button>
        )}
        <Button size="sm" variant="secondary" onClick={() => edit(report.questionId)}>
          Edit question
        </Button>
        <Button size="sm" variant="secondary" onClick={() => void run(() => close('resolved'), 'Resolved')}>
          Mark resolved
        </Button>
        <Button size="sm" variant="ghost" onClick={() => void run(() => close('dismissed'), 'Dismissed')}>
          Dismiss
        </Button>
      </div>
    </li>
  );
}

export function ReportsPanel({ call, onChanged }: { call: AdminCall; onChanged: () => void }) {
  const { toast } = useUi();
  const reports = useLoad<AdminReport[]>(() => call('/reports'), []);
  const [editing, setEditing] = useState<AdminQuestion | null>(null);
  const done = () => {
    reports.reload();
    onChanged();
  };
  const edit = async (id: string) => {
    try {
      setEditing(await call<AdminQuestion>(`/questions/${id}`));
    } catch (err) {
      toast((err as Error).message, 'error');
    }
  };

  if (reports.error) return <ErrorState message={reports.error} onRetry={reports.reload} />;
  if (!reports.data) return <Loading />;
  return (
    <>
      {reports.data.length === 0 ? (
        <Empty title="No open reports" />
      ) : (
        <ul className="border-t border-line">
          {reports.data.map((r) => (
            <ReportRow key={r.id} report={r} call={call} done={done} edit={edit} />
          ))}
        </ul>
      )}
      <Modal open={editing !== null} onClose={() => setEditing(null)} title="Edit question" wide>
        {editing && (
          <QuestionEditor
            call={call}
            question={editing}
            onCancel={() => setEditing(null)}
            onSaved={() => {
              setEditing(null);
              toast('Saved', 'success');
              done();
            }}
          />
        )}
      </Modal>
    </>
  );
}
