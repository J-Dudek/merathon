//! Commandes exposées au frontend.
//!
//! Les opérations Git locales sont synchrones mais déclarées `#[command(async)]` : Tauri
//! exécute sinon les commandes synchrones sur le thread principal, et l'UI se fige dès que le
//! disque est lent (dépôt WSL ouvert depuis Windows via `\\wsl.localhost\…`). Les opérations
//! réseau (clone, fetch, pull, push) sont `async` et s'exécutent dans un thread dédié.

use git2::Repository;
use crate::host::{command, Channel, Host, HostExt};
// Seul le terminal du bureau reçoit la fenêtre appelante : sur mobile, l'import ne servirait à rien.
#[cfg(desktop)]
use crate::host::Window;
use crate::accounts::{Account, AccountStore, AuthKind, Provider, SavedAccount};
use crate::oauth;
use crate::ssh_setup;
use crate::git::{self, GitError};

fn with_repo<T>(path: &str, f: impl FnOnce(&Repository) -> Result<T, GitError>) -> Result<T, GitError> {
    let repo = git::open_repo(path)?;
    f(&repo)
}

/// Comme `with_repo`, pour les opérations qui réécrivent la copie de travail : les fichiers
/// LFS écrits par libgit2 sont des pointeurs, `git lfs checkout` remet leur contenu.
fn with_repo_lfs<T>(path: &str, f: impl FnOnce(&Repository) -> Result<T, GitError>) -> Result<T, GitError> {
    let repo = git::open_repo(path)?;
    let result = f(&repo)?;
    let _ = git::lfs::lfs_checkout(&repo);
    Ok(result)
}

fn remote_url(repo: &Repository, name: &str) -> String {
    repo.find_remote(name).ok().and_then(|r| r.url().ok().map(str::to_string)).unwrap_or_default()
}

fn with_repo_mut<T>(path: &str, f: impl FnOnce(&mut Repository) -> Result<T, GitError>) -> Result<T, GitError> {
    let mut repo = git::open_repo(path)?;
    f(&mut repo)
}

fn account_store(app: &Host) -> Result<AccountStore, String> {
    let dir = app.config_dir()?;
    Ok(AccountStore::new(dir))
}

async fn blocking<T: Send + 'static>(
    f: impl FnOnce() -> Result<T, GitError> + Send + 'static,
) -> Result<T, GitError> {
    crate::host::spawn_blocking(f)
        .await
        .map_err(|e| GitError::Other(e.to_string()))?
}

/// Exécute une opération réseau avec les identifiants des comptes enregistrés.
async fn network<T: Send + 'static>(
    app: &Host,
    f: impl FnOnce(&dyn Fn(&str) -> Option<git::Credentials>) -> Result<T, GitError> + Send + 'static,
) -> Result<T, GitError> {
    let store = account_store(app).map_err(GitError::Other)?;
    blocking(move || f(&|url: &str| store.credentials_for(url))).await
}

// ---------------------------------------------------------------- Dépôt

#[command(async)]
pub fn open_repository(path: String) -> Result<git::RepoInfo, GitError> {
    with_repo(&path, |repo| {
        // Dossier partagé de NAS (ACL) : tous les fichiers sortent exécutables et apparaîtraient modifiés. Sur le bureau, un tel dépôt
        // est exceptionnel et son réglage Git n'est pas touché sans que l'utilisateur le demande.
        if cfg!(feature = "server") {
            git::fix_unreliable_filemode(repo)?;
        }
        git::repo_info(repo)
    })
}

/// Ajoute un dépôt appartenant à un autre utilisateur à `safe.directory` pour pouvoir l'ouvrir.
#[command(async)]
pub fn trust_repository(path: String) -> Result<(), GitError> {
    git::trust_repo(&path)
}

#[command(async)]
pub fn get_repo_info(path: String) -> Result<git::RepoInfo, GitError> {
    with_repo(&path, git::repo_info)
}

/// Dossier privé de l'application où vont les dépôts sur mobile (voir device_storage.rs). Sur le NAS, ce sont les
/// dossiers autorisés par l'administrateur : celui qui contient `dir`, ou le premier.
fn device_root(app: &Host, dir: Option<&str>) -> Result<std::path::PathBuf, GitError> {
    #[cfg(feature = "server")]
    if let Some(root) = crate::server::paths::root_for(&app.config().allowed_roots, dir) {
        return crate::device_storage::prepare_root(&root);
    }
    let _ = dir;
    let data = app.data_dir().map_err(GitError::Other)?;
    crate::device_storage::prepare_root(&data.join("repos"))
}

#[command(async)]
pub fn device_repos_root(app: Host) -> Result<String, GitError> {
    Ok(device_root(&app, None)?.to_string_lossy().into_owned())
}

#[command(async)]
pub fn list_device_folders(app: Host, dir: String) -> Result<Vec<crate::device_storage::DeviceFolder>, GitError> {
    crate::device_storage::list_folders(&device_root(&app, Some(&dir))?, &dir)
}

#[command(async)]
pub fn create_device_folder(app: Host, dir: String, name: String) -> Result<String, GitError> {
    crate::device_storage::create_folder(&device_root(&app, Some(&dir))?, &dir, &name)
}

#[command(async)]
pub fn init_repository(path: String, sha256: Option<bool>) -> Result<(), GitError> {
    git::init_repo(&path, sha256.unwrap_or(false))
}

