// Finds where ONE spoken turn starts and ends from the loudness of 20 ms microphone frames.
// A straight port of the phone app's SpeechGate.kt and VoiceLevel.kt: same constants, same arithmetic.
// Levels are on the 16-bit scale (samples -32768..32767). No browser APIs in here, so it can be tested alone.
//
// How it works:
//   - The place: the last 2 s before the turn are remembered (quietest moment, middle, loud moments).
//     The place can be handed from one listening to the next (`known`, from the last gate's place()).
//   - The start: the sound stays above the place for 0.1 s.
//   - The end: `quietFrames` of quiet, a little longer for a turn that has barely begun, or when the last
//     1.4 s sound like the place again, or after `maxFrames`.

export type GateStep = 'waiting' | 'started' | 'speaking' | 'ended';

// Speech must stay above the line this many frames (0.1 s) to count as the start of a turn.
const START_FRAMES = 5;
// The place is what was heard in this many frames (2 s).
const PLACE_FRAMES = 100;
// After this many frames (1 s) the place's loud moments are known well enough to count.
const SETTLED_FRAMES = 50;
// The place's quietest moment is never taken as less than this.
const MIN_FLOOR = 40.0;
// A turn starts above this, above this many times the place's quietest moment, and above its loud moments by this.
const MIN_START = 260.0;
const START_OVER_FLOOR = 3.0;
const START_OVER_LOUD = 1.6;
// Inside a turn, sound is speech above this, above the place's loud moments by this, or above this share of the speaker's level.
const MIN_KEEP = 120.0;
const KEEP_OVER_LOUD = 1.15;
// In a place that swells and sinks the line goes further above its loud moments, up to this.
const KEEP_OVER_LOUD_AT_MOST = 1.7;
const KEEP_OF_SPEECH = 0.12;
// The line between the place and the speaker is never above this share of the speaker's level.
const KEEP_AT_MOST_OF_SPEECH = 0.4;
// After this many frames of a turn (2 s), quiet is also what lies under this many times the turn's own quietest moment lately.
const TURN_PLACE_FRAMES = 100;
const KEEP_OVER_TURN_FLOOR = 1.4;
const TURN_FLOOR_AT_MOST_OF_SPEECH = 0.6;
// Sound over the line for fewer frames than this (60 ms) is a burst, not speech.
const BURST_FRAMES = 3;
// A place with loud moments of its own (a crowd, a song) is never quiet for long: the turn also ends when the
// last SHARE_FRAMES (1.4 s) sound like the place again, with no more than this share of them over the line.
const SHARE_FRAMES = 70;
const PLACE_SHARE = 0.15;
// A turn with less speech than this (1.5 s) waits this much longer (0.3 s) for the rest of the sentence.
const SHORT_TURN_FRAMES = 75;
const SHORT_TURN_EXTRA_FRAMES = 15;

// Typed arrays give number | undefined with noUncheckedIndexedAccess; every index below is in range.
function at(arr: Float64Array, i: number): number {
  return arr[i] ?? 0;
}

export class SpeechGate {
  static readonly START_FRAMES = START_FRAMES;

  private readonly quietFrames: number;
  private readonly maxFrames: number;

  // The place, before the turn: the last PLACE_FRAMES smoothed levels
  private readonly recent = new Float64Array(PLACE_FRAMES);
  private recentCount = 0;
  private recentAt = 0;
  private readonly sorted = new Float64Array(PLACE_FRAMES);
  private smooth = -1.0;
  private loudRun = 0;
  private startSum = 0.0;

  // The place as it was when the turn started
  private placeMiddle = MIN_FLOOR;
  private placeLoud = MIN_FLOOR;

  // The turn
  private readonly turnRecent = new Float64Array(TURN_PLACE_FRAMES);
  private turnAt = 0;
  private readonly overRecent: boolean[] = new Array<boolean>(SHARE_FRAMES).fill(false);
  private overCount = 0;
  private speechLevel = 0.0;
  private overRun = 0;
  private frames = 0;

  /** The place's quietest moment as measured before the turn. */
  floor = MIN_FLOOR * 2;
  /** True while a turn is going on. */
  speaking = false;
  /** Frames of quiet at the end of what was fed so far (the tail the recorder cuts down). */
  quietRun = 0;
  /** Frames of the turn that were speech. */
  speechFrames = 0;

  constructor(quietFrames: number, maxFrames: number, known?: number[]) {
    this.quietFrames = quietFrames;
    this.maxFrames = maxFrames;
    if (known !== undefined && known.length > 0) {
      const from = Math.max(0, known.length - PLACE_FRAMES);
      for (let i = from; i < known.length; i++) {
        this.recent[this.recentCount] = known[i] ?? 0;
        this.recentCount += 1;
      }
      this.recentAt = this.recentCount % PLACE_FRAMES;
    }
  }

  /** The place as this gate knows it (oldest first). The next listening's gate is given it. */
  place(): number[] {
    const out: number[] = [];
    const first = this.recentCount < PLACE_FRAMES ? 0 : this.recentAt;
    for (let i = 0; i < this.recentCount; i++) out.push(at(this.recent, (first + i) % PLACE_FRAMES));
    return out;
  }

  /** One frame's loudness; says what the frame is to the turn. After 'ended' the gate is used up. */
  feed(level: number): GateStep {
    this.smooth = this.smooth < 0 ? level : this.smooth * 0.7 + level * 0.3;
    return this.speaking ? this.inTurn(level) : this.waiting(level);
  }

