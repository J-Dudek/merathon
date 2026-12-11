import { useEffect, useRef } from "react";
import { useAdventStore } from "../store/useAdventStore";
import { ADVENT_DAYS, surpriseOf } from "../lib/advent";
import { random } from "../lib/milestones";
import { tr, trn } from "../i18n";

/** Durée totale de l'animation (ms) ; tout s'estompe pendant les FADE dernières ms. */
export const ADVENT_DURATION = 8000;
const FADE = 700;
const FRAME_MS = 1000 / 60;

const reducedMotion = () => typeof window.matchMedia === "function" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

interface Flake { x: number; y: number; r: number; vy: number; sway: number; phase: number; alpha: number }

/** Neige douce sur toute la fenêtre ; plus dense le 24 décembre. Renvoie de quoi l'arrêter. */
function snow(canvas: HTMLCanvasElement, count: number): () => void {
  const ctx = canvas.getContext("2d");
  if (!ctx) return () => {};
  const dpr = window.devicePixelRatio || 1;
  const w = window.innerWidth;
  const h = window.innerHeight;
  canvas.width = w * dpr;
  canvas.height = h * dpr;
  ctx.scale(dpr, dpr);
  const flakes: Flake[] = Array.from({ length: count }, () => ({
    x: random() * w,
    // Une partie déjà à l'écran, le reste au-dessus : la neige arrive en continu.
    y: random() * h * 1.2 - h * 0.6,
    r: 1.2 + random() * 2.8,
    vy: 0.6 + random() * 1.4,
    sway: 0.3 + random() * 0.9,
    phase: random() * Math.PI * 2,
    alpha: 0.5 + random() * 0.5,
  }));
  let start = 0;
  let last = 0;
  let raf = 0;
  const tick = (now: number) => {
    start ||= now;
    const dt = Math.min(3, (now - (last || now)) / FRAME_MS || 1);
    last = now;
    const elapsed = now - start;
    const fade = Math.max(0, Math.min(1, (ADVENT_DURATION - elapsed) / FADE, elapsed / 400));
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = "#ffffff";
    for (const f of flakes) {
      f.y += f.vy * dt;
      f.x += Math.sin(f.phase + f.y / 60) * f.sway * 0.5 * dt;
      if (f.y > h + 10) f.y = -10;
      ctx.globalAlpha = f.alpha * fade;
      ctx.beginPath();
      ctx.arc(f.x, f.y, f.r, 0, Math.PI * 2);
      ctx.fill();
    }
    if (elapsed < ADVENT_DURATION) raf = requestAnimationFrame(tick);
  };
  raf = requestAnimationFrame(tick);
  return () => cancelAnimationFrame(raf);
}

/** Mode dev uniquement : ouvre une case au hasard pour voir l'animation hors décembre. */
export function DevAdventButton() {
  const preview = useAdventStore((s) => s.preview);
  return (
    <button
      onClick={preview}
      title={tr("Case du calendrier de l'Avent au hasard (mode dev)")}
      className="fixed bottom-3 left-[5.5rem] z-[10001] px-2 py-1 rounded-md border border-dashed border-[var(--color-accent)]/60 bg-[var(--color-bg-elevated)]/90 text-[11px] opacity-60 hover:opacity-100"
    >
      🎄 dev
    </button>
  );
}

/** Les cases rattrapées s'ouvrent l'une après l'autre, une fois la porte du jour ouverte (vers 32 % de l'animation). */
const CATCH_UP_START = ADVENT_DURATION * 0.32;
const CATCH_UP_STEP = 120;

function cellClass(d: number, day: number, opened: Set<number>, caughtUp: Set<number>): string {
  if (d === day) return "advent-today border-amber-400 bg-amber-400/25 text-[var(--color-text)] font-semibold";
  if (caughtUp.has(d)) return "advent-caught border-sky-400/60 bg-sky-500/20 text-[var(--color-text)]";
  if (opened.has(d)) return "border-emerald-500/50 bg-emerald-600/25 text-[var(--color-text)]";
  // Case passée restée fermée : aucune action ce jour-là.
  if (d < day) return "border-dashed border-overlay/20 text-[var(--color-muted)]/60";
  return "border-overlay/15 text-[var(--color-muted)]";
}

/** Grille des 24 cases : ouvertes, rattrapées, manquées, celle du jour et celles à venir. */
function Grid({ day, opened, caughtUp }: { day: number; opened: Set<number>; caughtUp: number[] }) {
  const caught = new Set(caughtUp);
  return (
    <div className="grid grid-cols-8 gap-1" aria-hidden>
      {Array.from({ length: ADVENT_DAYS }, (_, i) => i + 1).map((d) => (
        <span
          key={d}
          className={`h-5 rounded-[3px] border text-[9px] leading-[18px] text-center tabular-nums ${cellClass(d, day, opened, caught)}`}
          style={caught.has(d) ? { animationDelay: `${CATCH_UP_START + caughtUp.indexOf(d) * CATCH_UP_STEP}ms` } : undefined}
        >
          {d}
        </span>
      ))}
    </div>
  );
}

