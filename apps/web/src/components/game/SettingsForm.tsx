'use client';

import { CATEGORIES, LIMITS, type CategorySlug, type GameSettings, type SettingsPatch } from '@longtail/shared';
import { Field, Segmented, Stepper, Toggle } from '@/components/ui/Field';

export function CategoryPicker({ value, onChange, disabled }: { value: CategorySlug[]; onChange: (next: CategorySlug[]) => void; disabled?: boolean }) {
  const all = value.length === 0;
  const toggle = (slug: CategorySlug) => {
    const next = value.includes(slug) ? value.filter((s) => s !== slug) : [...value, slug];
    onChange(next.length === CATEGORIES.length ? [] : next);
  };
  const chip = (active: boolean) =>
    `border px-3 py-1.5 text-sm font-medium transition-colors disabled:opacity-60 ${active ? 'border-bone bg-bone text-ink' : 'border-line text-mute enabled:hover:text-bone enabled:hover:border-edge'}`;
  return (
    <div className="flex flex-wrap gap-1.5" role="group" aria-label="Categories">
      <button type="button" disabled={disabled} aria-pressed={all} onClick={() => onChange([])} className={chip(all)}>
        Everything
      </button>
      {CATEGORIES.map((c) => (
        <button key={c.slug} type="button" disabled={disabled} aria-pressed={value.includes(c.slug)} onClick={() => toggle(c.slug)} className={chip(value.includes(c.slug))} title={c.name}>
          {c.short}
        </button>
      ))}
    </div>
  );
}

/** `room` adds multiplayer options; `practice` keeps only what a clockless session needs. */
export function SettingsForm({
  value,
  onChange,
  disabled,
  variant,
}: {
  value: GameSettings;
  onChange: (patch: SettingsPatch) => void;
  disabled?: boolean;
  variant: 'room' | 'solo' | 'practice';
}) {
  const fuse = variant === 'room' && value.format === 'fuse';
  return (
    <div className="space-y-6">
      {variant === 'room' && (
        <Field group label="Format" hint={fuse ? 'Pass the turn before the fuse blows' : 'Everyone answers at once'}>
          <Segmented
            label="Format"
            value={value.format}
            disabled={disabled}
            onChange={(format) => onChange({ format })}
            options={[
              { value: 'rounds', label: 'Rounds' },
              { value: 'fuse', label: 'Fuse' },
            ]}
          />
        </Field>
      )}

      <Field group label="Categories">
        <CategoryPicker value={value.categories} disabled={disabled} onChange={(categories) => onChange({ categories })} />
      </Field>

      <Field group label="Difficulty">
        <Segmented
          label="Difficulty"
          value={value.difficulty}
          disabled={disabled}
          onChange={(difficulty) => onChange({ difficulty })}
          options={[
            { value: 'mixed', label: 'Mixed' },
            { value: 'easy', label: 'Easy' },
            { value: 'medium', label: 'Medium' },
            { value: 'hard', label: 'Hard' },
          ]}
        />
      </Field>

      {variant !== 'practice' && (
        <div className="flex flex-wrap gap-x-10 gap-y-6">
          {fuse ? (
            <Field group label="Lives">
              <Stepper label="Lives" value={value.lives} min={LIMITS.lives.min} max={LIMITS.lives.max} disabled={disabled} onChange={(lives) => onChange({ lives })} />
            </Field>
          ) : (
            <>
              <Field group label="Rounds">
                <Stepper label="Rounds" value={value.rounds} min={LIMITS.rounds.min} max={LIMITS.rounds.max} disabled={disabled} onChange={(rounds) => onChange({ rounds })} />
              </Field>
              <Field group label="Seconds per round">
                <Stepper label="Seconds per round" value={value.timeLimit} min={LIMITS.timeLimit.min} max={LIMITS.timeLimit.max} step={5} disabled={disabled} onChange={(timeLimit) => onChange({ timeLimit })} />
              </Field>
            </>
          )}
          {variant === 'room' && (
            <Field group label="Max players">
              <Stepper label="Max players" value={value.maxPlayers} min={LIMITS.maxPlayers.min} max={LIMITS.maxPlayers.max} disabled={disabled} onChange={(maxPlayers) => onChange({ maxPlayers })} />
            </Field>
          )}
        </div>
      )}

      {variant !== 'practice' && !fuse && (
        <div className="divide-y divide-line border-y border-line">
          <Toggle label="Streak bonus" description="+5 for each answered round in a row, up to +25" checked={value.streakBonus} disabled={disabled} onChange={(streakBonus) => onChange({ streakBonus })} />
          {variant === 'room' && (
            <Toggle label="Clash" description="Players who give the same answer each get half" checked={value.clash} disabled={disabled} onChange={(clash) => onChange({ clash })} />
          )}
        </div>
      )}
    </div>
  );
}
