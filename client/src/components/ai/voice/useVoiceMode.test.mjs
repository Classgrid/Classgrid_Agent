// A voice talk stays voice to voice: the real useVoiceMode.ts, liveVoice.ts and lineKeeper.ts run here in React, on a
// made-up clock, with a made-up socket, server, microphone and player. Owner, 2026-12-26: "showing aloud is banned,
// not a single time, not a single case". In every case in which the live line is only away for a moment, this is
// checked for the whole talk:
//   - nothing is read aloud (startReading is never called),
//   - the microphone never goes into turn-by-turn listening, nothing is sent to /api/voice/transcribe,
//   - nothing is sent into the chat as the person's message,
//   - the talk's way is never "turns",
//   - and the talk has its line again, with what was said meanwhile sent to it first, in order.
// The cases: the server is away when the talk begins, "not ready", the connection drops in the middle, the server is
// away for ten minutes, Amazon's hearing fails, another talk takes the line, the chat works and ends its answer in
// the gap, words are said in the gap, a message is typed in the gap, the microphone is switched off in the gap, the
// talk ends while a line is being asked for, a line that ends before the talk takes it, a dead connection that still
// says it is connected, an older server, twenty drops in a row, forty silent minutes.
// And the cases that are turn by turn by design (the server's own final no): the answer is spoken with voice mode's
// own reading id, which the read-aloud player never draws (reading.ts isVoiceReading, ReadingBar.tsx).
//
// Run: node --test src/components/ai/voice/useVoiceMode.test.mjs   (from the client folder)
// The same cases against another copy of the voice files (the ones before the fix, to see them fail):
//   VOICE_TEST_SRC=<folder with useVoiceMode.ts, liveVoice.ts, bargeGate.ts> node --test ...

import test, { mock } from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const source = process.env.VOICE_TEST_SRC ? path.resolve(process.env.VOICE_TEST_SRC) : here;
const client = path.resolve(here, "../../../..");
const outFile = path.join(client, "node_modules/.cache/voice-test/useVoiceMode.bundle.mjs");

// ── The browser's part, as far as the hook and React need it ──
globalThis.window = globalThis;
globalThis.HTMLIFrameElement = class HTMLIFrameElement {};
const windowFns = new Map();
globalThis.addEventListener = (name, fn) => { if (!windowFns.has(name)) windowFns.set(name, new Set()); windowFns.get(name).add(fn); };
globalThis.removeEventListener = (name, fn) => { windowFns.get(name)?.delete(fn); };
const fireWindow = (name) => { for (const fn of [...(windowFns.get(name) || [])]) fn({ type: name }); };
Object.defineProperty(globalThis, "localStorage", { configurable: true, value: { getItem: (k) => (k === "token" ? "test-token" : null), setItem() {}, removeItem() {} } });
const doc = { nodeType: 9, addEventListener() {}, removeEventListener() {}, activeElement: null, body: null, defaultView: globalThis, createElement: () => ({}) };
const makeContainer = () => ({ nodeType: 1, nodeName: "DIV", tagName: "DIV", ownerDocument: doc, addEventListener() {}, removeEventListener() {}, firstChild: null, lastChild: null, childNodes: [], appendChild() {}, removeChild() {}, insertBefore() {}, textContent: "" });
doc.body = makeContainer();
doc.documentElement = doc.body;
globalThis.IS_REACT_ACT_ENVIRONMENT = false;

// ── The real hook, bundled with stand-ins for what touches the machine ──
const STUBS = {
  "@/lib/socketClient": "export const getSocket = () => globalThis.__vt.socket;",
  "@/lib/rescue": "export const RESCUE_SOCKET_PATH = '/rescue/socket.io'; export const isMainDown = () => false; export const fetchWithRescue = (...a) => globalThis.__vt.rescueFetch(...a);",
  "../reading": "const M = '#voice-mode'; export const selectionReadingId = (id, text) => id + '#selection:' + text; export const voiceReadingId = (id) => id + M; export const isVoiceReading = (id) => !!id && id.endsWith(M); export const startReading = (...a) => globalThis.__vt.reading.start(...a); export const getReading = () => globalThis.__vt.reading.state; export const closeReading = () => globalThis.__vt.reading.close(); export const subscribeReading = (fn) => globalThis.__vt.reading.subscribe(fn);",
  "./mic": "export const openMic = (h) => globalThis.__vt.openMic(h);",
  "./pcmPlayer": "export const createPcmPlayer = (a, b) => globalThis.__vt.createPlayer(a, b);",
  "./voiceChoice": "export const getSpeaksAnswers = () => globalThis.__vt.speaks; export const getVoiceChoice = () => 'v1'; export const subscribeVoice = () => () => {}; export const useVoiceChoice = () => ({ voice: 'v1' });",
  "./voicePrefs": "export const getSpokenLanguage = () => globalThis.__vt.language; export const subscribeSpokenLanguage = (fn) => { globalThis.__vt.languageFns.add(fn); return () => globalThis.__vt.languageFns.delete(fn); };",
  "./editorSound": "export const unlockEditorSound = () => {}; export const voiceLog = (t) => { globalThis.__vt.log.push(t); }; export const editorContext = () => null; export const editorAudio = () => null;",
  sonner: "export const toast = { error: (m) => globalThis.__vt.toasts.push(String(m)) };",
};
const esbuild = await import("esbuild");
await esbuild.build({
  stdin: { contents: 'export { useVoiceMode } from "./useVoiceMode";', resolveDir: source, loader: "ts" },
  bundle: true,
  format: "esm",
  platform: "node",
  outfile: outFile,
  external: ["react"],
  nodePaths: [path.join(client, "node_modules")],
  logLevel: "silent",
  define: { "import.meta.env.DEV": "false", "import.meta.env.VITE_API_URL": '""', "import.meta.env.VITE_EDITOR": '""' },
  plugins: [{
    name: "stand-ins",
    setup(build) {
      build.onResolve({ filter: /.*/ }, (args) => (Object.hasOwn(STUBS, args.path) ? { path: args.path, namespace: "stand-in" } : args.path.startsWith("@/") ? { errors: [{ text: `no stand-in for ${args.path}` }] } : null));
      build.onLoad({ filter: /.*/, namespace: "stand-in" }, (args) => ({ contents: STUBS[args.path], loader: "js" }));
    },
  }],
});
const React = (await import("react")).default;
const { createRoot } = await import("react-dom/client");
const { useVoiceMode } = await import(`${pathToFileURL(outFile).href}?t=${Date.now()}`);