/** Surprises des cases rattrapées : leur emoji et leur jour ; le message complet en info-bulle. */
function CaughtUp({ days }: { days: number[] }) {
  return (
    <div className="advent-message w-full flex flex-col items-center gap-1">
      <span className="text-[10px] text-[var(--color-muted)]">
        {trn(days.length, "Et {n} case rattrapée :", "Et {n} cases rattrapées :")}
      </span>
      <span className="flex flex-wrap justify-center gap-x-2 gap-y-0.5">
        {days.map((d) => (
          <span key={d} title={surpriseOf(d).message} className="text-[11px] text-[var(--color-text)] tabular-nums whitespace-nowrap">
            <span className="celebrate-emoji">{surpriseOf(d).emoji}</span> {d}
          </span>
        ))}
      </span>
    </div>
  );
}

function announce(day: number, caughtUp: number[]): string {
  const main = `${tr("Calendrier de l'Avent : case {day} ouverte.", { day })} ${surpriseOf(day).message}`;
  if (!caughtUp.length) return main;
  const list = caughtUp.map((d) => `${d} : ${surpriseOf(d).message}`).join(" ");
  return `${main} ${trn(caughtUp.length, "Et {n} case rattrapée :", "Et {n} cases rattrapées :")} ${list}`;
}

/**
 * Case du calendrier de l'Avent ouverte par la première action du jour : la porte pivote et découvre la surprise,
 * sous une neige légère. Par-dessus l'interface, sans bloquer les clics ; un clic sur la carte ou Échap la ferme.
 */
export function AdventCalendar() {
  const current = useAdventStore((s) => s.current);
  const dismiss = useAdventStore((s) => s.dismiss);
  const canvas = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    if (!current) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.stopImmediatePropagation();
      dismiss();
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [current, dismiss]);

  useEffect(() => {
    if (!current) return;
    const flakes = current.day === ADVENT_DAYS ? 220 : 120;
    const stop = canvas.current && !reducedMotion() ? snow(canvas.current, flakes) : () => {};
    const timer = window.setTimeout(dismiss, ADVENT_DURATION);
    return () => {
      stop();
      window.clearTimeout(timer);
    };
  }, [current, dismiss]);

  const surprise = current ? surpriseOf(current.day) : null;
  // Zone d'annonce toujours présente : une zone créée en même temps que son texte n'est souvent pas lue.
  const announcement = current ? announce(current.day, current.caughtUp) : "";
  const live = <div role="status" aria-live="polite" className="sr-only">{announcement}</div>;
  if (!current || !surprise) return live;

  const opened = new Set(current.opened);
  const christmas = current.day === ADVENT_DAYS;
  return (
    <div className="fixed inset-0 z-[10003] pointer-events-none" style={{ "--advent-ms": `${ADVENT_DURATION}ms` } as React.CSSProperties}>
      {live}
      <canvas ref={canvas} className="absolute inset-0 w-full h-full" aria-hidden />
      {/* Doublon visuel de la zone d'annonce : masqué aux lecteurs d'écran. */}
      <div
        key={current.id}
        aria-hidden
        title={tr("Cliquer ou Échap pour fermer")}
        onClick={dismiss}
        className={`advent-card pointer-events-auto cursor-pointer absolute left-1/2 top-1/2 w-[min(320px,90vw)] flex flex-col items-center gap-3 px-5 pt-4 pb-4 rounded-2xl border-2 bg-[var(--color-bg-elevated)]/95 shadow-2xl ${
          christmas ? "border-amber-400 celebrate-gold" : "border-red-700/70"
        }`}
      >
        <span className="text-[11px] uppercase tracking-wider text-[var(--color-muted)]">
          {tr("Calendrier de l'Avent")} · {tr("{day} décembre", { day: current.day })}
        </span>

        <div className="advent-box relative w-36 h-36">
          {/* Derrière la porte : la surprise du jour. */}
          <div className="absolute inset-0 rounded-lg bg-gradient-to-br from-red-800 to-emerald-900 flex items-center justify-center shadow-inner">
            <span className="advent-gift text-6xl leading-none celebrate-emoji">{surprise.emoji}</span>
          </div>
          {/* La porte, qui pivote sur sa charnière gauche. */}
          <div className="advent-door absolute inset-0 rounded-lg border-2 border-amber-400/80 bg-gradient-to-br from-red-700 to-red-900 flex flex-col items-center justify-center">
            <span className="text-5xl font-bold text-amber-300 tabular-nums drop-shadow">{current.day}</span>
            <span className="absolute right-2 top-1/2 -translate-y-1/2 w-2 h-2 rounded-full bg-amber-300" />
            <span className="absolute left-0 right-0 top-1/2 h-1.5 -translate-y-1/2 bg-amber-400/40" />
          </div>
        </div>

        <p className="advent-message text-sm text-center text-[var(--color-text)] min-h-10">{surprise.message}</p>
        {current.caughtUp.length > 0 && <CaughtUp days={current.caughtUp} />}

        <div className="w-full flex flex-col gap-1.5">
          <Grid day={current.day} opened={opened} caughtUp={current.caughtUp} />
          <span className="text-[10px] text-[var(--color-muted)] text-center tabular-nums">
            {trn(opened.size, "{n} case ouverte sur {total}", "{n} cases ouvertes sur {total}", { total: ADVENT_DAYS })}
          </span>
        </div>
        <span className="absolute left-0 bottom-0 h-[2px] w-full bg-amber-400/60 advent-timer rounded-b-2xl" aria-hidden />
      </div>
    </div>
  );
}
