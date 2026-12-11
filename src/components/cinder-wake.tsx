import { useEffect, useRef, useState } from "react";
import { Crosshair, Keyboard, Pause, Play, RotateCcw, Shield, Trophy, Volume2, VolumeX, Zap } from "lucide-react";
import { createRuntime, type Runtime, type UiSnap } from "@/game/runtime";
import { publicUrl } from "@/game/public-url";
import type { ScoreRow } from "@/game/scores";

const INITIAL: UiSnap = {
  mode: "boot",
  ready: false,
  error: "",
  score: 0,
  best: 0,
  wave: 1,
  waveReached: 1,
  lives: 3,
  maxLives: 5,
  combo: 0,
  multi: 0,
  multiT: 0,
  shieldT: 0,
  speedT: 0,
  bossHp: 0,
  scores: [],
  mute: false,
  shake: true,
  qualifies: false,
  callsign: "ACE",
};

function formatScore(n: number) {
  return Math.max(0, Math.floor(n)).toLocaleString("en-US");
}

function ScoreList({ rows }: { rows: ScoreRow[] }) {
  if (rows.length === 0) {
    return <p className="text-sm text-muted">No wakes logged yet. The lane is open.</p>;
  }
  return (
    <ol className="flex flex-col">
      {rows.map((row, index) => (
        <li key={`${row.name}-${index}-${row.score}`} className="flex items-baseline justify-between gap-3 border-b border-line py-2">
          <span className="flex min-w-0 items-baseline gap-3">
            <span className="w-5 shrink-0 text-sm tabular-nums text-muted">{index + 1}</span>
            <span className="truncate font-display text-fg">{row.name}</span>
          </span>
          <span className="text-right">
            <span className={`block tabular-nums ${index === 0 ? "text-accent" : "text-fg"}`}>{formatScore(row.score)}</span>
            <span className="text-sm text-muted">wave {row.wave}</span>
          </span>
        </li>
      ))}
    </ol>
  );
}

function PowerChip({
  src,
  label,
  seconds,
  max,
  active,
}: {
  src: string;
  label: string;
  seconds: number;
  max: number;
  active: boolean;
}) {
  return (
    <div className={`min-w-0 flex-1 rounded-xl border px-2 py-1 ${active ? "border-accent bg-surface" : "border-line bg-bg/70"}`}>
      <div className="flex items-center gap-2">
        <img src={src} alt="" className={`size-8 rounded-md ${active ? "opacity-100" : "opacity-40"}`} />
        <span className="text-sm text-fg">{label}</span>
      </div>
      <div className="mt-1 h-1 overflow-hidden rounded-full bg-line">
        <div className="h-full bg-accent" style={{ width: active ? `${Math.max(0, Math.min(100, (seconds / max) * 100))}%` : "0%" }} />
      </div>
    </div>
  );
}

