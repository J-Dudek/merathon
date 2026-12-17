mod error;
mod auth;
mod repository;
mod history;
mod branch_origin;
mod status;
mod diff;
mod remote;
mod merge;
mod ops;
mod commit;
mod stash;
mod patch;
mod paths;
mod interactive;
mod pr_rebase;
mod submodule;
mod worktree;
mod files;
mod blame;
mod profiles;
pub mod lfs;
#[cfg(test)]
mod sha256_tests;

pub use error::GitError;

/// Lit une empreinte hexadécimale dans le format d'objets du dépôt (SHA-1 ou SHA-256) :
/// `Oid::from_str` seul refuse les empreintes SHA-256 (64 caractères).
pub(crate) fn parse_oid(repo: &git2::Repository, hex: &str) -> Result<git2::Oid, git2::Error> {
    git2::Oid::from_str_ext(hex, repo.object_format())
}
pub use auth::{configure_network_timeouts, Credentials};
pub use repository::{open_repo, trust_repo, repo_info, fix_unreliable_filemode, get_identity, set_identity, RepoInfo, Identity};
pub use history::{get_commits, get_branches, get_tags, get_commit_details, compare_refs, diff_commits, commit_trailers, CommitInfo, BranchInfo, TagInfo, CommitDetails, CommitFile, RefComparison, CommitTrailers};
pub use branch_origin::{branch_origin, BranchOrigin};
pub use status::{get_status, stage_paths, stage_all, unstage_paths, unstage_all, discard_paths, ignore_patterns, FileStatus};
pub use diff::{get_file_lines, get_diff, get_commit_file_diff, get_compare_file_diff, FileDiff};
pub use remote::{
    init_repo, clone_repo, fetch, fetch_all, pull, pull_fast_forward, FastForwardPull, push_branch, delete_remote_branch, push_tag,
    delete_remote_tag, list_remotes, add_remote, remove_remote, RemoteInfo,
};
pub use merge::{merge_branch, fast_forward, fast_forward_branch, abort_merge, get_conflict_content, resolve_conflict, MergeResult};
pub use ops::{
    checkout_branch, checkout_remote_branch, checkout_commit, create_branch, delete_branch,
    rename_branch, set_upstream, rebase_onto, continue_rebase, abort_rebase, reset_to,
    cherry_pick, revert_commit, create_tag, delete_tag, RebaseResult,
};
pub use commit::{create_commit, reword_head};
pub use interactive::{
    rebase_todo, interactive_rebase_onto, rebase_merge_base, continue_interactive, abort_interactive, InteractiveOutcome,
    RebaseMode, RebaseStep, TodoCommit,
};
pub use pr_rebase::{
    branch_divergence, rebase_pull_request, discard_pull_request_rebase, force_push_pull_request, BranchDivergence,
    PrRebase, PrPush,
};
pub use submodule::{list_submodules, update_submodules, SubmoduleInfo};
pub use worktree::{list_worktrees, add_worktree, remove_worktree, WorktreeInfo};
pub use files::{list_files, read_file, write_file, delete_file};
pub use blame::{blame_file, FileBlame};
#[cfg(not(target_os = "android"))]
pub(crate) use profiles::is_plain_file_name;
pub use profiles::{home_dir, list_profiles, save_profile, delete_profile, identity_status, clear_local_identity, GitProfile, ProfileInput, ProfilesInfo, IdentityStatus};
pub use patch::{apply_lines, LineAction};
pub use stash::{list_stashes, stash_save, stash_apply, stash_drop, StashInfo};