// ── The made-up world ──
const START = 1_800_000_000_000;
const realImmediate = setImmediate;
/** Everything that was started runs to its next wait, and React draws. */
const settle = async () => { for (let i = 0; i < 5; i++) await new Promise((r) => realImmediate(r)); };
/** The clock moves on; `each` is called before every step (the microphone's frames, for instance). */
const advance = async (ms, step = 100, each) => {
  let left = ms;
  while (left > 0) {
    const d = Math.min(step, left);
    each?.();
    mock.timers.tick(d);
    left -= d;
    await settle();
  }
};
const samplesOf = (base64) => {
  const bytes = Buffer.from(base64, "base64");
  return new Int16Array(bytes.buffer, bytes.byteOffset, bytes.byteLength / 2);
};

function makeWorld() {
  const w = {
    log: [], toasts: [], speaks: true, language: "en-IN", languageFns: new Set(),
    sends: [], handoffs: [], stops: 0, rescueCalls: [], listens: 0, fetches: [],
    micDelay: 0, micFails: false, fetchDelay: 0, mic: null, frameNo: 0, players: [],
    // The server: how it answers the asking for a ticket and the start of the line
    http: "ok", // "ok" | "down" | "hang" | a status number | "noreason" | a reason the server gives
    ack: "ok", // "ok" | "none" | "refuse" | "language"
    knowsPing: true, answersPing: true, deaf: false, comesBack: true,
    tickets: 0, starts: [], audio: [], notes: [], typed: 0, stopsSent: 0, pings: 0, sets: [],
  };
  // Read aloud's engine (reading.ts): every start is written down
  w.reading = {
    state: null, starts: [], closes: 0, fns: new Set(), finish: null,
    tell() { for (const fn of [...w.reading.fns]) fn(); },
    start(text, id) {
      w.reading.starts.push({ text, id, at: Date.now() });
      w.reading.state = { messageId: id, phase: "playing" };
      w.reading.tell();
      return new Promise((resolve) => { w.reading.finish = (result = { ok: true }) => { w.reading.state = { messageId: id, phase: "ended" }; w.reading.finish = null; resolve(result); }; });
    },
    close() { w.reading.closes += 1; w.reading.state = null; w.reading.tell(); },
    subscribe(fn) { w.reading.fns.add(fn); return () => w.reading.fns.delete(fn); },
  };
  // Turn by turn's hearing (/api/voice/transcribe)
  w.rescueFetch = async (url) => { w.rescueCalls.push(String(url)); return { ok: true, status: 200, json: async () => ({ text: "what was said" }) }; };
  // The microphone
  w.openMic = async (handlers) => {
    if (w.micDelay) await new Promise((r) => setTimeout(r, w.micDelay));
    if (w.micFails) throw new Error("The microphone could not start.");
    const m = { handlers, fn: null, closed: false, pauses: 0, listen() { w.listens += 1; }, pause() { m.pauses += 1; }, close() { m.closed = true; }, stream(fn) { m.fn = fn; } };
    w.mic = m;
    return m;
  };
  /** 20 ms of the microphone; each frame's samples are its number, so the order can be read on the other side. */
  w.frame = (level = 2000) => { const f = new Int16Array(320).fill(++w.frameNo); w.mic?.fn?.(f, level); return w.frameNo; };
  w.createPlayer = () => { const p = { pushed: 0, stopped: 0, closed: false, playing: false, audible: false, latency: 0, push() { p.pushed += 1; }, hold() {}, resume() {}, stop() { p.stopped += 1; }, close() { p.closed = true; }, farLevel: () => 0 }; w.players.push(p); return p; };

  // The app's socket
  const fns = new Map();
  const engineFns = new Map();
  const add = (map, name, fn) => { if (!map.has(name)) map.set(name, new Set()); map.get(name).add(fn); };
  let socketNo = 1;
  const record = (name, args) => {
    const at = Date.now();
    if (name === "voice:audio") { const s = samplesOf(args[0]); w.audio.push({ at, length: s.length, first: s[0], last: s[s.length - 1], socket: s2.id }); }
    else if (name === "voice:note") w.notes.push({ at, ...args[0] });
    else if (name === "voice:typed") w.typed += 1;
    else if (name === "voice:stop") w.stopsSent += 1;
    else if (name === "voice:set") w.sets.push(args[0]);
  };
  const s2 = {
    id: "sock1", connected: true, engineCloses: 0,
    on(name, fn) { add(fns, name, fn); return s2; },
    off(name, fn) { fns.get(name)?.delete(fn); return s2; },
    fire(name, ...args) { for (const fn of [...(fns.get(name) || [])]) fn(...args); },
    emit(name, ...args) { if (s2.connected && !w.deaf) record(name, args); return s2; },
    timeout(ms) {
      return {
        emit(name, ...args) {
          const ack = args.pop();
          let done = false;
          const timer = setTimeout(() => { if (!done) { done = true; ack(new Error("operation has timed out")); } }, ms);
          const answer = (value) => { if (!done) { done = true; clearTimeout(timer); ack(null, value); } };
          if (!s2.connected || w.deaf) return;
          if (name === "voice:start") {
            if (w.ack === "none") return;
            if (w.ack === "refuse") { answer({ ok: false, code: "bad_ticket" }); return; }
            if (w.ack === "language") { answer({ ok: false, code: "language" }); return; }
            w.starts.push({ at: Date.now(), socket: s2.id, ...args[0] });
            answer(w.knowsPing ? { ok: true, ping: true } : { ok: true });
          } else if (name === "voice:ping") {
            w.pings += 1;
            if (w.knowsPing && w.answersPing) answer({ ok: true, live: true });
          }
        },
      };
    },
    io: {
      opts: { path: "/socket.io" },
      engine: {
        on(name, fn) { add(engineFns, name, fn); },
        off(name, fn) { engineFns.get(name)?.delete(fn); },
        close() { s2.engineCloses += 1; s2.drop(); if (w.comesBack) setTimeout(() => { w.deaf = false; s2.up(); }, 500); },
      },
    },
    /** The connection is gone. */
    drop() { if (!s2.connected) return; s2.connected = false; s2.fire("disconnect", "transport close"); },
    /** A new connection. */
    up() { if (s2.connected) return; s2.connected = true; s2.id = `sock${++socketNo}`; s2.fire("connect"); },
    /** The connection's own beat (every 25 s on the real one). */
    beat() { for (const fn of [...(engineFns.get("packet") || [])]) fn(); },
    /** The server says something on the line. */
    say(event) { s2.fire("voice:event", event); },
  };
  s2.volatile = { emit: (...args) => s2.emit(...args) };
  w.socket = s2;
  return w;
}

