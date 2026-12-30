import { describe, it, expect } from "vitest";
// @ts-expect-error module JavaScript sans déclarations de types
import {
  bumpForCommit, bumpForCommits, changelogSection, commitNotes, incrementVersion, maxVersion, prependChangelog, releaseNotes, setCargoVersion,
} from "./version.mjs";

describe("bumpForCommit", () => {
  it("détecte les changements majeurs", () => {
    expect(bumpForCommit("feat!: nouvelle API")).toBe("major");
    expect(bumpForCommit("fix(core)!: casse la compat")).toBe("major");
    expect(bumpForCommit("feat: x\n\nBREAKING CHANGE: suppression de y")).toBe("major");
  });

  it("feat → mineure, correctifs → patch", () => {
    expect(bumpForCommit("feat(ui): rebase interactif")).toBe("minor");
    expect(bumpForCommit("fix: crash au démarrage")).toBe("patch");
    expect(bumpForCommit("perf: graphe plus rapide")).toBe("patch");
    expect(bumpForCommit("message libre")).toBe("patch");
  });

  it("ignore les commits de merge : seuls comptent ceux de la branche fusionnée", () => {
    expect(bumpForCommit("Merge pull request #12 from x/y\n\nfix: crash")).toBeNull();
    expect(bumpForCommit("Merge branch 'main' into feat/x")).toBeNull();
    expect(bumpForCommit("Merge remote-tracking branch 'origin/main'")).toBeNull();
    expect(bumpForCommits(["Merge pull request #68 from x/chore", "chore(spksrc): recette en 2.26.1"])).toBeNull();
    expect(bumpForCommits(["Merge pull request #67 from x/fix", "fix(nas): assistant"])).toBe("patch");
  });

  it("ignore les commits sans impact applicatif", () => {
    for (const msg of ["docs: README", "ci: cache", "test: plus de cas", "chore(release): v1.2.3", "style: format"]) {
      expect(bumpForCommit(msg)).toBeNull();
    }
  });

  it("dépendances de développement sans release, de production en correctif", () => {
    expect(bumpForCommit("build(deps-dev): bump vite from 7.3.7 to 7.3.8 in /git-client")).toBeNull();
    expect(bumpForCommit("build(deps): bump hast-util-raw from 9.1.0 to 9.2.2 in /git-client")).toBe("patch");
    expect(bumpForCommit("build: tauri 2.9")).toBe("patch");
  });
});

describe("bumpForCommits", () => {
  it("retient le plus fort", () => {
    expect(bumpForCommits(["fix: a", "feat: b", "docs: c"])).toBe("minor");
    expect(bumpForCommits(["fix: a", "feat!: b"])).toBe("major");
    expect(bumpForCommits(["docs: a", "ci: b"])).toBeNull();
    expect(bumpForCommits([])).toBeNull();
  });
});

describe("versions", () => {
  it("incrémente selon le type", () => {
    expect(incrementVersion("1.4.2", "patch")).toBe("1.4.3");
    expect(incrementVersion("1.4.2", "minor")).toBe("1.5.0");
    expect(incrementVersion("1.4.2", "major")).toBe("2.0.0");
    expect(() => incrementVersion("1.4", "patch")).toThrow();
  });

  it("compare numériquement", () => {
    expect(maxVersion("0.10.0", "0.9.9")).toBe("0.10.0");
    expect(maxVersion("1.0.0", "1.0.1")).toBe("1.0.1");
  });
});

describe("setCargoVersion", () => {
  it("met à jour uniquement la section [package] de Cargo.toml", () => {
    const toml = '[package]\nname = "merathon"\nversion = "0.1.0"\n\n[dependencies]\nserde = { version = "1" }\n';
    const out = setCargoVersion(toml, "0.2.0");
    expect(out).toContain('version = "0.2.0"');
    expect(out).toContain('serde = { version = "1" }');
  });

  it("met à jour uniquement le paquet merathon de Cargo.lock", () => {
    const lock = '[[package]]\nname = "git2"\nversion = "0.21.0"\n\n[[package]]\nname = "merathon"\nversion = "0.1.0"\n';
    const out = setCargoVersion(lock, "1.0.0", { lock: true });
    expect(out).toContain('name = "git2"\nversion = "0.21.0"');
    expect(out).toContain('name = "merathon"\nversion = "1.0.0"');
  });
});

