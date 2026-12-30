//! Dépôts au format SHA-256 (`git init --object-format=sha256`, option « hash algorithm » de GitHub) :
//! empreintes de 64 caractères lues, réécrites et échangées avec un serveur.

use std::path::Path;
use git2::{ObjectFormat, Repository, RepositoryInitOptions};
use tempfile::TempDir;
use super::*;

fn init_sha256(path: &Path) -> Repository {
    let mut opts = RepositoryInitOptions::new();
    opts.object_format(ObjectFormat::Sha256).initial_head("main").unwrap();
    let repo = Repository::init_opts(path, &opts).unwrap();
    let mut cfg = repo.config().unwrap();
    cfg.set_str("user.name", "Test").unwrap();
    cfg.set_str("user.email", "test@test.com").unwrap();
    repo
}

fn commit_file(repo: &Repository, file: &str, content: &str, message: &str) -> String {
    std::fs::write(repo.workdir().unwrap().join(file), content).unwrap();
    stage_paths(repo, &[file.to_string()]).unwrap();
    create_commit(repo, message, false).unwrap()
}

fn no_creds(_: &str) -> Option<Credentials> {
    None
}

#[test]
fn history_and_commits_use_64_character_hashes() {
    let dir = TempDir::new().unwrap();
    let repo = init_sha256(dir.path());
    let first = commit_file(&repo, "a.txt", "1", "premier");
    let second = commit_file(&repo, "a.txt", "2", "second");
    assert_eq!(first.len(), 64);

    let commits = get_commits(&repo, 10).unwrap();
    assert_eq!(commits.iter().map(|c| c.hash.as_str()).collect::<Vec<_>>(), [second.as_str(), first.as_str()]);
    assert_eq!(commits[0].short_hash, second[..7]);
    let details = get_commit_details(&repo, &second).unwrap();
    assert_eq!(details.files.len(), 1);
    assert!(repo_info(&repo).is_ok());
}

#[test]
fn interactive_rebase_rewrites_a_sha256_history() {
    let dir = TempDir::new().unwrap();
    let repo = init_sha256(dir.path());
    let base = commit_file(&repo, "a.txt", "1", "base");
    let one = commit_file(&repo, "b.txt", "1", "un");
    let two = commit_file(&repo, "c.txt", "1", "deux");

    let steps = [
        RebaseStep { hash: one, action: interactive::RebaseAction::Reword, message: Some("un, reformulé".into()) },
        RebaseStep { hash: two, action: interactive::RebaseAction::Squash, message: None },
    ];
    let outcome = interactive_rebase_onto(&repo, &base, None, &steps, RebaseMode::Linear).unwrap();
    assert!(outcome.done, "{:?}", outcome.stopped);
    let head = repo.head().unwrap().peel_to_commit().unwrap();
    assert!(head.message().unwrap().starts_with("un, reformulé"));
    assert_eq!(head.parent_id(0).unwrap().to_string(), base);
}

/// Clone, fetch et push par le protocole réseau (git://), comme avec une forge. Sauté sans `git daemon`.
#[test]
fn clone_fetch_and_push_over_the_network() {
    let server = TempDir::new().unwrap();
    let bare = server.path().join("depot.git");
    let ok = std::process::Command::new("git")
        .args(["init", "--bare", "--object-format=sha256", "-b", "main"])
        .arg(&bare)
        .output()
        .is_ok_and(|o| o.status.success());
    if !ok {
        eprintln!("git sans SHA-256 : test sauté");
        return;
    }
    let port = std::net::TcpListener::bind("127.0.0.1:0").unwrap().local_addr().unwrap().port();
    // git-daemon lancé directement : `git daemon` en ferait un processus enfant que kill() laisserait tourner.
    let exec_path = std::process::Command::new("git").arg("--exec-path").output().unwrap();
    let exec_path = String::from_utf8_lossy(&exec_path.stdout).trim().to_string();
    let Ok(mut daemon) = std::process::Command::new(Path::new(&exec_path).join("git-daemon"))
        .args(["--export-all", "--enable=receive-pack", "--reuseaddr", "--listen=127.0.0.1"])
        .arg(format!("--port={port}"))
        .arg(format!("--base-path={}", server.path().display()))
        .arg(server.path())
        .stderr(std::process::Stdio::null())
        .spawn()
    else {
        eprintln!("git daemon absent : test sauté");
        return;
    };
    let url = format!("git://127.0.0.1:{port}/depot.git");
    let ready = (0..50).any(|_| {
        std::thread::sleep(std::time::Duration::from_millis(100));
        std::net::TcpStream::connect(("127.0.0.1", port)).is_ok()
    });
    if !ready {
        let _ = daemon.kill();
        eprintln!("git daemon injoignable : test sauté");
        return;
    }

    let result = std::panic::catch_unwind(|| {
        let a = TempDir::new().unwrap();
        let author = init_sha256(a.path());
        let first = commit_file(&author, "a.txt", "1", "premier");
        author.remote("origin", &url).unwrap();
        push_branch(&author, "origin", "main", false, &no_creds).unwrap();

        let b = TempDir::new().unwrap();
        let path = b.path().join("clone");
        clone_repo(&url, path.to_str().unwrap(), &no_creds).unwrap();
        let clone = Repository::open(&path).unwrap();
        assert_eq!(clone.object_format(), ObjectFormat::Sha256);
        assert_eq!(clone.head().unwrap().target().unwrap().to_string(), first);

        let second = commit_file(&author, "a.txt", "2", "second");
        push_branch(&author, "origin", "main", false, &no_creds).unwrap();
        fetch(&clone, "origin", &no_creds).unwrap();
        assert_eq!(clone.refname_to_id("refs/remotes/origin/main").unwrap().to_string(), second);
    });
    let _ = daemon.kill();
    let _ = daemon.wait();
    if let Err(panic) = result {
        std::panic::resume_unwind(panic);
    }
}
