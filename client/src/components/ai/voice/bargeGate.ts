// Tells the person's voice from the answer's own voice in the microphone, while the answer is playing (the live line,
// useVoiceMode.ts). No browser APIs in here, so it can be tested alone (bargeGate.test.mjs).
//
// Why it is needed (owner, 2026-12-25: "the voice gets cut when I have not said anything" and "speaking to interrupt
// does not work while the sound is playing"): the microphone stays open while Classgrid speaks, and it hears the
// speakers. The server cannot tell that sound from the person: it only gets the mixed sound and the words made from it.
// This app can, because it knows exactly what it is playing at every moment.
//
// How it works, one 20 ms microphone frame at a time:
//   - `far` is how loud the voice being played is right now (pcmPlayer.ts farLevel); `mic` is how loud the microphone is.
//   - The room's own sound is learned while nothing plays (quiet()), and while the voice plays it is the quietest the
//     microphone has been in the last 1.5 s (a fan or a mixer switched on in the middle of an answer).
//   - `share` is how much of the played voice comes back into the microphone (mic / far, the room's sound taken
//     off), the highest seen lately. It is learned from the sound itself, so it fits these speakers, this microphone
//     and this room, with or without echo cancelling.
//   - The person may be speaking when the microphone is well above what the played voice alone explains
//     (share x far x ECHO_OVER), above the room's own sound, and above the quietest speech, for about 0.1 s.
//   - That only pauses the voice (useVoiceMode.ts). What it was is known a moment later, with the voice silent:
//     sound that goes on then cannot be the voice, so it is the person (heard() says true: the server is told the
//     voice is paused for them and is sent the microphone); sound that ended with the voice (false) was a short word
//     of theirs, a knock, or the voice itself: the voice plays on and the server is given that moment to hear, told
//     that the voice may be in it. Twice in a few seconds, with nothing of the person's found: it is the voice
//     itself, and that much of it is not paused for again.
//   - How late the played voice is heard in the microphone is measured whenever it begins after a silence, so the
//     voice's last sound is waited for as long as these speakers need (a sound card says too little about them).
// Levels are on the 16-bit scale (the microphone's as speechGate.ts VoiceLevel measures it).

// The quietest sound taken for speech at all.
const MIN_SPEECH = 300;
// The played voice counts as sounding above this (below it: a pause between words).
const FAR_MIN = 150;
// The microphone must be this many times what the played voice alone explains.
const ECHO_OVER = 2.5;
// ... and this many times the room's own sound.
const ROOM_OVER = 2.5;
// The played voice can be measured in the microphone only when the microphone is this many times the room's sound.
const CLEAR_OF_ROOM = 1.5;
// The room while the voice plays: the quietest of this many frames (1.5 s), once this many are known (0.5 s).
const LOW_FRAMES = 75;
const LOW_KNOWN = 25;
// The share is never taken as less than this.
const SHARE_MIN = 0.005;
// The share falls back this much a frame when the voice comes back quieter (half in about 1.4 s) ...
const SHARE_FADE = 0.99;
// ... and sound under the line lifts it this much a frame at most: a word of the person's that begins softly must not
// teach the gate that it is the voice (it would never cross a line that rises with it).
const SHARE_RISE = 1.04;
const SHARE_STEP = 0.001;
// The first frames of played voice in a talk only teach the share (0.5 s): nothing is taken for the person yet.
const LEARN_FRAMES = 25;
// Frames over the line before the voice is paused (a frame under it takes one back).
const FIRE_FRAMES = 5;
// With the voice paused and its last sound gone: this many frames of speech (60 ms) within this many (0.2 s) are the
// person (a room whose own sound comes and goes has a loud frame or two); fewer, and it was something short.
const SAID_FRAMES = 3;
const SAID_WITHIN = 10;
// Something short twice within this many frames of played voice (3 s) is the voice itself: the share is lifted, at
// most this many times (of at least OWN_LIFT_FROM: a share not known yet is learned in one step).
const OWN_WITHIN = 150;
const OWN_LIFT_AT_MOST = 4;
const OWN_LIFT_FROM = 0.05;
// How late the voice is heard: looked for this long after it begins (0.4 s) and only once it plays this loud (against
// a quiet first frame any sound of the room would look like it), the latest of this many times counts, and its last
// sound rings this much longer in the room.
const LATE_MAX = 20;
const LATE_FAR = 800;
const LATE_KEPT = 4;
const RING_FRAMES = 3;
const ROOM_START = 60;
const ROOM_FLOOR = 20;

