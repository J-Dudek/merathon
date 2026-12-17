import { createChannel, invokeRaw, type InvokeArgs } from "./transport";
import { RECONNECTED_EVENT } from "./serverTransport";
import type {
  BranchDivergence, BranchInfo, BranchOrigin, CommitDetails, CommitFile, CommitTrailers, PrPush, PrRebase, CommitInfo, FileBlame, FileDiff, FileStatus, GitProfile, GitProfileInput, GitProfilesInfo, Identity, IdentityStatus, MergeResult,
  InteractiveOutcome, LfsStatus, RefComparison, RemoteInfo, RepoInfo, DeviceKeyStatus, SshCheck, SshHostStatus, SshKeyInfo, SshSetupInfo, StashInfo, SubmoduleInfo, TagInfo, TodoCommit, WorktreeInfo,
} from "../types/git";
import type { DeviceCode, ForgeAccount, MyPullRequests, PrSummary, Provider, SavedAccount } from "../types/forge";
import { describeCommand } from "../lib/journal";
import { useJournalStore } from "../store/useJournalStore";
import { milestoneForCommand } from "../lib/milestones";
import { isAdventPush } from "../lib/advent";
import { useCelebrationStore } from "../store/useCelebrationStore";
import { useAdventStore } from "../store/useAdventStore";
import { isNewYearCommand } from "../lib/newYear";
import { useNewYearStore } from "../store/useNewYearStore";
import { debugLog } from "../store/useDebugLogStore";
import { useDisplayStore } from "../store/useDisplayStore";
import { tr } from "../i18n";
import { isServer } from "../lib/platform";
import { forgetRemoteBranches } from "../lib/remoteSnapshots";

function errorText(e: unknown): string {
  if (typeof e === "string") return e;
  return e instanceof Error ? e.message : String(e);
}

/** Appelées à chaque frappe ou redimensionnement : elles noieraient les logs. */
const NOT_LOGGED = new Set(["terminal_write", "terminal_resize"]);

/**
 * Appel au backend, inscrit aux logs en mode débug : son début (une commande bloquée reste visible), sa durée et son issue.
 * Seuls le nom de la commande et le dépôt sont inscrits : les autres arguments peuvent contenir des données personnelles ou des secrets.
 */
async function loggedInvoke<T>(cmd: string, args?: InvokeArgs): Promise<T> {
  if (!useDisplayStore.getState().debugMode || NOT_LOGGED.has(cmd)) return invokeRaw<T>(cmd, args);
  const path = (args as { path?: unknown } | undefined)?.path;
  const label = typeof path === "string" ? `${cmd} ${path}` : cmd;
  debugLog("debug", `${label}: start`);
  const started = Date.now();
  try {
    const result = await invokeRaw<T>(cmd, args);
    debugLog("debug", `${label}: done in ${Date.now() - started} ms`);
    return result;
  } catch (e) {
    debugLog("error", `${label}: failed after ${Date.now() - started} ms: ${errorText(e)}`);
    throw e;
  }
}

/** Appel au backend ; les opérations qui modifient un dépôt sont inscrites au journal. */
async function invoke<T>(cmd: string, args?: InvokeArgs): Promise<T> {
  const command = describeCommand(cmd, args);
  if (!command) return loggedInvoke<T>(cmd, args);
  const journal = useJournalStore.getState();
  const path = (args as { path?: unknown } | undefined)?.path;
  const id = journal.start(typeof path === "string" ? path : null, command);
  try {
    const result = await loggedInvoke<T>(cmd, args);
    const conflicts = (result as { conflicted_files?: string[] } | null)?.conflicted_files;
    if (conflicts?.length) journal.finish(id, "warning", tr("Conflits : {list}", { list: conflicts.join(", ") }));
    else {
      journal.finish(id, "success");
      const milestone = milestoneForCommand(cmd, args);
      if (milestone) useCelebrationStore.getState().track(milestone);
      // Un push n'est pas un palier compté, mais il ouvre la case du jour du calendrier de l'Avent.
      else if (isAdventPush(cmd)) useAdventStore.getState().record();
      if (isNewYearCommand(cmd)) useNewYearStore.getState().record();
    }
    return result;
  } catch (e) {
    journal.finish(id, "error", errorText(e));
    throw e;
  }
}

