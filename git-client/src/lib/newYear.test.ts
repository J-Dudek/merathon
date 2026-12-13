import { describe, expect, it } from "vitest";
import { isNewYearCommand, newYearJokes, sanitizeWished, yearToWish } from "./newYear";

/** Date locale : les vœux suivent le jour de l'utilisateur, pas l'UTC. */
const at = (year: number, month: number, date: number) => new Date(year, month - 1, date, 9, 30);

describe("yearToWish", () => {
  it("souhaite l'année en janvier, une seule fois", () => {
    expect(yearToWish(null, at(2027, 1, 1))).toBe(2027);
    expect(yearToWish(2026, at(2027, 1, 4))).toBe(2027);
    expect(yearToWish(2027, at(2027, 1, 5))).toBeNull();
  });

  it("ne souhaite rien hors de janvier", () => {
    expect(yearToWish(null, at(2026, 12, 31))).toBeNull();
    expect(yearToWish(2026, at(2027, 2, 1))).toBeNull();
  });

  it("recommence l'année suivante", () => {
    expect(yearToWish(2027, at(2028, 1, 2))).toBe(2028);
  });
});

describe("sanitizeWished", () => {
  it("garde une année entière, ignore le reste", () => {
    expect(sanitizeWished(2027)).toBe(2027);
    expect(sanitizeWished("2027")).toBeNull();
    expect(sanitizeWished(2027.5)).toBeNull();
    expect(sanitizeWished(null)).toBeNull();
  });
});

describe("isNewYearCommand", () => {
  it("compte les push et les créations de branche, pas les commits", () => {
    expect(isNewYearCommand("push")).toBe(true);
    expect(isNewYearCommand("create_branch")).toBe(true);
    expect(isNewYearCommand("create_commit")).toBe(false);
    expect(isNewYearCommand("fetch")).toBe(false);
  });
});

describe("newYearJokes", () => {
  it("remplace l'année, la précédente et le nombre de jours", () => {
    const jokes = newYearJokes(2027);
    expect(jokes.join(" ")).not.toMatch(/\{\w+\}/);
    expect(jokes.some((j) => j.includes("2026") && j.includes("2027"))).toBe(true);
    expect(jokes.some((j) => j.includes("365 jours"))).toBe(true);
    expect(newYearJokes(2028).some((j) => j.includes("366 jours"))).toBe(true);
  });
});
