//! Origine d'une branche : d'où elle est tirée, par qui et depuis quand. Git ne l'enregistre pas ; le reflog le dit pour
//! une branche créée sur ce poste, sinon l'origine est estimée d'après l'historique (premiers parents).

use std::collections::{HashMap, HashSet};
use git2::{BranchType, Commit, Oid, Repository};
use serde::Serialize;
use super::error::GitError;

#[derive(Debug, Serialize, Clone)]
pub struct OriginCommit {
    pub hash: String,
    pub short_hash: String,
    pub summary: String,
    pub author: String,
    pub email: String,
    pub timestamp: i64,
}

#[derive(Debug, Serialize, Clone)]
pub struct BranchOrigin {
    /// Branche (ou tag) d'origine, si elle est connue.
    pub parent: Option<String>,
    /// Origine déduite de l'historique, et non lue dans le reflog.
    pub parent_estimated: bool,
    /// Commit de l'origine d'où part la branche.
    pub base: Option<OriginCommit>,
    pub created_by: Option<String>,
    pub created_at: Option<i64>,
    /// Auteur et date du premier commit propre à la branche, faute de création dans le reflog.
    pub created_estimated: bool,
    pub last_commit: OriginCommit,
}

/// Création lue dans le reflog.
struct Creation {
    /// Origine nommée ; `HEAD` et les hash n'en donnent pas.
    source: Option<String>,
    target: Oid,
    by: Option<String>,
    at: i64,
}

pub fn branch_origin(repo: &Repository, name: &str, is_remote: bool) -> Result<BranchOrigin, GitError> {
    let kind = if is_remote { BranchType::Remote } else { BranchType::Local };
    let branch = repo.find_branch(name, kind)?;
    let tip = branch.get().peel_to_commit()?;
    let upstream = branch.upstream().ok().and_then(|u| u.name().ok().flatten().map(str::to_string));
    let chain = first_parents(&tip);
    let own_names = OwnNames::new(repo, name, is_remote, upstream);

    let default = default_branch(repo);
    let is_default = default.as_deref().is_some_and(|d| own_names.contains(d));
    let estimate = if is_default { None } else { estimate_parent(repo, &chain, &own_names, default.as_deref()) };
    let depth = estimate.as_ref().map_or(0, |(_, depth)| *depth);

    // Une branche locale tirée de sa branche distante existait déjà : ce reflog ne dit rien de sa création.
    let own_commits: HashSet<Oid> = chain[..depth].iter().copied().collect();
    let creation = if is_remote { None } else { read_creation(repo, name) }
        .filter(|c| !c.source.as_deref().is_some_and(|s| own_names.contains(s)))
        .filter(|c| c.source.is_some() || !own_commits.contains(&c.target));

    let source = creation.as_ref().and_then(|c| c.source.clone());
    let base = match (&source, &creation) {
        // Origine connue : point de divergence actuel, qui suit un rebase ; à défaut, le commit de création.
        (Some(source), Some(c)) => divergence(repo, &chain, source).or(Some(c.target)),
        _ => estimate.as_ref().map(|(_, depth)| chain[*depth]),
    };
    let first_own = chain[..depth].last().map(|oid| repo.find_commit(*oid)).transpose()?;

    Ok(BranchOrigin {
        parent_estimated: source.is_none() && estimate.is_some(),
        parent: source.or(estimate.map(|(parent, _)| parent)),
        base: base.map(|oid| repo.find_commit(oid)).transpose()?.map(|c| origin_commit(&c)),
        created_estimated: creation.is_none() && first_own.is_some(),
        created_by: match &creation {
            Some(c) => c.by.clone(),
            None => first_own.as_ref().map(|c| c.author().name().unwrap_or("").to_string()),
        },
        created_at: creation.map(|c| c.at).or(first_own.map(|c| c.author().when().seconds())),
        last_commit: origin_commit(&tip),
    })
}

fn origin_commit(commit: &Commit) -> OriginCommit {
    let hash = commit.id().to_string();
    let author = commit.author();
    OriginCommit {
        short_hash: hash[..7].to_string(),
        hash,
        summary: commit.summary().ok().flatten().unwrap_or("").to_string(),
        author: author.name().unwrap_or("").to_string(),
        email: author.email().unwrap_or("").to_string(),
        timestamp: commit.time().seconds(),
    }
}

/// La branche et ses commits de premier parent, du plus récent au plus ancien.
fn first_parents(tip: &Commit) -> Vec<Oid> {
    let mut chain = vec![tip.id()];
    let mut current = tip.clone();
    while let Ok(parent) = current.parent(0) {
        chain.push(parent.id());
        current = parent;
    }
    chain
}

