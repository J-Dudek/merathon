import { describe, expect, it } from "vitest";
import { ADVENT_DAYS, ADVENT_LAYOUT, adventDay, closedDays, emptyAdvent, isAdventPush, openDay, openToday, sanitizeAdvent, surpriseOf } from "./advent";

/** Date locale : le calendrier suit le jour de l'utilisateur, pas l'UTC. */
const day = (month: number, date: number, year = 2026) => new Date(year, month - 1, date, 9, 30);

describe("adventDay", () => {
  it("donne le jour du 1er au 24 décembre, null le reste de l'année", () => {
    expect(adventDay(day(12, 1))).toBe(1);
    expect(adventDay(day(12, 24))).toBe(24);
    expect(adventDay(day(12, 25))).toBeNull();
    expect(adventDay(day(11, 30))).toBeNull();
    expect(adventDay(day(1, 5))).toBeNull();
  });
});

describe("openToday", () => {
  it("ouvre la case du jour une seule fois", () => {
    const first = openToday({ year: 2026, opened: Array.from({ length: 10 }, (_, i) => i + 1) }, day(12, 11));
    expect(first.day).toBe(11);
    expect(first.caughtUp).toEqual([]);
    expect(first.state.opened).toHaveLength(11);
    const again = openToday(first.state, new Date(2026, 11, 11, 18, 0));
    expect(again.day).toBeNull();
    expect(again.state).toBe(first.state);
  });

  it("rattrape les jours sans action, dans l'ordre", () => {
    const { state, day: opened, caughtUp } = openToday({ year: 2026, opened: [1, 2, 3, 4, 5, 6, 8] }, day(12, 11));
    expect(opened).toBe(11);
    expect(caughtUp).toEqual([7, 9, 10]);
    expect(state.opened).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]);
  });

  it("rattrape depuis le 1er décembre un nouveau décembre", () => {
    const { state, day: opened, caughtUp } = openToday({ year: 2025, opened: [11] }, day(12, 3));
    expect(opened).toBe(3);
    expect(caughtUp).toEqual([1, 2]);
    expect(state).toEqual({ year: 2026, opened: [1, 2, 3] });
  });

  it("n'ouvre rien hors de l'Avent", () => {
    const state = { year: 2026, opened: [1, 2] };
    expect(openToday(state, day(12, 26))).toEqual({ state, day: null, caughtUp: [] });
  });
});

describe("openDay", () => {
  it("ouvre une case passée restée fermée, ou celle du jour", () => {
    const state = { year: 2026, opened: [1, 3] };
    expect(openDay(state, 2, day(12, 13))).toEqual({ year: 2026, opened: [1, 2, 3] });
    expect(openDay(state, 13, day(12, 13))).toEqual({ year: 2026, opened: [1, 3, 13] });
  });

  it("ne touche jamais aux cases à venir", () => {
    const state = { year: 2026, opened: [1] };
    expect(openDay(state, 14, day(12, 13))).toBe(state);
    expect(openDay(state, 24, day(12, 13))).toBe(state);
  });

  it("ne fait rien hors de l'Avent, ni pour une case déjà ouverte ou invalide", () => {
    const state = { year: 2026, opened: [1] };
    expect(openDay(state, 1, day(12, 13))).toBe(state);
    expect(openDay(state, 2, day(12, 26))).toBe(state);
    expect(openDay(state, 0, day(12, 13))).toBe(state);
    expect(openDay(state, 2.5, day(12, 13))).toBe(state);
  });

  it("repart d'un calendrier fermé un nouveau décembre", () => {
    expect(openDay({ year: 2025, opened: [5, 7] }, 2, day(12, 3))).toEqual({ year: 2026, opened: [2] });
  });
});

describe("closedDays", () => {
  it("liste les cases passées restées fermées et celle du jour, pas les suivantes", () => {
    expect(closedDays({ year: 2026, opened: [1, 2, 4] }, day(12, 5))).toEqual([3, 5]);
    expect(closedDays({ year: 2026, opened: [1, 2, 3] }, day(12, 3))).toEqual([]);
  });

  it("ne compte pas les cases d'une autre année, et rien hors de l'Avent", () => {
    expect(closedDays({ year: 2025, opened: [1, 2] }, day(12, 2))).toEqual([1, 2]);
    expect(closedDays(emptyAdvent(2026), day(12, 25))).toEqual([]);
  });
});

describe("ADVENT_LAYOUT", () => {
  it("place chacune des 24 cases une seule fois", () => {
    expect([...ADVENT_LAYOUT].sort((a, b) => a - b)).toEqual(Array.from({ length: ADVENT_DAYS }, (_, i) => i + 1));
  });
});

describe("sanitizeAdvent", () => {
  it("garde les jours valides, sans doublon", () => {
    expect(sanitizeAdvent({ year: 2026, opened: [3, 3, 0, 25, 1.5, "4", 7] }, 2026)).toEqual({ year: 2026, opened: [3, 7] });
  });

  it("ignore un état d'une autre année ou illisible", () => {
    expect(sanitizeAdvent({ year: 2025, opened: [1] }, 2026)).toEqual(emptyAdvent(2026));
    expect(sanitizeAdvent(null, 2026)).toEqual(emptyAdvent(2026));
    expect(sanitizeAdvent({ year: 2026, opened: "1,2" }, 2026)).toEqual(emptyAdvent(2026));
  });
});

describe("surpriseOf", () => {
  it("a une surprise différente pour chacun des 24 jours", () => {
    const messages = Array.from({ length: ADVENT_DAYS }, (_, i) => surpriseOf(i + 1).message);
    expect(new Set(messages).size).toBe(ADVENT_DAYS);
    expect(messages.every((m) => m.length > 0)).toBe(true);
  });
});

describe("isAdventPush", () => {
  it("reconnaît les pushs, pas les lectures", () => {
    expect(isAdventPush("push")).toBe(true);
    expect(isAdventPush("force_push_pull_request")).toBe(true);
    expect(isAdventPush("fetch_remote")).toBe(false);
  });
});
