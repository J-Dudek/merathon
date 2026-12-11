import { describe, it, expect } from "vitest";
import { moveItem, setAllActions, validatePlan } from "./InteractiveRebaseDialog";
import type { RebaseAction } from "../ipc/commands";

describe("validatePlan", () => {
  it("accepts a regular plan", () => {
    expect(validatePlan([{ action: "pick", message: "" }, { action: "squash", message: "" }])).toBeNull();
  });

  it("rejects squash on the first kept commit", () => {
    expect(validatePlan([{ action: "drop", message: "" }, { action: "fixup", message: "" }])).toMatch(/premier commit/);
  });

  it("rejects dropping everything", () => {
    expect(validatePlan([{ action: "drop", message: "" }])).toMatch(/supprime tous/);
  });

  it("requires a message for reword", () => {
    expect(validatePlan([{ action: "reword", message: "  " }])).toMatch(/message/);
  });
});

describe("moveItem", () => {
  it("moves an item down and up", () => {
    expect(moveItem(["a", "b", "c", "d"], 0, 2)).toEqual(["b", "c", "a", "d"]);
    expect(moveItem(["a", "b", "c", "d"], 3, 1)).toEqual(["a", "d", "b", "c"]);
  });

  it("returns the same list when nothing moves", () => {
    const list = ["a", "b"];
    expect(moveItem(list, 1, 1)).toBe(list);
  });
});

describe("setAllActions", () => {
  const rows: { commit: { message: string }; action: RebaseAction; message: string }[] = [
    { commit: { message: "a" }, action: "reword", message: "a renommé" },
    { commit: { message: "b" }, action: "squash", message: "" },
  ];

  it("garde tous les commits avec leur message d'origine, dans le même ordre", () => {
    expect(setAllActions(rows, "pick").map((r) => [r.action, r.message])).toEqual([["pick", "a"], ["pick", "b"]]);
  });

  it("supprime tous les commits : le plan est alors refusé tant qu'aucun n'est gardé", () => {
    const dropped = setAllActions(rows, "drop");
    expect(dropped.every((r) => r.action === "drop")).toBe(true);
    expect(validatePlan(dropped)).not.toBeNull();
  });
});