  private waiting(level: number): GateStep {
    if (this.recentCount === 0) this.remember();
    const n = this.recentCount;
    this.sorted.set(this.recent.subarray(0, n), 0);
    this.sorted.subarray(0, n).sort();
    this.floor = Math.max(MIN_FLOOR, at(this.sorted, 0));
    const middle = Math.max(MIN_FLOOR, at(this.sorted, Math.floor(n / 2)));
    const loud = Math.max(MIN_FLOOR, at(this.sorted, Math.min(n - 1, Math.floor((n * 9) / 10))));
    const settled = n >= SETTLED_FRAMES;

    const startLine = Math.max(MIN_START, settled ? loud * START_OVER_LOUD : this.floor * START_OVER_FLOOR);
    if (level >= startLine) {
      this.loudRun += 1;
      this.startSum += level;
    } else {
      this.loudRun = 0;
      this.startSum = 0.0;
      // Only sound under the line is the place: a word that did not become a turn must not count as noise.
      this.remember();
    }
    if (this.loudRun < START_FRAMES) return 'waiting';

    // (a place heard for under a second: the loudest of what was heard stands in for its loud moments)
    this.placeMiddle = middle;
    this.placeLoud = settled ? loud : Math.max(MIN_FLOOR, at(this.sorted, n - 1));
    this.speaking = true;
    this.quietRun = 0;
    this.overRun = START_FRAMES;
    this.frames = 0;
    this.turnAt = 0;
    this.speechFrames = START_FRAMES;
    this.speechLevel = this.startSum / START_FRAMES;
    this.overCount = 0;
    this.overRecent.fill(false);
    return 'started';
  }

  private remember(): void {
    this.recent[this.recentAt] = this.smooth;
    this.recentAt = (this.recentAt + 1) % PLACE_FRAMES;
    if (this.recentCount < PLACE_FRAMES) this.recentCount += 1;
  }

  private inTurn(level: number): GateStep {
    this.turnRecent[this.turnAt % TURN_PLACE_FRAMES] = this.smooth;

    // The line between the place and the speaker
    // (how far the place's loud moments stand above its middle: about 1.1 for a hum, 1.5 to 2 for a crowd or a song)
    const swell = this.placeLoud / this.placeMiddle;
    const overLoud = Math.max(KEEP_OVER_LOUD, Math.min(KEEP_OVER_LOUD_AT_MOST, 0.6 + 0.5 * swell));
    let line = Math.max(MIN_KEEP, this.placeLoud * overLoud);
    line = Math.max(line, this.speechLevel * KEEP_OF_SPEECH);
    line = Math.max(line, Math.min(Math.sqrt(this.placeMiddle * this.speechLevel), this.speechLevel * KEEP_AT_MOST_OF_SPEECH));
    if (this.turnAt + 1 >= TURN_PLACE_FRAMES) {
      let turnFloor = Number.MAX_VALUE;
      for (let i = 0; i < TURN_PLACE_FRAMES; i++) turnFloor = Math.min(turnFloor, at(this.turnRecent, i));
      line = Math.max(line, Math.min(turnFloor * KEEP_OVER_TURN_FLOOR, this.speechLevel * TURN_FLOOR_AT_MOST_OF_SPEECH));
    }

    const over = this.smooth >= line;
    const slot = this.turnAt % SHARE_FRAMES;
    if (this.overRecent[slot]) this.overCount -= 1;
    this.overRecent[slot] = over;
    if (over) this.overCount += 1;
    this.turnAt += 1;
    this.frames += 1;

    if (over) {
      this.overRun += 1;
      if (this.overRun >= BURST_FRAMES) {
        // (the frames that were waiting to see whether this was a burst are speech too)
        if (this.overRun === BURST_FRAMES) this.speechFrames += BURST_FRAMES - 1;
        this.quietRun = 0;
        this.speechFrames += 1;
        if (level >= line) this.speechLevel = this.speechLevel * 0.95 + level * 0.05;
      } else {
        this.quietRun += 1;
      }
    } else {
      this.overRun = 0;
      this.quietRun += 1;
    }
    const likeThePlace = this.turnAt >= SHARE_FRAMES && this.overCount <= SHARE_FRAMES * PLACE_SHARE;
    const quietNeeded = this.speechFrames < SHORT_TURN_FRAMES ? this.quietFrames + SHORT_TURN_EXTRA_FRAMES : this.quietFrames;
    if (this.quietRun < quietNeeded && !likeThePlace && this.frames < this.maxFrames) return 'speaking';
    // What followed the last word is the place as it is now: the next listening starts from it
    const tail = Math.min(this.turnAt, likeThePlace ? Math.max(this.quietRun, SHARE_FRAMES) : this.quietRun);
    for (let i = this.turnAt - tail; i < this.turnAt; i++) {
      this.recent[this.recentAt] = at(this.turnRecent, i % TURN_PLACE_FRAMES);
      this.recentAt = (this.recentAt + 1) % PLACE_FRAMES;
      if (this.recentCount < PLACE_FRAMES) this.recentCount += 1;
    }
    return 'ended';
  }
}

/**
 * How loud a 20 ms frame is to a listener for speech: its level once the low rumble is filtered out with a
 * one-pole high-pass at about 150 Hz (16 kHz sound). One meter per listening: it remembers the last sample.
 */
export class VoiceLevel {
  private static readonly HIGH_PASS = 0.944;
  private lastIn = 0.0;
  private lastOut = 0.0;

  /** The level of the samples (16-bit sound). */
  of(samples: Int16Array): number {
    const count = samples.length;
    let sum = 0.0;
    for (let i = 0; i < count; i++) {
      const x = samples[i] ?? 0;
      const y = VoiceLevel.HIGH_PASS * (this.lastOut + x - this.lastIn);
      this.lastIn = x;
      this.lastOut = y;
      sum += y * y;
    }
    return Math.sqrt(sum / Math.max(1, count));
  }
}
