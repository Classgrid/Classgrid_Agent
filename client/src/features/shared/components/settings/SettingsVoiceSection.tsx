// Settings > Voice: the voice Classgrid speaks in (one choice for the account: the phone app, the website and the desktop
// app; components/ai/voice/voiceChoice.ts) and, in the desktop app, voice mode's own settings and a microphone test.
// The phone app's page of the same settings is VoiceSettingsScreen.tsx.
import { useCallback, useEffect, useRef, useState, type ReactNode, type RefObject } from "react";
import { Globe, Mic as MicIcon, Volume2, type LucideIcon } from "lucide-react";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/marketing_ui/select";
import { Switch } from "@/components/marketing_ui/switch";
import { setSpeaksAnswers, useVoiceChoice } from "@/components/ai/voice/voiceChoice";
import { LANGUAGES, setSpokenLanguage, useSpokenLanguage } from "@/components/ai/voice/voicePrefs";
import { VoiceRow } from "@/components/ai/voice/VoiceRow";
import type { Mic } from "@/components/ai/voice/mic";

// (voice mode is the desktop app's; the website has the voice for Read aloud)
const VOICE_MODE = import.meta.env.VITE_DESKTOP === "1" && import.meta.env.VITE_EDITOR !== "1";
const TEST_MS = 12_000;

type Test = { kind: "idle" } | { kind: "opening" } | { kind: "listening"; speaking: boolean } | { kind: "heard"; seconds: number } | { kind: "failed"; message: string };

function Group({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="mt-8">
      <h3 className="mb-2 text-sm font-semibold text-foreground">{title}</h3>
      <div className="divide-y divide-border rounded-xl border border-border bg-card">{children}</div>
    </section>
  );
}

function Row({ icon: Icon, label, text, children }: { icon: LucideIcon; label: string; text: string; children?: ReactNode }) {
  return (
    <div className="flex items-center gap-4 px-5 py-4">
      <Icon className="size-[18px] shrink-0 text-muted-foreground" strokeWidth={1.75} aria-hidden />
      <div className="min-w-0 flex-1">
        <p className="text-sm font-medium text-foreground">{label}</p>
        <p className="mt-0.5 text-xs text-muted-foreground">{text}</p>
      </div>
      {children}
    </div>
  );
}

/** The microphone and the speaker Windows uses now, by name. */
function useDevices() {
  const [found, setFound] = useState<{ mic: string; speaker: string }>({ mic: "Checking", speaker: "Checking" });
  useEffect(() => {
    const media = navigator.mediaDevices;
    let here = true;
    const look = async () => {
      try {
        const all = await media.enumerateDevices();
        const name = (kind: MediaDeviceKind, none: string) => {
          const some = all.filter((d) => d.kind === kind);
          const now = some.find((d) => d.deviceId === "default") || some[0];
          return now ? now.label.replace(/^Default - /, "") || "Connected" : none;
        };
        if (here) setFound({ mic: name("audioinput", "No microphone found. Connect one to talk with Classgrid."), speaker: name("audiooutput", "No speaker found") });
      } catch {
        if (here) setFound({ mic: "Could not be checked", speaker: "Could not be checked" });
      }
    };
    void look();
    media?.addEventListener("devicechange", look);
    return () => { here = false; media?.removeEventListener("devicechange", look); };
  }, []);
  return found;
}

