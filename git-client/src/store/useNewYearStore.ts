import { create } from "zustand";
import { pickJoke, sanitizeWished, yearToWish, type WishedYear } from "../lib/newYear";

/** Dernière année souhaitée, partagée entre les fenêtres : relue à chaque action, une autre fenêtre a pu passer avant. */
const KEY = "merathon.newyear";

function load(): WishedYear {
  try {
    const raw = localStorage.getItem(KEY);
    return sanitizeWished(raw ? JSON.parse(raw) : null);
  } catch {
    return null;
  }
}

function save(year: number) {
  try {
    localStorage.setItem(KEY, JSON.stringify(year));
  } catch {
    // stockage indisponible : les vœux reviendront à la prochaine action, rien de grave
  }
}

export interface NewYearWish {
  /** Relance l'animation même si la précédente n'est pas finie. */
  id: number;
  year: number;
  /** Petit mot de la fin (indice dans `newYearJokes`). */
  joke: number;
}

interface NewYearStore {
  current: NewYearWish | null;
  /** Push, branche ou PR / MR réussi : présente les vœux si c'est le premier de l'année, en janvier. */
  record: (now?: Date) => void;
  /** Mode dev : les vœux de l'année prochaine, sans rien enregistrer. */
  preview: () => void;
  dismiss: () => void;
}

let nextId = 1;

export const useNewYearStore = create<NewYearStore>((set) => ({
  current: null,

  record: (now = new Date()) => {
    const year = yearToWish(load(), now);
    if (year === null) return;
    save(year);
    set({ current: { id: nextId++, year, joke: pickJoke() } });
  },

  preview: () => set({ current: { id: nextId++, year: new Date().getFullYear() + 1, joke: pickJoke() } }),

  dismiss: () => set({ current: null }),
}));