#[command(async)]
pub fn get_identity(path: Option<String>) -> Result<git::Identity, GitError> {
    match path {
        Some(p) => with_repo(&p, git::get_identity),
        None => {
            let config = git2::Config::open_default()?.snapshot()?;
            Ok(git::Identity {
                name: config.get_string("user.name").ok(),
                email: config.get_string("user.email").ok(),
            })
        }
    }
}

/// `path` absent : configuration globale de l'utilisateur.
#[command(async)]
pub fn set_identity(path: Option<String>, name: String, email: String) -> Result<(), GitError> {
    match path {
        Some(p) => with_repo(&p, |r| git::set_identity(Some(r), &name, &email)),
        None => git::set_identity(None, &name, &email),
    }
}

/// Ouvre une nouvelle fenêtre, éventuellement directement sur le dépôt `repo`.
#[cfg(feature = "tauri-app")]
#[command]
pub fn open_new_window(app: Host, repo: Option<String>) -> Result<(), String> {
    crate::window::open_new_window(&app, repo.as_deref())
}

// ---------------------------------------------------------------- Historique

#[command(async)]
pub fn get_commits(path: String, limit: usize) -> Result<Vec<git::CommitInfo>, GitError> {
    with_repo(&path, |r| git::get_commits(r, limit))
}

#[command(async)]
pub fn get_branches(path: String) -> Result<Vec<git::BranchInfo>, GitError> {
    with_repo(&path, git::get_branches)
}

/// D'où la branche est tirée, par qui et depuis quand, et son dernier commit.
#[command(async)]
pub fn branch_origin(path: String, name: String, is_remote: bool) -> Result<git::BranchOrigin, GitError> {
    with_repo(&path, |r| git::branch_origin(r, &name, is_remote))
}

#[command(async)]
pub fn get_tags(path: String) -> Result<Vec<git::TagInfo>, GitError> {
    with_repo(&path, git::get_tags)
}

#[command(async)]
pub fn get_commit_details(path: String, hash: String) -> Result<git::CommitDetails, GitError> {
    with_repo(&path, |r| git::get_commit_details(r, &hash))
}

#[command(async)]
pub fn get_commit_file_diff(path: String, hash: String, file_path: String) -> Result<git::FileDiff, GitError> {
    with_repo(&path, |r| git::get_commit_file_diff(r, &hash, &file_path))
}

/// Fichiers modifiés par `head` depuis son ancêtre commun avec `base` (diff d'une pull request).
#[command(async)]
pub fn compare_refs(path: String, base: String, head: String) -> Result<git::RefComparison, GitError> {
    with_repo(&path, |r| git::compare_refs(r, &base, &head))
}

/// Fichiers modifiés entre deux commits quelconques (comparaison de deux commits du graphe).
#[command(async)]
pub fn diff_commits(path: String, base: String, head: String) -> Result<Vec<git::CommitFile>, GitError> {
    with_repo(&path, |r| git::diff_commits(r, &base, &head))
}

/// Trailers des commits de `to` absents de `from` : fils de revue traités par les commits poussés.
#[command(async)]
pub fn commit_trailers(path: String, from: Option<String>, to: String) -> Result<Vec<git::CommitTrailers>, GitError> {
    with_repo(&path, |r| git::commit_trailers(r, from.as_deref(), &to))
}

#[command(async)]
pub fn get_compare_file_diff(path: String, base: String, head: String, file_path: String) -> Result<git::FileDiff, GitError> {
    with_repo(&path, |r| git::get_compare_file_diff(r, &base, &head, &file_path))
}

// ---------------------------------------------------------------- Mise à jour d'une branche de PR

#[command(async)]
pub fn branch_divergence(path: String, base: String, head: String) -> Result<git::BranchDivergence, GitError> {
    with_repo(&path, |r| git::branch_divergence(r, &base, &head))
}

/// Rebase en mémoire : la copie de travail n'est pas touchée.
#[command(async)]
pub fn rebase_pull_request(path: String, onto: String, head: String, branch: String) -> Result<git::PrRebase, GitError> {
    with_repo(&path, |r| git::rebase_pull_request(r, &onto, &head, &branch))
}

#[command(async)]
pub fn discard_pull_request_rebase(path: String, branch: String) -> Result<(), GitError> {
    with_repo(&path, |r| git::discard_pull_request_rebase(r, &branch))
}

#[command]
pub async fn force_push_pull_request(
    app: Host,
    path: String,
    remote: String,
    branch: String,
    expected: String,
) -> Result<git::PrPush, GitError> {
    // La branche locale peut être extraite et mise à jour : les fichiers LFS sont remis en place.
    network(&app, move |creds| with_repo_lfs(&path, |r| git::force_push_pull_request(r, &remote, &branch, &expected, creds))).await
}

// ---------------------------------------------------------------- Copie de travail

#[command(async)]
pub fn get_status(path: String) -> Result<Vec<git::FileStatus>, GitError> {
    with_repo(&path, git::get_status)
}

#[command(async)]
pub fn get_diff(path: String, file_path: String, staged: bool) -> Result<git::FileDiff, GitError> {
    with_repo(&path, |r| git::get_diff(r, &file_path, staged))
}

#[command(async)]
pub fn stage_files(path: String, paths: Vec<String>) -> Result<(), GitError> {
    with_repo(&path, |r| git::stage_paths(r, &paths))
}

#[command(async)]
pub fn stage_all(path: String) -> Result<(), GitError> {
    with_repo(&path, git::stage_all)
}

#[command(async)]
pub fn unstage_files(path: String, paths: Vec<String>) -> Result<(), GitError> {
    with_repo(&path, |r| git::unstage_paths(r, &paths))
}

