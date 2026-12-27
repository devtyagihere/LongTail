const IDLE_LIMIT_MS = 12 * 60 * 60 * 1000;

/** Questions each player has been shown in the current session. */
export class SeenTracker {
  private users = new Map<string, { ids: Set<string>; touched: number }>();

  add(userId: string, questionId: string): void {
    const entry = this.users.get(userId) ?? { ids: new Set<string>(), touched: 0 };
    entry.ids.add(questionId);
    entry.touched = Date.now();
    this.users.set(userId, entry);
  }

  of(userId: string): ReadonlySet<string> {
    return this.users.get(userId)?.ids ?? new Set();
  }

  sweep(now = Date.now()): void {
    for (const [id, entry] of this.users) {
      if (now - entry.touched > IDLE_LIMIT_MS) this.users.delete(id);
    }
  }
}