export type GateNumbers = { share: number; room: number; top: number };

export class BargeGate {
  private share = 0;
  private learned = 0;
  private room = ROOM_START;
  private roomNow = ROOM_START; // the room as the last frame of played voice took it
  private run = 0;
  private runShare = 0; // the highest mic / far of the frames now over the line
  private firedShare = 0; // ... of the run the voice was last paused for
  private shortShare = 0; // ... of a pause for something short, a moment ago
  private shortAgo = 0; // ... frames of played voice since then
  private silent = true; // the played voice was silent in the last frame
  private lateAt = -1; // frames since the voice began after a silence (-1: not looking)
  private readonly lates: number[] = []; // how late it was heard, the last times
  private top = 0; // how close the microphone came to the line since numbers() was read (1 = on it)
  private readonly lows = new Float64Array(LOW_FRAMES); // the microphone's last frames of this stretch of voice
  private lowAt = 0;
  private lowCount = 0;
  private wait = 0; // frames in which the share is not learned (the room is being measured anew)
  private tailLeft = 0; // paused: frames in which the voice can still be heard
  private after = 0; // ... frames since then
  private over = 0; // ... and how many of them were speech
  private said: boolean | null = null;

  private low(mic: number): void {
    this.lows[this.lowAt] = mic;
    this.lowAt = (this.lowAt + 1) % LOW_FRAMES;
    if (this.lowCount < LOW_FRAMES) this.lowCount += 1;
  }

  /** Loud enough to be speech, with none of the voice in the air. */
  loud(mic: number): boolean {
    return mic > Math.max(MIN_SPEECH, this.roomNow * ROOM_OVER);
  }

  /** The microphone while nothing is playing: the room's own sound (its quiet moments). */
  quiet(mic: number): void {
    this.room = mic < this.room ? Math.max(ROOM_FLOOR, mic) : this.room + (mic - this.room) * 0.002;
    this.roomNow = this.room;
    this.lowCount = 0;
    this.lowAt = 0;
    this.run = 0;
    this.runShare = 0;
    this.silent = true;
    this.lateAt = -1;
  }

  /** Frames over the line right now (the start of a word that may be the person's). */
  get rising(): number {
    return this.run;
  }

  /**
   * How many frames the voice is still heard after it stops: `byCard` (what the sound card says, and the room), or
   * what was measured here when that is more.
   */
  tail(byCard: number): number {
    let late = 0;
    for (const l of this.lates) late = Math.max(late, l);
    return Math.max(Math.round(byCard), this.lates.length ? late + RING_FRAMES : 0);
  }

  /** The server found the person's words in what was sent: nothing of that was the voice itself. */
  person(): void {
    this.shortShare = 0;
  }

