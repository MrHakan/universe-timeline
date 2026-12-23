import type { Settings } from './galaxy';
import { Timeline } from './timeline';
import { GALAXIES, memberOf, memberSettings } from './universe';

/** The galaxies around the one being looked at. Each writes its own history, a little at a time, when somebody is watching. */
export class Cosmos {
  readonly settings: Settings[];
  readonly lines: (Timeline | null)[];
  private turn = 0;

  constructor(readonly first: Settings) {
    this.settings = Array.from({ length: GALAXIES }, (_, k) => memberSettings(first, k));
    this.lines = this.settings.map(() => null);
  }

  /** Use a history that is already open instead of writing it twice. */
  adopt(t: Timeline): number {
    const k = memberOf(t.world.settings.seed);
    this.lines[k] = t;
    return k;
  }

  line(k: number): Timeline {
    return (this.lines[k] ??= new Timeline({ settings: this.settings[k]!, acts: [] }));
  }

  /** Bring every history up to a moment, spending at most `budget` milliseconds. True when all of them are there. */
  work(tick: number, budget: number): boolean {
    const end = performance.now() + budget;
    for (let n = 0; n < GALAXIES; n++) {
      const k = this.turn % GALAXIES;
      const t = this.line(k);
      if (t.head < tick) {
        if (!t.advance(tick, Math.max(1, end - performance.now()))) return false;
      }
      this.turn++;
      if (performance.now() > end) return this.lines.every((x) => !!x && x.head >= tick);
    }
    return this.lines.every((x) => !!x && x.head >= tick);
  }
}