// ---------------------------------------------------------------- Dépôt

export const openRepository = (path: string) => invoke<RepoInfo>("open_repository", { path });
/** Ajoute le dépôt à `safe.directory` (dépôt appartenant à un autre utilisateur, ex. WSL vu depuis Windows). */
export const trustRepository = (path: string) => invoke<void>("trust_repository", { path });
/** Préfixe de l'erreur renvoyée par `open_repository` pour un dépôt absent de `safe.directory`. */
export const UNTRUSTED_REPO_ERROR = "Untrusted repository";
export const getRepoInfo = (path: string) => invoke<RepoInfo>("get_repo_info", { path });
export interface DeviceFolder {
  name: string;
  path: string;
  is_repo: boolean;
}
export const deviceReposRoot = () => invoke<string>("device_repos_root");
export const listDeviceFolders = (dir: string) => invoke<DeviceFolder[]>("list_device_folders", { dir });
export const createDeviceFolder = (dir: string, name: string) => invoke<string>("create_device_folder", { dir, name });
/** `sha256` : empreintes SHA-256 (`git init --object-format=sha256`) au lieu de SHA-1. */
export const initRepository = (path: string, sha256 = false) => invoke<void>("init_repository", { path, sha256 });
/** `repo` : dépôt à ouvrir directement dans la nouvelle fenêtre. Bureau seulement (voir hasNativeShell). */
export const openNewWindow = (repo: string | null = null) => invoke<void>("open_new_window", { repo });

/** Notification du système (voir notifications.rs pour Linux) ; son identifiant quand elle peut être retirée ensuite. */
export const notifyDesktop = async (title: string, body: string): Promise<number | null> => {
  // NAS : pas de notification système (voir notificationsAllowed) ; le serveur n'a pas cette commande.
  if (isServer()) return null;
  return invoke<number | null>("notify_desktop", { title, body });
};
/** Retire une notification de la liste du système. */
export const closeDesktopNotification = (id: number) => (isServer() ? Promise.resolve() : invoke<void>("close_desktop_notification", { id }));
export const isWsl = () => (isServer() ? Promise.resolve(false) : invoke<boolean>("is_wsl"));

/** Android : réglages de la vérification des PR en arrière-plan (pr_watch.rs) ; null : désactivée. */
export interface PrWatchSettings {
  minutes: number;
  opened: boolean;
  commits: boolean;
  comments: boolean;
  ci: boolean;
  review: boolean;
  english: boolean;
}
/** Dernière liste « mes PR » d'un compte connue de la tâche (`at` : ms). Les PR n'y ont que les champs comparés. */
export interface PrWatchSnapshot {
  at: number;
  data: MyPullRequests;
}
export interface PrWatchState {
  snapshots: Record<string, PrWatchSnapshot>;
  /** Notifications affichées par la tâche, avec les PR qu'elles mentionnent (clé de consultation). */
  shown: { id: number; prs: { key: string; pr: PrSummary }[] }[];
}
export const prWatchConfigure = (settings: PrWatchSettings | null) => invoke<void>("pr_watch_configure", { settings });
export const prWatchSnapshot = (accountId: string, snapshot: PrWatchSnapshot) => invoke<void>("pr_watch_snapshot", { accountId, snapshot });
export const prWatchState = () => invoke<PrWatchState>("pr_watch_state");

/** Android : dernière release publique (latest_release.rs) ; `apkUrl` absent si elle n'a pas d'APK. */
export interface LatestRelease {
  version: string;
  notes: string;
  pageUrl: string;
  apkUrl: string | null;
}
export const latestRelease = () => invoke<LatestRelease>("latest_release");

/** `path` null : identité globale. */
export const getIdentity = (path: string | null) => invoke<Identity>("get_identity", { path });
export const setIdentity = (path: string | null, name: string, email: string) =>
  invoke<void>("set_identity", { path, name, email });

// ---------------------------------------------------------------- Historique