#[command(async)]
pub fn unstage_all(path: String) -> Result<(), GitError> {
    with_repo(&path, git::unstage_all)
}

#[command(async)]
pub fn discard_files(path: String, paths: Vec<String>) -> Result<(), GitError> {
    with_repo(&path, |r| git::discard_paths(r, &paths))
}

/// Ajoute des motifs au .gitignore racine du dépôt.
#[command(async)]
pub fn ignore_patterns(path: String, patterns: Vec<String>) -> Result<(), GitError> {
    with_repo(&path, |r| git::ignore_patterns(r, &patterns))
}

/// Indexe / désindexe / annule un bloc (`lines` absent) ou des lignes d'un bloc.
#[command(async)]
pub fn apply_lines(
    path: String,
    file_path: String,
    hunk: usize,
    lines: Option<Vec<usize>>,
    action: git::LineAction,
) -> Result<(), GitError> {
    with_repo(&path, |r| git::apply_lines(r, &file_path, hunk, lines, action))
}

#[command(async)]
pub fn create_commit(path: String, message: String, amend: bool) -> Result<String, GitError> {
    with_repo(&path, |r| git::create_commit(r, &message, amend))
}

/// Nouveau message pour le dernier commit, contenu inchangé.
#[command(async)]
pub fn reword_head(path: String, message: String) -> Result<String, GitError> {
    with_repo(&path, |r| git::reword_head(r, &message))
}

#[command(async)]
pub fn get_conflict_content(path: String, file_path: String) -> Result<String, GitError> {
    with_repo(&path, |r| git::get_conflict_content(r, &file_path))
}

#[command(async)]
pub fn resolve_conflict(path: String, file_path: String, content: String) -> Result<(), GitError> {
    with_repo(&path, |r| git::resolve_conflict(r, &file_path, &content))
}

// ---------------------------------------------------------------- Fichiers de la copie de travail

/// Fichiers suivis et non suivis (hors `.gitignore`), pour les parcourir dans l'application.
#[command(async)]
pub fn list_files(path: String) -> Result<Vec<String>, GitError> {
    with_repo(&path, git::list_files)
}

#[command(async)]
pub fn read_file(path: String, file_path: String) -> Result<String, GitError> {
    with_repo(&path, |r| git::read_file(r, &file_path))
}

/// Lignes d'un fichier dans la version affichée par un diff (commit `rev`, sinon index ou copie de travail).
#[command(async)]
pub fn get_file_lines(path: String, file_path: String, rev: Option<String>, staged: bool) -> Result<Vec<String>, GitError> {
    with_repo(&path, |r| git::get_file_lines(r, &file_path, rev.as_deref(), staged))
}

/// Blame d'un fichier : à la révision `rev`, ou dans la copie de travail si elle est absente.
#[command(async)]
pub fn blame_file(path: String, file_path: String, rev: Option<String>) -> Result<git::FileBlame, GitError> {
    with_repo(&path, |r| git::blame_file(r, &file_path, rev.as_deref()))
}

/// `create` : nouveau fichier, refusé s'il existe déjà.
#[command(async)]
pub fn write_file(path: String, file_path: String, content: String, create: bool) -> Result<(), GitError> {
    with_repo(&path, |r| git::write_file(r, &file_path, &content, create))
}

#[command(async)]
pub fn delete_file(path: String, file_path: String) -> Result<(), GitError> {
    with_repo(&path, |r| git::delete_file(r, &file_path))
}

// ---------------------------------------------------------------- Stash

#[command(async)]
pub fn list_stashes(path: String) -> Result<Vec<git::StashInfo>, GitError> {
    with_repo_mut(&path, git::list_stashes)
}

#[command(async)]
pub fn stash_save(path: String, message: Option<String>, include_untracked: bool) -> Result<(), GitError> {
    with_repo_mut(&path, |r| git::stash_save(r, message.as_deref(), include_untracked))
}

#[command(async)]
pub fn stash_apply(path: String, index: usize, pop: bool) -> Result<(), GitError> {
    with_repo_mut(&path, |r| {
        git::stash_apply(r, index, pop)?;
        let _ = git::lfs::lfs_checkout(r);
        Ok(())
    })
}

#[command(async)]
pub fn stash_drop(path: String, index: usize) -> Result<(), GitError> {
    with_repo_mut(&path, |r| git::stash_drop(r, index))
}

// ---------------------------------------------------------------- Branches & commits

#[command(async)]
pub fn checkout_branch(path: String, name: String) -> Result<(), GitError> {
    with_repo_lfs(&path, |r| git::checkout_branch(r, &name))
}

#[command(async)]
pub fn checkout_remote_branch(path: String, name: String) -> Result<String, GitError> {
    with_repo_lfs(&path, |r| git::checkout_remote_branch(r, &name))
}

#[command(async)]
pub fn checkout_commit(path: String, hash: String) -> Result<(), GitError> {
    with_repo_lfs(&path, |r| git::checkout_commit(r, &hash))
}

#[command(async)]
pub fn create_branch(path: String, name: String, from_ref: String, checkout: bool) -> Result<(), GitError> {
    with_repo_lfs(&path, |r| {
        git::create_branch(r, &name, &from_ref)?;
        if checkout {
            git::checkout_branch(r, &name)?;
        }
        Ok(())
    })
}

#[command(async)]
pub fn delete_branch(path: String, name: String) -> Result<(), GitError> {
    with_repo(&path, |r| git::delete_branch(r, &name))
}

#[command(async)]
pub fn rename_branch(path: String, old_name: String, new_name: String) -> Result<(), GitError> {
    with_repo(&path, |r| git::rename_branch(r, &old_name, &new_name))
}

