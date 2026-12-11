import { IdentityProblem } from "./IdentityProblem";
import { useEffect, useState } from "react";
import { ChevronDown, ChevronRight, List, ListTree, MessageSquare, Minus, Plus, Undo2, X } from "lucide-react";
import { revealItemInDir } from "@tauri-apps/plugin-opener";
import { useRepoStore, type CenterView, type CommitDraft } from "../store/useRepoStore";
import { useUiStore, confirmAction } from "../store/useUiStore";
import {
  abortInteractiveRebase, abortMerge, abortRebase, continueInteractiveRebase, continueRebase, createCommit, discardFiles, getCommitDetails, ignorePatterns, lfsTrack, stageAll,
  stageFiles, unstageAll, unstageFiles,
} from "../ipc/commands";
import { errorMessage, reportInteractive, reportMerge, runGit } from "../lib/actions";
import { ContextMenu, useContextMenu, type MenuEntry } from "./ContextMenu";
import { fileTree, visibleFiles, type FileNode } from "../lib/fileTree";
import { ignoreDirPattern, ignoreExtensionPattern, ignoreFilePattern, ignoreFolderPattern } from "../lib/gitignore";
import { clickModifiers, clickSelection, EMPTY_SELECTION, pruneSelection, type MultiSelection } from "../lib/multiSelect";
import type { FileStatus, InteractiveStop, RepoState } from "../types/git";
import { fieldLabel } from "../lib/fieldLabel";
import { isMobile, isServer } from "../lib/platform";
import { RebaseTimeline } from "./RebaseTimeline";
import { branchOnRemote, pullRequestsByBranch } from "../lib/branches";
import { appendThreadTrailers, draftFromMessage, type ThreadLinks } from "../lib/threadTrailers";
import { useCachedOpenPullRequests, useLinkedForge } from "./PullRequestList";
import { ReviewThreadPicker } from "./ReviewThreadPicker";
import { EmojiInput, EmojiTextarea } from "./EmojiAssist";
import { tr, trn, quoted } from "../i18n";
import { copyText } from "../lib/clipboard";

const STATE_LABELS: Record<Exclude<RepoState, "clean">, string> = {
  merge: tr("Merge en cours"),
  rebase: tr("Rebase en cours"),
  cherrypick: tr("Cherry-pick en cours"),
  revert: tr("Revert en cours"),
  bisect: tr("Bisect en cours"),
  apply: tr("Application de patch en cours"),
};

/** Le fichier est-il celui affiché au centre (diff ou résolution de conflit) ? */
function isShown(center: CenterView, f: FileStatus): boolean {
  if (center.kind === "conflict") return center.path === f.path;
  return center.kind === "diff" && center.source.type === "workdir" && center.path === f.path && center.source.staged === f.staged;
}

/** Consigne affichée pendant un merge / rebase / cherry-pick… */
function operationHint(state: RepoState, conflicts: number): string {
  if (conflicts > 0) return tr("{count} à résoudre : clique sur un fichier pour choisir les versions.", { count: trn(conflicts, "{n} conflit", "{n} conflits") });
  return state === "rebase" ? tr("Tous les conflits sont résolus : continue le rebase.") : tr("Tous les conflits sont résolus : commite pour terminer.");
}

function commitLabel(committing: boolean, amend: boolean, state: RepoState, stagedCount: number): string {
  if (committing) return tr("Commit…");
  if (amend) return tr("Modifier le dernier commit");
  if (state === "merge") return tr("Commiter le merge");
  return tr("Commiter {count}", { count: trn(stagedCount, "{n} fichier", "{n} fichiers") });
}

function interactiveHint(stop: InteractiveStop, conflicts: number): string {
  if (stop.reason === "edit") return tr("Modifie ce commit (case « amend » ci-dessous) ou ajoute des commits, puis Continuer.");
  if (conflicts > 0) return tr("{count} à résoudre (clique sur un fichier), puis Continuer.", { count: trn(conflicts, "{n} conflit", "{n} conflits") });
  return tr("Conflits résolus : clique sur Continuer pour créer le commit et poursuivre.");
}

const TREE_KEY = "merathon.stagingTree";

/** Section du panneau : conflits, non indexé, indexé. */
type Section = "c" | "u" | "s";

function sectionOf(f: FileStatus): Section {
  if (f.status === "conflicted") return "c";
  return f.staged ? "s" : "u";
}

/** Identifiant d'un fichier dans la sélection : un même chemin peut être à la fois indexé et non indexé. */
const keyOf = (f: FileStatus) => `${sectionOf(f)}:${f.path}`;

function loadTreeMode(): boolean {
  try {
    return localStorage.getItem(TREE_KEY) !== "0";
  } catch {
    return true;
  }
}

