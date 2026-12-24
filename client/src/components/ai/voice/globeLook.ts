/**
 * How a voice's round picture looks (components/voice/VoiceGlobe.tsx). Every voice gets its own mix of the two
 * colours of the Classgrid mark, green and orange (Nikhil, 2026-11-16: "use green and orange mix colours, our logo
 * also suits"), so the voices can be told apart at a glance and all of them still look like Classgrid.
 *
 * A look is a ground and clouds. The ground runs from green to orange across the ball and turns slowly; between
 * the two there is always a band of gold, because green laid straight over orange makes brown, and through gold
 * it makes lime and amber. Over the ground a few light clouds drift the other way. Nothing here is random: the
 * same voice always gets the same look.
 */

/** The colours of the mark (assets/brand/logo.png), their lighter and deeper shades, and the gold between them. */
export const GLOBE_COLORS = {
  green: '#19B87A',
  greenDeep: '#0B8A5A',
  greenLight: '#63E0AC',
  orange: '#F2590C',
  orangeDeep: '#D94606',
  orangeLight: '#FF8A3D',
  gold: '#FFD05C',
  cream: '#FFF3DA',
} as const;

export type GlobeStop = {
  /** Where across the ball, 0 (one side) to 1 (the other). */
  at: number;
  color: string;
};

export type GlobeCloud = {
  /** The centre and the radius, as parts of the layer's side (0..1). */
  x: number;
  y: number;
  r: number;
  color: string;
};

export type GlobeTurn = {
  /** One full turn, in seconds. */
  seconds: number;
  clockwise: boolean;
  /** Where the turn starts, in degrees, so two voices with the same mix still differ. */
  start: number;
};

export type GlobeLook = {
  ground: GlobeTurn & { stops: GlobeStop[] };
  clouds: GlobeTurn & { clouds: GlobeCloud[] };
};

const C = GLOBE_COLORS;

/** The mixes: how much of the ball is green, how much orange, and how deep. Gold always stands between them. */
const MIXES: GlobeStop[][] = [
  // the mark itself: green and orange in equal parts
  [
    { at: 0, color: C.green },
    { at: 0.5, color: C.gold },
    { at: 1, color: C.orange },
  ],
  // mostly orange, green at one side
  [
    { at: 0, color: C.greenLight },
    { at: 0.28, color: C.gold },
    { at: 0.62, color: C.orange },
    { at: 1, color: C.orangeDeep },
  ],
  // mostly green, orange at one side
  [
    { at: 0, color: C.greenDeep },
    { at: 0.42, color: C.green },
    { at: 0.74, color: C.gold },
    { at: 1, color: C.orangeLight },
  ],
  // light: soft green and soft orange round a wide gold band
  [
    { at: 0, color: C.greenLight },
    { at: 0.36, color: C.gold },
    { at: 0.64, color: C.gold },
    { at: 1, color: C.orangeLight },
  ],
  // deep: dark green into full orange
  [
    { at: 0, color: C.greenDeep },
    { at: 0.34, color: C.green },
    { at: 0.6, color: C.gold },
    { at: 1, color: C.orangeDeep },
  ],
  // green heart: orange, gold, green, gold, orange
  [
    { at: 0, color: C.orange },
    { at: 0.26, color: C.gold },
    { at: 0.5, color: C.green },
    { at: 0.74, color: C.gold },
    { at: 1, color: C.orangeLight },
  ],
];

/** The look of the voice at place `index` of the list (any whole number; it goes round). */
export function globeLook(index: number): GlobeLook {
  const n = Number.isFinite(index) ? Math.abs(Math.trunc(index)) : 0;
  const round = Math.floor(n / MIXES.length);
  return {
    ground: {
      stops: MIXES[n % MIXES.length]!,
      seconds: 18 + (n % 4) * 2,
      clockwise: n % 2 === 0,
      start: (n * 47 + round * 90) % 360,
    },
    clouds: {
      clouds: [
        { x: 0.36, y: 0.34, r: 0.2, color: C.cream },
        { x: 0.66, y: 0.6, r: 0.17, color: C.cream },
        { x: 0.4, y: 0.68, r: 0.15, color: C.gold },
      ],
      seconds: 10 + (n % 3) * 2,
      clockwise: n % 2 !== 0,
      start: (n * 83 + round * 45) % 360,
    },
  };
}
