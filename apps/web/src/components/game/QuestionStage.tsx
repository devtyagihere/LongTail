'use client';

import { categoryName, type PromptView, type RoomSnapshot } from '@longtail/shared';
import { motion } from 'framer-motion';
import { Curve } from '@/components/Curve';
import { Button } from '@/components/ui/Button';
import { useRemaining } from '@/lib/hooks';
import { useSocket } from '@/lib/socket';
import { AnswerPanel } from './AnswerPanel';
import { Timer } from './Timer';

export function PromptMeta({ prompt }: { prompt: PromptView }) {
  const level = { easy: 1, medium: 2, hard: 3 }[prompt.difficulty];
  return (
    <p className="label flex flex-wrap items-center gap-x-3 gap-y-1">
      <span>{categoryName(prompt.category)}</span>
      <span className="flex items-center gap-1" title={`Difficulty: ${prompt.difficulty}`}>
        {[1, 2, 3].map((n) => (
          <span key={n} className={`h-2 w-2 ${n <= level ? 'bg-signal' : 'bg-line'}`} />
        ))}
        <span className="ml-1">{prompt.difficulty}</span>
      </span>
      <span>{prompt.answerCount} answers on the list</span>
    </p>
  );
}

export function QuestionStage({ state, offset }: { state: RoomSnapshot; offset: number }) {
  const { emit } = useSocket();
  const prompt = state.prompt!;
  const remaining = useRemaining(state.endsAt, offset);
  const answer = state.you.answer;

  return (
    <div className="py-6 sm:py-10">
      <motion.div key={prompt.id} initial={{ opacity: 0, y: 18 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.28 }}>
        <PromptMeta prompt={prompt} />
        <h1 className="display mt-3 text-4xl sm:text-6xl">{prompt.text}</h1>
      </motion.div>
      <div className="mt-6">
        <Timer remaining={remaining} total={state.settings.timeLimit * 1000} sounds={!answer} />
      </div>
      <div className="mt-6 sm:mt-10">
        <AnswerPanel state={state} remaining={remaining} />
        {state.mode === 'practice' && !answer && (
          <Button variant="secondary" size="sm" className="mt-3" onClick={() => void emit('game:reveal', { code: state.code, round: state.round })}>
            Show the answers
          </Button>
        )}
      </div>
      <div className="mt-8 sm:mt-12">
        <Curve plot={120} activeTier={answer?.tier ?? null} markers={answer ? [{ id: 'you', tier: answer.tier, label: 'You' }] : []} />
      </div>
    </div>
  );
}