export function StagingPanel() {
  const repoPath = useRepoStore((s) => s.repoPath);
  const info = useRepoStore((s) => s.info);
  const status = useRepoStore((s) => s.status);
  const center = useRepoStore((s) => s.center);
  const lfs = useRepoStore((s) => s.lfs);
  const setCenter = useRepoStore((s) => s.setCenter);
  const notify = useUiStore((s) => s.notify);
  const openFileEditor = useUiStore((s) => s.openFileEditor);
  const { menu, open: openMenu, close: closeMenu } = useContextMenu();

  const { summary, description, amend, threads } = useRepoStore((s) => s.commitDraft);
  const setCommitDraft = useRepoStore((s) => s.setCommitDraft);
  const [committing, setCommitting] = useState(false);
  const [pickingThreads, setPickingThreads] = useState(false);
  const branches = useRepoStore((s) => s.branches);
  const forge = useLinkedForge();
  const openPrs = useCachedOpenPullRequests(forge);
  const headBranch = branches.find((b) => b.is_head && !b.is_remote);
  const remoteBranch = forge && headBranch ? branchOnRemote(headBranch, forge.remoteName) : null;
  /** PR ouverte de la branche courante : ses fils de revue peuvent être liés au commit. */
  const pullRequest = remoteBranch ? pullRequestsByBranch(openPrs).get(remoteBranch)?.[0] : undefined;
  const prSign = forge?.account.provider === "github" ? "#" : "!";
  const [treeMode, setTreeMode] = useState(loadTreeMode);
  /** Dossiers repliés, « section:chemin ». */
  const [collapsed, setCollapsed] = useState<Set<string>>(() => new Set());
  // Fichiers sélectionnés (Ctrl / Cmd + clic, Maj + clic pour une plage), tous dans la même section.
  const [selection, setSelection] = useState<MultiSelection>(EMPTY_SELECTION);
  const clearSelection = () => setSelection((s) => ({ ...s, items: [] }));

  const conflicted = status.filter((f) => f.status === "conflicted");
  const staged = status.filter((f) => f.staged);
  const unstaged = status.filter((f) => !f.staged && f.status !== "conflicted");
  const state = info?.state ?? "clean";
  const pendingMessage = info?.pending_message ?? null;
  const interactive = !!info?.interactive_rebase;

  /** Brouillon de ce dépôt : ignoré si l'utilisateur a changé d'onglet pendant une opération. */
  function updateDraft(patch: Partial<CommitDraft>) {
    if (useRepoStore.getState().repoPath === repoPath) setCommitDraft(patch);
  }
  const setSummary = (summary: string) => updateDraft({ summary });
  const setDescription = (description: string) => updateDraft({ description });
  const setAmend = (amend: boolean) => updateDraft({ amend });
  const setThreads = (threads: ThreadLinks) => updateDraft({ threads });

  // Message préparé par git (merge, cherry-pick, revert) : on pré-remplit le formulaire,
  // sans écraser un message déjà saisi (retour sur l'onglet).
  useEffect(() => {
    if (!pendingMessage || state === "clean" || state === "rebase" || interactive) return;
    if (useRepoStore.getState().commitDraft.summary) return;
    const [first, ...rest] = pendingMessage.split("\n");
    setCommitDraft({ summary: first, description: rest.filter((l) => !l.startsWith("#")).join("\n").trim() });
  }, [pendingMessage, state, interactive, setCommitDraft]);

  // Les fichiers indexés, désindexés ou commités sortent de la sélection.
  useEffect(() => {
    const keys = new Set(status.map(keyOf));
    setSelection((s) => pruneSelection(s, (k) => keys.has(k)));
  }, [status]);

  if (!repoPath) return null;
  const path = repoPath;

  function toggleTreeMode() {
    const next = !treeMode;
    setTreeMode(next);
    try {
      localStorage.setItem(TREE_KEY, next ? "1" : "0");
    } catch {
      // stockage indisponible : choix gardé pour la session
    }
  }

  function toggleFolder(key: string) {
    setCollapsed((prev) => {
      const next = new Set(prev);
      if (!next.delete(key)) next.add(key);
      return next;
    });
  }

  const isOpen = (section: Section) => (p: string) => !collapsed.has(`${section}:${p}`);
  const sectionFiles: Record<Section, FileStatus[]> = { c: conflicted, u: unstaged, s: staged };
  const picked = new Set(selection.items);
  const isPicked = (f: FileStatus) => picked.has(keyOf(f));
  /** Fichiers sélectionnés dans une section (vide s'il n'y en a qu'un : c'est une sélection simple). */
  function pickedIn(section: Section): FileStatus[] {
    const files = sectionFiles[section].filter(isPicked);
    return files.length > 1 ? files : [];
  }
  /** Fichiers visés par une action sur `f` : toute la sélection si `f` en fait partie, sinon `f` seul. */
  function targets(f: FileStatus): FileStatus[] {
    const files = isPicked(f) ? pickedIn(sectionOf(f)) : [];
    return files.length ? files : [f];
  }
  const pathsOf = (files: FileStatus[]) => files.map((f) => f.path);

  function handleClick(e: React.MouseEvent, f: FileStatus) {
    const section = sectionOf(f);
    const inSection = (k: string | null) => !!k?.startsWith(`${section}:`);
    // Clic dans une autre section : on repart d'une sélection vide.
    const base = inSection(selection.anchor) || selection.items.some(inSection) ? selection : EMPTY_SELECTION;
    const shown = sectionFiles[section].find((x) => isShown(center, x));
    const files = sectionFiles[section];
    const order = treeMode ? visibleFiles(fileTree(files, (x) => x.path), isOpen(section)) : files;
    const next = clickSelection(order.map(keyOf), base, keyOf(f), clickModifiers(e), { current: shown ? keyOf(shown) : null });
    setSelection(next.selection);
    if (next.plain) show(f);
  }

  /** Fichiers d'une section, en liste ou en arbre selon le mode choisi. */
  function fileList(
    section: Section,
    files: FileStatus[],
    row: (f: FileStatus, depth?: number) => React.ReactNode,
    folderActions?: (files: FileStatus[]) => React.ReactNode,
  ) {
    if (!treeMode) return files.map((f) => row(f));
    return (
      <FileTree
        nodes={fileTree(files, (f) => f.path)}
        depth={0}
        isOpen={isOpen(section)}
        onToggle={(p) => toggleFolder(`${section}:${p}`)}
        onFolderMenu={(e, dir, files) => openMenu(e, folderMenu(dir, files))}
        row={row}
        folderActions={folderActions}
      />
    );
  }

  const viewToggle = (
    <HeaderBtn title={treeMode ? tr("Afficher en liste") : tr("Afficher en arborescence")} onClick={toggleTreeMode}>
      {treeMode ? <List size={12} /> : <ListTree size={12} />}
    </HeaderBtn>
  );


  function show(f: FileStatus) {
    if (f.status === "conflicted") setCenter({ kind: "conflict", path: f.path });
    else setCenter({ kind: "diff", path: f.path, source: { type: "workdir", staged: f.staged } });
  }

  async function discard(files: FileStatus[]) {
    const label = files.length === 1 ? quoted(files[0].path) : tr("{length} fichiers", { length: files.length });
    const untracked = files.some((f) => f.status === "untracked");
    const ok = await confirmAction(
      tr("Annuler les modifications de {label} ?", { label }),
      untracked ? tr("Les fichiers non suivis seront supprimés définitivement.") : tr("Les modifications non indexées seront perdues."),
      true,
    );
    if (ok) await runGit(() => discardFiles(path, files.map((f) => f.path)));
  }

  /** Indexer / désindexer / annuler plusieurs fichiers d'une même section. */
  function stageEntries(files: FileStatus[]): MenuEntry[] {
    const n = trn(files.length, "{n} fichier", "{n} fichiers");
    const section = sectionOf(files[0]);
    return [
      section === "s"
        ? { label: tr("Désindexer {n}", { n }), action: () => runGit(() => unstageFiles(path, pathsOf(files))) }
        : { label: section === "c" ? tr("Marquer {n} comme résolus (indexer)", { n }) : tr("Indexer {n}", { n }), action: () => runGit(() => stageFiles(path, pathsOf(files))) },
      ...(section === "u" ? [{ label: tr("Annuler les modifications de {n}…", { n }), danger: true, action: () => discard(files) }] : []),
    ];
  }

  /** Menu d'une sélection de plusieurs fichiers d'une même section. */
  function filesMenu(files: FileStatus[]): MenuEntry[] {
    const n = trn(files.length, "{n} fichier", "{n} fichiers");
    return [
      ...stageEntries(files),
      ...(files.every((f) => f.status === "untracked")
        ? ["separator" as const, { label: tr("Ajouter {n} au .gitignore", { n }), action: () => ignore(files.map((f) => ignoreFilePattern(f.path))) }]
        : []),
      "separator",
      { label: tr("Copier les chemins"), action: () => copyText(pathsOf(files).join("\n")) },
      { label: tr("Annuler la sélection"), action: clearSelection },
    ];
  }

  /** Menu d'un dossier de l'arborescence : actions sur tous ses fichiers d'une même section, sous-dossiers compris. */
  function folderMenu(dir: string, files: FileStatus[]): MenuEntry[] {
    const pattern = ignoreDirPattern(dir);
    return [
      { header: `${dir}/` },
      ...stageEntries(files),
      ...(files.every((f) => f.status === "untracked")
        ? ["separator" as const, { label: tr("Ignorer ce dossier"), hint: pattern, action: () => ignore([pattern]) }]
        : []),
      "separator",
      { label: tr("Copier le chemin"), action: () => copyText(dir) },
      { label: tr("Afficher dans le gestionnaire de fichiers"), action: () => revealItemInDir(`${path}/${dir}`).catch((e) => notify("error", errorMessage(e))) },
    ];
  }

  function fileMenu(f: FileStatus): MenuEntry[] {
    const files = targets(f);
    if (files.length > 1) return filesMenu(files);
    const abs = `${path}/${f.path}`;
    return [
      f.staged
        ? { label: tr("Désindexer"), action: () => runGit(() => unstageFiles(path, [f.path])) }
        : { label: f.status === "conflicted" ? tr("Marquer comme résolu (indexer)") : tr("Indexer"), action: () => runGit(() => stageFiles(path, [f.path])) },
      ...(!f.staged && f.status !== "conflicted"
        ? [{ label: tr("Annuler les modifications…"), danger: true, action: () => discard([f]) }]
        : []),
      // Retouche rapide sans quitter l'application ; sur mobile, aucun autre éditeur n'accède au dossier privé des dépôts.
      ...(f.status !== "deleted" ? [{ label: tr("Modifier dans Merathon"), action: () => openFileEditor(f.path) }] : []),
      ...(["untracked", "added", "deleted"].includes(f.status)
        ? []
        : [{ label: tr("Blame (qui a modifié chaque ligne)"), action: () => setCenter({ kind: "blame" as const, path: f.path, rev: null }) }]),
      ...lfsEntry(f),
      ...ignoreEntries(f),
      "separator" as const,
      { label: tr("Copier le chemin"), action: () => copyText(f.path) },
      ...(isMobile() || isServer() ? [] : [{ label: tr("Afficher dans le gestionnaire de fichiers"), action: () => revealItemInDir(abs).catch((e) => notify("error", errorMessage(e))) }]),
    ];
  }

  function ignore(patterns: string[]) {
    return runGit(() => ignorePatterns(path, patterns), { success: tr("Ajouté au .gitignore") });
  }

  /** Propose d'ignorer le fichier, son extension ou son dossier (fichier pas encore suivi). */
  function ignoreEntries(f: FileStatus): MenuEntry[] {
    if (f.status !== "untracked") return [];
    const entry = (label: string, pattern: string | null): MenuEntry[] =>
      pattern ? [{ label, hint: pattern, action: () => ignore([pattern]) }] : [];
    return [
      "separator",
      ...entry(tr("Ajouter au .gitignore"), ignoreFilePattern(f.path)),
      ...entry(tr("Ignorer cette extension"), ignoreExtensionPattern(f.path)),
      ...entry(tr("Ignorer ce dossier"), ignoreFolderPattern(f.path)),
    ];
  }

  /** Propose de suivre l'extension du fichier avec LFS (fichier pas encore commité). */
  function lfsEntry(f: FileStatus): MenuEntry[] {
    const ext = f.path.match(/\.[^./]+$/)?.[0];
    if (!ext || f.status !== "untracked") return [];
    const pattern = `*${ext}`;
    if (lfs?.patterns.includes(pattern)) return [];
    return [{
      label: tr("Suivre les fichiers {pattern} avec Git LFS", { pattern }),
      action: () => runGit(() => lfsTrack(path, pattern), { success: tr("{pattern} suivi avec LFS (.gitattributes modifié)", { pattern }) }),
    }];
  }

  async function toggleAmend(checked: boolean) {
    setAmend(checked);
    if (!checked || !info?.head_hash || summary.trim()) return;
    try {
      const details = await getCommitDetails(path, info.head_hash);
      updateDraft(draftFromMessage(details.message));
    } catch (e) {
      notify("error", errorMessage(e));
    }
  }

  const canCommit =
    !!summary.trim() && conflicted.length === 0 && (staged.length > 0 || amend || state === "merge") && !committing;

  async function handleCommit() {
    if (!canCommit) return;
    setCommitting(true);
    const text = description.trim() ? `${summary.trim()}\n\n${description.trim()}` : summary.trim();
    const message = appendThreadTrailers(text, threads);
    const hash = await runGit(() => createCommit(path, message, amend), {
      success: amend ? tr("Commit modifié") : undefined,
    });
    setCommitting(false);
    if (hash) {
      updateDraft({ summary: "", description: "", amend: false, threads: {} });
      if (center.kind !== "graph") setCenter({ kind: "graph" });
    }
  }

  return (
    <div className="flex flex-col h-full bg-[var(--color-bg-secondary)] text-sm">
      {info?.interactive_rebase && (
        <InteractiveBanner
          stop={info.interactive_rebase}
          conflicts={conflicted.length}
          onContinue={async () => reportInteractive(await runGit(() => continueInteractiveRebase(path)))}
          onAbort={async () => {
            if (await confirmAction(tr("Annuler le rebase interactif ?"), tr("La branche et les fichiers reviennent à leur état d'avant le rebase."), true))
              await runGit(() => abortInteractiveRebase(path), { success: tr("Rebase interactif annulé") });
          }}
        />
      )}

      {state !== "clean" && !info?.interactive_rebase && (
        <div className="px-3 py-2 border-b border-amber-400/30 bg-amber-500/10 flex flex-col gap-1.5 shrink-0">
          <p className="text-xs font-semibold text-amber-300">{STATE_LABELS[state]}</p>
          <p className="text-[11px] text-amber-200">
            {operationHint(state, conflicted.length)}
          </p>
          <div className="flex gap-2">
            {state === "rebase" ? (
              <>
                <SmallBtn
                  disabled={conflicted.length > 0}
                  onClick={async () => reportMerge(await runGit(() => continueRebase(path)), tr("Rebase terminé"))}
                >
                  {tr("Continuer")}
                </SmallBtn>
                <SmallBtn danger onClick={async () => {
                  if (await confirmAction(tr("Annuler le rebase ?"), tr("La branche revient à son état d'avant le rebase."), true))
                    await runGit(() => abortRebase(path), { success: tr("Rebase annulé") });
                }}>
                  {tr("Annuler le rebase")}
                </SmallBtn>
              </>
            ) : (
              <SmallBtn danger onClick={async () => {
                if (await confirmAction(tr("Tout annuler ?"), tr("La copie de travail revient à l'état du dernier commit."), true)) {
                  await runGit(() => abortMerge(path), { success: tr("Opération annulée") });
                  updateDraft({ summary: "", description: "", threads: {} });
                }
              }}>
                {tr("Annuler l'opération")}
              </SmallBtn>
            )}
          </div>
        </div>
      )}

      <div className="flex-1 overflow-y-auto">
        {conflicted.length > 0 && (
          <FileSection
            title={tr("Conflits")}
            count={conflicted.length}
            actions={
              <>
                <SelectionActions files={pickedIn("c")} onClear={clearSelection}>
                  <HeaderBtn title={tr("Marquer la sélection comme résolue")} onClick={() => runGit(() => stageFiles(path, pathsOf(pickedIn("c"))))}>{tr("Résolus")}</HeaderBtn>
                </SelectionActions>
                {viewToggle}
              </>
            }
          >
            {fileList("c", conflicted, (f, depth) => (
              <FileRow
                key={`c:${f.path}`}
                file={f}
                depth={depth}
                shown={isShown(center, f)}
                picked={isPicked(f)}
                onClick={(e) => handleClick(e, f)}
                onContextMenu={(e) => openMenu(e, fileMenu(f))}
              />
            ))}
          </FileSection>
        )}

        <FileSection
          title={tr("Non indexé")}
          count={unstaged.length}
          actions={unstaged.length > 0 && (
            <>
              <SelectionActions
                files={pickedIn("u")}
                onClear={clearSelection}
                fallback={
                  <>
                    <HeaderBtn title={tr("Annuler toutes les modifications")} onClick={() => discard(unstaged)}><Undo2 size={12} /></HeaderBtn>
                    <HeaderBtn title={tr("Tout indexer")} onClick={() => runGit(() => stageAll(path))}>{tr("Tout indexer")}</HeaderBtn>
                  </>
                }
              >
                <HeaderBtn title={tr("Annuler les modifications de la sélection")} onClick={() => discard(pickedIn("u"))}><Undo2 size={12} /></HeaderBtn>
                <HeaderBtn title={tr("Indexer la sélection")} onClick={() => runGit(() => stageFiles(path, pathsOf(pickedIn("u"))))}>{tr("Indexer")}</HeaderBtn>
              </SelectionActions>
              {conflicted.length === 0 && viewToggle}
            </>
          )}
        >
          {fileList("u", unstaged, (f, depth) => (
            <FileRow
              key={`u:${f.path}`}
              file={f}
              depth={depth}
              shown={isShown(center, f)}
              picked={isPicked(f)}
              onClick={(e) => handleClick(e, f)}
              onContextMenu={(e) => openMenu(e, fileMenu(f))}
              actions={
                <>
                  <RowBtn title={tr("Annuler les modifications de {path}", { path: f.path })} onClick={() => discard(targets(f))}><Undo2 size={12} /></RowBtn>
                  <RowBtn title={tr("Indexer {path}", { path: f.path })} onClick={() => runGit(() => stageFiles(path, pathsOf(targets(f))))}><Plus size={13} /></RowBtn>
                </>
              }
            />
          ), (files) => (
            <>
              <RowBtn title={tr("Annuler les modifications du dossier")} onClick={() => discard(files)}><Undo2 size={12} /></RowBtn>
              <RowBtn title={tr("Indexer le dossier")} onClick={() => runGit(() => stageFiles(path, files.map((f) => f.path)))}><Plus size={13} /></RowBtn>
            </>
          ))}
        </FileSection>

        <FileSection
          title={tr("Indexé")}
          count={staged.length}
          actions={staged.length > 0 && (
            <>
              <SelectionActions
                files={pickedIn("s")}
                onClear={clearSelection}
                fallback={<HeaderBtn title={tr("Tout désindexer")} onClick={() => runGit(() => unstageAll(path))}>{tr("Tout désindexer")}</HeaderBtn>}
              >
                <HeaderBtn title={tr("Désindexer la sélection")} onClick={() => runGit(() => unstageFiles(path, pathsOf(pickedIn("s"))))}>{tr("Désindexer")}</HeaderBtn>
              </SelectionActions>
              {conflicted.length === 0 && unstaged.length === 0 && viewToggle}
            </>
          )}
        >
          {fileList("s", staged, (f, depth) => (
            <FileRow
              key={`s:${f.path}`}
              file={f}
              depth={depth}
              shown={isShown(center, f)}
              picked={isPicked(f)}
              onClick={(e) => handleClick(e, f)}
              onContextMenu={(e) => openMenu(e, fileMenu(f))}
              actions={<RowBtn title={tr("Désindexer {path}", { path: f.path })} onClick={() => runGit(() => unstageFiles(path, pathsOf(targets(f))))}><Minus size={13} /></RowBtn>}
            />
          ), (files) => (
            <RowBtn title={tr("Désindexer le dossier")} onClick={() => runGit(() => unstageFiles(path, files.map((f) => f.path)))}><Minus size={13} /></RowBtn>
          ))}
        </FileSection>

        {status.length === 0 && state === "clean" && (
          <div className="p-3 flex flex-col items-start gap-2">
            <p className="text-xs text-[var(--color-muted)] italic">{tr("Aucune modification en cours")}</p>
            {isMobile() && (
              <button className="text-xs text-[var(--color-accent-text)] hover:underline" onClick={() => openFileEditor()}>
                {tr("Modifier un fichier…")}
              </button>
            )}
          </div>
        )}
      </div>

      <div className="p-2 border-t border-overlay/10 flex flex-col gap-1.5 shrink-0">
        <IdentityProblem />
        <EmojiInput
          className={commitInput}
          placeholder={tr("Résumé du commit")}
          {...fieldLabel(tr("Résumé du commit"))}
          value={summary}
          maxLength={200}
          onChange={setSummary}
          onKeyDown={(e) => e.key === "Enter" && (e.ctrlKey || e.metaKey) && handleCommit()}
        />
        <EmojiTextarea
          className={`${commitInput} resize-none`}
          rows={3}
          placeholder={tr("Description (optionnelle)")}
          {...fieldLabel(tr("Description du commit (optionnelle)"))}
          value={description}
          onChange={setDescription}
          onKeyDown={(e) => e.key === "Enter" && (e.ctrlKey || e.metaKey) && handleCommit()}
        />
        <ThreadLinksRow
          threads={threads}
          prRef={pullRequest ? `${prSign}${pullRequest.number}` : null}
          onPick={() => setPickingThreads(true)}
          onClear={() => setThreads({})}
        />
        <label className="flex items-center gap-2 text-[11px] text-[var(--color-muted)] cursor-pointer">
          <input
            type="checkbox"
            checked={amend}
            disabled={!info?.head_hash || state !== "clean"}
            onChange={(e) => toggleAmend(e.target.checked)}
          />
          {tr("Modifier le dernier commit (amend)")}
        </label>
        <button
          className="bg-[var(--color-accent-solid)] hover:opacity-90 disabled:opacity-40 text-white text-xs font-semibold py-1.5 rounded transition-opacity"
          onClick={handleCommit}
          disabled={!canCommit}
          title={tr("Ctrl+Entrée")}
        >
          {commitLabel(committing, amend, state, staged.length)}
        </button>
      </div>

      {menu && <ContextMenu menu={menu} onClose={closeMenu} />}
      {pickingThreads && forge && pullRequest && (
        <ReviewThreadPicker forge={forge} pr={pullRequest} value={threads} onChange={setThreads} onClose={() => setPickingThreads(false)} />
      )}
    </div>
  );
}