/// Noms sous lesquels la branche existe aussi : sa branche suivie et celles du même nom, en local ou sur un remote.
struct OwnNames {
    short: String,
    upstream: Option<String>,
    remotes: Vec<String>,
}

impl OwnNames {
    fn new(repo: &Repository, name: &str, is_remote: bool, upstream: Option<String>) -> OwnNames {
        let remotes = remote_names(repo);
        let short = if is_remote { strip_remote(&remotes, name) } else { name };
        OwnNames { short: short.to_string(), upstream, remotes }
    }

    fn contains(&self, name: &str) -> bool {
        name == self.short || self.upstream.as_deref() == Some(name) || strip_remote(&self.remotes, name) == self.short
    }
}

fn remote_names(repo: &Repository) -> Vec<String> {
    let Ok(names) = repo.remotes() else { return Vec::new() };
    names.iter().filter_map(|n| n.ok().flatten().map(str::to_string)).collect()
}

fn strip_remote<'a>(remotes: &[String], name: &'a str) -> &'a str {
    remotes.iter().find_map(|r| name.strip_prefix(r.as_str())?.strip_prefix('/')).unwrap_or(name)
}

/// Branche principale : celle du remote (`origin/HEAD`), sinon `main` ou `master`.
fn default_branch(repo: &Repository) -> Option<String> {
    let from_remote = repo
        .find_reference("refs/remotes/origin/HEAD")
        .ok()
        .and_then(|r| r.symbolic_target().ok().flatten().map(str::to_string))
        .and_then(|t| t.strip_prefix("refs/remotes/origin/").map(str::to_string));
    from_remote.or_else(|| {
        ["main", "master"]
            .into_iter()
            .find(|n| repo.find_branch(n, BranchType::Local).is_ok() || repo.find_branch(&format!("origin/{n}"), BranchType::Remote).is_ok())
            .map(str::to_string)
    })
}

/// Branche dont celle-ci s'écarte depuis le moins de commits, et le rang du point de départ dans `chain`.
/// À égalité : la branche principale, puis une branche locale. Une branche qui contient déjà la pointe (tirée de celle-ci,
/// ou avancée en fast-forward) n'est pas une origine, sauf la branche principale à défaut d'autre.
fn estimate_parent(repo: &Repository, chain: &[Oid], own: &OwnNames, default: Option<&str>) -> Option<(String, usize)> {
    let mut depths: HashMap<Oid, Option<usize>> = chain.iter().enumerate().map(|(i, oid)| (*oid, Some(i))).collect();
    let mut candidates: Vec<(usize, bool, bool, String)> = Vec::new();
    for (branch, kind) in repo.branches(None).ok()?.filter_map(|b| b.ok()) {
        let Some(name) = branch.name().ok().flatten().map(str::to_string) else { continue };
        let remote = kind == BranchType::Remote;
        // Référence symbolique (origin/HEAD) : sans cible directe.
        let Some(tip) = branch.get().target() else { continue };
        if own.contains(&name) {
            continue;
        }
        let Some(depth) = meeting_depth(repo, tip, &mut depths) else { continue };
        let is_default = default.is_some_and(|d| name == d || (remote && strip_remote(&own.remotes, &name) == d));
        if depth > 0 || is_default {
            // 0 : déjà contenue, en dernier recours.
            candidates.push((if depth == 0 { usize::MAX } else { depth }, !is_default, remote, name));
        }
    }
    candidates.sort();
    candidates.into_iter().next().map(|(depth, _, _, name)| (name, if depth == usize::MAX { 0 } else { depth }))
}

/// Rang du premier commit de la chaîne rencontré en remontant les premiers parents de `tip` ; les commits parcourus
/// sont mémorisés dans `depths`, pour que les branches suivantes ne les parcourent pas à nouveau.
fn meeting_depth(repo: &Repository, tip: Oid, depths: &mut HashMap<Oid, Option<usize>>) -> Option<usize> {
    let mut walked = Vec::new();
    let mut next = Some(tip);
    let mut depth = None;
    while let Some(oid) = next {
        if let Some(known) = depths.get(&oid) {
            depth = *known;
            break;
        }
        walked.push(oid);
        next = repo.find_commit(oid).ok().and_then(|c| c.parent_id(0).ok());
    }
    depths.extend(walked.into_iter().map(|oid| (oid, depth)));
    depth
}

/// Point de la chaîne où elle rejoint la branche `source`.
fn divergence(repo: &Repository, chain: &[Oid], source: &str) -> Option<Oid> {
    let tip = repo.revparse_single(source).ok()?.peel_to_commit().ok()?.id();
    let mut depths = chain.iter().enumerate().map(|(i, oid)| (*oid, Some(i))).collect();
    meeting_depth(repo, tip, &mut depths).map(|depth| chain[depth])
}

