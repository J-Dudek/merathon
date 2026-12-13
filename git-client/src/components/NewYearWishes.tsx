import { useEffect, useRef } from "react";
import { useNewYearStore } from "../store/useNewYearStore";
import { newYearJokes } from "../lib/newYear";
import { random } from "../lib/milestones";
import { tr } from "../i18n";

/** Durée totale de l'animation (ms) ; tout s'estompe pendant les FADE dernières ms. */
export const NEW_YEAR_DURATION = 13000;
const FADE = 800;
/** Les vitesses sont exprimées par image à 60 Hz ; `dt` ramène au temps réellement écoulé. */
const FRAME_MS = 1000 / 60;
/** Première salve, quand l'année bascule sur la carte. */
const FIRST_VOLLEY = 1500;

/** Couleurs des feux d'artifice : surtout de l'or, décoratives, identiques dans les deux thèmes. */
const COLORS = ["#f6c445", "#fde68a", "#ffffff", "#f6c445", "#e94560", "#38bdf8", "#a78bfa"];

const reducedMotion = () => typeof window.matchMedia === "function" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
const rnd = (min: number, max: number) => min + random() * (max - min);
const any = <T,>(list: T[]) => list[Math.floor(random() * list.length)];

interface Rocket { x: number; y: number; vx: number; vy: number; color: string }
interface Spark { x: number; y: number; vx: number; vy: number; age: number; life: number; size: number; color: string; twinkle: number }

function burst(x: number, y: number, color: string): Spark[] {
  const count = 70;
  return Array.from({ length: count }, (_, i) => {
    const angle = (i / count) * Math.PI * 2 + rnd(-0.05, 0.05);
    const speed = rnd(2, 6);
    return {
      x, y, vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed, age: 0, life: rnd(70, 100),
      size: rnd(1.5, 2.6), color: random() < 0.8 ? color : any(COLORS), twinkle: rnd(0, Math.PI * 2),
    };
  });
}

/** Fusées tirées du bas de la fenêtre, qui éclatent en haut ; renvoie de quoi les arrêter. */
function fireworks(canvas: HTMLCanvasElement): () => void {
  const ctx = canvas.getContext("2d");
  if (!ctx) return () => {};
  const dpr = window.devicePixelRatio || 1;
  const w = window.innerWidth;
  const h = window.innerHeight;
  canvas.width = w * dpr;
  canvas.height = h * dpr;
  ctx.scale(dpr, dpr);

  const rockets: Rocket[] = [];
  let sparks: Spark[] = [];
  let nextLaunch = FIRST_VOLLEY;
  let start = 0;
  let last = 0;
  let raf = 0;

  const launch = () => {
    // Vitesse pour éclater entre 12 et 45 % de la hauteur de la fenêtre.
    const rise = h * rnd(0.55, 0.88);
    rockets.push({ x: rnd(w * 0.1, w * 0.9), y: h + 10, vx: rnd(-0.8, 0.8), vy: -Math.sqrt(2 * 0.12 * rise), color: any(COLORS) });
  };

  const tick = (now: number) => {
    start ||= now;
    // Écart plafonné : un onglet en arrière-plan ne doit pas tout faire sauter d'un coup au retour.
    const dt = Math.min(3, (now - (last || now)) / FRAME_MS || 1);
    last = now;
    const elapsed = now - start;
    const alpha = Math.max(0, Math.min(1, (NEW_YEAR_DURATION - elapsed) / FADE));
    // Tirs jusqu'à 2,5 s de la fin : les dernières gerbes ont le temps de retomber.
    if (elapsed >= nextLaunch && elapsed < NEW_YEAR_DURATION - 2500) {
      const volley = nextLaunch === FIRST_VOLLEY ? 3 : 1 + Math.floor(random() * 2);
      for (let i = 0; i < volley; i++) launch();
      nextLaunch += rnd(450, 900);
    }
    ctx.clearRect(0, 0, w, h);
    ctx.lineCap = "round";
    for (let i = rockets.length - 1; i >= 0; i--) {
      const r = rockets[i];
      r.vy += 0.12 * dt;
      r.x += r.vx * dt;
      r.y += r.vy * dt;
      // Au sommet de sa course, la fusée éclate.
      if (r.vy >= -0.6) {
        sparks.push(...burst(r.x, r.y, r.color));
        rockets.splice(i, 1);
        continue;
      }
      ctx.globalAlpha = alpha;
      ctx.strokeStyle = "#fde68a";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(r.x - r.vx * 4, r.y - r.vy * 4);
      ctx.lineTo(r.x, r.y);
      ctx.stroke();
    }
    for (const s of sparks) {
      s.age += dt;
      const drag = Math.pow(0.965, dt);
      s.vx *= drag;
      s.vy = s.vy * drag + 0.05 * dt;
      s.x += s.vx * dt;
      s.y += s.vy * dt;
      let fade = Math.min(1, (s.life - s.age) / 30) * alpha;
      // Scintillement sous 3 Hz (0,28 rad par image à 60 Hz) : en dessous du seuil de clignotement des WCAG (2.3.1).
      if (s.age > s.life * 0.55) fade *= 0.55 + 0.45 * Math.sin(s.twinkle + s.age * 0.28);
      if (fade <= 0) continue;
      ctx.globalAlpha = fade;
      ctx.strokeStyle = s.color;
      ctx.lineWidth = s.size;
      ctx.beginPath();
      ctx.moveTo(s.x - s.vx * 3, s.y - s.vy * 3);
      ctx.lineTo(s.x, s.y);
      ctx.stroke();
    }
    sparks = sparks.filter((s) => s.age < s.life);
    if (elapsed < NEW_YEAR_DURATION) raf = requestAnimationFrame(tick);
  };
  raf = requestAnimationFrame(tick);
  return () => cancelAnimationFrame(raf);
}