globalThis.fetch = async (url, init) => {
  const w = globalThis.__vt;
  const u = String(url);
  const body = init?.body ? JSON.parse(init.body) : null;
  w.fetches.push({ url: u, at: Date.now(), body });
  assert.ok(u.endsWith("/api/ai/voice/live"), `an unexpected request: ${u}`);
  if (w.fetchDelay) await new Promise((r) => setTimeout(r, w.fetchDelay));
  const mode = typeof w.http === "function" ? w.http(body) : w.http;
  if (mode === "down" || !w.socket.connected) throw new TypeError("fetch failed");
  if (mode === "hang") return new Promise((_, reject) => init.signal.addEventListener("abort", () => reject(Object.assign(new Error("This operation was aborted"), { name: "AbortError" }))));
  if (typeof mode === "number") return { ok: false, status: mode, json: async () => ({}) };
  if (mode === "ok") return { ok: true, status: 200, json: async () => ({ live: true, ticket: `ticket-${++w.tickets}` }) };
  if (mode === "noreason") return { ok: true, status: 200, json: async () => ({ live: false }) };
  return { ok: true, status: 200, json: async () => ({ live: false, reason: mode }) };
};

const baseOptions = (w) => ({
  generating: false, waiting: false, workStep: "", answer: null, chat: 1, chatId: "chat-1", lastId: null, lastCount: 0, model: "model-1", blocked: false,
  send: (text) => { w.sends.push(text); },
  handOff: (text, how) => { w.handoffs.push({ text, how }); },
  stop: () => { w.stops += 1; },
  plain: (markdown) => markdown,
});

/** One talk's screen: the hook in a component, everything it showed written down. */
async function mount(setup) {
  mock.timers.reset(); // (a test that failed half-way left its clock on)
  mock.timers.enable({ apis: ["setTimeout", "setInterval", "Date"], now: START });
  const w = makeWorld();
  setup?.(w);
  globalThis.__vt = w;
  const seen = { v: null, ways: [], phases: [], notices: [] };
  const H = ({ o }) => {
    const v = useVoiceMode(o);
    seen.v = v;
    seen.ways.push(v.way);
    seen.phases.push(v.phase);
    if (v.notice) seen.notices.push(v.notice);
    return null;
  };
  let options = baseOptions(w);
  const root = createRoot(makeContainer());
  root.render(React.createElement(H, { o: options }));
  await settle();
  const t = {
    w, seen,
    get v() { return seen.v; },
    async set(change) { options = { ...options, ...change }; root.render(React.createElement(H, { o: options })); await settle(); },
    async start() { void seen.v.start(); await settle(); },
    /** The person speaks for this long (frames every 20 ms, as the microphone gives them). */
    async speak(ms, level = 2000) { const from = w.frameNo + 1; await advance(ms, 20, () => w.frame(level)); return { from, to: w.frameNo }; },
    /** The talk is over: nothing of it may go on. */
    async finish() {
      seen.v.end();
      await settle();
      root.unmount();
      await settle();
      const asked = w.fetches.length;
      const started = w.starts.length;
      await advance(120_000, 500);
      assert.equal(w.fetches.length, asked, "a talk that ended asks for no line");
      assert.equal(w.starts.length, started, "a talk that ended starts no line");
      mock.timers.reset();
    },
  };
  return t;
}

