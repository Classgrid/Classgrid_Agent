import { memo, useId, type CSSProperties } from "react";
import { globeLook, type GlobeTurn } from "./globeLook";

/**
 * A voice's round picture, the phone app's own (classgrid-mobile/src/components/voice/VoiceGlobe.tsx): a ball of the
 * Classgrid mark's green and orange whose colours move inside it. The ground turns slowly one way, light clouds drift
 * over it the other way, and a light on its upper side makes it read as a ball. Each voice has its own mix
 * (globeLook.ts, the same file as the phone's). While its voice is heard (`active`) the ball breathes.
 *
 * Only transforms move, so a whole row of them stays smooth while it slides.
 */

/** The layers are drawn on a square this much wider than the ball, so its corners never show while it turns. */
const SPREAD = 1.5;
const EDGE = (1 - 1 / SPREAD) / 2;

const STYLE = `
@keyframes cg-globe-turn { from { transform: rotate(var(--cg-from)); } to { transform: rotate(var(--cg-to)); } }
@keyframes cg-globe-breathe { from { transform: scale(1); } to { transform: scale(1.06); } }
.cg-globe { transition: transform 200ms ease-out; }
.cg-globe[data-active="true"] { animation: cg-globe-breathe 520ms ease-in-out infinite alternate; }
.cg-globe-layer { position: absolute; inset: -25%; transform: rotate(var(--cg-from)); animation: cg-globe-turn var(--cg-turn) linear infinite; will-change: transform; }
@media (prefers-reduced-motion: reduce) { .cg-globe[data-active="true"], .cg-globe-layer { animation: none; } }
`;

/** The balls' movement: once on a page that shows them. */
export const VoiceGlobeStyle = () => <style>{STYLE}</style>;

const turning = (turn: GlobeTurn) => ({
  "--cg-from": `${turn.start}deg`,
  "--cg-to": `${turn.start + (turn.clockwise ? 360 : -360)}deg`,
  "--cg-turn": `${turn.seconds}s`,
}) as CSSProperties;

export const VoiceGlobe = memo(function VoiceGlobe({ index, size, active = false }: { index: number; size: number; active?: boolean }) {
  const id = useId().replace(/[^a-zA-Z0-9_-]/g, "");
  const { ground, clouds } = globeLook(index);
  // The ground is drawn across the wide square; its colours are placed so the ball itself shows all of them
  const colours = ground.stops.map((s) => `${s.color} ${((EDGE + s.at / SPREAD) * 100).toFixed(2)}%`).join(", ");
  return (
    <span aria-hidden className="cg-globe block" data-active={active} style={{ width: size, height: size }}>
      <span className="relative isolate block h-full w-full overflow-hidden rounded-full" style={{ backgroundColor: ground.stops[0]?.color }}>
        <span className="cg-globe-layer" style={{ ...turning(ground), backgroundImage: `linear-gradient(to right, ${colours})` }} />
        <span className="cg-globe-layer" style={turning(clouds)}>
          <svg viewBox="0 0 100 100" className="block h-full w-full">
            <defs>
              {clouds.clouds.map((c, i) => (
                <radialGradient key={i} id={`${id}c${i}`}>
                  <stop offset="0" stopColor={c.color} stopOpacity={0.85} />
                  <stop offset="0.5" stopColor={c.color} stopOpacity={0.4} />
                  <stop offset="1" stopColor={c.color} stopOpacity={0} />
                </radialGradient>
              ))}
            </defs>
            {clouds.clouds.map((c, i) => <circle key={i} cx={c.x * 100} cy={c.y * 100} r={c.r * 100} fill={`url(#${id}c${i})`} />)}
          </svg>
        </span>
        {/* The light on the ball's upper side and the shade round its edge */}
        <span className="absolute inset-0" style={{ backgroundImage: "radial-gradient(circle at 33% 24%, rgba(255,255,255,0.6), rgba(255,255,255,0) 40%), radial-gradient(circle closest-side, rgba(0,0,0,0) 70%, rgba(0,0,0,0.2) 100%)" }} />
      </span>
    </span>
  );
});