  /** One frame while the answer's voice is in the air. True: it may be the person; pause the voice and ask heard(). */
  feed(mic: number, far: number): boolean {
    // The room as it is now: what was learned while nothing played, or the quietest moment of the last 1.5 s of voice
    this.low(mic);
    let low = 0;
    if (this.lowCount >= LOW_KNOWN) {
      low = Number.MAX_VALUE;
      for (let i = 0; i < this.lowCount; i++) low = Math.min(low, this.lows[i] ?? 0);
    }
    const room = Math.max(this.room, low);
    this.roomNow = room;
    const voiced = far >= FAR_MIN;
    // How much of the played voice is in this frame (the room's sound taken off); -1: the room is too loud to say
    const back = voiced && mic >= room * CLEAR_OF_ROOM ? Math.sqrt(mic * mic - room * room) / far : -1;
    if (voiced && this.learned < LEARN_FRAMES) {
      this.learned += 1;
      this.share = Math.max(this.share, back);
      this.silent = false;
      return false;
    }
    // How late the voice is heard: from its first frame after a silence to the first frame it is in the microphone
    if (!voiced) { this.silent = true; this.lateAt = -1; }
    else if (this.silent) { this.silent = false; this.lateAt = 0; }
    if (this.lateAt >= 0) {
      if (far >= LATE_FAR && back >= 0 && back >= this.share * 0.5) {
        this.lates.push(this.lateAt);
        if (this.lates.length > LATE_KEPT) this.lates.shift();
        this.lateAt = -1;
      } else if (++this.lateAt > LATE_MAX) this.lateAt = -1;
    }
    if (voiced && this.shortShare > 0 && ++this.shortAgo > OWN_WITHIN) this.shortShare = 0;
    const echo = voiced ? Math.max(this.share, SHARE_MIN) * far * ECHO_OVER : 0;
    const line = Math.max(MIN_SPEECH, room * ROOM_OVER, echo);
    this.top = Math.max(this.top, mic / line);
    if (mic > line) {
      this.run += 1;
      if (back > this.runShare) this.runShare = back;
      if (this.run < FIRE_FRAMES) return false;
      this.firedShare = this.runShare;
      this.run = 0;
      this.runShare = 0;
      return true;
    }
    if (this.run > 0) {
      this.run -= 1;
      if (this.run === 0) this.runShare = 0;
    }
    // Only sound under the line teaches the share, and slowly upward: the person's own voice must not count as the
    // answer's. A frame too quiet to measure lets it fall: the voice came back quieter than the room.
    if (this.wait > 0) this.wait -= 1;
    else if (voiced) this.share = back > this.share ? Math.min(back, this.share * SHARE_RISE + SHARE_STEP) : Math.max(back, this.share * SHARE_FADE);
    return false;
  }

  /**
   * feed() said true and the voice has been paused. `tail`: the frames in which that voice can still be heard (the
   * sound card's delay, the room's ring).
   */
  paused(tail: number): void {
    this.tailLeft = Math.max(0, Math.round(tail));
    this.after = 0;
    this.over = 0;
    this.said = null;
  }

  /**
   * One frame while the voice is paused. null: not known yet. true: sound goes on with the voice silent, so the person
   * (or something else in the room) is making it. false: it ended with the voice: a short word, a knock, or the voice
   * itself (the second time in a few seconds it is the voice itself, and that much of it is not paused for again).
   * The answer stays the same until the next paused().
   */
  heard(mic: number): boolean | null {
    // (the room is measured with whatever is sounding now in it: a mixer switched on does not pause the voice twice)
    this.low(mic);
    if (this.said !== null) return this.said;
    if (this.tailLeft > 0) { this.tailLeft -= 1; return null; }
    this.after += 1;
    if (this.loud(mic)) this.over += 1;
    if (this.over >= SAID_FRAMES) { this.said = true; return true; }
    if (this.after < SAID_WITHIN) return null;
    if (this.shortShare > 0 && this.firedShare > 0) {
      const most = Math.max(this.shortShare, this.firedShare);
      this.share = Math.min(Math.max(this.share, most * 1.2), Math.max(this.share, OWN_LIFT_FROM) * OWN_LIFT_AT_MOST);
      this.shortShare = 0;
      this.wait = LOW_KNOWN;
    } else {
      this.shortShare = this.firedShare;
      this.shortAgo = 0;
    }
    this.firedShare = 0;
    this.said = false;
    return false;
  }

  /** For the server's log: the share, the room, and how close the microphone came to the line (then counted anew). */
  numbers(): GateNumbers {
    const out = { share: Math.round(this.share * 1000) / 1000, room: Math.round(this.roomNow), top: Math.round(this.top * 100) / 100 };
    this.top = 0;
    return out;
  }
}