/** The rule itself: in a talk whose line was only away, nothing of turn by turn happened. */
function neverReadAloud(t, what) {
  const { w, seen } = t;
  assert.deepEqual(w.reading.starts, [], `${what}: nothing is read aloud`);
  assert.equal(w.listens, 0, `${what}: the microphone never listens turn by turn`);
  assert.deepEqual(w.rescueCalls, [], `${what}: nothing is sent to be written down turn by turn`);
  assert.deepEqual(w.sends, [], `${what}: nothing is sent into the chat as the person's message`);
  assert.ok(!seen.ways.includes("turns"), `${what}: the talk's way is never turn by turn`);
  assert.deepEqual(w.toasts, [], `${what}: no error is shown`);
}
const isLive = (t) => t.v.on && t.v.way === "live" && t.w.starts.length > 0;
/** The sound the server got: every frame number from `from` to `to`, in order, none twice. */
function heardInOrder(w, from, to, sinceStart = 0) {
  const pieces = w.audio.filter((a) => a.at >= sinceStart && a.last >= from && a.first <= to && a.first > 0);
  let last = 0;
  for (const p of pieces) {
    assert.ok(p.first >= last, `sound out of order: a piece starting at frame ${p.first} after one ending at ${last}`);
    last = p.last;
  }
  const firstHeard = pieces.length ? pieces[0].first : 0;
  const lastHeard = pieces.length ? pieces[pieces.length - 1].last : 0;
  return { pieces, firstHeard, lastHeard };
}

test("a normal talk: the line opens, the microphone goes to it, nothing is read aloud", async () => {
  const t = await mount();
  await t.start();
  await advance(300);
  assert.equal(t.v.way, "live");
  assert.equal(t.v.phase, "listening");
  assert.equal(t.w.starts.length, 1);
  assert.ok(t.w.starts[0].talk && /^[\w-]{8,64}$/.test(t.w.starts[0].talk), "the talk has its own id");
  const said = await t.speak(2000);
  const got = heardInOrder(t.w, said.from, said.to);
  assert.ok(got.firstHeard <= said.from + 5 && got.lastHeard >= said.to - 5, "what was said reached the line");
  neverReadAloud(t, "a normal talk");
  await t.finish();
  assert.equal(t.w.stopsSent, 1, "the line is given back when the talk ends");
});

test("the server is away when the talk begins: the talk begins at once, waits, and gets its line", async () => {
  const t = await mount((w) => { w.http = "down"; });
  await t.start();
  await advance(200);
  assert.equal(t.v.phase, "listening", "the talk has begun, it does not sit on 'starting'");
  assert.equal(t.v.way, "live");
  await advance(3000);
  const said = await t.speak(3000);
  await advance(14_000);
  assert.ok(t.w.fetches.length >= 15, `it was asked for again and again (${t.w.fetches.length} times in 20 s)`);
  assert.equal(t.w.starts.length, 0);
  t.w.http = "ok";
  await advance(1500);
  assert.equal(t.w.starts.length, 1, "the line came within a second and a half of the server being back");
  const openedAt = t.w.starts[0].at;
  await advance(8000);
  const got = heardInOrder(t.w, said.from, said.to, openedAt);
  assert.ok(got.pieces.length >= 3, "what was said while the server was away went to the line");
  assert.ok(got.firstHeard <= said.from && got.lastHeard >= said.to - 1, `all of it (${got.firstHeard}..${got.lastHeard} of ${said.from}..${said.to})`);
  // (the server takes 128,000 bytes a second: a second of sound every 400 ms is under it)
  for (let i = 1; i < got.pieces.length; i++) assert.ok(got.pieces[i].at - got.pieces[i - 1].at >= 400 || got.pieces[i].length <= 1600, "kept sound goes out at the pace the server takes");
  for (const p of t.w.audio) assert.ok(p.length * 2 <= 64 * 1024, "no piece is over the server's size");
  neverReadAloud(t, "the server away at the start");
  await t.finish();
});

test("'not ready' and 'busy' at the start are asked again, and an answer with no reason too", async () => {
  for (const reason of ["not_ready", "busy", "noreason", 500, 502, "hang"]) {
    const t = await mount((w) => { w.http = reason; });
    await t.start();
    await advance(reason === "hang" ? 14_000 : 5000);
    assert.equal(t.v.way, "live", `${reason}: the talk waits`);
    assert.equal(t.w.starts.length, 0);
    t.w.http = "ok";
    await advance(reason === "hang" ? 8000 : 1500);
    assert.equal(t.w.starts.length, 1, `${reason}: the line came once the server gave it`);
    assert.ok(isLive(t));
    neverReadAloud(t, String(reason));
    await t.finish();
  }
});

test("the connection drops in the middle of a talk: the same talk goes on over a new line", async () => {
  const t = await mount();
  await t.start();
  await advance(500);
  await t.speak(1000);
  const talk = t.w.starts[0].talk;
  t.w.socket.drop();
  await settle();
  assert.equal(t.v.way, "live", "still voice to voice");
  assert.ok(t.v.on);
  const said = await t.speak(4000);
  await advance(26_000);
  assert.equal(t.w.starts.length, 1, "no line while there is no connection");
  t.w.socket.up();
  await advance(1000);
  assert.equal(t.w.starts.length, 2, "the line is asked for the moment the connection is back");
  assert.equal(t.w.starts[1].talk, talk, "the new line carries the same talk's id: the server goes on from what it knew");
  assert.notEqual(t.w.starts[1].socket, t.w.starts[0].socket);
  await advance(6000);
  const got = heardInOrder(t.w, said.from, said.to, t.w.starts[1].at);
  assert.ok(got.firstHeard <= said.from && got.lastHeard >= said.to - 1, "what was said with no connection went to the new line first");
  const after = await t.speak(1000);
  const live = heardInOrder(t.w, after.from, after.to, t.w.starts[1].at);
  assert.ok(live.lastHeard >= after.to - 5, "and the microphone goes on to it");
  assert.ok(live.firstHeard > got.lastHeard, "after the kept words, never before them");
  neverReadAloud(t, "a dropped connection");
  await t.finish();
});

