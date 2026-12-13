import { tr } from "../i18n";

/**
 * Calendrier de l'Avent : du 1er au 24 décembre, la première action du jour (commit, push, branche, PR / MR, fusion)
 * ouvre la case du jour. Logique pure (dates, état sauvegardé, surprises) ; l'affichage est dans
 * components/AdventCalendar.tsx.
 */

export const ADVENT_DAYS = 24;

export interface AdventState {
  /** Année des cases ouvertes : un nouveau décembre repart d'un calendrier fermé. */
  year: number;
  /** Jours ouverts (1 à 24), dans l'ordre. */
  opened: number[];
}

export const emptyAdvent = (year: number): AdventState => ({ year, opened: [] });

/** Jour du calendrier (1 à 24) à la date locale `now`, ou null hors de l'Avent. */
export function adventDay(now: Date): number | null {
  return now.getMonth() === 11 && now.getDate() <= ADVENT_DAYS ? now.getDate() : null;
}

export interface Opening {
  state: AdventState;
  /** Case du jour ouverte, null s'il n'y avait rien à ouvrir. */
  day: number | null;
  /** Cases des jours précédents restées fermées (jours sans action), ouvertes en même temps : le rattrapage. */
  caughtUp: number[];
}

/** Ouvre la case du jour si elle est encore fermée, et rattrape au passage les jours précédents sans action. */
export function openToday(state: AdventState, now: Date): Opening {
  const day = adventDay(now);
  if (day === null) return { state, day: null, caughtUp: [] };
  const current = state.year === now.getFullYear() ? state : emptyAdvent(now.getFullYear());
  if (current.opened.includes(day)) return { state: current, day: null, caughtUp: [] };
  const caughtUp = Array.from({ length: day - 1 }, (_, i) => i + 1).filter((d) => !current.opened.includes(d));
  const opened = [...current.opened, ...caughtUp, day].sort((a, b) => a - b);
  return { state: { ...current, opened }, day, caughtUp };
}

/**
 * Ouvre la case `day` à la main, depuis le calendrier du menu : une case passée restée fermée ou celle du jour,
 * jamais une case à venir. Renvoie l'état inchangé s'il n'y a rien à ouvrir.
 */
export function openDay(state: AdventState, day: number, now: Date): AdventState {
  const today = adventDay(now);
  if (today === null || !Number.isInteger(day) || day < 1 || day > today) return state;
  const current = state.year === now.getFullYear() ? state : emptyAdvent(now.getFullYear());
  if (current.opened.includes(day)) return current;
  return { ...current, opened: [...current.opened, day].sort((a, b) => a - b) };
}

/** Cases qu'on peut encore ouvrir à la date `now` : jours passés restés fermés et jour même. */
export function closedDays(state: AdventState, now: Date): number[] {
  const today = adventDay(now);
  if (today === null) return [];
  const opened = state.year === now.getFullYear() ? state.opened : [];
  return Array.from({ length: today }, (_, i) => i + 1).filter((d) => !opened.includes(d));
}

/**
 * Disposition des cases dans le calendrier du menu : mélangées comme sur un vrai calendrier de l'Avent,
 * toujours au même endroit d'une année à l'autre.
 */
export const ADVENT_LAYOUT = [7, 15, 2, 21, 11, 18, 4, 23, 9, 13, 1, 17, 20, 6, 12, 24, 3, 16, 10, 22, 5, 14, 19, 8];

/** État relu depuis le stockage : valeurs invalides ignorées. */
export function sanitizeAdvent(raw: unknown, year: number): AdventState {
  const r = (raw ?? {}) as { year?: unknown; opened?: unknown };
  if (r.year !== year || !Array.isArray(r.opened)) return emptyAdvent(year);
  const days = r.opened.filter((d): d is number => Number.isInteger(d) && d >= 1 && d <= ADVENT_DAYS);
  return { year, opened: [...new Set(days)] };
}

/** Commandes du backend qui ouvrent la case du jour, en plus des paliers comptés (commit, branche, PR / MR, fusion). */
const PUSH_COMMANDS = new Set(["push", "push_tag", "force_push_pull_request"]);
export const isAdventPush = (cmd: string) => PUSH_COMMANDS.has(cmd);

export interface AdventSurprise {
  emoji: string;
  message: string;
}

/** Surprise derrière la case `day` : la même pour tout le monde, chaque année. */
export function surpriseOf(day: number): AdventSurprise {
  const surprises: AdventSurprise[] = [
    { emoji: "🕯️", message: tr("La première case ! Plus que 23 jours avant Noël.") },
    { emoji: "☕", message: tr("Un chocolat chaud pour accompagner ta première action du jour.") },
    { emoji: "🧦", message: tr("Une chaussette de plus sur la cheminée, un commit de plus dans l'historique.") },
    { emoji: "❄️", message: tr("Chaque flocon est unique, comme chaque hash de commit.") },
    { emoji: "🍪", message: tr("Un biscuit à la cannelle, à grignoter pendant la relecture.") },
    { emoji: "🎅", message: tr("Saint Nicolas passe aujourd'hui : il paraît qu'il aime les historiques bien rangés.") },
    { emoji: "🦌", message: tr("Les rennes s'entraînent : eux aussi poussent fort.") },
    { emoji: "🌟", message: tr("Une étoile pour la cime du sapin, et une pour ton dépôt.") },
    { emoji: "🧣", message: tr("Couvre-toi bien : il fait froid dehors, pas dans la CI.") },
    { emoji: "🍊", message: tr("Une clémentine : la vitamine des développeurs en décembre.") },
    { emoji: "⛄", message: tr("Un bonhomme de neige veille sur tes branches.") },
    { emoji: "🔔", message: tr("Les clochettes sonnent : un merge sans conflit, c'est déjà un peu Noël.") },
    { emoji: "🕯️", message: tr("Sainte Lucie apporte la lumière, même dans les logs les plus obscurs.") },
    { emoji: "🎁", message: tr("Un petit paquet à ne pas ouvrir avant le 25. Les commits, eux, n'attendent pas.") },
    { emoji: "🌲", message: tr("Le sapin a plus de branches que ton dépôt. Pour l'instant.") },
    { emoji: "🍫", message: tr("Un carré de chocolat, sans rapport avec le code. Juste parce que.") },
    { emoji: "🧤", message: tr("Gants conseillés pour manipuler un rebase par ce froid.") },
    { emoji: "🎄", message: tr("Plus qu'une semaine : le sapin est décoré, la branche principale aussi.") },
    { emoji: "✨", message: tr("Un peu de poussière d'étoile sur ta prochaine PR.") },
    { emoji: "🥨", message: tr("Pain d'épices du jour : relevé comme un conflit de fusion, mais en plus doux.") },
    { emoji: "🌙", message: tr("La nuit la plus longue de l'année : parfaite pour relire un long historique.") },
    { emoji: "📜", message: tr("Ta liste au Père Noël : moins de conflits, plus de tests verts.") },
    { emoji: "🛷", message: tr("Le traîneau est chargé : tout est prêt pour le grand jour.") },
    { emoji: "🎅", message: tr("Joyeux Noël ! La dernière case est ouverte. Bonnes fêtes, et à l'année prochaine.") },
  ];
  return surprises[Math.min(ADVENT_DAYS, Math.max(1, day)) - 1];
}
