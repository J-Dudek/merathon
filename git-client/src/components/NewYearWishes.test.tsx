// Vœux du Nouvel An : le premier push, la première branche ou la première PR / MR de janvier les présente, une fois par an.
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { NewYearWishes } from "./NewYearWishes";
import { useNewYearStore } from "../store/useNewYearStore";

describe("NewYearWishes", () => {
  beforeEach(() => localStorage.removeItem("merathon.newyear"));
  afterEach(() => useNewYearStore.setState({ current: null }));

  it("présente les vœux à la première action de l'année, pas aux suivantes", () => {
    render(<NewYearWishes />);
    act(() => useNewYearStore.getState().record(new Date(2027, 0, 4, 9, 0)));
    const status = screen.getByRole("status").textContent ?? "";
    expect(status).toContain("Bonne année 2027 !");
    expect(status).toContain("features");
    expect(screen.getByText("$ git checkout -b 2027")).toBeTruthy();
    expect(screen.getByText("Basculement sur la nouvelle branche '2027'")).toBeTruthy();

    act(() => useNewYearStore.getState().dismiss());
    act(() => useNewYearStore.getState().record(new Date(2027, 0, 4, 17, 0)));
    expect(useNewYearStore.getState().current).toBeNull();
  });

  it("ne présente rien en décembre, ni après janvier", () => {
    act(() => useNewYearStore.getState().record(new Date(2026, 11, 31, 23, 0)));
    act(() => useNewYearStore.getState().record(new Date(2027, 1, 1, 9, 0)));
    expect(useNewYearStore.getState().current).toBeNull();
    expect(localStorage.getItem("merathon.newyear")).toBeNull();
  });

  it("se ferme avec Échap", () => {
    render(<NewYearWishes />);
    act(() => useNewYearStore.getState().record(new Date(2027, 0, 2, 9, 0)));
    expect(useNewYearStore.getState().current?.year).toBe(2027);
    fireEvent.keyDown(window, { key: "Escape" });
    expect(useNewYearStore.getState().current).toBeNull();
  });
});