/// Création de la branche locale d'après son reflog (« branch: Created from … »), absent d'une branche clonée
/// ou dont le reflog a expiré.
fn read_creation(repo: &Repository, name: &str) -> Option<Creation> {
    let refname = format!("refs/heads/{name}");
    // Lire un reflog absent le créerait.
    if !repo.reference_has_log(&refname).unwrap_or(false) {
        return None;
    }
    let reflog = repo.reflog(&refname).ok()?;
    let entry = reflog.get(reflog.len().checked_sub(1)?)?;
    let from = entry.message().ok().flatten()?.strip_prefix("branch: Created from ")?.trim().to_string();
    let target = entry.id_new();
    let committer = entry.committer();
    let at = committer.when().seconds();
    let source = if from == "HEAD" { head_before(repo, name, target, at) } else { named_source(repo, &from) };
    Some(Creation { source, target, by: committer.name().ok().map(str::to_string).filter(|n| !n.is_empty()), at })
}

/// Branche ou tag désigné par le reflog ; `None` pour un hash ou une expression (`HEAD~2`).
fn named_source(repo: &Repository, from: &str) -> Option<String> {
    let short = ["refs/heads/", "refs/remotes/", "refs/tags/"].iter().find_map(|p| from.strip_prefix(p)).unwrap_or(from);
    let known = ["refs/heads/", "refs/remotes/", "refs/tags/"].iter().any(|p| repo.find_reference(&format!("{p}{short}")).is_ok());
    // Une origine supprimée depuis garde son nom, sauf si c'est un hash ou une expression.
    let hash = short.len() >= 7 && short.chars().all(|c| c.is_ascii_hexdigit());
    (known || !(hash || short.contains(['~', '^', '@', ':']))).then(|| short.to_string())
}

/// Créée depuis HEAD : branche quittée par le checkout qui a suivi (`git checkout -b`, `git switch -c`).
fn head_before(repo: &Repository, name: &str, target: Oid, at: i64) -> Option<String> {
    if !repo.reference_has_log("HEAD").unwrap_or(false) {
        return None;
    }
    let reflog = repo.reflog("HEAD").ok()?;
    let suffix = format!(" to {name}");
    reflog
        .iter()
        .filter(|e| e.id_new() == target && (e.committer().when().seconds() - at).abs() <= 2)
        .find_map(|e| {
            let from = e.message().ok().flatten()?.strip_prefix("checkout: moving from ")?.strip_suffix(&suffix)?.to_string();
            named_source(repo, &from)
        })
}

#[cfg(test)]
mod tests {
    use super::*;
    use tempfile::TempDir;

    fn make_repo() -> (TempDir, Repository) {
        let dir = TempDir::new().unwrap();
        let repo = Repository::init(dir.path()).unwrap();
        let mut config = repo.config().unwrap();
        config.set_str("user.name", "Test").unwrap();
        config.set_str("user.email", "test@test.com").unwrap();
        repo.set_head("refs/heads/main").unwrap();
        commit(&repo, "main", "root", "Ana");
        (dir, repo)
    }

    /// Commit vide sur `branch`, sans toucher à la copie de travail.
    fn commit(repo: &Repository, branch: &str, message: &str, author: &str) -> Oid {
        let sig = git2::Signature::now(author, "a@test.com").unwrap();
        let refname = format!("refs/heads/{branch}");
        let parent = repo.find_reference(&refname).ok().map(|r| r.peel_to_commit().unwrap());
        let tree = repo.find_tree(repo.treebuilder(None).unwrap().write().unwrap()).unwrap();
        let parents: Vec<&Commit> = parent.iter().collect();
        repo.commit(Some(&refname), &sig, &sig, message, &tree, &parents).unwrap()
    }

    fn forget_creation(repo: &Repository, branch: &str) {
        repo.reflog_delete(&format!("refs/heads/{branch}")).unwrap();
    }

    #[test]
    fn reads_the_creation_from_the_reflog() {
        let (_dir, repo) = make_repo();
        let root = repo.refname_to_id("refs/heads/main").unwrap();
        crate::git::create_branch(&repo, "feature", "main").unwrap();
        let tip = commit(&repo, "feature", "work", "Bob");

        let origin = branch_origin(&repo, "feature", false).unwrap();
        assert_eq!(origin.parent.as_deref(), Some("main"));
        assert!(!origin.parent_estimated && !origin.created_estimated);
        assert_eq!(origin.base.unwrap().hash, root.to_string());
        assert_eq!(origin.created_by.as_deref(), Some("Test"));
        assert!(origin.created_at.is_some());
        assert_eq!((origin.last_commit.hash, origin.last_commit.author), (tip.to_string(), "Bob".to_string()));
    }