test("the server is away for ten minutes: the talk still waits, and has its line seconds after it is back", async () => {
  const t = await mount();
  await t.start();
  await advance(500);
  t.w.http = "down";
  t.w.socket.say({ type: "live_ended", reason: "disconnected" });
  await advance(10 * 60_000, 250);
  assert.equal(t.v.way, "live");
  assert.equal(t.v.phase, "listening");
  assert.ok(t.w.fetches.length > 200, `asked the whole time (${t.w.fetches.length} times)`);
  assert.equal(t.w.starts.length, 1);
  t.w.http = "ok";
  await advance(3500);
  assert.equal(t.w.starts.length, 2, "the line is back within three and a half seconds");
  assert.ok(isLive(t));
  neverReadAloud(t, "ten minutes with no server");
  await t.finish();
});

test("Amazon's hearing fails on the server: a new line at once", async () => {
  const t = await mount();
  await t.start();
  await advance(500);
  t.w.socket.say({ type: "live_ended", reason: "hearing_failed" });
  await advance(800);
  assert.equal(t.w.starts.length, 2, "asked for again within a second");
  assert.equal(t.w.starts[1].talk, t.w.starts[0].talk);
  assert.ok(isLive(t));
  neverReadAloud(t, "hearing failed");
  await t.finish();
});

test("every reason a line can end for that is not the server's own final no gets a new line", async () => {
  for (const reason of ["hearing_failed", "disconnected", "ended", "error", "timeout", "", "something_new"]) {
    const t = await mount();
    await t.start();
    await advance(500);
    t.w.socket.say({ type: "live_ended", reason });
    await advance(1500);
    assert.equal(t.w.starts.length, 2, `"${reason}": a new line`);
    assert.ok(isLive(t), `"${reason}": voice to voice`);
    neverReadAloud(t, `ended with "${reason}"`);
    await t.finish();
  }
});

test("another talk of the person's takes the line: this one waits politely and gets it back", async () => {
  const t = await mount();
  await t.start();
  await advance(500);
  t.w.http = (body) => (body?.back ? "busy" : "ok");
  t.w.socket.say({ type: "live_ended", reason: "replaced" });
  await advance(46_000, 250);
  assert.equal(t.w.starts.length, 1, "it does not take the line back from the newer talk");
  const asked = t.w.fetches.filter((f) => f.at > START + 500);
  assert.ok(asked.length >= 2 && asked.length <= 4, `asked slowly (${asked.length} times in 46 s)`);
  assert.ok(asked.every((f) => f.body.back === true), "asked politely");
  assert.equal(t.v.way, "live");
  t.w.http = "ok";
  await advance(16_000, 250);
  assert.equal(t.w.starts.length, 2, "the line is back once the other talk is over");
  neverReadAloud(t, "a line taken by another talk");
  await t.finish();
});

test("the chat works while the line is away and ends its answer: nothing is read, the new line is told", async () => {
  const t = await mount();
  await t.start();
  await advance(500);
  // The talking model hands work to the chat, and the chat begins it
  t.w.socket.say({ type: "handoff", id: "h1", request: "make the page", chat: "chat-1", turn: 1 });
  await settle();
  assert.deepEqual(t.w.handoffs, [{ text: "make the page", how: "now" }]);
  await t.set({ generating: true, workStep: "Writing the file" });
  // The server restarts
  t.w.http = "down";
  t.w.socket.drop();
  await advance(5000);
  // The chat's answer ends while there is no line
  await t.set({ generating: false, workStep: "", answer: { id: "answer-1", content: "The page is made.", quota: false } });
  await advance(5000);
  assert.deepEqual(t.w.reading.starts, [], "the chat's answer is not read aloud");
  assert.equal(t.v.way, "live");
  t.w.http = "ok";
  t.w.socket.up();
  await advance(1500);
  assert.equal(t.w.starts.length, 2);
  assert.equal(t.w.notes.length, 1, "the new line is told that the work ended");
  assert.equal(t.w.notes[0].kind, "done");
  assert.equal(t.w.notes[0].text, "The page is made.");
  neverReadAloud(t, "work ending while the line is away");
  await t.finish();
});

test("the chat answers something of its own while the line is away: nothing is read", async () => {
  const t = await mount();
  await t.start();
  await advance(500);
  await t.set({ generating: true });
  t.w.http = "down";
  t.w.socket.drop();
  await advance(3000);
  await t.set({ generating: false, answer: { id: "answer-2", content: "Here it is.", quota: false } });
  await advance(3000);
  await t.set({ generating: true });
  await advance(2000);
  await t.set({ generating: false, answer: { id: "answer-3", content: "And another.", quota: false } });
  await advance(2000);
  t.w.http = "ok";
  t.w.socket.up();
  await advance(1500);
  assert.ok(isLive(t) && t.w.starts.length === 2);
  assert.equal(t.w.notes.length, 0, "an answer the talk did not ask for is not told");
  neverReadAloud(t, "the chat's own answers in the gap");
  await t.finish();
});

test("a message typed in the gap is told to the new line before anything else", async () => {
  const t = await mount();
  await t.start();
  await advance(500);
  t.w.http = "down";
  t.w.socket.drop();
  await advance(2000);
  t.v.typed("look at this file");
  await t.set({ generating: true });
  await advance(2000);
  await t.set({ generating: false, answer: { id: "answer-4", content: "I looked at it.", quota: false } });
  await advance(1000);
  t.w.http = "ok";
  t.w.socket.up();
  await advance(1500);
  assert.equal(t.w.starts.length, 2);
  assert.equal(t.w.typed, 1, "the line is told a message was sent from the chat box");
  assert.equal(t.w.notes.length, 1);
  assert.equal(t.w.notes[0].typed, true);
  neverReadAloud(t, "a typed message in the gap");
  await t.finish();
});