export const getCommits = (path: string, limit = 1000) => invoke<CommitInfo[]>("get_commits", { path, limit });
export const getBranches = (path: string) => invoke<BranchInfo[]>("get_branches", { path });
/** D'où la branche est tirée, par qui et depuis quand, et son dernier commit. */
export const branchOrigin = (path: string, name: string, isRemote: boolean) =>
  invoke<BranchOrigin>("branch_origin", { path, name, isRemote });
export const getTags = (path: string) => invoke<TagInfo[]>("get_tags", { path });
export const getCommitDetails = (path: string, hash: string) =>
  invoke<CommitDetails>("get_commit_details", { path, hash });
export const getCommitFileDiff = (path: string, hash: string, filePath: string) =>
  invoke<FileDiff>("get_commit_file_diff", { path, hash, filePath });
/** Changements de `head` depuis son ancêtre commun avec `base`, comme le diff d'une pull request. */
export const compareRefs = (path: string, base: string, head: string) =>
  invoke<RefComparison>("compare_refs", { path, base, head });
/** Fichiers qui diffèrent entre deux commits quelconques (`git diff base head`). */
export const diffCommits = (path: string, base: string, head: string) => invoke<CommitFile[]>("diff_commits", { path, base, head });
/** Trailers des commits de `to` absents de `from` (`git log from..to`), pour les commits qui en ont. */
export const commitTrailers = (path: string, from: string | null, to: string) =>
  invoke<CommitTrailers[]>("commit_trailers", { path, from, to });
export const getCompareFileDiff = (path: string, base: string, head: string, filePath: string) =>
  invoke<FileDiff>("get_compare_file_diff", { path, base, head, filePath });

// ---------------------------------------------------------------- Mise à jour d'une branche de PR

export const branchDivergence = (path: string, base: string, head: string) =>
  invoke<BranchDivergence>("branch_divergence", { path, base, head });
/** Rebase en mémoire de `head` sur `onto` : la copie de travail ne bouge pas, le résultat attend le force push. */
export const rebasePullRequest = (path: string, onto: string, head: string, branch: string) =>
  invoke<PrRebase>("rebase_pull_request", { path, onto, head, branch });
export const discardPullRequestRebase = (path: string, branch: string) =>
  invoke<void>("discard_pull_request_rebase", { path, branch });
/** Force push du rebase préparé, refusé si la branche distante n'est plus à `expected` (--force-with-lease). */
export const forcePushPullRequest = (path: string, remote: string, branch: string, expected: string) =>
  ownNetwork(path, invoke<PrPush>("force_push_pull_request", { path, remote, branch, expected }));

// ---------------------------------------------------------------- Copie de travail

export const getStatus = (path: string) => invoke<FileStatus[]>("get_status", { path });
export const getDiff = (path: string, filePath: string, staged: boolean) =>
  invoke<FileDiff>("get_diff", { path, filePath, staged });
export const stageFiles = (path: string, paths: string[]) => invoke<void>("stage_files", { path, paths });
export const stageAll = (path: string) => invoke<void>("stage_all", { path });
export const unstageFiles = (path: string, paths: string[]) => invoke<void>("unstage_files", { path, paths });
export const unstageAll = (path: string) => invoke<void>("unstage_all", { path });
export const discardFiles = (path: string, paths: string[]) => invoke<void>("discard_files", { path, paths });
export const ignorePatterns = (path: string, patterns: string[]) => invoke<void>("ignore_patterns", { path, patterns });
export type LineAction = "stage" | "unstage" | "discard";
/** `lines` null : tout le bloc. Index des lignes tels qu'affichés dans le bloc. */
export const applyLines = (path: string, filePath: string, hunk: number, lines: number[] | null, action: LineAction) =>
  invoke<void>("apply_lines", { path, filePath, hunk, lines, action });
export const createCommit = (path: string, message: string, amend = false) =>
  invoke<string>("create_commit", { path, message, amend });
/** Nouveau message pour le dernier commit, sans y ajouter les fichiers indexés. */
export const rewordHead = (path: string, message: string) => invoke<string>("reword_head", { path, message });
export const getConflictContent = (path: string, filePath: string) =>
  invoke<string>("get_conflict_content", { path, filePath });
