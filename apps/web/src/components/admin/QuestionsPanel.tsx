'use client';

import { CATEGORIES, DIFFICULTIES, categoryShort, type AdminQuestion, type QuestionStatus } from '@longtail/shared';
import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/Button';
import { inputClass } from '@/components/ui/Field';
import { Modal } from '@/components/ui/Modal';
import { Empty, ErrorState, Loading } from '@/components/ui/States';
import { useLoad } from '@/lib/hooks';
import { useUi } from '@/lib/ui';
import type { AdminCall } from './adminApi';
import { QuestionEditor } from './QuestionEditor';

const PAGE = 25;

/** `queue` shows only questions waiting for approval. */
export function QuestionsPanel({ call, queue = false, onChanged }: { call: AdminCall; queue?: boolean; onChanged: () => void }) {
  const { toast } = useUi();
  const [search, setSearch] = useState('');
  const [term, setTerm] = useState('');
  const [category, setCategory] = useState('');
  const [difficulty, setDifficulty] = useState('');
  const [status, setStatus] = useState('');
  const [page, setPage] = useState(1);
  const [editing, setEditing] = useState<AdminQuestion | null | undefined>(undefined);
  const [deleting, setDeleting] = useState<AdminQuestion | null>(null);

  useEffect(() => {
    const id = setTimeout(() => {
      setTerm(search.trim());
      setPage(1);
    }, 300);
    return () => clearTimeout(id);
  }, [search]);

  const params = new URLSearchParams({ page: String(page), pageSize: String(PAGE) });
  if (term) params.set('search', term);
  if (category) params.set('category', category);
  if (difficulty) params.set('difficulty', difficulty);
  if (queue) params.set('status', 'pending');
  else if (status) params.set('status', status);
  const query = params.toString();
  const list = useLoad<{ items: AdminQuestion[]; total: number }>(() => call(`/questions?${query}`), [query]);
  const pages = list.data ? Math.max(1, Math.ceil(list.data.total / PAGE)) : 1;

  const changed = () => {
    list.reload();
    onChanged();
  };
  const act = async (work: () => Promise<unknown>, done: string) => {
    try {
      await work();
      toast(done, 'success');
      changed();
    } catch (err) {
      toast((err as Error).message, 'error');
    }
  };
  const setQuestionStatus = (q: AdminQuestion, next: QuestionStatus) =>
    act(() => call(`/questions/${q.id}/status`, { method: 'PATCH', body: { status: next } }), next === 'published' ? 'Published' : 'Retired');

  const select = (value: string, set: (v: string) => void, label: string, options: readonly { value: string; label: string }[]) => (
    <select
      aria-label={label}
      className={`${inputClass} w-auto`}
      value={value}
      onChange={(e) => {
        set(e.target.value);
        setPage(1);
      }}
    >
      <option value="">{label}: all</option>
      {options.map((o) => (
        <option key={o.value} value={o.value}>
          {o.label}
        </option>
      ))}
    </select>
  );

  return (
    <div>
      <div className="mb-4 flex flex-wrap gap-3">
        <input className={`${inputClass} min-w-48 flex-1`} placeholder="Search prompts, ids and answers" aria-label="Search" value={search} onChange={(e) => setSearch(e.target.value)} />
        {select(category, setCategory, 'Category', CATEGORIES.map((c) => ({ value: c.slug, label: c.short })))}
        {select(difficulty, setDifficulty, 'Difficulty', DIFFICULTIES.map((d) => ({ value: d, label: d })))}
        {!queue && select(status, setStatus, 'Status', ['published', 'pending', 'retired'].map((s) => ({ value: s, label: s })))}
        {!queue && <Button onClick={() => setEditing(null)}>New question</Button>}
      </div>

      {list.error ? (
        <ErrorState message={list.error} onRetry={list.reload} />
      ) : !list.data ? (
        <Loading />
      ) : list.data.items.length === 0 ? (
        <Empty title={queue ? 'Nothing to review' : 'No matching questions'}>{queue && <p>Generated questions wait here until you approve them.</p>}</Empty>
      ) : (
        <>
          <ul className="border-t border-line">
            {list.data.items.map((q) => (
              <li key={q.id} className="border-b border-line py-3">
                <div className="flex flex-wrap items-start gap-3">
                  <div className="min-w-0 flex-1">
                    <p className="font-semibold">{q.prompt}</p>
                    <p className="label mt-1 flex flex-wrap gap-x-3">
                      <span>{categoryShort(q.category)}</span>
                      <span>{q.difficulty}</span>
                      <span>{q.answers.length} answers</span>
                      <span className={q.status === 'published' ? '!text-scarce' : q.status === 'pending' ? '!text-cult' : '!text-bad'}>{q.status}</span>
                      <span>{q.source}</span>
                      {q.timesAsked > 0 && <span>{Math.round((q.timesAnswered / q.timesAsked) * 100)}% answered of {q.timesAsked}</span>}
                    </p>
                    {queue && (
                      <p className="mt-2 text-sm text-mute">
                        {q.explanation} <span className="text-bone/80">{q.answers.map((a) => `${a.answer} (${a.tier})`).join(', ')}</span>
                      </p>
                    )}
                  </div>
                  <div className="flex gap-2">
                    {q.status !== 'published' && (
                      <Button size="sm" onClick={() => void setQuestionStatus(q, 'published')}>
                        {q.status === 'pending' ? 'Approve' : 'Publish'}
                      </Button>
                    )}
                    <Button size="sm" variant="secondary" onClick={() => setEditing(q)}>
                      Edit
                    </Button>
                    {q.status === 'published' && (
                      <Button size="sm" variant="secondary" onClick={() => void setQuestionStatus(q, 'retired')}>
                        Retire
                      </Button>
                    )}
                    <Button size="sm" variant="danger" onClick={() => setDeleting(q)}>
                      Delete
                    </Button>
                  </div>
                </div>
              </li>
            ))}
          </ul>
          <div className="mt-4 flex items-center justify-between">
            <span className="num text-sm text-mute">
              {list.data.total} questions · page {page} of {pages}
            </span>
            <div className="flex gap-2">
              <Button size="sm" variant="secondary" disabled={page <= 1} onClick={() => setPage(page - 1)}>
                Previous
              </Button>
              <Button size="sm" variant="secondary" disabled={page >= pages} onClick={() => setPage(page + 1)}>
                Next
              </Button>
            </div>
          </div>
        </>
      )}

      <Modal open={editing !== undefined} onClose={() => setEditing(undefined)} title={editing ? 'Edit question' : 'New question'} wide>
        {editing !== undefined && (
          <QuestionEditor
            call={call}
            question={editing}
            onCancel={() => setEditing(undefined)}
            onSaved={() => {
              setEditing(undefined);
              toast('Saved', 'success');
              changed();
            }}
          />
        )}
      </Modal>
      <Modal open={deleting !== null} onClose={() => setDeleting(null)} title="Delete question?">
        <p className="text-mute">“{deleting?.prompt}” will be removed for good. Past games keep their record of it.</p>
        <div className="mt-6 flex justify-end gap-3">
          <Button variant="secondary" onClick={() => setDeleting(null)}>
            Cancel
          </Button>
          <Button
            onClick={() => {
              const q = deleting!;
              setDeleting(null);
              void act(() => call(`/questions/${q.id}`, { method: 'DELETE' }), 'Deleted');
            }}
          >
            Delete
          </Button>
        </div>
      </Modal>
    </div>
  );
}
