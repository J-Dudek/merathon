// Calendrier de l'Avent ouvert depuis le menu : cases passées et du jour à ouvrir, cases ouvertes à revoir, cases à venir fermées.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { AdventCalendarDialog } from "./AdventCalendarDialog";

const stored = () => JSON.parse(localStorage.getItem("merathon.advent") ?? "null") as { year: number; opened: number[] } | null;

describe("AdventCalendarDialog", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(2026, 11, 13, 10, 0));
    localStorage.setItem("merathon.advent", JSON.stringify({ year: 2026, opened: [1, 2, 3] }));
  });
  afterEach(() => {
    vi.useRealTimers();
    localStorage.removeItem("merathon.advent");
  });

  it("ouvre une case passée restée fermée et montre sa surprise", () => {
    render(<AdventCalendarDialog onClose={() => {}} />);
    expect(screen.getByText(/3 cases ouvertes sur 24 · 10 cases à ouvrir/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Ouvrir la case 4" }));
    expect(stored()?.opened).toEqual([1, 2, 3, 4]);
    expect(screen.getByText("Chaque flocon est unique, comme chaque hash de commit.")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Revoir la case 4" })).toBeTruthy();
  });

  it("ouvre la case du jour", () => {
    render(<AdventCalendarDialog onClose={() => {}} />);
    fireEvent.click(screen.getByRole("button", { name: "Ouvrir la case 13, celle du jour" }));
    expect(stored()?.opened).toContain(13);
  });

  it("revoit une case déjà ouverte sans rien changer", () => {
    render(<AdventCalendarDialog onClose={() => {}} />);
    fireEvent.click(screen.getByRole("button", { name: "Revoir la case 2" }));
    expect(screen.getByText("Un chocolat chaud pour accompagner ta première action du jour.")).toBeTruthy();
    expect(stored()?.opened).toEqual([1, 2, 3]);
  });

  it("laisse fermées les cases à venir", () => {
    render(<AdventCalendarDialog onClose={() => {}} />);
    const future = screen.getByRole("button", { name: /^Case 14 : patience/ });
    expect(future.getAttribute("aria-disabled")).toBe("true");
    fireEvent.click(future);
    expect(stored()?.opened).toEqual([1, 2, 3]);
    expect(screen.queryByText(surprise14)).toBeNull();
  });
});

const surprise14 = "Un petit paquet à ne pas ouvrir avant le 25. Les commits, eux, n'attendent pas.";
