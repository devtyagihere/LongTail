export interface AchievementDef {
  id: string;
  name: string;
  description: string;
}

export const ACHIEVEMENTS: readonly AchievementDef[] = [
  { id: 'first-game', name: 'Off the Mark', description: 'Finish your first game.' },
  { id: 'longtail', name: 'Far End', description: 'Land a Longtail answer (100 points).' },
  { id: 'hat-trick', name: 'Three of a Rare Kind', description: 'Three Longtail answers in one game.' },
  { id: 'clean-sheet', name: 'Clean Sheet', description: 'Answer every round of a game of 7 or more.' },
  { id: 'on-a-roll', name: 'On a Roll', description: 'Reach a streak of 7.' },
  { id: 'five-hundred', name: 'Thin Air', description: 'Score 500 or more in a standard game.' },
  { id: 'quick-draw', name: 'Quick Draw', description: 'Lock a Scarce or better answer within 5 seconds.' },
  { id: 'winner', name: 'Top of the Table', description: 'Win a multiplayer game.' },
  { id: 'five-wins', name: 'Regular Menace', description: 'Win 5 multiplayer games.' },
  { id: 'one-of-one', name: 'No Copycats', description: 'Win a multiplayer game without a single Clash.' },
  { id: 'survivor', name: 'Unscorched', description: 'Win a Fuse game.' },
  { id: 'full-house', name: 'Full House', description: 'Play in a room with 4 or more players.' },
  { id: 'daily-3', name: 'Creature of Habit', description: 'Finish the Daily Challenge 3 days in a row.' },
  { id: 'daily-7', name: 'Week Straight', description: 'Finish the Daily Challenge 7 days in a row.' },
  { id: 'all-rounder', name: 'All-Rounder', description: 'Score in all 10 categories.' },
];

export function achievementById(id: string): AchievementDef | undefined {
  return ACHIEVEMENTS.find((a) => a.id === id);
}