test("the microphone switched off in the gap: nothing said with it off is sent later", async () => {
  const t = await mount();
  await t.start();
  await advance(500);
  t.w.http = "down";
  t.w.socket.drop();
  await t.speak(2000);
  t.v.toggleMute();
  await settle();
  await t.speak(2000);
  const before = t.w.audio.length;
  t.w.http = "ok";
  t.w.socket.up();
  await advance(5000);
  assert.equal(t.w.starts.length, 2);
  // (the asking had waited for the connection since before the microphone was switched off: the line is told now)
  assert.equal(t.w.sets.at(-1)?.muted, true, "the new line knows the microphone is off");
  assert.equal(t.w.audio.length, before, "no kept sound goes out");
  neverReadAloud(t, "muted in the gap");
  await t.finish();
});

test("the talk ends while a line is being asked for: the line that comes is given back", async () => {
  const t = await mount((w) => { w.http = "hang"; });
  await t.start();
  await advance(1000);
  assert.equal(t.v.phase, "listening");
  t.v.end();
  await settle();
  assert.equal(t.v.on, false);
  t.w.http = "ok";
  await advance(30_000, 250);
  assert.equal(t.w.starts.length, 0, "no line is started for a talk that ended");
  assert.ok(t.w.mic.closed, "the microphone is closed");
  neverReadAloud(t, "ended while asking");
  await t.finish();
});

test("the talk ends in the instant its line arrives: that line is closed on the server", async () => {
  const t = await mount((w) => { w.micDelay = 3000; });
  await t.start();
  await advance(1000);
  assert.equal(t.w.starts.length, 1, "the line opened while the microphone is still opening");
  t.v.end();
  await advance(5000);
  assert.equal(t.v.on, false);
  assert.equal(t.w.stopsSent, 1, "the server's talk is ended, it does not stay open with no one in it");
  neverReadAloud(t, "ended while the microphone opened");
  await t.finish();
});

test("a line that ends before the talk takes it is asked for again", async () => {
  const t = await mount((w) => { w.micDelay = 2000; });
  await t.start();
  await advance(500);
  assert.equal(t.w.starts.length, 1);
  t.w.socket.say({ type: "live_ended", reason: "hearing_failed" });
  await advance(3500);
  assert.equal(t.v.phase, "listening");
  assert.equal(t.w.starts.length, 2, "the talk has a line that hears, not a closed one");
  assert.ok(isLive(t));
  const said = await t.speak(1000);
  assert.ok(heardInOrder(t.w, said.from, said.to).lastHeard >= said.to - 5, "and its microphone goes to it");
  neverReadAloud(t, "a line closed before it was taken");
  await t.finish();
});

test("no microphone: the talk does not start, and the line asked for is given back", async () => {
  const t = await mount((w) => { w.micFails = true; });
  await t.start();
  await advance(2000);
  assert.equal(t.v.on, false);
  assert.equal(t.w.toasts.length, 1);
  assert.equal(t.w.starts.length, 1);
  assert.equal(t.w.stopsSent, 1, "the server's talk is not left open");
  assert.deepEqual(t.w.reading.starts, []);
  t.w.toasts.length = 0;
  await t.finish();
});

test("a dead connection that still says it is connected is noticed in seconds, not in fifteen minutes", async () => {
  const t = await mount();
  await t.start();
  await advance(10_000);
  assert.ok(t.w.pings >= 2, "the open line is checked");
  assert.equal(t.w.starts.length, 1);
  // The network is gone without a word: nothing arrives, nothing is answered, the socket still says "connected"
  t.w.deaf = true;
  const said = await t.speak(3000);
  await advance(10_000);
  assert.equal(t.w.socket.engineCloses, 1, "the dead connection is closed by the app");
  await advance(3000);
  assert.equal(t.w.starts.length, 2, "and the talk has a new line on a new connection, within sixteen seconds");
  await advance(6000);
  assert.ok(isLive(t));
  neverReadAloud(t, "a dead connection");
  void said;
  await t.finish();
});

test("the start of the line gets no answer on a connection that says it is connected: opened again, asked again", async () => {
  const t = await mount((w) => { w.ack = "none"; });
  await t.start();
  await advance(7000);
  assert.ok(t.w.socket.engineCloses >= 1, "the connection that carried no answer is opened again");
  t.w.ack = "ok";
  await advance(9000);
  assert.equal(t.w.starts.length, 1);
  assert.ok(isLive(t));
  neverReadAloud(t, "a start with no answer");
  await t.finish();
});

test("a refused ticket is asked for again", async () => {
  const t = await mount((w) => { w.ack = "refuse"; });
  await t.start();
  await advance(4000);
  assert.equal(t.v.way, "live");
  t.w.ack = "ok";
  await advance(1500);
  assert.equal(t.w.starts.length, 1);
  neverReadAloud(t, "a refused ticket");
  await t.finish();
});

test("an older server (it does not answer the line check): a quiet connection is found by its beat", async () => {
  const t = await mount((w) => { w.knowsPing = false; });
  await t.start();
  // A living connection: its beat comes every 25 s
  for (let i = 0; i < 8; i++) { await advance(25_000, 500); t.w.socket.beat(); }
  assert.equal(t.w.starts.length, 1, "a living line is left alone");
  assert.equal(t.w.pings, 0);
  // Now nothing comes any more
  t.w.deaf = true;
  await advance(45_000, 500);
  assert.equal(t.w.socket.engineCloses, 1, "no beat for forty seconds: the connection is opened again");
  await advance(3000);
  assert.equal(t.w.starts.length, 2);
  neverReadAloud(t, "an older server");
  await t.finish();
});

