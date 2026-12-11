import { create } from "zustand";
import { ADVENT_DAYS, openToday, sanitizeAdvent, type AdventState } from "../lib/advent";
import { random } from "../lib/milestones";
import { useDisplayStore } from "./useDisplayStore";

/** Cases ouvertes, partagées entre les fenêtres : relues à chaque action, une autre fenêtre a pu ouvrir la case du jour. */
const KEY = "merathon.advent";

function load(now: Date): AdventState {
  try {
    const raw = localStorage.getItem(KEY);
    return sanitizeAdvent(raw ? JSON.parse(raw) : null, now.getFullYear());
  } catch {
    return sanitizeAdvent(null, now.getFullYear());
  }
}

function save(state: AdventState) {
  try {
    localStorage.setItem(KEY, JSON.stringify(state));
  } catch {
    // stockage indisponible : la case se rouvrira, rien de grave
  }
}

export interface AdventOpening {
  /** Relance l'animation même si la précédente n'est pas finie. */
  id: number;
  day: number;
  /** Cases ouvertes cette année, celle du jour et les rattrapées comprises (grille sous la surprise). */
  opened: number[];
  /** Cases des jours sans action, ouvertes en même temps que celle du jour. */
  caughtUp: number[];
}

interface AdventStore {
  current: AdventOpening | null;
  /** Action réussie : ouvre la case du jour si c'est la première de la journée. */
  record: (now?: Date) => void;
  /** Mode dev : ouvre une case au hasard, sans rien enregistrer. */
  preview: () => void;
  dismiss: () => void;
}

let nextId = 1;

export const useAdventStore = create<AdventStore>((set) => ({
  current: null,

  record: (now = new Date()) => {
    // Désactivé dans les préférences : rien n'est enregistré, les cases seront rattrapées si on le réactive.
    if (!useDisplayStore.getState().adventCalendar) return;
    const { state, day, caughtUp } = openToday(load(now), now);
    if (day === null) return;
    save(state);
    set({ current: { id: nextId++, day, opened: state.opened, caughtUp } });
  },

  preview: () => {
    const day = 1 + Math.floor(random() * ADVENT_DAYS);
    // Quelques jours sans action, rattrapés avec la case du jour.
    const caughtUp = Array.from({ length: day - 1 }, (_, i) => i + 1).filter(() => random() < 0.2);
    const opened = Array.from({ length: day }, (_, i) => i + 1);
    set({ current: { id: nextId++, day, opened, caughtUp } });
  },

  dismiss: () => set({ current: null }),
}));