/** Fils de revue liés au brouillon ; rien tant que la branche n'a pas de PR ouverte et qu'aucun fil n'est lié. */
function ThreadLinksRow({ threads, prRef, onPick, onClear }: {
  threads: ThreadLinks;
  /** « #12 » / « !12 » : PR ouverte de la branche courante. */
  prRef: string | null;
  onPick: () => void;
  onClear: () => void;
}) {
  const actions = Object.values(threads);
  if (!prRef && !actions.length) return null;
  const resolve = actions.filter((a) => a === "resolve").length;
  const parts = [
    ...(resolve ? [tr("{resolve} à résoudre", { resolve })] : []),
    ...(actions.length - resolve ? [tr("{value} à répondre", { value: actions.length - resolve })] : []),
  ];
  return (
    <div className="flex items-center gap-2 text-[11px] text-[var(--color-muted)]">
      <MessageSquare size={12} aria-hidden className="shrink-0" />
      {prRef ? (
        <button className="hover:text-[var(--color-text)] underline-offset-2 hover:underline" onClick={onPick}>
          {actions.length ? tr("Fils de revue {prRef} : {list}", { prRef, list: parts.join(", ") }) : tr("Lier des fils de revue {prRef}…", { prRef })}
        </button>
      ) : (
        <span>{tr("Fils de revue : {list} (aucune PR ouverte pour cette branche)", { list: parts.join(", ") })}</span>
      )}
      {actions.length > 0 && (
        <button className="ml-auto hover:text-[var(--color-text)]" title={tr("Ne plus lier de fil de revue")} aria-label={tr("Ne plus lier de fil de revue")} onClick={onClear}>
          <X size={12} />
        </button>
      )}
    </div>
  );
}