test("twenty drops in a row, of every kind: always back to voice to voice", async () => {
  const t = await mount();
  await t.start();
  await advance(500);
  const kinds = ["drop", "hearing_failed", "server", "replaced", "deaf"];
  for (let i = 0; i < 20; i++) {
    const kind = kinds[i % kinds.length];
    const lines = t.w.starts.length;
    if (kind === "drop") { t.w.socket.drop(); await t.speak(600); await advance(1500); t.w.socket.up(); }
    else if (kind === "hearing_failed") t.w.socket.say({ type: "live_ended", reason: "hearing_failed" });
    else if (kind === "server") { t.w.http = "down"; t.w.socket.drop(); await advance(7000); t.w.http = "ok"; t.w.socket.up(); }
    else if (kind === "replaced") t.w.socket.say({ type: "live_ended", reason: "replaced" });
    else { t.w.deaf = true; await advance(12_000); }
    await advance(18_000, 250);
    assert.equal(t.w.starts.length, lines + 1, `drop ${i + 1} (${kind}): one new line`);
    assert.ok(isLive(t), `drop ${i + 1} (${kind}): voice to voice`);
    assert.equal(t.v.phase, "listening");
    await t.speak(400);
  }
  assert.ok(t.w.starts.every((s) => s.talk === t.w.starts[0].talk), "all twenty-one lines are the same talk");
  neverReadAloud(t, "twenty drops");
  await t.finish();
});

test("forty silent minutes: the line stays, nothing is asked again, nothing is read", async () => {
  const t = await mount();
  await t.start();
  await advance(40 * 60_000, 1000);
  assert.equal(t.w.starts.length, 1, "the same line the whole time");
  assert.equal(t.w.fetches.length, 1);
  assert.ok(t.w.pings > 700, "checked the whole time");
  assert.ok(isLive(t));
  const said = await t.speak(1000);
  assert.ok(heardInOrder(t.w, said.from, said.to).lastHeard >= said.to - 5, "and it still hears");
  neverReadAloud(t, "forty silent minutes");
  await t.finish();
});

test("the computer is online again: the line is asked for now, not at the next round", async () => {
  const t = await mount();
  await t.start();
  await advance(500);
  t.w.http = "down";
  t.w.socket.say({ type: "live_ended", reason: "disconnected" });
  await advance(90_000, 250); // (by now it is asked every three seconds)
  t.w.http = "ok";
  const asked = t.w.fetches.length;
  fireWindow("online");
  await advance(400);
  assert.equal(t.w.fetches.length, asked + 1, "asked at once");
  assert.equal(t.w.starts.length, 2);
  neverReadAloud(t, "online again");
  await t.finish();
});

test("the voice was speaking when the line dropped: it stops, the talk listens, nothing takes its place", async () => {
  const t = await mount();
  await t.start();
  await advance(500);
  t.w.socket.say({ type: "heard", text: "tell me a story", turn: 1 });
  t.w.socket.say({ type: "text", delta: "Once upon a time. ", turn: 1 });
  t.w.socket.say({ type: "audio", data: "AAAA", turn: 1, text: "Once upon a time.", encoding: "mp3" });
  await settle();
  assert.equal(t.w.players.length, 1);
  assert.equal(t.w.players[0].pushed, 1);
  t.w.socket.drop();
  await settle();
  assert.ok(t.w.players[0].stopped >= 1, "the voice stops with its line");
  assert.equal(t.v.phase, "listening");
  await advance(2000);
  t.w.socket.up();
  await advance(1000);
  assert.equal(t.w.starts.length, 2);
  // (the new line counts its turns from one again: its first answer is taken)
  t.w.socket.say({ type: "heard", text: "go on", turn: 1 });
  t.w.socket.say({ type: "audio", data: "AAAA", turn: 1, text: "Then the fox ran.", encoding: "mp3" });
  await settle();
  assert.equal(t.w.players[0].pushed, 2, "the new line's voice is played");
  neverReadAloud(t, "a drop while the voice spoke");
  await t.finish();
});

// ── Turn by turn by design: only at the server's own final no, and then with the talk's own hidden voice ──
for (const reason of ["language", "unavailable", 401]) {
  test(`the server's own final no (${reason}): turn by turn, spoken with voice mode's own voice, never the read-aloud player's`, async () => {
    const t = await mount((w) => { w.http = reason; });
    await t.start();
    await advance(1000);
    assert.equal(t.v.way, "turns");
    assert.equal(t.w.fetches.length, 1, "a final no is not asked again");
    assert.equal(t.w.listens, 1, "the microphone listens for a turn");
    // One spoken turn, then the chat's answer
    t.w.mic.handlers.onTurn({ wav: new Uint8Array(44) });
    await advance(200);
    assert.deepEqual(t.w.sends, ["what was said"]);
    await t.set({ generating: true });
    await advance(1000);
    await t.set({ generating: false, answer: { id: "answer-9", content: "The answer.", quota: false } });
    await advance(500);
    assert.equal(t.w.reading.starts.length, 1);
    assert.equal(t.w.reading.starts[0].id, "answer-9#voice-mode", "spoken under voice mode's own id, which the read-aloud player never draws");
    t.w.reading.finish();
    await advance(1000);
    assert.equal(t.v.phase, "listening");
    await advance(60_000, 500);
    assert.equal(t.w.fetches.length, 1);
    await t.finish();
  });
}

test("a line that ends with the server's own final reason goes turn by turn, and is not asked for again", async () => {
  for (const reason of ["language", "signed_out", "not_allowed"]) {
    const t = await mount();
    await t.start();
    await advance(500);
    t.w.socket.say({ type: "live_ended", reason });
    await advance(30_000, 250);
    assert.equal(t.v.way, "turns", reason);
    assert.equal(t.w.starts.length, 1, `${reason}: not asked again`);
    assert.deepEqual(t.w.reading.starts, []);
    await t.finish();
  }
});