export function CinderWake() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const rtRef = useRef<Runtime | null>(null);
  const [ui, setUi] = useState<UiSnap>(INITIAL);
  const [callsign, setCallsign] = useState("ACE");
  const [knob, setKnob] = useState({ x: 0, y: 0 });
  const origin = useRef<{ x: number; y: number } | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    const stage = stageRef.current;
    if (!canvas || !stage) return;
    const rt = createRuntime(canvas, stage, setUi);
    rtRef.current = rt;
    return () => {
      rt.destroy();
      rtRef.current = null;
    };
  }, []);

  useEffect(() => {
    if (ui.mode === "over") setCallsign(ui.callsign);
  }, [ui.mode, ui.callsign]);

  function endStick() {
    origin.current = null;
    setKnob({ x: 0, y: 0 });
    rtRef.current?.setMove(0, 0);
  }

  return (
    <main className="app">
      <aside className="rail">
        <div>
          <p className="flex items-center gap-2 text-sm text-muted">
            <Trophy className="size-4 text-accent" aria-hidden="true" />
            Hall of aces
          </p>
          <h2 className="mt-1 font-display text-2xl text-fg">Logged wakes</h2>
        </div>
        <ScoreList rows={ui.scores} />
        <p className="text-sm text-muted">
          Best <span className="tabular-nums text-accent">{formatScore(ui.best)}</span>
        </p>
      </aside>

      <div className="stage-wrap">
        <div className="stage" ref={stageRef}>
          <canvas ref={canvasRef} aria-label="Cinder Wake playfield" />

          {(ui.mode === "play" || ui.mode === "pause") && (
            <div className="hud">
              <div>
                <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="text-sm text-muted">Score</p>
                  <p className="font-display text-2xl tabular-nums text-fg">{formatScore(ui.score)}</p>
                  {ui.combo >= 2 && <p className="text-sm text-primary">Chain {ui.combo}</p>}
                </div>
                <div className="text-center">
                  <p className="text-sm text-muted">Wave</p>
                  <p className="font-display text-2xl tabular-nums text-fg">{String(ui.wave).padStart(2, "0")}</p>
                  {ui.bossHp > 0 && <p className="text-sm text-primary">Warden</p>}
                </div>
                <div className="flex items-center gap-2">
                  <div className="flex gap-1" aria-label={`${ui.lives} lives`}>
                    {Array.from({ length: ui.maxLives }, (_, i) => (
                      <img
                        key={i}
                        src={publicUrl("/sprites/player/1.png")}
                        alt=""
                        className={`size-6 object-contain ${i < ui.lives ? "opacity-100" : "opacity-25"}`}
                      />
                    ))}
                  </div>
                  {ui.mode === "play" && (
                    <button type="button" data-ui="pause" className="inline-flex size-11 items-center justify-center rounded-full border border-line bg-surface text-fg" aria-label="Pause" onClick={() => rtRef.current?.pause()}>
                      <Pause className="size-5" aria-hidden="true" />
                    </button>
                  )}
                </div>
              </div>
              {ui.bossHp > 0 && (
                <div className="mt-2" aria-label="Ash Warden hull">
                  <div className="h-1.5 overflow-hidden rounded-full bg-line">
                    <div className="h-full bg-primary" style={{ width: `${Math.max(4, ui.bossHp * 100)}%` }} />
                  </div>
                </div>
              )}
              </div>
              <div className="hud-powers">
                <PowerChip src={publicUrl("/sprites/multi.png")} label={ui.multi > 1 ? "Penta" : "Tri"} seconds={ui.multiT} max={9} active={ui.multiT > 0} />
                <PowerChip src={publicUrl("/sprites/shield.png")} label="Shell" seconds={ui.shieldT} max={8} active={ui.shieldT > 0} />
                <PowerChip src={publicUrl("/sprites/speed.png")} label="Burn" seconds={ui.speedT} max={8} active={ui.speedT > 0} />
              </div>
            </div>
          )}

          {ui.mode === "play" && (
            <div className="touch-layer">
              <div
                className="stick-zone"
                data-ui="stick"
                onPointerDown={(e) => {
                  e.stopPropagation();
                  e.currentTarget.setPointerCapture(e.pointerId);
                  origin.current = { x: e.clientX, y: e.clientY };
                }}
                onPointerMove={(e) => {
                  if (!origin.current) return;
                  const dx = e.clientX - origin.current.x;
                  const dy = e.clientY - origin.current.y;
                  const max = 56;
                  const len = Math.hypot(dx, dy) || 1;
                  const cl = Math.min(max, len);
                  const nx = (dx / len) * (cl / max);
                  const ny = (dy / len) * (cl / max);
                  setKnob({ x: (dx / len) * cl, y: (dy / len) * cl });
                  rtRef.current?.setMove(nx, ny);
                }}
                onPointerUp={endStick}
                onPointerCancel={endStick}
              >
                <div className="stick-base" aria-hidden="true">
                  <div className="stick-knob" style={{ transform: `translate(${knob.x}px, ${knob.y}px)` }} />
                </div>
                <span className="sr-only">Move</span>
              </div>
              <div
                className="aim-zone"
                data-ui="aim"
                onPointerDown={(e) => {
                  e.stopPropagation();
                  e.currentTarget.setPointerCapture(e.pointerId);
                  const p = rtRef.current?.toWorld(e.clientX, e.clientY);
                  if (p) rtRef.current?.setAim(p.x, p.y, true);
                }}
                onPointerMove={(e) => {
                  if (e.currentTarget.hasPointerCapture(e.pointerId)) {
                    const p = rtRef.current?.toWorld(e.clientX, e.clientY);
                    if (p) rtRef.current?.setAim(p.x, p.y, true);
                  }
                }}
                onPointerUp={() => rtRef.current?.setAim(0, 0, false)}
                onPointerCancel={() => rtRef.current?.setAim(0, 0, false)}
              >
                <div className="flex h-full items-end justify-center pb-6 text-sm text-muted">
                  <Crosshair className="size-8 text-accent" aria-hidden="true" />
                  <span className="sr-only">Aim and fire</span>
                </div>
              </div>
            </div>
          )}

          {ui.mode !== "play" && (
            <div className="veil" data-ui="menu">
              <div className="card card-rise">
                {ui.mode === "boot" && (
                  <>
                    <p className="text-sm text-accent">Cinder Wake</p>
                    <h1 className="mt-2 font-display text-4xl text-fg">Lighting the lane</h1>
                    <p className="mt-2 text-muted">{ui.error || "Spooling the interceptor."}</p>
                  </>
                )}

                {ui.mode === "title" && (
                  <>
                    <p className="text-sm tracking-wide text-accent">Ash lane interceptor</p>
                    <h1 className="mt-2 font-display text-5xl leading-none text-fg">Cinder Wake</h1>
                    <p className="mt-3 max-w-sm text-muted">Outlast the waves. Every fourth lane, the Ash Warden closes the gate.</p>
                    <div className="mt-5 flex flex-wrap items-center gap-3">
                      <button
                        type="button"
                        data-action="start"
                        className="inline-flex h-12 items-center justify-center rounded-full bg-primary px-8 font-display text-lg text-bg"
                        onClick={() => {
                          rtRef.current?.unlock();
                          rtRef.current?.start();
                        }}
                      >
                        Start
                      </button>
                      <button
                        type="button"
                        className="inline-flex size-12 items-center justify-center rounded-full border border-line bg-surface text-fg"
                        aria-label={ui.mute ? "Unmute" : "Mute"}
                        onClick={() => rtRef.current?.toggleMute()}
                      >
                        {ui.mute ? <VolumeX className="size-5" /> : <Volume2 className="size-5" />}
                      </button>
                    </div>
                    <ul className="mt-5 grid grid-cols-3 gap-2 text-sm text-muted">
                      <li className="flex flex-col gap-1">
                        <Keyboard className="size-4 text-fg" aria-hidden="true" />
                        WASD moves
                      </li>
                      <li className="flex flex-col gap-1">
                        <Crosshair className="size-4 text-fg" aria-hidden="true" />
                        Pointer aims
                      </li>
                      <li className="flex flex-col gap-1">
                        <Zap className="size-4 text-fg" aria-hidden="true" />
                        Hold to fire
                      </li>
                    </ul>
                    <p className="mt-3 text-sm text-muted">Hold the pointer with no keys and the hull flies to your hand. Esc pauses.</p>
                    <div className="rail-inline">
                      <p className="mb-1 text-sm text-muted">Best {formatScore(ui.best)}</p>
                      <ScoreList rows={ui.scores.slice(0, 3)} />
                    </div>
                  </>
                )}

                {ui.mode === "pause" && (
                  <>
                    <p className="text-sm text-accent">Holding fire</p>
                    <h1 className="mt-2 font-display text-4xl text-fg">Paused</h1>
                    <p className="mt-2 tabular-nums text-muted">
                      Wave {ui.wave} · {formatScore(ui.score)}
                    </p>
                    <div className="mt-5 flex flex-col gap-3">
                      <button type="button" className="inline-flex h-12 items-center justify-center gap-2 rounded-full bg-primary px-6 font-display text-lg text-bg" onClick={() => rtRef.current?.resume()}>
                        <Play className="size-5" aria-hidden="true" />
                        Resume
                      </button>
                      <button type="button" className="inline-flex h-12 items-center justify-center gap-2 rounded-full border border-line bg-surface px-6 text-fg" onClick={() => rtRef.current?.restart()}>
                        <RotateCcw className="size-5" aria-hidden="true" />
                        Restart
                      </button>
                      <button type="button" className="inline-flex h-12 items-center justify-center rounded-full border border-line bg-surface px-6 text-fg" onClick={() => rtRef.current?.title()}>
                        Title
                      </button>
                    </div>
                    <div className="mt-4 flex gap-2">
                      <button type="button" className="inline-flex h-11 flex-1 items-center justify-center gap-2 rounded-full border border-line text-sm text-fg" onClick={() => rtRef.current?.toggleMute()}>
                        {ui.mute ? <VolumeX className="size-4" /> : <Volume2 className="size-4" />}
                        {ui.mute ? "Sound off" : "Sound on"}
                      </button>
                      <button type="button" className="inline-flex h-11 flex-1 items-center justify-center gap-2 rounded-full border border-line text-sm text-fg" onClick={() => rtRef.current?.toggleShake()}>
                        <Shield className="size-4" aria-hidden="true" />
                        {ui.shake ? "Shake on" : "Shake off"}
                      </button>
                    </div>
                    <div className="rail-inline">
                      <ScoreList rows={ui.scores} />
                    </div>
                  </>
                )}

                {ui.mode === "over" && (
                  <>
                    <p className="text-sm text-primary">Hull lost</p>
                    <h1 className="mt-2 font-display text-4xl text-fg">Wake closed</h1>
                    <p className="mt-2 font-display text-3xl tabular-nums text-accent">{formatScore(ui.score)}</p>
                    <p className="text-sm text-muted">Reached wave {ui.waveReached}</p>
                    {ui.qualifies && (
                      <form
                        className="mt-4 flex flex-col gap-3"
                        onSubmit={(e) => {
                          e.preventDefault();
                          rtRef.current?.submitScore(callsign);
                        }}
                      >
                        <label className="text-sm text-muted" htmlFor="callsign">
                          Callsign for the hall
                        </label>
                        <input
                          id="callsign"
                          value={callsign}
                          maxLength={12}
                          autoComplete="nickname"
                          onChange={(e) => setCallsign(e.target.value)}
                          className="h-12 rounded-xl border border-line bg-bg px-4 text-fg"
                        />
                        <button type="submit" className="inline-flex h-12 items-center justify-center rounded-full bg-primary px-6 font-display text-lg text-bg">
                          Log score
                        </button>
                      </form>
                    )}
                    <div className="mt-4 flex flex-col gap-3">
                      <button
                        type="button"
                        className={`inline-flex h-12 items-center justify-center rounded-full px-6 font-display text-lg ${ui.qualifies ? "border border-line bg-surface text-fg" : "bg-primary text-bg"}`}
                        onClick={() => {
                          if (ui.qualifies) rtRef.current?.submitScore(callsign);
                          rtRef.current?.restart();
                        }}
                      >
                        Fly again
                      </button>
                      <button
                        type="button"
                        className="inline-flex h-12 items-center justify-center rounded-full border border-line bg-surface px-6 text-fg"
                        onClick={() => {
                          if (ui.qualifies) rtRef.current?.submitScore(callsign);
                          rtRef.current?.title();
                        }}
                      >
                        Title
                      </button>
                    </div>
                    <div className="mt-4">
                      <ScoreList rows={ui.scores} />
                    </div>
                  </>
                )}
              </div>
            </div>
          )}
        </div>
      </div>

      <aside className="rail">
        <div>
          <p className="text-sm text-muted">Ordnance</p>
          <h2 className="mt-1 font-display text-2xl text-fg">What falls</h2>
        </div>
        <ul className="flex flex-col gap-4">
          <li className="flex items-center gap-3">
            <img src={publicUrl("/sprites/multi.png")} alt="" className="size-12 rounded-lg" />
            <span>
              <span className="block text-fg">Tri-shot</span>
              <span className="text-sm text-muted">A second pickup fans it to five.</span>
            </span>
          </li>
          <li className="flex items-center gap-3">
            <img src={publicUrl("/sprites/shield.png")} alt="" className="size-12 rounded-lg" />
            <span>
              <span className="block text-fg">Ion shell</span>
              <span className="text-sm text-muted">Soaks the next hits until it burns out.</span>
            </span>
          </li>
          <li className="flex items-center gap-3">
            <img src={publicUrl("/sprites/speed.png")} alt="" className="size-12 rounded-lg" />
            <span>
              <span className="block text-fg">Afterburn</span>
              <span className="text-sm text-muted">Cuts the lane faster for a short run.</span>
            </span>
          </li>
          <li className="flex items-center gap-3">
            <img src={publicUrl("/sprites/life.png")} alt="" className="size-12 rounded-lg" />
            <span>
              <span className="block text-fg">Spare hull</span>
              <span className="text-sm text-muted">One more life, up to five.</span>
            </span>
          </li>
        </ul>
        <p className="text-sm text-muted">Every fourth wave the Ash Warden holds the gate — fan fire, then a dive. Break the hull for a guaranteed drop.</p>
      </aside>
      <p className="sr-only" aria-live="polite">
        {ui.mode === "over" ? `Hull lost. Score ${formatScore(ui.score)}.` : ui.mode === "pause" ? "Paused." : ""}
      </p>
    </main>
  );
}
