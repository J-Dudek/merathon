// Calendrier de l'Avent : la première action du jour ouvre la case, les suivantes non.
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { AdventCalendar } from "./AdventCalendar";
import { useAdventStore } from "../store/useAdventStore";
import { useDisplayStore } from "../store/useDisplayStore";

describe("AdventCalendar", () => {
  beforeEach(() => localStorage.removeItem("merathon.advent"));
  afterEach(() => {
    useAdventStore.setState({ current: null });
    useDisplayStore.setState({ adventCalendar: true });
  });

  it("ouvre la case du jour à la première action, pas aux suivantes", () => {
    render(<AdventCalendar />);
    act(() => useAdventStore.getState().record(new Date(2026, 11, 1, 9, 0)));
    expect(screen.getByRole("status").textContent).toContain("case 1 ouverte");
    expect(screen.getByText("La première case ! Plus que 23 jours avant Noël.")).toBeTruthy();
    expect(screen.getByText("1 case ouverte sur 24")).toBeTruthy();
    expect(screen.queryByText(/rattrapée/)).toBeNull();

    act(() => useAdventStore.getState().dismiss());
    act(() => useAdventStore.getState().record(new Date(2026, 11, 1, 17, 0)));
    expect(useAdventStore.getState().current).toBeNull();
  });

  it("rattrape les cases des jours sans action et les annonce", () => {
    render(<AdventCalendar />);
    act(() => useAdventStore.getState().record(new Date(2026, 11, 1, 9, 0)));
    act(() => useAdventStore.getState().dismiss());
    act(() => useAdventStore.getState().record(new Date(2026, 11, 4, 9, 0)));
    expect(useAdventStore.getState().current).toMatchObject({ day: 4, caughtUp: [2, 3] });
    expect(screen.getByText("Et 2 cases rattrapées :")).toBeTruthy();
    expect(screen.getByText("4 cases ouvertes sur 24")).toBeTruthy();
    expect(screen.getByRole("status").textContent).toContain("2 : Un chocolat chaud");
  });

  it("ne fait rien quand il est désactivé dans les préférences, et rattrape une fois réactivé", () => {
    useDisplayStore.setState({ adventCalendar: false });
    act(() => useAdventStore.getState().record(new Date(2026, 11, 5, 9, 0)));
    expect(useAdventStore.getState().current).toBeNull();
    expect(localStorage.getItem("merathon.advent")).toBeNull();

    useDisplayStore.setState({ adventCalendar: true });
    act(() => useAdventStore.getState().record(new Date(2026, 11, 6, 9, 0)));
    expect(useAdventStore.getState().current).toMatchObject({ day: 6, caughtUp: [1, 2, 3, 4, 5] });
  });

  it("se ferme avec Échap", () => {
    render(<AdventCalendar />);
    act(() => useAdventStore.getState().record(new Date(2026, 11, 3, 9, 0)));
    expect(useAdventStore.getState().current?.day).toBe(3);
    fireEvent.keyDown(window, { key: "Escape" });
    expect(useAdventStore.getState().current).toBeNull();
  });

  it("ne s'ouvre pas après Noël", () => {
    act(() => useAdventStore.getState().record(new Date(2026, 11, 26, 9, 0)));
    expect(useAdventStore.getState().current).toBeNull();
  });
});