/** `onRun`: the test listens now, or no longer. `stopRef`: a voice sample starts, so the test ends (it would hear it). */
function MicTest({ onRun, stopRef }: { onRun: (on: boolean) => void; stopRef: RefObject<() => void> }) {
  const [test, setTest] = useState<Test>({ kind: "idle" });
  const mic = useRef<Mic | null>(null);
  const run = useRef(0);
  const timer = useRef(0);
  const bar = useRef<HTMLDivElement>(null);

  const stop = () => {
    run.current += 1;
    window.clearTimeout(timer.current);
    mic.current?.close();
    mic.current = null;
  };
  useEffect(() => stop, []);
  const on = test.kind === "listening" || test.kind === "opening";
  useEffect(() => { onRun(on); }, [on, onRun]);
  useEffect(() => {
    stopRef.current = () => { if (on) { stop(); setTest({ kind: "idle" }); } };
  }, [on, stopRef]);

  const start = async () => {
    if (test.kind === "listening" || test.kind === "opening") { stop(); setTest({ kind: "idle" }); return; }
    stop();
    const my = run.current;
    setTest({ kind: "opening" });
    try {
      const { openMic } = await import("@/components/ai/voice/mic");
      const opened = await openMic({
        onLevel: (v) => { if (bar.current) bar.current.style.transform = `scaleX(${v})`; },
        onSpeaking: (speaking) => { if (run.current === my) setTest({ kind: "listening", speaking }); },
        onTurn: (turn) => { stop(); setTest({ kind: "heard", seconds: Math.max(0.1, Math.round(turn.ms / 100) / 10) }); },
        onError: (message) => { stop(); setTest({ kind: "failed", message }); },
      });
      if (run.current !== my) { opened.close(); return; }
      mic.current = opened;
      setTest({ kind: "listening", speaking: false });
      opened.listen();
      timer.current = window.setTimeout(() => {
        stop();
        setTest({ kind: "failed", message: "The microphone is on, but no finished sentence was heard in 12 seconds. Speak closer to it and stop for a moment." });
      }, TEST_MS);
    } catch (e) {
      if (run.current === my) setTest({ kind: "failed", message: e instanceof Error ? e.message : "The microphone could not start. Try again." });
    }
  };

  const text = test.kind === "listening" ? (test.speaking ? "Hearing you" : "Say something, then stop")
    : test.kind === "opening" ? "Starting the microphone"
      : test.kind === "heard" ? `It works: it heard you for ${test.seconds} seconds.`
        : test.kind === "failed" ? test.message
          : "Checks that voice mode can hear you";
  return (
    <div className="flex items-center gap-4 px-5 py-4">
      <MicIcon className="size-[18px] shrink-0 text-muted-foreground" strokeWidth={1.75} aria-hidden />
      <div className="min-w-0 flex-1">
        <p className="text-sm font-medium text-foreground">Test the microphone</p>
        <p role="status" className="mt-0.5 text-xs text-muted-foreground">{text}</p>
        {test.kind === "listening" && (
          <div aria-hidden className="mt-2.5 h-1 w-full max-w-[240px] overflow-hidden rounded-full bg-muted">
            <div ref={bar} className="h-full w-full origin-left rounded-full bg-foreground transition-transform duration-100" style={{ transform: "scaleX(0)" }} />
          </div>
        )}
      </div>
      <button type="button" onClick={() => void start()} className="h-8 shrink-0 rounded-lg bg-black/[0.05] px-3 text-[13px] font-medium text-foreground transition-colors cursor-pointer hover:bg-black/[0.08] dark:bg-white/[0.07] dark:hover:bg-white/[0.11]">
        {on ? "Stop" : "Test"}
      </button>
    </div>
  );
}

/** The phone's page in its order: what this computer has, the test, voice mode's choices. */
function VoiceModeSettings({ onTest, stopTest }: { onTest: (on: boolean) => void; stopTest: RefObject<() => void> }) {
  const { speaksAnswers } = useVoiceChoice();
  const language = useSpokenLanguage();
  const devices = useDevices();
  return (
    <>
      <Group title="This computer">
        <Row icon={MicIcon} label="Microphone" text={devices.mic} />
        <Row icon={Volume2} label="Speaker" text={devices.speaker} />
      </Group>
      <Group title="Test">
        <MicTest onRun={onTest} stopRef={stopTest} />
      </Group>
      <Group title="Voice mode">
        <Row icon={Volume2} label="Read answers aloud" text="In voice mode Classgrid speaks its answers">
          <Switch checked={speaksAnswers} onCheckedChange={setSpeaksAnswers} aria-label="Read answers aloud" />
        </Row>
        <Row icon={Globe} label="Language you speak" text="Classgrid listens for this language in voice mode">
          <Select value={language} onValueChange={(code) => { if (code) setSpokenLanguage(code); }}>
            <SelectTrigger className="w-[170px] shrink-0" aria-label="Language you speak">
              <SelectValue>{(code: string) => LANGUAGES.find((l) => l.code === code)?.label}</SelectValue>
            </SelectTrigger>
            <SelectContent>
              {LANGUAGES.map((l) => <SelectItem key={l.code} value={l.code}>{l.label}</SelectItem>)}
            </SelectContent>
          </Select>
        </Row>
      </Group>
    </>
  );
}

export function SettingsVoiceSection() {
  // A voice sample and the microphone test never run together (the test would hear the sample)
  const [testing, setTesting] = useState(false);
  const stopTest = useRef<() => void>(() => {});
  const onSampleStart = useCallback(() => stopTest.current(), []);
  return (
    <div>
      <h2 className="text-xl font-semibold text-foreground">Voices</h2>
      <p className="mt-1 text-sm text-muted-foreground">How Classgrid sounds when it speaks. The voice is saved to your account, so it is the same on your phone, the website and the desktop app.</p>

      {VOICE_MODE && <VoiceModeSettings onTest={setTesting} stopTest={stopTest} />}

      <section className="mt-8">
        <h3 className="text-sm font-semibold text-foreground">Voices</h3>
        <p className="mt-0.5 text-xs text-muted-foreground">Slide to a voice, or click it, to choose it and hear it.</p>
        <VoiceRow active={!testing} onSampleStart={onSampleStart} />
      </section>
    </div>
  );
}