#[command(async)]
pub fn set_upstream(path: String, name: String, upstream: Option<String>) -> Result<(), GitError> {
    with_repo(&path, |r| git::set_upstream(r, &name, upstream.as_deref()))
}

#[command(async)]
pub fn merge_branch(path: String, branch: String) -> Result<git::MergeResult, GitError> {
    with_repo_lfs(&path, |r| git::merge_branch(r, &branch))
}

/// Avance la branche courante jusqu'à `branch` sans jamais créer de commit de merge.
#[command(async)]
pub fn fast_forward(path: String, branch: String) -> Result<(), GitError> {
    with_repo_lfs(&path, |r| git::fast_forward(r, &branch))
}

/// Avance une branche locale jusqu'à `target` sans la checkout.
#[command(async)]
pub fn fast_forward_branch(path: String, branch: String, target: String) -> Result<(), GitError> {
    with_repo_lfs(&path, |r| git::fast_forward_branch(r, &branch, &target))
}

#[command(async)]
pub fn abort_merge(path: String) -> Result<(), GitError> {
    with_repo_lfs(&path, git::abort_merge)
}

#[command(async)]
pub fn rebase_onto(path: String, onto: String) -> Result<git::RebaseResult, GitError> {
    with_repo_lfs(&path, |r| git::rebase_onto(r, &onto))
}

#[command(async)]
pub fn continue_rebase(path: String) -> Result<git::RebaseResult, GitError> {
    with_repo_lfs(&path, git::continue_rebase)
}

#[command(async)]
pub fn abort_rebase(path: String) -> Result<(), GitError> {
    with_repo_lfs(&path, git::abort_rebase)
}

/// Commits réécrits par un rebase interactif sur `base`, du plus ancien au plus récent.
#[command(async)]
pub fn rebase_todo(path: String, base: String) -> Result<Vec<git::TodoCommit>, GitError> {
    with_repo(&path, |r| git::rebase_todo(r, &base))
}

/// Point de divergence entre HEAD et `target` : la base d'un rebase interactif de HEAD sur `target`.
#[command(async)]
pub fn rebase_merge_base(path: String, target: String) -> Result<String, GitError> {
    with_repo(&path, |r| git::rebase_merge_base(r, &target))
}

/// `onto` : commit sur lequel rejouer les commits (par défaut `base`).
#[command(async)]
pub fn interactive_rebase(
    path: String,
    base: String,
    onto: Option<String>,
    steps: Vec<git::RebaseStep>,
    mode: git::RebaseMode,
) -> Result<git::InteractiveOutcome, GitError> {
    with_repo_lfs(&path, |r| git::interactive_rebase_onto(r, &base, onto.as_deref(), &steps, mode))
}

#[command(async)]
pub fn continue_interactive_rebase(path: String) -> Result<git::InteractiveOutcome, GitError> {
    with_repo_lfs(&path, git::continue_interactive)
}

#[command(async)]
pub fn abort_interactive_rebase(path: String) -> Result<(), GitError> {
    with_repo_lfs(&path, git::abort_interactive)
}

#[command(async)]
pub fn reset_to(path: String, hash: String, mode: String) -> Result<(), GitError> {
    with_repo_lfs(&path, |r| git::reset_to(r, &hash, &mode))
}

#[command(async)]
pub fn cherry_pick(path: String, hash: String) -> Result<git::MergeResult, GitError> {
    with_repo_lfs(&path, |r| git::cherry_pick(r, &hash))
}

#[command(async)]
pub fn revert_commit(path: String, hash: String) -> Result<git::MergeResult, GitError> {
    with_repo_lfs(&path, |r| git::revert_commit(r, &hash))
}

#[command(async)]
pub fn create_tag(path: String, name: String, target: String, message: Option<String>) -> Result<(), GitError> {
    with_repo(&path, |r| git::create_tag(r, &name, &target, message.as_deref()))
}

#[command(async)]
pub fn delete_tag(path: String, name: String) -> Result<(), GitError> {
    with_repo(&path, |r| git::delete_tag(r, &name))
}

// ---------------------------------------------------------------- Remotes

#[command(async)]
pub fn list_remotes(path: String) -> Result<Vec<git::RemoteInfo>, GitError> {
    with_repo(&path, git::list_remotes)
}

#[command(async)]
pub fn add_remote(path: String, name: String, url: String) -> Result<(), GitError> {
    with_repo(&path, |r| git::add_remote(r, &name, &url))
}

#[command(async)]
pub fn remove_remote(path: String, name: String) -> Result<(), GitError> {
    with_repo(&path, |r| git::remove_remote(r, &name))
}

/// Clone puis initialise les sous-modules. Renvoie un avertissement si ces derniers échouent
/// (le dépôt principal reste cloné et utilisable).
#[command]
pub async fn clone_repository(app: Host, url: String, path: String) -> Result<Option<String>, GitError> {
    network(&app, move |creds| {
        git::clone_repo(&url, &path, creds)?;
        let mut warnings = Vec::new();
        if let Err(e) = with_repo(&path, |r| git::update_submodules(r, &[], creds)) {
            warnings.push(tr!("les sous-modules n'ont pas pu être récupérés : {e}", "submodules could not be fetched: {e}"));
        }
        if let Err(e) = with_repo(&path, |r| git::lfs::lfs_pull(r, creds(&url).as_ref())) {
            warnings.push(tr!("les fichiers LFS n'ont pas pu être récupérés : {e}", "LFS files could not be fetched: {e}"));
        }
        Ok((!warnings.is_empty()).then(|| tr!("Dépôt cloné, mais {}", "Repository cloned, but {}", warnings.join(" ; "))))
    })
    .await
}