describe("releaseNotes", () => {
  const commits = [
    { hash: "a".repeat(40), message: "feat(sidebar): dossiers de branches" },
    { hash: "b".repeat(40), message: "fix: crash au démarrage" },
    { hash: "c".repeat(40), message: "docs: README" },
    { hash: "d".repeat(40), message: "refactor!: nouvelle API\n\ndétails" },
    { hash: "e".repeat(40), message: "Merge pull request #3 from x/y" },
    { hash: "f".repeat(40), message: "message libre" },
  ];

  it("regroupe par rubrique et omet docs, chore, merges", () => {
    expect(releaseNotes(commits, { repoUrl: "https://github.com/o/r" })).toBe(
      [
        "### ⚠ Changements incompatibles\n",
        `- nouvelle API ([ddddddd](https://github.com/o/r/commit/${"d".repeat(40)}))\n`,
        "### Nouveautés\n",
        `- **sidebar :** dossiers de branches ([aaaaaaa](https://github.com/o/r/commit/${"a".repeat(40)}))\n`,
        "### Corrections\n",
        `- crash au démarrage ([bbbbbbb](https://github.com/o/r/commit/${"b".repeat(40)}))\n`,
        "### Autres changements\n",
        `- message libre ([fffffff](https://github.com/o/r/commit/${"f".repeat(40)}))\n`,
      ].join("\n"),
    );
  });

  it("signale une version sans changement visible", () => {
    expect(releaseNotes([{ hash: "a".repeat(40), message: "chore: deps" }])).toBe("Maintenance interne, sans changement visible.\n");
  });
});

describe("commitNotes", () => {
  it("lit les lignes Release-Note du corps du commit", () => {
    expect(commitNotes("fix: x\n\ndétails\n\nRelease-Note: relance l'application\nrelease-note:  autre message \nCo-Authored-By: a")).toEqual([
      "relance l'application",
      "autre message",
    ]);
    expect(commitNotes("fix: Release-Note: dans le titre")).toEqual([]);
  });

  it("ouvre les notes de version, même portée par un commit sans release", () => {
    const notes = releaseNotes([
      { hash: "a".repeat(40), message: "fix: crash au démarrage" },
      { hash: "b".repeat(40), message: "ci: pipeline\n\nRelease-Note: relance l'application après la mise à jour" },
      { hash: "c".repeat(40), message: "Merge pull request #3 from x/y\n\nRelease-Note: ignorée" },
    ]);
    expect(notes).toBe(`### À savoir\n\n- relance l'application après la mise à jour\n\n### Corrections\n\n- crash au démarrage (aaaaaaa)\n`);
  });
});

describe("changelog", () => {
  it("titre avec lien de comparaison quand le dépôt est connu", () => {
    expect(changelogSection("1.3.0", "2026-10-08", "notes\n", { repoUrl: "https://github.com/o/r", previousTag: "v1.2.1" }))
      .toBe("## [1.3.0](https://github.com/o/r/compare/v1.2.1...v1.3.0) (2026-10-08)\n\nnotes\n");
    expect(changelogSection("1.0.0", "2026-01-01", "notes\n")).toBe("## 1.0.0 (2026-01-01)\n\nnotes\n");
  });

  it("insère la nouvelle section avant les précédentes", () => {
    const first = prependChangelog("", "## 1.0.0 (d)\n\nA\n");
    expect(first).toMatch(/^# Changelog\n\n.*\n\n## 1\.0\.0 \(d\)\n\nA\n$/);
    const second = prependChangelog(first, "## 1.1.0 (d)\n\nB\n");
    expect(second).toMatch(/^# Changelog\n\n.*\n\n## 1\.1\.0 \(d\)\n\nB\n\n## 1\.0\.0 \(d\)\n\nA\n$/);
  });
});
