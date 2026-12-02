export type RefKind = "head" | "local" | "remote" | "tag";

export interface RefLabel {
  name: string;
  kind: RefKind;
}

export interface CommitInfo {
  hash: string;
  short_hash: string;
  message: string;
  author: string;
  email: string;
  timestamp: number;
  parents: string[];
  refs: RefLabel[];
}

export interface BranchInfo {
  name: string;
  is_remote: boolean;
  target_hash: string;
  is_head: boolean;
  upstream: string | null;
  ahead: number;
  behind: number;
}

export interface OriginCommit {
  hash: string;
  short_hash: string;
  summary: string;
  author: string;
  email: string;
  timestamp: number;
}

/** Origine d'une branche, lue dans le reflog local ou estimée d'après l'historique. */
export interface BranchOrigin {
  parent: string | null;
  parent_estimated: boolean;
  /** Commit de l'origine d'où part la branche. */
  base: OriginCommit | null;
  created_by: string | null;
  created_at: number | null;
  /** Auteur et date du premier commit propre à la branche, faute de création connue. */
  created_estimated: boolean;
  last_commit: OriginCommit;
}

export interface TagInfo {
  name: string;
  target_hash: string;
  message: string | null;
}

export interface StashInfo {
  index: number;
  message: string;
  hash: string;
}

export interface RemoteInfo {
  name: string;
  url: string;
}

export type RepoState = "clean" | "merge" | "rebase" | "cherrypick" | "revert" | "bisect" | "apply";

export interface RepoInfo {
  path: string;
  head_branch: string | null;
  head_detached: boolean;
  head_hash: string | null;
  state: RepoState;
  pending_message: string | null;
  /** Rebase interactif arrêté (conflit à résoudre ou commit à modifier). */
  interactive_rebase: InteractiveStop | null;
}

export interface InteractiveStop {
  reason: "conflict" | "edit";
  hash: string;
  short_hash: string;
  summary: string;
  /** Étape (à partir de 1) parmi les commits conservés. */
  step: number;
  total: number;
  conflicted_files: string[];
  /** Base sur laquelle les commits sont rejoués (hash abrégé). */
  onto: string;
  /** Toutes les étapes du plan, de la plus ancienne à la plus récente. */
  timeline: TimelineStep[];
}

export interface TimelineStep {
  hash: string;
  short_hash: string;
  summary: string;
  action: "pick" | "reword" | "edit" | "squash" | "fixup" | "drop";
  status: "done" | "current" | "todo";
  /** Commit produit (étape faite, ou arrêtée sur « Modifier ») ; null si supprimée, sautée ou à venir. */
  new_hash: string | null;
  /** Sautée : ses changements étaient déjà présents. */
  skipped: boolean;
}

export interface InteractiveOutcome {
  done: boolean;
  stopped: InteractiveStop | null;
}

export interface Identity {
  name: string | null;
  email: string | null;
}

export interface FileStatus {
  path: string;
  status: "modified" | "added" | "deleted" | "renamed" | "untracked" | "conflicted";
  staged: boolean;
}

export interface CommitFile {
  path: string;
  old_path: string | null;
  status: "added" | "modified" | "deleted" | "renamed" | "copied" | "typechange";
  additions: number;
  deletions: number;
}

export interface CommitDetails {
  hash: string;
  short_hash: string;
  summary: string;
  message: string;
  author: string;
  email: string;
  author_time: number;
  committer: string;
  committer_email: string;
  commit_time: number;
  parents: string[];
  files: CommitFile[];
}

/** Comparaison de deux refs : fichiers modifiés depuis leur ancêtre commun. */
export interface RefComparison {
  merge_base: string;
  head: string;
  commits: number;
  files: CommitFile[];
}

/** Trailers (`Clé: valeur` en fin de message) d'un commit. */
export interface CommitTrailers {
  hash: string;
  short_hash: string;
  trailers: [string, string][];
}

/** Position d'une branche par rapport à sa cible. */
export interface BranchDivergence {
  /** Commit de tête de la branche, tel que connu localement. */
  head: string;
  ahead: number;
  /** Commits de la cible absents de la branche : elle est en retard s'il y en a. */
  behind: number;
}

/** Rebase en mémoire d'une branche de PR sur sa cible. */
export interface PrRebase {
  success: boolean;
  /** Rebase automatique impossible : rien n'a été modifié. */
  conflicted_files: string[];
  new_head: string | null;
  commits: number;
  /** Commits déjà présents dans la cible, ou commits de merge (retirés comme par `git rebase`). */
  skipped: number;
}