export const resolveConflict = (path: string, filePath: string, content: string) =>
  invoke<void>("resolve_conflict", { path, filePath, content });
/** Fichiers suivis et non suivis (hors .gitignore) de la copie de travail. */
export const listFiles = (path: string) => invoke<string[]>("list_files", { path });
export const getFileLines = (path: string, filePath: string, rev: string | null, staged: boolean) =>
  invoke<string[]>("get_file_lines", { path, filePath, rev, staged });
export const blameFile = (path: string, filePath: string, rev: string | null) =>
  invoke<FileBlame>("blame_file", { path, filePath, rev });
export const readFile = (path: string, filePath: string) => invoke<string>("read_file", { path, filePath });
/** `create` : nouveau fichier, refusé s'il existe déjà. */
export const writeFile = (path: string, filePath: string, content: string, create: boolean) =>
  invoke<void>("write_file", { path, filePath, content, create });
export const deleteFile = (path: string, filePath: string) => invoke<void>("delete_file", { path, filePath });

// ---------------------------------------------------------------- Stash

export const listStashes = (path: string) => invoke<StashInfo[]>("list_stashes", { path });
export const stashSave = (path: string, message: string | null, includeUntracked: boolean) =>
  invoke<void>("stash_save", { path, message, includeUntracked });
export const stashApply = (path: string, index: number, pop: boolean) =>
  invoke<void>("stash_apply", { path, index, pop });
export const stashDrop = (path: string, index: number) => invoke<void>("stash_drop", { path, index });

// ---------------------------------------------------------------- Branches & commits

export const checkoutBranch = (path: string, name: string) => invoke<void>("checkout_branch", { path, name });
export const checkoutRemoteBranch = (path: string, name: string) =>
  invoke<string>("checkout_remote_branch", { path, name });
export const checkoutCommit = (path: string, hash: string) => invoke<void>("checkout_commit", { path, hash });
export const createBranch = (path: string, name: string, fromRef: string, checkout = false) =>
  invoke<void>("create_branch", { path, name, fromRef, checkout });
export const deleteBranch = (path: string, name: string) => invoke<void>("delete_branch", { path, name });
export const renameBranch = (path: string, oldName: string, newName: string) =>
  invoke<void>("rename_branch", { path, oldName, newName });
export const setUpstream = (path: string, name: string, upstream: string | null) =>
  invoke<void>("set_upstream", { path, name, upstream });
export const mergeBranch = (path: string, branch: string) => invoke<MergeResult>("merge_branch", { path, branch });
/** Avance la branche courante jusqu'à `branch` ; refusé si elles ont divergé (jamais de commit de merge). */
export const fastForward = (path: string, branch: string) => invoke<void>("fast_forward", { path, branch });
/** Avance la branche locale `branch` jusqu'à `target` sans la checkout ; refusé si elles ont divergé. */
export const fastForwardBranch = (path: string, branch: string, target: string) =>
  invoke<void>("fast_forward_branch", { path, branch, target });
export const abortMerge = (path: string) => invoke<void>("abort_merge", { path });
export const rebaseOnto = (path: string, onto: string) => invoke<MergeResult>("rebase_onto", { path, onto });
export const continueRebase = (path: string) => invoke<MergeResult>("continue_rebase", { path });
export const abortRebase = (path: string) => invoke<void>("abort_rebase", { path });
export type RebaseAction = "pick" | "reword" | "edit" | "squash" | "fixup" | "drop";
export interface RebaseStep {
  hash: string;
  action: RebaseAction;
  message: string | null;
}
export const rebaseTodo = (path: string, base: string) => invoke<TodoCommit[]>("rebase_todo", { path, base });
/** "linear" : merges aplatis, ordre libre ; "preserve" : merges conservés, ordre fixe. */
export type RebaseMode = "linear" | "preserve";
/** `onto` : commit sur lequel rejouer les commits de `base` à HEAD (par défaut `base` elle-même). */
export const interactiveRebase = (path: string, base: string, steps: RebaseStep[], mode: RebaseMode = "linear", onto: string | null = null) =>
  invoke<InteractiveOutcome>("interactive_rebase", { path, base, onto, steps, mode });
