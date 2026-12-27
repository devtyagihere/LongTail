'use client';

import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { adminCall, type Overview } from '@/components/admin/adminApi';
import { GeneratePanel } from '@/components/admin/GeneratePanel';
import { ImportPanel } from '@/components/admin/ImportPanel';
import { QuestionsPanel } from '@/components/admin/QuestionsPanel';
import { ReportsPanel } from '@/components/admin/ReportsPanel';
import { Page } from '@/components/Page';
import { Button } from '@/components/ui/Button';
import { Field, inputClass } from '@/components/ui/Field';
import { ApiError } from '@/lib/api';

const KEY = 'longtail.admin';
type Tab = 'questions' | 'review' | 'reports' | 'import' | 'generate';

export default function AdminPage() {
  const [token, setToken] = useState<string | null>(null);
  const [entry, setEntry] = useState('');
  const [overview, setOverview] = useState<Overview | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [tab, setTab] = useState<Tab>('questions');
  const call = useMemo(() => adminCall(token ?? ''), [token]);

  useEffect(() => setToken(sessionStorage.getItem(KEY)), []);

  const refresh = useCallback(async () => {
    if (!token) return;
    try {
      setOverview(await call<Overview>('/overview'));
      setError(null);
    } catch (err) {
      setError((err as Error).message);
      if (err instanceof ApiError && err.status === 401) {
        sessionStorage.removeItem(KEY);
        setToken(null);
      }
    }
  }, [call, token]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const signIn = (event: FormEvent) => {
    event.preventDefault();
    sessionStorage.setItem(KEY, entry);
    setError(null);
    setToken(entry);
    setEntry('');
  };

  if (!token || !overview) {
    return (
      <Page title="Admin" eyebrow="Question desk" narrow>
        <form onSubmit={signIn} className="max-w-sm space-y-4">
          <Field label="Admin token" hint="ADMIN_TOKEN on the server">
            <input type="password" className={inputClass} value={entry} onChange={(e) => setEntry(e.target.value)} autoComplete="current-password" required />
          </Field>
          <Button type="submit">Open</Button>
          {error && (
            <p className="text-bad" role="alert">
              {error}
            </p>
          )}
        </form>
      </Page>
    );
  }

  const tabs: { id: Tab; label: string; badge?: number }[] = [
    { id: 'questions', label: 'Questions' },
    { id: 'review', label: 'Review', badge: overview.pending },
    { id: 'reports', label: 'Reports', badge: overview.reports },
    { id: 'import', label: 'Import & export' },
    ...(overview.generator ? [{ id: 'generate' as const, label: 'Generate' }] : []),
  ];

  return (
    <Page
      title="Admin"
      eyebrow={`${overview.published} published · ${overview.retired} retired · ${overview.users} players · ${overview.matches} games`}
      actions={
        <Button
          variant="secondary"
          size="sm"
          onClick={() => {
            sessionStorage.removeItem(KEY);
            setToken(null);
            setOverview(null);
          }}
        >
          Lock
        </Button>
      }
    >
      <div role="tablist" aria-label="Admin sections" className="mb-8 flex gap-1 overflow-x-auto border-b border-line">
        {tabs.map((t) => (
          <button key={t.id} type="button" role="tab" aria-selected={tab === t.id} onClick={() => setTab(t.id)} className={`border-b-2 px-4 py-2 text-sm font-medium whitespace-nowrap ${tab === t.id ? 'border-signal text-bone' : 'border-transparent text-mute hover:text-bone'}`}>
            {t.label}
            {t.badge ? <span className="num ml-2 bg-signal px-1.5 text-xs text-ink">{t.badge}</span> : null}
          </button>
        ))}
      </div>
      <div role="tabpanel">
        {tab === 'questions' && <QuestionsPanel key="all" call={call} onChanged={refresh} />}
        {tab === 'review' && <QuestionsPanel key="queue" call={call} queue onChanged={refresh} />}
        {tab === 'reports' && <ReportsPanel call={call} onChanged={refresh} />}
        {tab === 'import' && <ImportPanel call={call} token={token} onChanged={refresh} />}
        {tab === 'generate' && <GeneratePanel call={call} onChanged={refresh} review={() => setTab('review')} />}
      </div>
    </Page>
  );
}
