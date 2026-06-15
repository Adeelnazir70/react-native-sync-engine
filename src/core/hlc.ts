import { Timestamp } from '../types';

const WALL_DIGITS = 15; // enough for ms timestamps well past year 9999
const COUNTER_DIGITS = 5;

/**
 * A Hybrid Logical Clock. Produces monotonically increasing, globally
 * comparable timestamps even when device wall-clocks disagree. This is what
 * makes conflict resolution deterministic: the write with the greater HLC wins.
 */
export class HLC {
  private wall = 0;
  private counter = 0;

  constructor(private readonly nodeId: string) {}

  /** Generate a timestamp for a new local write. */
  now(): Timestamp {
    const physical = Date.now();
    if (physical > this.wall) {
      this.wall = physical;
      this.counter = 0;
    } else {
      this.counter += 1;
    }
    return encode(this.wall, this.counter, this.nodeId);
  }

  /** Advance the clock to account for an incoming remote timestamp. */
  receive(remote: Timestamp): void {
    const parsed = decode(remote);
    if (!parsed) return;
    const physical = Date.now();
    const newWall = Math.max(physical, this.wall, parsed.wall);

    if (newWall === this.wall && newWall === parsed.wall) {
      this.counter = Math.max(this.counter, parsed.counter) + 1;
    } else if (newWall === this.wall) {
      this.counter += 1;
    } else if (newWall === parsed.wall) {
      this.counter = parsed.counter + 1;
    } else {
      this.counter = 0;
    }
    this.wall = newWall;
  }

  /** Restore clock state after a restart (from the largest seen timestamp). */
  seed(maxSeen: Timestamp | undefined): void {
    if (maxSeen) this.receive(maxSeen);
  }
}

function encode(wall: number, counter: number, nodeId: string): Timestamp {
  return `${pad(wall, WALL_DIGITS)}:${pad(counter, COUNTER_DIGITS)}:${nodeId}`;
}

function decode(ts: Timestamp): { wall: number; counter: number; nodeId: string } | null {
  const parts = ts.split(':');
  if (parts.length < 3) return null;
  return { wall: parseInt(parts[0], 10), counter: parseInt(parts[1], 10), nodeId: parts.slice(2).join(':') };
}

function pad(n: number, digits: number): string {
  return n.toString().padStart(digits, '0');
}

/** Compare two timestamps: negative if a<b, positive if a>b, 0 if equal. */
export function compareTs(a: Timestamp, b: Timestamp): number {
  return a < b ? -1 : a > b ? 1 : 0;
}