/** Point de divergence entre HEAD et `target` : la base d'un rebase interactif de HEAD sur `target`. */
export const rebaseMergeBase = (path: string, target: string) => invoke<string>("rebase_merge_base", { path, target });
export const continueInteractiveRebase = (path: string) =>
  invoke<InteractiveOutcome>("continue_interactive_rebase", { path });
export const abortInteractiveRebase = (path: string) => invoke<void>("abort_interactive_rebase", { path });
export const resetTo = (path: string, hash: string, mode: "soft" | "mixed" | "hard") =>
  invoke<void>("reset_to", { path, hash, mode });
export const cherryPick = (path: string, hash: string) => invoke<MergeResult>("cherry_pick", { path, hash });
export const revertCommit = (path: string, hash: string) => invoke<MergeResult>("revert_commit", { path, hash });
export const createTag = (path: string, name: string, target: string, message: string | null) =>
  invoke<void>("create_tag", { path, name, target, message });
export const deleteTag = (path: string, name: string) => invoke<void>("delete_tag", { path, name });

// ---------------------------------------------------------------- Remotes (réseau)

export const listRemotes = (path: string) => invoke<RemoteInfo[]>("list_remotes", { path });
export const addRemote = (path: string, name: string, url: string) => invoke<void>("add_remote", { path, name, url });
export const removeRemote = (path: string, name: string) => invoke<void>("remove_remote", { path, name });
/** Renvoie un avertissement si les sous-modules n'ont pas pu être récupérés. */
export const cloneRepository = (url: string, path: string) => invoke<string | null>("clone_repository", { url, path });
// Hors journal (`invokeRaw`) : ces commandes ne touchent pas au dépôt, et la passphrase ne doit être conservée nulle part.
export const sshSetupInfo = () => invokeRaw<SshSetupInfo>("ssh_setup_info");
/** `name` absent : `id_ed25519`. */
export const sshCreateKey = (comment: string, passphrase: string | null, name?: string) =>
  invokeRaw<SshKeyInfo>("ssh_create_key", { name: name ?? null, comment, passphrase });
export const sshAllKeys = () => invokeRaw<SshKeyInfo[]>("ssh_all_keys");
export const listGitProfiles = () => invokeRaw<GitProfilesInfo>("list_git_profiles");
export const saveGitProfile = (profile: GitProfileInput) => invokeRaw<GitProfile>("save_git_profile", { profile });
export const deleteGitProfile = (id: string) => invokeRaw<void>("delete_git_profile", { id });
export const gitIdentityStatus = (path: string) => invokeRaw<IdentityStatus>("git_identity_status", { path });
/** Retire le nom et l'e-mail propres au dépôt : il reprend ceux de son profil. */
export const clearLocalIdentity = (path: string) => invokeRaw<void>("clear_local_identity", { path });
export const sshExistingKey = (name: string) => invokeRaw<SshKeyInfo>("ssh_existing_key", { name });
export const sshHostStatus = (host: string) => invokeRaw<SshHostStatus>("ssh_host_status", { host });
export const sshTrustHost = (host: string, fingerprint: string) => invokeRaw<void>("ssh_trust_host", { host, fingerprint });
export const sshCheckConnection = (host: string, key: string) => invokeRaw<SshCheck>("ssh_check_connection", { host, key });
export const sshDeviceKeyStatus = () => invokeRaw<DeviceKeyStatus>("ssh_device_key_status");
export const sshDeviceKeyDelete = () => invokeRaw<void>("ssh_device_key_delete");
export const listSubmodules = (path: string) => invoke<SubmoduleInfo[]>("list_submodules", { path });
/** `names` vide : tous les sous-modules. */
export const updateSubmodules = (path: string, names: string[] = []) => invoke<void>("update_submodules", { path, names });
export const listWorktrees = (path: string) => invoke<WorktreeInfo[]>("list_worktrees", { path });
/** `create` : crée d'abord `branch` depuis HEAD. */
export const addWorktree = (path: string, target: string, branch: string, create: boolean) =>
  invoke<void>("add_worktree", { path, target, branch, create });