#[command(async)]
pub fn ssh_setup_info() -> Result<ssh_setup::SshSetupInfo, String> {
    Ok(ssh_setup::setup_info(&ssh_setup::ssh_dir()?))
}

#[command(async)]
pub fn ssh_create_key(name: Option<String>, comment: String, passphrase: Option<String>) -> Result<ssh_setup::SshKeyInfo, String> {
    ssh_setup::create_key(&ssh_setup::ssh_dir()?, name.as_deref(), &comment, passphrase.as_deref())
}

#[command(async)]
pub fn ssh_all_keys() -> Result<Vec<ssh_setup::SshKeyInfo>, String> {
    Ok(ssh_setup::all_keys(&ssh_setup::ssh_dir()?))
}

#[command(async)]
pub fn list_git_profiles() -> Result<git::ProfilesInfo, GitError> {
    git::list_profiles(&git::home_dir()?)
}

#[command(async)]
pub fn save_git_profile(profile: git::ProfileInput) -> Result<git::GitProfile, GitError> {
    git::save_profile(&git::home_dir()?, &profile)
}

#[command(async)]
pub fn delete_git_profile(id: String) -> Result<(), GitError> {
    git::delete_profile(&git::home_dir()?, &id)
}

#[command(async)]
pub fn git_identity_status(path: String) -> Result<git::IdentityStatus, GitError> {
    with_repo(&path, |r| git::identity_status(&git::home_dir()?, r))
}

#[command(async)]
pub fn clear_local_identity(path: String) -> Result<(), GitError> {
    with_repo(&path, git::clear_local_identity)
}

#[command(async)]
pub fn ssh_existing_key(name: String) -> Result<ssh_setup::SshKeyInfo, String> {
    ssh_setup::existing_key(&ssh_setup::ssh_dir()?, &name)
}

#[command(async)]
pub fn ssh_host_status(host: String) -> Result<ssh_setup::HostStatus, String> {
    ssh_setup::host_status(&ssh_setup::ssh_dir()?, &host)
}

#[command(async)]
pub fn ssh_trust_host(host: String, fingerprint: String) -> Result<(), String> {
    ssh_setup::trust_host(&ssh_setup::ssh_dir()?, &host, &fingerprint)
}

#[command(async)]
pub fn ssh_check_connection(host: String, key: String) -> Result<ssh_setup::SshCheck, String> {
    ssh_setup::check_connection(&ssh_setup::ssh_dir()?, &host, &key)
}

/// Clé SSH de l'appareil (Android Keystore) : état et description, sans demander de confirmation.
#[cfg(target_os = "android")]
#[command(async)]
pub fn ssh_device_key_status() -> Result<crate::android_keystore::DeviceKeyStatus, String> {
    crate::android_keystore::status()
}

/// Supprime la clé SSH de l'appareil (par exemple invalidée). Elle reste à retirer de la forge.
#[cfg(target_os = "android")]
#[command(async)]
pub fn ssh_device_key_delete() -> Result<(), String> {
    crate::android_keystore::delete()
}

#[cfg(not(target_os = "android"))]
fn device_key_unavailable() -> String {
    tr!("La clé SSH de l'appareil n'existe que sur Android", "The device SSH key only exists on Android")
}

#[cfg(not(target_os = "android"))]
#[command(async)]
pub fn ssh_device_key_status() -> Result<serde_json::Value, String> {
    Err(device_key_unavailable())
}

#[cfg(not(target_os = "android"))]
#[command(async)]
pub fn ssh_device_key_delete() -> Result<(), String> {
    Err(device_key_unavailable())
}

#[command(async)]
pub fn list_submodules(path: String) -> Result<Vec<git::SubmoduleInfo>, GitError> {
    with_repo(&path, git::list_submodules)
}

/// `names` vide : tous les sous-modules.
#[command]
pub async fn update_submodules(app: Host, path: String, names: Vec<String>) -> Result<(), GitError> {
    network(&app, move |creds| with_repo(&path, |r| git::update_submodules(r, &names, creds))).await
}

#[command(async)]
pub fn list_worktrees(path: String) -> Result<Vec<git::WorktreeInfo>, GitError> {
    with_repo(&path, git::list_worktrees)
}

/// `create` : crée d'abord `branch` depuis HEAD. Les fichiers LFS écrits par libgit2 sont des pointeurs : on remet leur contenu.
#[command(async)]
pub fn add_worktree(path: String, target: String, branch: String, create: bool) -> Result<(), GitError> {
    with_repo(&path, |r| git::add_worktree(r, &target, &branch, create))?;
    let _ = with_repo(&target, git::lfs::lfs_checkout);
    Ok(())
}

#[command(async)]
pub fn remove_worktree(path: String, name: String) -> Result<(), GitError> {
    with_repo(&path, |r| git::remove_worktree(r, &name))
}

/// `remote` absent : fetch de tous les remotes.
/// `background` : synchronisation automatique. Sur Android, la clé SSH de l'appareil ne peut alors demander aucune
/// confirmation : verrouillée, elle fait échouer le fetch (ignoré sans bruit par l'interface). Sans effet ailleurs.
#[command]
pub async fn fetch_remote(app: Host, path: String, remote: Option<String>, background: Option<bool>) -> Result<(), GitError> {
    network(&app, move |creds| {
        let fetch = || {
            with_repo(&path, |r| match &remote {
                Some(name) => git::fetch(r, name, creds),
                None => git::fetch_all(r, creds),
            })
        };
        #[cfg(target_os = "android")]
        if background == Some(true) {
            return crate::ssh_signer::without_prompt(fetch);
        }
        let _ = background;
        fetch()
    })
    .await
}

