import { describe, it, expect, beforeAll, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { DiffViewer, editTarget, findMatches, hunkRange } from "./DiffViewer";
import type { DiffLine, FileDiff } from "../types/git";

const line = (kind: DiffLine["kind"], content: string, n: number): DiffLine => ({
  kind, content, old_lineno: kind === "added" ? null : n, new_lineno: kind === "removed" ? null : n,
});

const diff: FileDiff = {
  path: "src/app.ts",
  is_binary: false,
  hunks: [
    { header: "@@ -1,2 +1,2 @@", old_start: 1, new_start: 1, lines: [line("removed", "const total = 0;", 1), line("added", "let Total = total + 1;", 1)] },
    { header: "@@ -10,1 +10,1 @@", old_start: 10, new_start: 10, lines: [line("context", "return total;", 10)] },
  ],
};

beforeAll(() => {
  // jsdom n'implémente pas le défilement.
  Element.prototype.scrollIntoView = () => {};
});

describe("findMatches", () => {
  it("trouve chaque occurrence sans tenir compte de la casse", () => {
    expect(findMatches(diff, "TOTAL")).toEqual([
      { hunk: 0, line: 0, start: 6 },
      { hunk: 0, line: 1, start: 4 },
      { hunk: 0, line: 1, start: 12 },
      { hunk: 1, line: 0, start: 7 },
    ]);
    expect(findMatches(diff, "")).toEqual([]);
    expect(findMatches(null, "total")).toEqual([]);
  });
});

describe("DiffViewer : recherche dans le fichier", () => {
  it("n'affiche la barre que sur demande", () => {
    render(<DiffViewer diff={diff} loading={false} />);
    expect(screen.queryByRole("searchbox", { name: "Rechercher dans le fichier" })).toBeNull();
  });

  it("surligne les occurrences et passe de l'une à l'autre au clavier", () => {
    const { container } = render(<DiffViewer diff={diff} loading={false} searchable />);
    const input = screen.getByRole("searchbox", { name: "Rechercher dans le fichier" });
    fireEvent.change(input, { target: { value: "total" } });

    expect(container.querySelectorAll("mark")).toHaveLength(4);
    expect(screen.getByRole("status").textContent).toBe("1/4");
    expect(container.querySelector('mark[aria-current="true"]')?.getAttribute("data-match")).toBe("0");

    fireEvent.keyDown(input, { key: "Enter" });
    expect(screen.getByRole("status").textContent).toBe("2/4");
    fireEvent.keyDown(input, { key: "Enter", shiftKey: true });
    fireEvent.keyDown(input, { key: "Enter", shiftKey: true });
    expect(screen.getByRole("status").textContent).toBe("4/4");

    fireEvent.change(input, { target: { value: "absent" } });
    expect(screen.getByRole("status").textContent).toBe("Aucun résultat");
  });

  it("Ctrl+F depuis le diff place le focus dans la recherche ; Échap la vide", () => {
    render(<DiffViewer diff={diff} loading={false} searchable />);
    const input = screen.getByRole("searchbox", { name: "Rechercher dans le fichier" }) as HTMLInputElement;
    fireEvent.keyDown(screen.getByRole("region"), { key: "f", ctrlKey: true });
    expect(document.activeElement).toBe(input);

    fireEvent.change(input, { target: { value: "total" } });
    fireEvent.keyDown(input, { key: "Escape" });
    expect(input.value).toBe("");
  });
});

describe("hunkRange", () => {
  it("donne les lignes de la nouvelle version, l'ancienne pour un bloc de suppressions", () => {
    expect(hunkRange({ header: "", old_start: 3, new_start: 5, lines: [line("context", "a", 5), line("added", "b", 6), line("removed", "c", 4)] }))
      .toEqual({ from: 5, to: 6 });
    expect(hunkRange({ header: "", old_start: 8, new_start: 8, lines: [line("removed", "a", 8), line("removed", "b", 9)] }))
      .toEqual({ from: 8, to: 9 });
    expect(hunkRange({ header: "", old_start: 0, new_start: 0, lines: [] })).toBeNull();
  });
});

describe("DiffViewer : affichage mobile", () => {
  it("annonce les blocs par leurs lignes et commente au toucher du numéro", () => {
    const onComment = vi.fn();
    render(<DiffViewer diff={diff} loading={false} compact={{ wrap: true }} annotations={{ below: () => null, onComment }} />);
    expect(screen.getByText("Ligne 1")).toBeTruthy();
    expect(screen.getByText("Ligne 10")).toBeTruthy();
    expect(screen.queryByText("@@ -1,2 +1,2 @@")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Commenter la ligne ajoutée 1" }));
    expect(onComment).toHaveBeenCalledWith(diff.hunks[0].lines[1]);
  });
});

describe("editTarget", () => {
  const hunk = {
    header: "@@ -4,3 +4,2 @@", old_start: 4, new_start: 4,
    lines: [line("context", "a", 4), line("removed", "b", 5), line("added", "c", 5), line("removed", "d", 6)],
  };

  it("vise la ligne elle-même quand elle existe dans la nouvelle version", () => {
    expect(editTarget(hunk, 2, hunk.lines[2])).toBe(5);
  });

  it("vise la ligne qui remplace une ligne supprimée, sinon celle qui suit la précédente", () => {
    expect(editTarget(hunk, 1, hunk.lines[1])).toBe(5);
    expect(editTarget(hunk, 3, hunk.lines[3])).toBe(6);
  });

  it("vise le début du bloc quand il ne contient que des suppressions", () => {
    const removedOnly = { header: "@@ -7,1 +6,0 @@", old_start: 7, new_start: 6, lines: [line("removed", "x", 7)] };
    expect(editTarget(removedOnly, 0, removedOnly.lines[0])).toBe(6);
  });
});

describe("DiffViewer : double-clic", () => {
  it("demande à modifier le fichier à la ligne double-cliquée", () => {
    const onEditLine = vi.fn();
    render(<DiffViewer diff={diff} loading={false} onEditLine={onEditLine} />);
    fireEvent.doubleClick(screen.getByText("return total;"));
    expect(onEditLine).toHaveBeenCalledWith(10);
    fireEvent.doubleClick(screen.getByText("const total = 0;"));
    expect(onEditLine).toHaveBeenLastCalledWith(1);
  });
});