/** Effet du force push sur la branche locale du même nom. */
export type LocalBranchUpdate = "absent" | "updated" | "diverged" | "dirty";

export interface PrPush {
  new_head: string;
  local_branch: LocalBranchUpdate;
}

/** Résultat d'un merge, rebase, cherry-pick, revert ou pull. */
export interface MergeResult {
  conflicted_files: string[];
  success: boolean;
}

export interface DiffLine {
  kind: "context" | "added" | "removed";
  content: string;
  old_lineno: number | null;
  new_lineno: number | null;
}

export interface DiffHunk {
  header: string;
  old_start: number;
  new_start: number;
  lines: DiffLine[];
}

export interface FileDiff {
  path: string;
  hunks: DiffHunk[];
  is_binary: boolean;
}

/** Lignes consécutives issues d'un même commit (`hash` vide : pas encore commitées). */
export interface BlameHunk {
  start_line: number;
  line_count: number;
  hash: string;
  short_hash: string;
  author: string;
  email: string;
  timestamp: number;
  summary: string;
  orig_path: string;
}

export interface FileBlame {
  path: string;
  hunks: BlameHunk[];
  lines: string[];
}

/** Commit proposé dans le plan d'un rebase interactif. */
export interface TodoCommit {
  hash: string;
  short_hash: string;
  summary: string;
  message: string;
  author: string;
  timestamp: number;
  parents: string[];
  is_merge: boolean;
}

export interface SubmoduleInfo {
  name: string;
  path: string;
  url: string | null;
  branch: string | null;
  recorded_hash: string | null;
  checked_out_hash: string | null;
  state: "uninitialized" | "commit_changed" | "dirty" | "ok";
}

export interface WorktreeInfo {
  /** Nom interne de git, null pour le worktree principal. */
  name: string | null;
  path: string;
  /** null : HEAD détaché, ou dossier introuvable. */
  branch: string | null;
  head_hash: string | null;
  is_main: boolean;
  is_current: boolean;
  locked: boolean;
  /** Faux : le dossier a été déplacé ou supprimé hors de Merathon. */
  valid: boolean;
}

export interface SshKeyInfo {
  name: string;
  path: string;
  public_key: string;
  fingerprint: string;
  /** null : format de fichier non reconnu. */
  encrypted: boolean | null;
}

export interface SshSetupInfo {
  keys: SshKeyInfo[];
  /** Chemin de la clé à créer ; null si `id_ed25519` existe déjà : rien n'est jamais écrasé. */
  new_key_path: string | null;
  machine: string;
  /** Android : pourquoi aucune clé n'est proposée (pas de verrouillage d'écran, clé invalidée…). */
  problem?: string;
}

/** Clé SSH de l'appareil (Android Keystore). */
export interface DeviceKeyStatus {
  state: "absent" | "ready" | "invalidated" | "insecure";
  key: SshKeyInfo | null;
  message: string | null;
}

export type SshHostStatus = { state: "known" } | { state: "unknown"; fingerprint: string; published: boolean };

export interface SshCheck {
  authenticated: boolean;
  username: string | null;
  message: string;
}

export interface GitProfile {
  /** Vide pour une règle écrite à la main, non modifiable ici. */
  id: string;
  label: string;
  dir: string;
  user_name: string | null;
  user_email: string | null;
  account_id: string | null;
  /** Chemin de la clé SSH du dossier ; null : clés par défaut. */
  ssh_key: string | null;
  managed: boolean;
}

export interface GitProfileInput {
  id: string | null;
  label: string;
  dir: string;
  user_name: string;
  user_email: string;
  account_id: string | null;
  ssh_key: string | null;
}

export interface GitProfilesInfo {
  profiles: GitProfile[];
  /** Règles que Merathon ne sait pas associer à un dossier, conservées telles quelles. */
  other_rules: string[];
}

export interface IdentityStatus {
  name: string | null;
  email: string | null;
  /** D'où vient l'e-mail : le dépôt, un fichier inclus par une règle, `~/.gitconfig`, ou nulle part. */
  origin: "repo" | "profile" | "global" | "none";
  profile: GitProfile | null;
  /** Le dépôt est dans un profil, mais ses commits ne seraient pas signés avec l'e-mail du profil. */
  mismatch: boolean;
  /** Des profils existent, mais aucun ne couvre ce dépôt. */
  outside: boolean;
}

export interface LfsStatus {
  uses_lfs: boolean;
  /** Version de git-lfs, null s'il n'est pas installé. */
  version: string | null;
  patterns: string[];
  files: { path: string; downloaded: boolean }[];
}