#[command]
pub async fn pull(app: Host, path: String, rebase: bool) -> Result<git::MergeResult, GitError> {
    network(&app, move |creds| {
        with_repo(&path, |r| {
            let result = git::pull(r, rebase, creds)?;
            let head = r.head()?.name().unwrap_or("").to_string();
            let remote = r
                .branch_upstream_remote(&head)
                .ok()
                .and_then(|b| b.as_str().ok().map(str::to_string))
                .unwrap_or_else(|| "origin".into());
            git::lfs::lfs_pull(r, creds(&remote_url(r, &remote)).as_ref())?;
            Ok(result)
        })
    })
    .await
}

/// Pull automatique (lancement de l'application sur Android) : fetch puis fast-forward seulement, voir
/// [`git::pull_fast_forward`]. Comme un fetch d'arrière-plan, aucune confirmation de la clé SSH de l'appareil.
#[command]
pub async fn pull_fast_forward(app: Host, path: String) -> Result<git::FastForwardPull, GitError> {
    network(&app, move |creds| {
        let pull = || {
            with_repo(&path, |r| {
                let result = git::pull_fast_forward(r, creds)?;
                if let git::FastForwardPull::Updated { .. } = result {
                    let head = r.head()?.name().unwrap_or("").to_string();
                    let remote = r
                        .branch_upstream_remote(&head)
                        .ok()
                        .and_then(|b| b.as_str().ok().map(str::to_string))
                        .unwrap_or_else(|| "origin".into());
                    let _ = git::lfs::lfs_pull(r, creds(&remote_url(r, &remote)).as_ref());
                }
                Ok(result)
            })
        };
        #[cfg(target_os = "android")]
        return crate::ssh_signer::without_prompt(pull);
        #[cfg(not(target_os = "android"))]
        pull()
    })
    .await
}

/// Push d'une branche (la branche courante par défaut) vers son remote de suivi,
/// ou vers `remote` / `origin` si elle n'en a pas encore.
#[command]
pub async fn push(
    app: Host,
    path: String,
    branch: Option<String>,
    remote: Option<String>,
    force: bool,
) -> Result<(), GitError> {
    network(&app, move |creds| {
        with_repo(&path, |r| {
            let branch = match branch {
                Some(b) => b,
                None => r
                    .head()
                    .ok()
                    .filter(|_| !r.head_detached().unwrap_or(false))
                    .and_then(|h| h.shorthand().ok().map(str::to_string))
                    .ok_or_else(|| GitError::Other(tr!("Aucune branche courante à pousser", "No current branch to push")))?,
            };
            let remote = match remote {
                Some(name) => name,
                None => default_push_remote(r, &branch)?,
            };
            // Les objets LFS doivent être sur le serveur avant les commits qui les référencent.
            git::lfs::lfs_push(r, &remote, &branch, creds(&remote_url(r, &remote)).as_ref())?;
            git::push_branch(r, &remote, &branch, force, creds)
        })
    })
    .await
}

fn default_push_remote(repo: &Repository, branch: &str) -> Result<String, GitError> {
    if let Ok(remote) = repo.branch_upstream_remote(&format!("refs/heads/{branch}")) {
        if let Ok(name) = remote.as_str() {
            return Ok(name.to_string());
        }
    }
    let remotes = repo.remotes()?;
    let names: Vec<&str> = remotes.iter().filter_map(|r| r.ok().flatten()).collect();
    if names.contains(&"origin") {
        return Ok("origin".into());
    }
    names
        .first()
        .map(|n| n.to_string())
        .ok_or_else(|| GitError::Other(tr!("Aucun remote configuré : ajoute-en un avant de pousser", "No remote configured: add one before pushing")))
}

#[command]
pub async fn delete_remote_branch(app: Host, path: String, name: String) -> Result<(), GitError> {
    network(&app, move |creds| with_repo(&path, |r| git::delete_remote_branch(r, &name, creds))).await
}

#[command]
pub async fn push_tag(app: Host, path: String, remote: String, tag: String) -> Result<(), GitError> {
    network(&app, move |creds| with_repo(&path, |r| git::push_tag(r, &remote, &tag, creds))).await
}

#[command]
pub async fn delete_remote_tag(app: Host, path: String, remote: String, tag: String) -> Result<(), GitError> {
    network(&app, move |creds| with_repo(&path, |r| git::delete_remote_tag(r, &remote, &tag, creds))).await
}

// ---------------------------------------------------------------- LFS

#[command(async)]
pub fn lfs_status(path: String) -> Result<git::lfs::LfsStatus, GitError> {
    with_repo(&path, git::lfs::lfs_status)
}

/// Télécharge les fichiers LFS de la révision courante.
#[command]
pub async fn lfs_pull(app: Host, path: String) -> Result<(), GitError> {
    network(&app, move |creds| {
        with_repo(&path, |r| {
            let remote = if r.find_remote("origin").is_ok() {
                "origin".to_string()
            } else {
                r.remotes()?.iter().filter_map(|r| r.ok().flatten()).next().unwrap_or("origin").to_string()
            };
            git::lfs::lfs_pull(r, creds(&remote_url(r, &remote)).as_ref())
        })
    })
    .await
}

