/** Guessing is free, so it has to be slow enough that a script cannot sweep a dictionary. */
export class TokenBucket {
  private tokens: number;
  private updated = 0;

  constructor(
    private readonly capacity: number,
    private readonly refillPerSecond: number,
  ) {
    this.tokens = capacity;
  }

  take(now: number): boolean {
    if (this.updated) {
      this.tokens = Math.min(this.capacity, this.tokens + ((now - this.updated) / 1000) * this.refillPerSecond);
    }
    this.updated = now;
    if (this.tokens < 1) return false;
    this.tokens -= 1;
    return true;
  }
}