test("a language the line does not hear, then one it does, picked during the talk: back to voice to voice", async () => {
  const t = await mount((w) => { w.http = (body) => (body.language === "mr-IN" ? "language" : "ok"); w.language = "mr-IN"; });
  await t.start();
  await advance(1000);
  assert.equal(t.v.way, "turns");
  t.w.language = "hi-IN";
  for (const fn of [...t.w.languageFns]) fn();
  await advance(1500);
  assert.equal(t.v.way, "live");
  assert.equal(t.w.starts.length, 1);
  assert.deepEqual(t.w.reading.starts, []);
  await t.finish();
});

// ── An asking for the line is on its way when something else happens (found by review, 2026-12-26) ──
test("the talk begins while the connection is coming back: one line, and it hears", async () => {
  const t = await mount((w) => { w.socket.connected = false; w.fetchDelay = 500; });
  await t.start();
  await advance(1000);
  assert.equal(t.v.phase, "listening");
  t.w.socket.up();
  await advance(6000);
  assert.equal(t.w.starts.length, 1, "one line is opened, not two one after the other");
  assert.equal(t.w.stopsSent, 0, "and it is not given back");
  const said = await t.speak(2000);
  assert.ok(heardInOrder(t.w, said.from, said.to).lastHeard >= said.to - 5, "what is said reaches the line");
  neverReadAloud(t, "begun while the connection came back");
  await t.finish();
});

test("the computer is online again while the talk's first asking is on its way: one line, and it hears", async () => {
  const t = await mount((w) => { w.fetchDelay = 1500; });
  await t.start();
  await advance(500);
  fireWindow("online");
  await advance(200);
  fireWindow("online");
  await advance(6000);
  assert.equal(t.w.starts.length, 1);
  assert.equal(t.w.stopsSent, 0);
  const said = await t.speak(2000);
  assert.ok(heardInOrder(t.w, said.from, said.to).lastHeard >= said.to - 5, "what is said reaches the line");
  neverReadAloud(t, "online during the first asking");
  await t.finish();
});

test("a talk is ended while its line is asked for and a new talk begins before the answer: the new talk has its own line, and it hears", async () => {
  const t = await mount();
  await t.start();
  await advance(500);
  const talk1 = t.w.starts[0].talk;
  t.w.socket.drop();
  await advance(500); // (the asking waits for the connection)
  t.v.end();
  await settle();
  await t.start();
  await settle();
  t.w.fetchDelay = 300;
  t.w.socket.up();
  await advance(6000);
  assert.ok(isLive(t));
  const last = t.w.starts.at(-1);
  assert.notEqual(last.talk, talk1, "the new talk's line carries the new talk's id");
  const before = t.w.audio.length;
  const said = await t.speak(2000);
  assert.ok(t.w.audio.length > before, "what is said goes out");
  assert.ok(heardInOrder(t.w, said.from, said.to, last.at).lastHeard >= said.to - 5, "to the new talk's own line");
  await advance(60_000, 500);
  assert.equal(t.w.starts.at(-1), last, "and no other line is opened after it");
  neverReadAloud(t, "end and start during an asking");
  await t.finish();
});

test("the microphone is switched off while kept sound goes out: the work's end is still told", async () => {
  const t = await mount();
  await t.start();
  await advance(500);
  t.w.socket.say({ type: "handoff", id: "h1", request: "make the page", chat: "chat-1", turn: 1 });
  await settle();
  await t.set({ generating: true });
  t.w.http = "down";
  t.w.socket.drop();
  await t.speak(8000);
  await t.set({ generating: false, answer: { id: "a1", content: "The page is made.", quota: false } });
  t.w.http = "ok";
  t.w.socket.up();
  await advance(800);
  assert.equal(t.w.starts.length, 2);
  t.v.toggleMute();
  await advance(5000);
  assert.equal(t.w.notes.length, 1, "the new line is told that the work ended");
  neverReadAloud(t, "muted while kept sound went out");
  await t.finish();
});

test("two things end while the line is away: both are told, in order", async () => {
  const t = await mount();
  await t.start();
  await advance(500);
  t.w.socket.say({ type: "handoff", id: "h1", request: "task one", chat: "chat-1", turn: 1 });
  await settle();
  await t.set({ generating: true });
  t.w.socket.say({ type: "handoff", id: "h2", request: "task two", chat: "chat-1", queued: true, turn: 2 });
  await settle();
  t.w.http = "down";
  t.w.socket.drop();
  await advance(2000);
  await t.set({ generating: false, answer: { id: "a1", content: "One is done.", quota: false } });
  await advance(500);
  await t.set({ generating: true });
  await advance(2000);
  await t.set({ generating: false, answer: { id: "a2", content: "Two is done.", quota: false } });
  await advance(500);
  t.w.http = "ok";
  t.w.socket.up();
  await advance(3000);
  assert.deepEqual(t.w.notes.map((n) => n.text), ["One is done.", "Two is done."]);
  neverReadAloud(t, "two things ending in the gap");
  await t.finish();
});

test("kept sound on a slow upload: the line check does not take the wait for a dead connection", async () => {
  const t = await mount();
  await t.start();
  await advance(500);
  t.w.http = "down";
  t.w.socket.drop();
  await t.speak(30_000);
  t.w.http = "ok";
  t.w.socket.up();
  await advance(800);
  assert.equal(t.w.starts.length, 2);
  // (the answers to "are you there?" wait behind the sound: none comes while it goes out, twelve seconds of it)
  t.w.answersPing = false;
  await advance(11_000);
  assert.equal(t.w.socket.engineCloses, 0, "the connection is not closed while kept sound is on its way");
  t.w.answersPing = true;
  await advance(20_000);
  assert.equal(t.w.starts.length, 2, "the same line the whole time");
  neverReadAloud(t, "a slow upload");
  await t.finish();
});