/** Mode dev uniquement : les vœux de l'année prochaine, pour voir l'animation avant janvier. */
export function DevNewYearButton() {
  const preview = useNewYearStore((s) => s.preview);
  return (
    <button
      onClick={preview}
      title={tr("Vœux du Nouvel An (mode dev)")}
      className="fixed bottom-3 left-[10rem] z-[10001] px-2 py-1 rounded-md border border-dashed border-[var(--color-accent)]/60 bg-[var(--color-bg-elevated)]/90 text-[11px] opacity-60 hover:opacity-100"
    >
      🎆 dev
    </button>
  );
}

/**
 * La mascotte : tête ronde, cape en feuille et corps en J, coiffée d'un chapeau de fête, une coupe de champagne
 * à la main. Elle arrive en volant, puis lève sa coupe.
 */
function Mascot() {
  // Pivots en coordonnées du dessin (transform-box: view-box) : l'épaule pour la cape et pour le bras.
  const shoulder: React.CSSProperties = { transformBox: "view-box", transformOrigin: "164px 98px" };
  return (
    <svg viewBox="70 -8 196 280" className="w-full h-full overflow-visible" aria-hidden>
      <g className="ny-cape" style={shoulder} fill="#ffffff">
        <path d="M 162 90 C 140 70, 104 76, 84 120 C 108 106, 134 102, 162 104 Z" />
        <path d="M 154 95 C 134 88, 114 96, 100 110" fill="none" stroke="#14204a" strokeWidth="3" strokeLinecap="round" />
      </g>
      <g fill="#ffffff">
        <path d="M 158 96 L 194 102 L 194 148 L 158 168 Z" />
        <path d="M 158 178 L 194 158 L 194 200 C 194 240, 166 262, 96 264 L 128 232 C 150 230, 158 216, 158 200 Z" />
        <circle cx="192" cy="62" r="21" />
      </g>
      {/* Chapeau de fête, posé de travers. */}
      <g className="ny-hat" style={{ transformBox: "view-box", transformOrigin: "192px 46px" }}>
        <path d="M 175 48 L 209 44 L 199 6 Z" fill="#f6c445" />
        <path d="M 175 48 L 209 44" stroke="#e94560" strokeWidth="3" strokeLinecap="round" />
        <circle cx="191" cy="34" r="2.4" fill="#e94560" />
        <circle cx="200" cy="24" r="2" fill="#38bdf8" />
        <circle cx="198" cy="38" r="2" fill="#a78bfa" />
        <circle cx="199" cy="5" r="5" fill="#e94560" />
      </g>
      {/* Bras droit et coupe : levés pour trinquer. */}
      <g className="ny-toast" style={shoulder}>
        <path d="M 158 88 C 190 98, 220 96, 240 84 C 236 98, 214 108, 178 108 L 158 106 Z" fill="#ffffff" />
        <path d="M 233 42 L 251 42 L 248 66 Q 242 72 236 66 Z" fill="#f6c445" fillOpacity="0.9" stroke="#ffffff" strokeWidth="1.5" />
        <path d="M 242 70 L 242 86" stroke="#ffffff" strokeWidth="2.2" strokeLinecap="round" />
        <circle className="ny-bubble" cx="239" cy="62" r="1.3" fill="#ffffff" />
        <circle className="ny-bubble" style={{ animationDelay: "0.5s" }} cx="244" cy="58" r="1.1" fill="#ffffff" />
        <circle className="ny-bubble" style={{ animationDelay: "1s" }} cx="241" cy="54" r="1.2" fill="#ffffff" />
      </g>
    </svg>
  );
}

/** L'année qui bascule : seuls les chiffres qui changent défilent (2026 → 2027, 2029 → 2030). */
function YearRoll({ year }: { year: number }) {
  const from = String(year - 1);
  const to = String(year);
  let same = 0;
  while (same < to.length && from[same] === to[same]) same++;
  return (
    <span className="inline-flex text-6xl font-black leading-none tabular-nums tracking-tight ny-year">
      <span className="ny-gold">{to.slice(0, same)}</span>
      <span className="inline-block h-[1em] overflow-hidden">
        <span className="ny-roll flex flex-col">
          <span className="ny-gold h-[1em]">{from.slice(same)}</span>
          <span className="ny-gold h-[1em]">{to.slice(same)}</span>
        </span>
      </span>
    </span>
  );
}