/// Suit (ou ne suit plus, si `untrack`) un motif de fichiers avec LFS.
#[command(async)]
pub fn lfs_track(path: String, pattern: String, untrack: bool) -> Result<(), GitError> {
    with_repo(&path, |r| git::lfs::lfs_track(r, &pattern, untrack))
}

// ---------------------------------------------------------------- Comptes

#[command]
pub fn list_accounts(app: Host) -> Result<Vec<Account>, String> {
    account_store(&app)?.list()
}

/// Vérifie un token personnel auprès de l'instance et renvoie le nom d'utilisateur associé.
fn username_for_token(provider: Provider, base_url: &str, token: &str) -> Result<String, String> {
    crate::accounts::validate_base_url(base_url)?;
    oauth::fetch_username(provider, &oauth::endpoints(provider, base_url), token.trim())
}

async fn blocking_str<T: Send + 'static>(f: impl FnOnce() -> Result<T, String> + Send + 'static) -> Result<T, String> {
    crate::host::spawn_blocking(f).await.map_err(|e| e.to_string())?
}

/// Ajoute un compte avec un token personnel, après l'avoir validé auprès de l'instance.
#[command]
pub async fn add_pat_account(
    app: Host,
    provider: Provider,
    base_url: String,
    token: String,
    label: Option<String>,
) -> Result<SavedAccount, String> {
    let store = account_store(&app)?;
    blocking_str(move || {
        let base_url = base_url.trim().trim_end_matches('/').to_string();
        let username = username_for_token(provider, &base_url, &token)?;
        let host = crate::accounts::url_host(&base_url).unwrap_or_default();
        let account = Account {
            id: String::new(),
            provider,
            label: label.filter(|l| !l.trim().is_empty()).unwrap_or_else(|| format!("{username}@{host}")),
            base_url,
            username,
            auth: AuthKind::Pat,
        };
        store.save(account, Some(token.trim()))
    })
    .await
}

/// Remplace le token personnel d'un compte (validé auprès de l'instance).
#[command]
pub async fn update_account_token(app: Host, id: String, token: String) -> Result<SavedAccount, String> {
    let store = account_store(&app)?;
    blocking_str(move || {
        let mut account = store.get(&id)?;
        account.username = username_for_token(account.provider, &account.base_url, &token)?;
        account.auth = AuthKind::Pat;
        store.save(account, Some(token.trim()))
    })
    .await
}

#[command]
pub fn rename_account(app: Host, id: String, label: String) -> Result<SavedAccount, String> {
    let store = account_store(&app)?;
    let mut account = store.get(&id)?;
    let label = label.trim();
    if label.is_empty() {
        return Err(tr!("Le nom ne peut pas être vide", "The name cannot be empty"));
    }
    account.label = label.to_string();
    store.save(account, None)
}

#[command]
pub fn remove_account(app: Host, id: String) -> Result<(), String> {
    account_store(&app)?.remove(&id)
}

/// Requête GET sur l'API GitHub / GitLab du compte. Le token reste côté Rust.
#[command]
pub async fn forge_api(app: Host, account_id: String, path: String) -> Result<serde_json::Value, String> {
    let store = account_store(&app)?;
    blocking_str(move || {
        let account = store.get(&account_id)?;
        let token = store.token(&account.id)?;
        crate::forge::get_json(&account, &token, &path)
    })
    .await
}

/// Requête d'écriture (POST / PUT / PATCH) sur l'API du compte : création de pull / merge requests…
#[command]
pub async fn forge_api_send(
    app: Host,
    account_id: String,
    method: String,
    path: String,
    body: Option<serde_json::Value>,
) -> Result<serde_json::Value, String> {
    let store = account_store(&app)?;
    blocking_str(move || {
        let account = store.get(&account_id)?;
        let token = store.token(&account.id)?;
        crate::forge::request_json(&account, &token, &method, &path, body.as_ref())
    })
    .await
}

/// Requête GraphQL GitHub (opérations absentes de l'API REST, comme le passage brouillon ↔ prête).
#[command]
pub async fn forge_graphql(
    app: Host,
    account_id: String,
    query: String,
    variables: serde_json::Value,
) -> Result<serde_json::Value, String> {
    let store = account_store(&app)?;
    blocking_str(move || {
        let account = store.get(&account_id)?;
        let token = store.token(&account.id)?;
        crate::forge::graphql(&account, &token, &query, &variables)
    })
    .await
}

// ---------------------------------------------------------------- OAuth (device flow)

#[derive(serde::Serialize)]
pub struct OAuthDefaults {
    github: Option<String>,
    gitlab: Option<String>,
}

/// Identifiant client OAuth par défaut : variable d'environnement au lancement de l'application,
/// sinon valeur intégrée à la compilation.
fn client_id_default(runtime: Option<String>, built_in: Option<&str>) -> Option<String> {
    runtime
        .or_else(|| built_in.map(str::to_string))
        .map(|id| id.trim().to_string())
        .filter(|id| !id.is_empty())
}

/// Identifiants client OAuth par défaut (MERATHON_GITHUB_CLIENT_ID, MERATHON_GITLAB_CLIENT_ID).
/// Les anciens noms GIT_CLIENT_* restent acceptés.
#[command]
pub fn oauth_defaults() -> OAuthDefaults {
    let env = |name: &str, legacy: &str| std::env::var(name).or_else(|_| std::env::var(legacy)).ok();
    OAuthDefaults {
        github: client_id_default(
            env("MERATHON_GITHUB_CLIENT_ID", "GIT_CLIENT_GITHUB_CLIENT_ID"),
            option_env!("MERATHON_GITHUB_CLIENT_ID").or(option_env!("GIT_CLIENT_GITHUB_CLIENT_ID")),
        ),
        gitlab: client_id_default(
            env("MERATHON_GITLAB_CLIENT_ID", "GIT_CLIENT_GITLAB_CLIENT_ID"),
            option_env!("MERATHON_GITLAB_CLIENT_ID").or(option_env!("GIT_CLIENT_GITLAB_CLIENT_ID")),
        ),
    }
}

