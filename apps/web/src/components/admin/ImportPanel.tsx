'use client';

import type { ImportReport } from '@longtail/shared';
import { useState } from 'react';
import { Button } from '@/components/ui/Button';
import { Field, inputClass, Segmented, Toggle } from '@/components/ui/Field';
import { serverUrl } from '@/lib/config';
import { useUi } from '@/lib/ui';
import type { AdminCall } from './adminApi';

const EXAMPLES = {
  csv: `category,difficulty,prompt,explanation,answer,aliases,tier
science,easy,Name a noble gas,Group 18 elements.,Helium,He,1
science,easy,Name a noble gas,,Xenon,Xe,5`,
  json: `{ "questions": [ {
  "category": "science", "difficulty": "easy",
  "prompt": "Name a noble gas",
  "explanation": "Group 18 elements.",
  "tiers": { "1": ["Helium|He"], "5": ["Xenon|Xe"] }
} ] }`,
};

export function ImportPanel({ call, token, onChanged }: { call: AdminCall; token: string; onChanged: () => void }) {
  const { toast } = useUi();
  const [format, setFormat] = useState<'csv' | 'json'>('csv');
  const [content, setContent] = useState('');
  const [updateExisting, setUpdateExisting] = useState(false);
  const [report, setReport] = useState<ImportReport | null>(null);
  const [busy, setBusy] = useState(false);

  const send = async (dryRun: boolean) => {
    setBusy(true);
    try {
      const result = await call<ImportReport>('/import', { body: { format, content, dryRun, updateExisting } });
      setReport(result);
      if (!dryRun) {
        toast(`Imported: ${result.created} new, ${result.updated} updated`, 'success');
        onChanged();
      }
    } catch (err) {
      toast((err as Error).message, 'error');
    } finally {
      setBusy(false);
    }
  };

  const readFile = async (file: File | undefined) => {
    if (!file) return;
    if (file.size > 6_000_000) return toast('That file is over 6 MB. Split it first.', 'error');
    setFormat(file.name.toLowerCase().endsWith('.json') ? 'json' : 'csv');
    setContent(await file.text());
    setReport(null);
  };

  const download = async (as: 'csv' | 'json') => {
    const res = await fetch(`${serverUrl()}/api/admin/export?format=${as}`, { headers: { Authorization: `Bearer ${token}` } });
    if (!res.ok) return toast('Export failed', 'error');
    const link = document.createElement('a');
    link.href = URL.createObjectURL(await res.blob());
    link.download = `longtail-questions.${as}`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 1000);
  };

  const ready = report?.dryRun ? report.created + report.updated : 0;

  return (
    <div className="grid gap-10 lg:grid-cols-[1.4fr_1fr]">
      <section className="space-y-4">
        <h2 className="display text-3xl">Import</h2>
        <Segmented label="Format" value={format} onChange={(f) => { setFormat(f); setReport(null); }} options={[{ value: 'csv', label: 'CSV' }, { value: 'json', label: 'JSON' }]} />
        <input type="file" accept=".csv,.json,text/csv,application/json" aria-label="Choose a file" onChange={(e) => void readFile(e.target.files?.[0])} className="block text-sm file:mr-3 file:border file:border-edge file:bg-transparent file:px-3 file:py-1.5 file:text-bone" />
        <Field label="Or paste here">
          <textarea className={`${inputClass} font-mono text-xs`} rows={10} value={content} placeholder={EXAMPLES[format]} onChange={(e) => { setContent(e.target.value); setReport(null); }} />
        </Field>
        <Toggle label="Replace existing questions" description="Otherwise questions with the same prompt are skipped" checked={updateExisting} onChange={(v) => { setUpdateExisting(v); setReport(null); }} />
        <div className="flex flex-wrap gap-3">
          <Button variant="secondary" busy={busy} disabled={content.trim().length < 2} onClick={() => void send(true)}>
            Check first
          </Button>
          <Button busy={busy} disabled={ready === 0} onClick={() => void send(false)}>
            {ready > 0 ? `Import ${ready} question${ready > 1 ? 's' : ''}` : 'Import'}
          </Button>
        </div>
        {report && (
          <div className="border-y border-line py-3" role="status">
            <p>
              <strong>{report.dryRun ? 'Check' : 'Done'}:</strong> {report.total} in file · {report.created} new · {report.updated} updated ·{' '}
              {report.skipped} skipped · <span className={report.errors.length ? 'text-bad' : ''}>{report.errors.length} with errors</span>
            </p>
            {report.errors.length > 0 && (
              <ul className="num mt-2 max-h-48 overflow-auto text-xs text-bad">
                {report.errors.map((e, i) => (
                  <li key={i}>
                    Row {e.row}: {e.message}
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
      </section>
      <section>
        <h2 className="display text-3xl">Export</h2>
        <p className="mt-2 text-mute">Download every published and retired question. Either file can be imported again.</p>
        <div className="mt-4 flex gap-3">
          <Button variant="secondary" onClick={() => void download('json')}>
            JSON
          </Button>
          <Button variant="secondary" onClick={() => void download('csv')}>
            CSV
          </Button>
        </div>
      </section>
    </div>
  );
}
