import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { BranchInfoDialog } from "./BranchInfoDialog";
import { branchOrigin } from "../ipc/commands";
import type { BranchInfo, BranchOrigin } from "../types/git";

vi.mock("../ipc/commands", () => ({ branchOrigin: vi.fn() }));

const branch: BranchInfo = { name: "feature", is_remote: false, target_hash: "b".repeat(40), is_head: false, upstream: null, ahead: 0, behind: 0 };
const commit = (letter: string, summary: string) => ({
  hash: letter.repeat(40), short_hash: letter.repeat(7), summary, author: "Bob", email: "b@test.com", timestamp: Math.floor(Date.now() / 1000) - 3 * 86_400 - 60,
});
const origin: BranchOrigin = {
  parent: "main", parent_estimated: false, base: commit("a", "fork"), created_by: "Ana", created_at: commit("a", "").timestamp, created_estimated: false,
  last_commit: commit("b", "last work"),
};

describe("BranchInfoDialog", () => {
  it("shows where the branch comes from and its last commit", async () => {
    vi.mocked(branchOrigin).mockResolvedValue(origin);
    const onClose = vi.fn();
    render(<BranchInfoDialog path="/r" branch={branch} onClose={onClose} />);
    expect(await screen.findByText("main")).toBeTruthy();
    expect(screen.getByText("Ana")).toBeTruthy();
    expect(screen.getByText(/last work/)).toBeTruthy();
    expect(screen.getAllByText("(il y a 3 jours)")).toHaveLength(2);
    expect(screen.queryByText("(estimation)")).toBeNull();
    expect(branchOrigin).toHaveBeenCalledWith("/r", "feature", false);
    fireEvent.keyDown(document, { key: "Escape" });
    expect(onClose).toHaveBeenCalled();
  });

  it("marks estimated and unknown values", async () => {
    vi.mocked(branchOrigin).mockResolvedValue({ ...origin, parent_estimated: true, created_by: null, created_at: null });
    render(<BranchInfoDialog path="/r" branch={branch} onClose={() => {}} />);
    expect(await screen.findAllByText("(estimation)")).toHaveLength(1);
    expect(screen.getAllByText("Inconnu")).toHaveLength(2);
  });

  it("shows the error", async () => {
    vi.mocked(branchOrigin).mockRejectedValue("branche introuvable");
    render(<BranchInfoDialog path="/r" branch={branch} onClose={() => {}} />);
    expect(await screen.findByText("branche introuvable")).toBeTruthy();
  });
});