    #[test]
    fn a_new_branch_without_commits_knows_its_origin() {
        let (_dir, repo) = make_repo();
        crate::git::create_branch(&repo, "develop", "main").unwrap();
        commit(&repo, "develop", "dev", "Ana");
        crate::git::create_branch(&repo, "feature", "develop").unwrap();
        let origin = branch_origin(&repo, "feature", false).unwrap();
        assert_eq!(origin.parent.as_deref(), Some("develop"));
        assert!(!origin.parent_estimated);
    }

    #[test]
    fn reads_the_branch_left_by_a_checkout_from_head() {
        let (_dir, repo) = make_repo();
        let root = repo.refname_to_id("refs/heads/main").unwrap();
        // Comme `git checkout -b feature`.
        repo.reference("refs/heads/feature", root, false, "branch: Created from HEAD").unwrap();
        let sig = git2::Signature::now("Test", "test@test.com").unwrap();
        let mut head_log = repo.reflog("HEAD").unwrap();
        head_log.append(root, &sig, Some("checkout: moving from main to feature")).unwrap();
        head_log.write().unwrap();
        let origin = branch_origin(&repo, "feature", false).unwrap();
        assert_eq!(origin.parent.as_deref(), Some("main"));
        assert!(!origin.parent_estimated);
    }

    #[test]
    fn estimates_the_origin_without_a_reflog() {
        let (_dir, repo) = make_repo();
        let fork = commit(&repo, "main", "fork", "Ana");
        crate::git::create_branch(&repo, "feature", "main").unwrap();
        crate::git::create_branch(&repo, "sibling", "main").unwrap();
        commit(&repo, "feature", "first", "Bob");
        commit(&repo, "feature", "second", "Carl");
        commit(&repo, "sibling", "other", "Dan");
        commit(&repo, "main", "later", "Ana");
        crate::git::create_branch(&repo, "child", "feature").unwrap();
        forget_creation(&repo, "feature");

        let origin = branch_origin(&repo, "feature", false).unwrap();
        assert_eq!(origin.parent.as_deref(), Some("main"));
        assert!(origin.parent_estimated && origin.created_estimated);
        assert_eq!(origin.base.unwrap().hash, fork.to_string());
        assert_eq!(origin.created_by.as_deref(), Some("Bob"));
        // Lire l'origine ne crée pas de reflog.
        assert!(!repo.reference_has_log("refs/heads/feature").unwrap());
    }

    #[test]
    fn keeps_the_origin_of_a_merged_branch() {
        let (_dir, repo) = make_repo();
        let root = repo.refname_to_id("refs/heads/main").unwrap();
        crate::git::create_branch(&repo, "feature", "main").unwrap();
        let tip = commit(&repo, "feature", "work", "Bob");
        let sig = git2::Signature::now("Ana", "a@test.com").unwrap();
        let (main, feature) = (repo.find_commit(root).unwrap(), repo.find_commit(tip).unwrap());
        repo.commit(Some("refs/heads/main"), &sig, &sig, "merge", &main.tree().unwrap(), &[&main, &feature]).unwrap();
        forget_creation(&repo, "feature");

        let origin = branch_origin(&repo, "feature", false).unwrap();
        assert_eq!(origin.parent.as_deref(), Some("main"));
        assert_eq!(origin.base.unwrap().hash, root.to_string());
    }

    #[test]
    fn a_remote_branch_ignores_its_local_copy_and_a_local_copy_its_checkout_date() {
        let (_dir, repo) = make_repo();
        repo.remote("origin", "https://example.com/r.git").unwrap();
        crate::git::create_branch(&repo, "tmp", "main").unwrap();
        let tip = commit(&repo, "tmp", "work", "Bob");
        repo.find_branch("tmp", BranchType::Local).unwrap().delete().unwrap();
        repo.reference("refs/remotes/origin/feature", tip, true, "fetch").unwrap();
        crate::git::create_branch(&repo, "feature", "origin/feature").unwrap();

        for (name, is_remote) in [("origin/feature", true), ("feature", false)] {
            let origin = branch_origin(&repo, name, is_remote).unwrap();
            assert_eq!(origin.parent.as_deref(), Some("main"), "{name}");
            assert!(origin.created_estimated, "{name}");
            assert_eq!(origin.created_by.as_deref(), Some("Bob"), "{name}");
        }
    }

    #[test]
    fn the_default_branch_has_no_origin() {
        let (_dir, repo) = make_repo();
        crate::git::create_branch(&repo, "feature", "main").unwrap();
        commit(&repo, "main", "later", "Ana");
        let origin = branch_origin(&repo, "main", false).unwrap();
        assert!(origin.parent.is_none() && origin.base.is_none());
    }
}