#[cfg(test)]
mod tests {
    use super::client_id_default;

    #[test]
    fn runtime_value_wins_over_built_in() {
        assert_eq!(client_id_default(Some("run".into()), Some("built")).as_deref(), Some("run"));
        assert_eq!(client_id_default(None, Some(" built ")).as_deref(), Some("built"));
        assert_eq!(client_id_default(Some("  ".into()), None), None);
        assert_eq!(client_id_default(None, None), None);
    }
}

/// Démarre une connexion : renvoie le code à saisir dans le navigateur.
#[command]
pub async fn oauth_start(provider: Provider, base_url: String, client_id: String) -> Result<oauth::DeviceCode, String> {
    crate::accounts::validate_base_url(&base_url)?;
    crate::host::spawn_blocking(move || oauth::start(&oauth::endpoints(provider, &base_url), client_id.trim()))
        .await
        .map_err(|e| e.to_string())?
}

/// Attend la validation du code, puis enregistre le compte.
#[command]
pub async fn oauth_complete(
    app: Host,
    provider: Provider,
    base_url: String,
    client_id: String,
    device: oauth::DeviceCode,
    label: Option<String>,
) -> Result<SavedAccount, String> {
    crate::accounts::validate_base_url(&base_url)?;
    let store = account_store(&app)?;
    crate::host::spawn_blocking(move || {
        let endpoints = oauth::endpoints(provider, &base_url);
        let cancel = oauth::register_cancel(&device.device_code);
        let token = oauth::wait_for_token(&endpoints, client_id.trim(), &device, &cancel);
        oauth::unregister(&device.device_code);
        let token = token?;
        let username = oauth::fetch_username(provider, &endpoints, &token.access_token)?;
        let host = crate::accounts::url_host(&base_url).unwrap_or_default();
        let account = Account {
            id: String::new(),
            provider,
            label: label.filter(|l| !l.trim().is_empty()).unwrap_or_else(|| format!("{username}@{host}")),
            base_url,
            username,
            auth: AuthKind::Oauth,
        };
        store.save_oauth(account, &token)
    })
    .await
    .map_err(|e| e.to_string())?
}

#[command]
pub fn oauth_cancel(device_code: String) {
    oauth::cancel(&device_code);
}

/// Environnement d'exécution, affiché dans « À propos » et joint aux rapports de bug.
#[derive(serde::Serialize)]
pub struct AppInfo {
    os: &'static str,
    arch: &'static str,
    libgit2: String,
    debug: bool,
}

#[command]
pub fn app_info() -> AppInfo {
    let (major, minor, patch) = git2::Version::get().libgit2_version();
    AppInfo {
        os: std::env::consts::OS,
        arch: std::env::consts::ARCH,
        libgit2: format!("{major}.{minor}.{patch}"),
        debug: cfg!(debug_assertions),
    }
}

/// Outils de développement du webview (builds de debug uniquement).
#[cfg(feature = "tauri-app")]
#[command]
pub fn open_devtools(window: tauri::WebviewWindow) {
    #[cfg(debug_assertions)]
    window.open_devtools();
    #[cfg(not(debug_assertions))]
    let _ = window;
}

// ---------------------------------------------------------------- Terminal intégré

#[cfg(desktop)]
#[command]
pub fn terminal_open(
    window: Window,
    cwd: String,
    cols: u16,
    rows: u16,
    on_event: Channel<crate::terminal::TerminalEvent>,
) -> Result<u32, String> {
    crate::terminal::open(window.label(), &cwd, cols, rows, on_event)
}

#[cfg(desktop)]
#[command]
pub fn terminal_write(id: u32, data: String) -> Result<(), String> {
    crate::terminal::write(id, &data)
}

#[cfg(desktop)]
#[command]
pub fn terminal_resize(id: u32, cols: u16, rows: u16) -> Result<(), String> {
    crate::terminal::resize(id, cols, rows)
}

#[cfg(desktop)]
#[command]
pub fn terminal_close(id: u32) {
    crate::terminal::close(id)
}

// Sur mobile (Android, iOS), il n'y a pas de shell exploitable : les commandes existent toujours, pour que le
// gestionnaire d'invocation reste le même, mais refusent proprement (le frontend masque le panneau terminal).

#[cfg(not(desktop))]
fn terminal_unavailable() -> String {
    tr!("terminal indisponible sur mobile", "terminal not available on mobile")
}

#[cfg(not(desktop))]
#[command]
pub fn terminal_open(_cwd: String, _cols: u16, _rows: u16, _on_event: Channel<serde_json::Value>) -> Result<u32, String> {
    Err(terminal_unavailable())
}

#[cfg(not(desktop))]
#[command]
pub fn terminal_write(_id: u32, _data: String) -> Result<(), String> {
    Err(terminal_unavailable())
}

#[cfg(not(desktop))]
#[command]
pub fn terminal_resize(_id: u32, _cols: u16, _rows: u16) -> Result<(), String> {
    Err(terminal_unavailable())
}

#[cfg(not(desktop))]
#[command]
pub fn terminal_close(_id: u32) {}