const wishOf = (year: number) =>
  tr("Je te souhaite une bonne et heureuse année {year} : pleine de features, de MEP sans accroc, et avec le moins de bugs et d'incidents possible !", { year });

/**
 * Vœux du Nouvel An, au premier push, à la première branche ou à la première PR / MR de l'année : l'année bascule
 * sur la carte, la mascotte arrive en volant et trinque, sous les feux d'artifice. Par-dessus l'interface, sans
 * bloquer les clics ; un clic sur la carte ou Échap la ferme.
 */
export function NewYearWishes() {
  const current = useNewYearStore((s) => s.current);
  const dismiss = useNewYearStore((s) => s.dismiss);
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
    const stop = canvas.current && !reducedMotion() ? fireworks(canvas.current) : () => {};
    const timer = window.setTimeout(dismiss, NEW_YEAR_DURATION);
    return () => {
      stop();
      window.clearTimeout(timer);
    };
  }, [current, dismiss]);

  const jokes = current ? newYearJokes(current.year) : [];
  const joke = current ? jokes[current.joke % jokes.length] : "";
  // Zone d'annonce toujours présente : une zone créée en même temps que son texte n'est souvent pas lue.
  const announcement = current ? `${tr("Bonne année {year} !", { year: current.year })} ${wishOf(current.year)} ${joke}` : "";
  const live = <div role="status" aria-live="polite" className="sr-only">{announcement}</div>;
  if (!current) return live;

  const command = `$ git checkout -b ${current.year}`;
  return (
    <div className="fixed inset-0 z-[10004] pointer-events-none" style={{ "--ny-ms": `${NEW_YEAR_DURATION}ms` } as React.CSSProperties}>
      {live}
      {/* Ciel de nuit léger, pour que les feux d'artifice ressortent aussi en thème clair. */}
      <div className="ny-veil absolute inset-0 bg-[radial-gradient(ellipse_at_center,rgb(11_16_38/0.15),rgb(11_16_38/0.5))]" aria-hidden />
      <canvas ref={canvas} className="absolute inset-0 w-full h-full" aria-hidden />
      {/* Doublon visuel de la zone d'annonce : masqué aux lecteurs d'écran. */}
      <div
        key={current.id}
        aria-hidden
        title={tr("Cliquer ou Échap pour fermer")}
        onClick={dismiss}
        className="ny-card pointer-events-auto cursor-pointer absolute left-1/2 top-1/2 w-[min(460px,92vw)] flex flex-col gap-3 px-5 pt-4 pb-4 rounded-2xl border-2 border-amber-400/80 bg-[var(--color-bg-elevated)] shadow-2xl"
      >
        <div className="rounded-lg bg-[#0d1117] px-3 py-2 font-mono text-[11px] leading-5 text-[#c9d1d9]">
          <span className="ny-type block overflow-hidden whitespace-nowrap" style={{ "--ny-chars": `${command.length}ch`, "--ny-steps": command.length } as React.CSSProperties}>
            {command}
          </span>
          <span className="ny-in block text-[#7ee787]" style={{ animationDelay: "1.2s" }}>
            {tr("Basculement sur la nouvelle branche '{year}'", { year: current.year })}
          </span>
        </div>

        <div className="flex flex-col items-center gap-1">
          <span className="ny-in text-xs font-semibold uppercase tracking-[0.3em] text-amber-500" style={{ animationDelay: "0.9s" }}>
            {tr("Bonne année")}
          </span>
          <YearRoll year={current.year} />
        </div>

        <div className="flex items-end gap-3">
          <div className="ny-fly relative shrink-0 w-32 h-40 rounded-2xl bg-gradient-to-b from-[#1b2a5c] to-[#101a3a] ring-2 ring-amber-400/60 p-2">
            <div className="ny-bob w-full h-full">
              <Mascot />
            </div>
            <span className="ny-sparkle absolute -right-2 -top-2 text-xl leading-none celebrate-emoji">✨</span>
          </div>
          <p className="ny-bubble-in relative mb-6 px-3 py-2 rounded-xl rounded-bl-none bg-amber-400/15 border border-amber-400/50 text-sm text-[var(--color-text)]">
            {wishOf(current.year)}
          </p>
        </div>

        <p className="ny-in text-xs italic text-center text-[var(--color-muted)]" style={{ animationDelay: "3.2s" }}>{joke}</p>
        <span className="absolute left-0 bottom-0 h-[2px] w-full bg-amber-400/60 ny-timer rounded-b-2xl" aria-hidden />
      </div>
    </div>
  );
}