/** Supprime le worktree lié et son dossier. */
export const removeWorktree = (path: string, name: string) => invoke<void>("remove_worktree", { path, name });
/**
 * Opération réseau lancée par la page (pas la synchronisation automatique) : ses effets sur les branches distantes ne
 * seront pas annoncés par le bandeau de la synchronisation suivante (NAS, voir remoteSnapshots).
 */
function ownNetwork<T>(path: string, call: Promise<T>): Promise<T> {
  return call.finally(() => forgetRemoteBranches(path));
}
/** `remote` null : tous les remotes. */
export const fetchRemote = (path: string, remote: string | null = null) =>
  ownNetwork(path, invoke<void>("fetch_remote", { path, remote }));
/** Fetch de tous les remotes en arrière-plan (synchronisation périodique) : pas inscrit au journal. */
/** Synchronisation automatique : sur Android, la clé SSH de l'appareil n'y demande jamais de confirmation. */
export const fetchAllQuietly = (path: string) => invokeRaw<void>("fetch_remote", { path, remote: null, background: true });
/** Fetch d'un remote en arrière-plan (état d'une PR à l'ouverture) : pas inscrit au journal. */
export const fetchRemoteQuietly = (path: string, remote: string) => ownNetwork(path, invokeRaw<void>("fetch_remote", { path, remote }));
export const pull = (path: string, rebase: boolean) => ownNetwork(path, invoke<MergeResult>("pull", { path, rebase }));
/** Pull automatique : fetch puis fast-forward seulement, sans confirmation de la clé SSH de l'appareil. Erreurs non journalisées. */
export const pullFastForward = (path: string) => ownNetwork(path, invokeRaw<FastForwardPull>("pull_fast_forward", { path }));
export const push = (path: string, opts: { branch?: string; remote?: string; force?: boolean } = {}) =>
  ownNetwork(path, invoke<void>("push", { path, branch: opts.branch ?? null, remote: opts.remote ?? null, force: opts.force ?? false }));
export const deleteRemoteBranch = (path: string, name: string) => ownNetwork(path, invoke<void>("delete_remote_branch", { path, name }));
export const pushTag = (path: string, remote: string, tag: string) => ownNetwork(path, invoke<void>("push_tag", { path, remote, tag }));
export const deleteRemoteTag = (path: string, remote: string, tag: string) =>
  ownNetwork(path, invoke<void>("delete_remote_tag", { path, remote, tag }));

// ---------------------------------------------------------------- LFS

export const lfsStatus = (path: string) => invoke<LfsStatus>("lfs_status", { path });
export const lfsPull = (path: string) => invoke<void>("lfs_pull", { path });
export const lfsTrack = (path: string, pattern: string, untrack = false) =>
  invoke<void>("lfs_track", { path, pattern, untrack });

// ---------------------------------------------------------------- Comptes

export const listAccounts = () => invoke<ForgeAccount[]>("list_accounts");
/** Valide le token auprès de l'instance puis enregistre le compte (token dans le trousseau). */
export const addPatAccount = (provider: Provider, baseUrl: string, token: string, label: string | null) =>
  invoke<SavedAccount>("add_pat_account", { provider, baseUrl, token, label });
export const updateAccountToken = (id: string, token: string) =>
  invoke<SavedAccount>("update_account_token", { id, token });
export const renameAccount = (id: string, label: string) => invoke<SavedAccount>("rename_account", { id, label });
export const removeAccount = (id: string) => invoke<void>("remove_account", { id });
/** GET sur l'API GitHub / GitLab du compte ; le token ne quitte pas le backend. */
export const forgeApi = (accountId: string, path: string) => invoke<unknown>("forge_api", { accountId, path });
/** POST / PUT / PATCH sur l'API GitHub / GitLab du compte (création de PR / MR…). */
export const forgeApiSend = (accountId: string, method: "POST" | "PUT" | "PATCH", path: string, body?: unknown) =>
  invoke<unknown>("forge_api_send", { accountId, method, path, body: body ?? null });

/** Requête GraphQL GitHub (opérations sans équivalent REST). */
export const forgeGraphql = (accountId: string, query: string, variables: Record<string, unknown>) =>
  invoke<unknown>("forge_graphql", { accountId, query, variables });

// ---------------------------------------------------------------- OAuth (device flow)