function InteractiveBanner({ stop, conflicts, onContinue, onAbort }: {
  stop: InteractiveStop;
  conflicts: number;
  onContinue: () => void;
  onAbort: () => void;
}) {
  return (
    <div className="px-3 py-2 border-b border-sky-400/30 bg-sky-500/10 flex flex-col gap-1.5 shrink-0">
      <p className="text-xs font-semibold text-sky-300">
        {tr("Rebase interactif — étape {step}/{total}", { step: stop.step, total: stop.total })}
      </p>
      <RebaseTimeline stop={stop} />
      <p className="text-[11px] text-sky-100">
        {interactiveHint(stop, conflicts)}
      </p>
      <div className="flex gap-2">
        <button
          onClick={onContinue}
          disabled={stop.reason === "conflict" && conflicts > 0}
          className="text-[11px] px-2 py-0.5 rounded bg-green-800 hover:opacity-90 text-white disabled:opacity-40"
        >
          {tr("Continuer")}
        </button>
        <button onClick={onAbort} className="text-[11px] px-2 py-0.5 rounded bg-red-800 hover:opacity-90 text-white">
          {tr("Annuler le rebase")}
        </button>
      </div>
    </div>
  );
}

const commitInput =
  "w-full bg-shade/30 border border-overlay/50 rounded px-2 py-1 text-xs text-[var(--color-text)] outline-none focus:border-[var(--color-accent)]/50 placeholder:text-[var(--color-muted)]";

