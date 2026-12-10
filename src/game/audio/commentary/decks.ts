import { Rng } from '../../../engine/rng';

/**
 * Deals lines without repeats. Each kind of line is a shuffled pile; when a
 * pile runs out it is reshuffled, unless `reuse` is off: jokes, once told,
 * stay told.
 */
export class Decks {
  private piles = new Map<string, string[]>();

  constructor(private readonly rng = new Rng()) {}

  reset(): void {
    this.piles.clear();
  }

  draw(key: string, all: readonly string[], ok: (s: string) => boolean = () => true, reuse = true): string | null {
    let pile = this.piles.get(key);
    if (!pile) {
      pile = this.rng.shuffle([...all]);
      this.piles.set(key, pile);
    }
    let i = pile.findIndex(ok);
    if (i < 0 && reuse) {
      pile = this.rng.shuffle([...all]);
      this.piles.set(key, pile);
      i = pile.findIndex(ok);
    }
    if (i < 0) return null;
    return pile.splice(i, 1)[0];
  }
}
