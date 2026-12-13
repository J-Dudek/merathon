import { tr } from "../i18n";
import { random } from "./milestones";

/**
 * Vœux du Nouvel An : en janvier, le premier push, la première branche ou la première PR / MR de l'année
 * affiche les vœux, une seule fois par an. Logique pure ; l'affichage est dans components/NewYearWishes.tsx.
 */

/** Dernière année souhaitée, null si aucune encore. */
export type WishedYear = number | null;

/** Année à souhaiter à la date locale `now`, ou null : hors janvier, ou vœux déjà présentés cette année. */
export function yearToWish(wished: WishedYear, now: Date): number | null {
  if (now.getMonth() !== 0) return null;
  const year = now.getFullYear();
  return wished !== null && wished >= year ? null : year;
}

/** Année relue depuis le stockage : une valeur illisible compte comme aucune. */
export function sanitizeWished(raw: unknown): WishedYear {
  return Number.isInteger(raw) ? (raw as number) : null;
}

/** Commandes du backend qui présentent les vœux, en plus des créations de PR / MR. */
const COMMANDS = new Set(["push", "push_tag", "force_push_pull_request", "create_branch"]);
export const isNewYearCommand = (cmd: string) => COMMANDS.has(cmd);

/** Le petit mot de la fin, tiré au hasard (voir `pickJoke`). */
export function newYearJokes(year: number): string[] {
  const days = new Date(year, 1, 29).getMonth() === 1 ? 366 : 365;
  const params = { year, previous: year - 1, days };
  return [
    tr("Résolution n° 1 : ne plus jamais pousser en prod un vendredi à 17 h. Résolution n° 2 : voir la n° 1.", params),
    tr("{previous} a été fusionnée sans conflit. {year} part d'une branche toute propre.", params),
    tr("« Ça marche sur ma machine » n'est pas une résolution. C'est un aveu.", params),
    tr("Cette année, tous les tests passent au vert du premier coup. Statut : flaky.", params),
    tr("Changelog {year} : + {days} jours de nouveautés, − les bugs de {previous} (enfin, on y croit).", params),
    tr("Pas de rollback possible sur {previous} : autant réussir le déploiement de {year}.", params),
  ];
}

export const pickJoke = (): number => Math.floor(random() * newYearJokes(0).length);