function FileSection({ title, count, actions, children }: {
  title: string;
  count: number;
  actions?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <div className="mb-1">
      <div className="flex items-center gap-1 px-3 pt-2 pb-1">
        <h2 className="text-[10px] font-bold uppercase tracking-widest text-[var(--color-muted)]">
          {title} <span className="font-normal opacity-60">{count}</span>
        </h2>
        <div className="ml-auto flex gap-1">{actions}</div>
      </div>
      {children}
    </div>
  );
}

const STATUS_BADGE: Record<FileStatus["status"], { letter: string; label: string; color: string }> = {
  modified: { letter: "M", label: tr("modifié"), color: "text-yellow-400" },
  added: { letter: "A", label: tr("ajouté"), color: "text-green-400" },
  deleted: { letter: "D", label: tr("supprimé"), color: "text-red-400" },
  renamed: { letter: "R", label: tr("renommé"), color: "text-sky-400" },
  untracked: { letter: "?", label: tr("non suivi"), color: "text-green-300" },
  conflicted: { letter: "!", label: tr("en conflit"), color: "text-red-400" },
};

/** Clic au clavier : Entrée ou Espace, avec les touches de modification (Ctrl / Maj pour la sélection multiple). */
function clickOnKey(onClick: (e: React.MouseEvent) => void) {
  return (e: React.KeyboardEvent) => {
    if (e.key !== "Enter" && e.key !== " ") return;
    e.preventDefault();
    onClick(e as unknown as React.MouseEvent);
  };
}