/** Identifiants client OAuth fournis à la compilation, s'il y en a. */
export const oauthDefaults = () => invoke<{ github: string | null; gitlab: string | null }>("oauth_defaults");
export const oauthStart = (provider: Provider, baseUrl: string, clientId: string) =>
  invoke<DeviceCode>("oauth_start", { provider, baseUrl, clientId });
/** Attend que l'utilisateur valide le code dans le navigateur, puis enregistre le compte. */
export const oauthComplete = (provider: Provider, baseUrl: string, clientId: string, device: DeviceCode, label: string | null) =>
  invoke<SavedAccount>("oauth_complete", { provider, baseUrl, clientId, device, label });
export const oauthCancel = (deviceCode: string) => invoke<void>("oauth_cancel", { deviceCode });

export interface AppInfo {
  os: string;
  arch: string;
  libgit2: string;
  /** Build de développement (`tauri dev`). */
  debug: boolean;
}

/** Environnement d'exécution : système, architecture et version de libgit2 embarquée. */
export const appInfo = () => invoke<AppInfo>("app_info");
/** Hors logs : c'est la commande qui les active. */
export const setDebugLogging = (enabled: boolean) => invokeRaw<void>("set_debug_logging", { enabled });

/** Outils de développement (sans effet dans les builds de release). */
export const openDevtools = () => invoke<void>("open_devtools");

/** Résultat d'un pull automatique : ce qui a été fait, ou pourquoi rien ne l'a été (voir remote.rs). */
export type FastForwardPull =
  | { kind: "upToDate" }
  | { kind: "updated"; commits: number; branch: string }
  | { kind: "diverged"; branch: string }
  | { kind: "localChanges"; branch: string }
  | { kind: "skipped" };

// ---------------------------------------------------------------- Surveillance du dépôt

/** Modification externe du dépôt surveillé : `status` pour les fichiers et l'index, `refs` pour HEAD et les références. */
export type WorkdirChange = { status: boolean; refs: boolean };

/** Surveille le dépôt `path` pour cette fenêtre (remplace la surveillance précédente). */
export const workdirWatch = (path: string, onChange: (change: WorkdirChange) => void) => {
  lastWatch = { path, onChange };
  return invoke<void>("workdir_watch", { path, onChange: createChannel<WorkdirChange>(onChange) });
};
export const workdirUnwatch = () => {
  lastWatch = null;
  return invoke<void>("workdir_unwatch");
};

/** Dépôt surveillé : sur le NAS, la surveillance s'arrête avec le WebSocket, et doit être reprise à sa reconnexion. */
let lastWatch: { path: string; onChange: (change: WorkdirChange) => void } | null = null;
if (typeof window !== "undefined") {
  window.addEventListener(RECONNECTED_EVENT, () => {
    if (lastWatch) workdirWatch(lastWatch.path, lastWatch.onChange).catch(() => {});
  });
}

// ---------------------------------------------------------------- Terminal intégré

export type TerminalEvent = { kind: "output"; data: string } | { kind: "exit"; code: number | null };

/** Lance le shell de l'utilisateur dans `cwd` ; ses sorties arrivent dans `onEvent`. */
export const terminalOpen = (cwd: string, cols: number, rows: number, onEvent: (e: TerminalEvent) => void) =>
  invoke<number>("terminal_open", { cwd, cols, rows, onEvent: createChannel<TerminalEvent>(onEvent) });
export const terminalWrite = (id: number, data: string) => invoke<void>("terminal_write", { id, data });
export const terminalResize = (id: number, cols: number, rows: number) => invoke<void>("terminal_resize", { id, cols, rows });
export const terminalClose = (id: number) => invoke<void>("terminal_close", { id });

/** Langue des messages d'erreur du backend. */
export const setBackendLanguage = (language: string) => invokeRaw<void>("set_language", { language });

/** Ce que l'interface doit savoir du serveur du NAS (version, utilisateur, terminal autorisé, dossiers). */
export type ServerInfo = { version: string; user: string | null; terminal: boolean; roots: string[]; auth: "none" | "token" | "dsm" };
export const serverInfo = () => invoke<ServerInfo>("server_info");
