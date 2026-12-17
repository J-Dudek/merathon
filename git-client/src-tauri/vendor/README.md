# libgit2-sys patché

Copie de [libgit2-sys 0.18.8+1.9.7](https://crates.io/crates/libgit2-sys/0.18.8+1.9.7), branchée par `[patch.crates-io]`
dans `../Cargo.toml`, avec les changements de [`push-object-format.patch`](push-object-format.patch) : la capacité
`object-format` au push, et `usize::MAX` au lieu de `usize::max_value()` (seul avertissement de clippy sur la crate).

**Pourquoi.** Dans un dépôt SHA-256 (`git init --object-format=sha256`, option « hash algorithm » de GitHub), libgit2
(1.9.7, et encore 2.0.0-rc.1) n'annonce pas la capacité `object-format=sha256` dans la commande de push. Le serveur
(`git receive-pack`) la suppose alors SHA-1 et coupe la connexion : `unsupported object format 'sha1'`. Clone et fetch
ne sont pas concernés. Le patch ajoute la capacité quand le dépôt n'est pas en SHA-1 ; il est sans effet hors
`GIT_EXPERIMENTAL_SHA256` (fonctionnalité `unstable-sha256` de git2).

**Quand le retirer.** Dès qu'une version de libgit2-sys publiée sur crates.io envoie `object-format` au push : supprimer
ce dossier et la section `[patch.crates-io]`, puis lancer `cargo test --lib sha256_tests` (le test
`clone_fetch_and_push_over_the_network` couvre ce cas).

**Mettre à jour.** Recopier la nouvelle version depuis `~/.cargo/registry/src/*/libgit2-sys-<version>/`, appliquer
`patch -p1 -d libgit2-sys < push-object-format.patch`, puis ajuster la version dans `../Cargo.toml`.