function rowTone(shown: boolean, picked: boolean): string {
  if (picked) return "bg-[var(--color-accent)]/20";
  return shown ? "bg-overlay/10" : "hover:bg-overlay/5";
}

/** Actions de l'en-tête d'une section quand plusieurs de ses fichiers sont sélectionnés, sinon `fallback`. */
function SelectionActions({ files, onClear, fallback, children }: {
  files: FileStatus[];
  onClear: () => void;
  fallback?: React.ReactNode;
  children: React.ReactNode;
}) {
  if (files.length === 0) return fallback;
  return (
    <>
      <span className="text-[10px] text-[var(--color-accent-text)] self-center">{trn(files.length, "{n} sélectionné", "{n} sélectionnés")}</span>
      {children}
      <HeaderBtn title={tr("Annuler la sélection")} onClick={onClear}><X size={12} /></HeaderBtn>
    </>
  );
}

/** Retrait d'une ligne de l'arbre selon sa profondeur. */
const treePadding = (depth: number) => 12 + depth * 12;

/** Arbre de fichiers : un dossier pliable par niveau de chemin, récursivement. */
function FileTree({ nodes, depth, isOpen, onToggle, onFolderMenu, row, folderActions }: {
  nodes: FileNode<FileStatus>[];
  depth: number;
  isOpen: (path: string) => boolean;
  onToggle: (path: string) => void;
  /** Clic droit sur un dossier, avec tous ses fichiers (sous-dossiers compris). */
  onFolderMenu: (e: React.MouseEvent, path: string, files: FileStatus[]) => void;
  row: (f: FileStatus, depth: number) => React.ReactNode;
  folderActions?: (files: FileStatus[]) => React.ReactNode;
}) {
  return nodes.map((node) => {
    if (node.kind === "file") return row(node.item, depth);
    const open = isOpen(node.path);
    return (
      <div key={`folder:${node.path}`}>
        <div
          className="flex items-center gap-1 pr-3 py-[3px] cursor-pointer group hover:bg-overlay/5"
          style={{ paddingLeft: treePadding(depth) }}
          onClick={() => onToggle(node.path)}
          onContextMenu={(e) => onFolderMenu(e, node.path, node.files)}
          title={node.path}
        >
          {/* Le clic remonte à la ligne ; ce bouton rend le dossier pliable au clavier. */}
          <button type="button" aria-expanded={open} className="flex-1 min-w-0 flex items-center gap-1 text-left outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--color-accent)]/60 rounded">
            {open ? <ChevronDown size={11} className="w-3 shrink-0 text-[var(--color-muted)]" /> : <ChevronRight size={11} className="w-3 shrink-0 text-[var(--color-muted)]" />}
            <span className="flex-1 truncate text-[11px] font-mono text-[var(--color-muted)]">
              <span className="sr-only">{tr("Dossier")}{" "}</span>
              {node.name}
              <span className="ml-1.5 opacity-60" aria-hidden>{node.files.length}</span>
              <span className="sr-only">, {trn(node.files.length, "{n} fichier", "{n} fichiers")}</span>
            </span>
          </button>
          <div className="flex gap-0.5 opacity-0 group-hover:opacity-100 group-focus-within:opacity-100">{folderActions?.(node.files)}</div>
        </div>
        {open && (
          <FileTree
            nodes={node.children}
            depth={depth + 1}
            isOpen={isOpen}
            onToggle={onToggle}
            onFolderMenu={onFolderMenu}
            row={row}
            folderActions={folderActions}
          />
        )}
      </div>
    );
  });
}

/** Ligne d'un fichier ; avec `depth` (arborescence), seul le nom est affiché, en retrait. */
function FileRow({ file, depth, shown, picked, onClick, onContextMenu, actions }: {
  file: FileStatus;
  depth?: number;
  /** Fichier affiché au centre. */
  shown: boolean;
  /** Fichier dans la sélection multiple. */
  picked: boolean;
  onClick: (e: React.MouseEvent) => void;
  onContextMenu: (e: React.MouseEvent) => void;
  actions?: React.ReactNode;
}) {
  const { letter, label, color } = STATUS_BADGE[file.status];
  const name = file.path.split("/").pop();
  const dir = depth === undefined ? file.path.slice(0, file.path.length - (name?.length ?? 0)) : "";
  return (
    <div
      className={`flex items-center gap-2 px-3 py-[3px] cursor-pointer select-none group ${rowTone(shown, picked)}`}
      style={depth === undefined ? undefined : { paddingLeft: treePadding(depth) + 16 }}
      onClick={onClick}
      onContextMenu={onContextMenu}
      title={file.path}
    >
      {/* Le clic remonte à la ligne ; ce bouton ouvre le fichier au clavier (Ctrl / Maj : sélection multiple). */}
      <div
        role="button"
        tabIndex={0}
        aria-current={shown ? "true" : undefined}
        onKeyDown={clickOnKey(onClick)}
        className="flex-1 min-w-0 flex items-center gap-2 outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--color-accent)]/60 rounded"
      >
        <span className={`text-[10px] font-bold font-mono w-3 shrink-0 ${color}`} aria-hidden>{letter}</span>
        <span className="flex-1 truncate text-[11px] font-mono">
          <span className="text-[var(--color-text)]">{name}</span>
          {dir && <span className="text-[var(--color-muted)] ml-1.5">{dir}</span>}
          <span className="sr-only">, {label}{picked ? tr(", sélectionné") : ""}</span>
        </span>
      </div>
      <div className="flex gap-0.5 opacity-0 group-hover:opacity-100 group-focus-within:opacity-100">{actions}</div>
    </div>
  );
}

/** Libellé à donner aux technologies d'assistance quand le bouton n'affiche qu'une icône. */
const symbolLabel = (title: string, children: React.ReactNode) =>
  typeof children === "string" && /\p{L}/u.test(children) ? undefined : title;

function RowBtn({ title, onClick, children }: { title: string; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      title={title}
      aria-label={symbolLabel(title, children)}
      className="text-[var(--color-muted)] hover:text-[var(--color-text)] hover:bg-overlay/10 rounded w-5 h-5 flex items-center justify-center text-sm font-bold"
      onClick={(e) => {
        e.stopPropagation();
        onClick();
      }}
    >
      {children}
    </button>
  );
}

function HeaderBtn({ title, onClick, children }: { title: string; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      title={title}
      aria-label={symbolLabel(title, children)}
      className="text-[10px] px-1.5 py-0.5 rounded text-[var(--color-muted)] hover:text-[var(--color-text)] hover:bg-overlay/10"
      onClick={onClick}
    >
      {children}
    </button>
  );
}

function SmallBtn({ onClick, disabled, danger, children }: {
  onClick: () => void;
  disabled?: boolean;
  danger?: boolean;
  children: React.ReactNode;
}) {
  return (
    <button
      onClick={onClick}
      disabled={disabled}
      className={`text-[11px] px-2 py-0.5 rounded disabled:opacity-40 ${
        danger ? "bg-red-800 hover:opacity-90 text-white" : "bg-green-800 hover:opacity-90 text-white"
      }`}
    >
      {children}
    </button>
  );
}
