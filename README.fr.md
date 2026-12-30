<p align="center">
  <img src="log.png" alt="Merathon — Git Repository Manager" width="200" />
</p>

<h1 align="center">Merathon — Git Repository Manager</h1>

<p align="center"><strong>Français</strong> · <a href="README.en.md">English</a></p>

<p align="center"><em>« Ton code, c'est un marathon. »</em></p>

<p align="center">
  Client Git graphique de bureau (Linux, Windows) et Android, construit avec <strong>Tauri 2</strong> (backend Rust + <code>git2</code>)
  et <strong>React 19 / TypeScript</strong> (frontend Vite + Tailwind + Zustand).
</p>

<p align="center">
  <img src="docs/demo.gif" alt="Démo : graphe avec les auteurs au survol, détail d'un commit et diff, onglets de dépôts, menu d'une branche dans le graphe et solo, comparaison de deux commits, actions d'une autre branche (checkout, merge, rebase, fast-forward), détail d'une pull request (relecteurs, CI, conversation), revue des fichiers modifiés avec commentaire de ligne et approbation, synchronisation depuis le bouton à côté de la branche qui notifie l'approbation et la CI d'une de mes PR et signale les nouveaux commits et commentaires d'une PR déjà lue, point sur l'onglet du dépôt concerné qui s'efface une fois la PR consultée, création d'un worktree ouvert dans son onglet, branche extraite ailleurs et suppression du worktree, préférences de synchronisation et de notifications, création d'une PR pré-remplie avec le modèle du dépôt et liée à une issue choisie dans la liste ouverte par « # » (Closes #8), PR de tous les projets dans l'onglet Comptes, configuration SSH d'un compte (création de la clé, enregistrement sur le compte, validation de l'empreinte du serveur et test de la connexion), création d'un profil Git pour un dossier de projets (identité, compte et clé SSH), alerte sur un dépôt qui signe avec un autre e-mail que son profil puis retour à l'identité du profil, Mémo Git avec sa rubrique Worktrees et sa recherche, commit, menu du dernier commit, terminal intégré et journal des opérations" width="960" />
</p>

## Pourquoi « Merathon » ?

- **Merge + marathon** : le mot se comprend tout de suite, on sourit et on le retient.
- Il raconte bien le métier : un projet, c'est un marathon fait de merges.
- Il se dit pareil en français et en anglais, et en une seconde : « j'utilise Merathon ».
- Le logo suit la même idée : un **M** dessiné comme un graphe Git (une branche qui part puis fusionne) au centre d'une piste d'athlétisme, avec sa ligne d'arrivée. La signature **J6N** de l'auteur, le lettrage du logo d'origine, y court sous le M.

## Installation

Les paquets de chaque version sont publiés dans les [releases GitHub](https://github.com/J-Dudek/merathon/releases/latest) :

- **Linux** : `.deb` (Debian/Ubuntu) ou `.AppImage` (universel).
- **Windows** : `.msi` ou `.exe`. Les installeurs ne sont pas encore signés : au premier lancement, cliquer sur **Informations complémentaires** puis **Exécuter quand même**.
- **Android** : `.apk` pour téléphones et tablettes arm64, à installer hors Play Store (voir [Android](#android)).

Les empreintes SHA-256 de tous les fichiers sont dans `SHA256SUMS.txt`. Une fois installée, l'application se met à jour toute seule (sur Android, elle propose de télécharger le nouvel APK).

### Configuration minimale

| | Linux | Windows |
| --- | --- | --- |
| **Système** | Ubuntu 22.04, Debian 12, ou toute distribution avec **glibc ≥ 2.35** | Windows 10 ou 11 |
| **Architecture** | x86_64 (amd64) | x86_64 (64 bits) |
| **Moteur web** | WebKitGTK 4.1 (`libwebkit2gtk-4.1-0`) et GTK 3 (`libgtk-3-0`), installés automatiquement avec le `.deb` | [WebView2](https://developer.microsoft.com/microsoft-edge/webview2/) : déjà présent sur Windows 11, téléchargé par l'installeur sur Windows 10 s'il manque |

Sous Linux, les versions plus anciennes ne sont pas prises en charge : Ubuntu 20.04, par exemple, ne fournit pas `libwebkit2gtk-4.1-0`, et l'installation du `.deb` échoue avec « Depends: libwebkit2gtk-4.1-0 but it is not installable ». L'AppImage a la même exigence de glibc. Sous WSL avec une distribution trop ancienne, le plus simple est d'installer la version Windows. Sous WSL (WSLg), Merathon s'affiche en X11 pour que la barre des tâches Windows montre son icône plutôt que le pingouin ; `GDK_BACKEND=wayland merathon` force Wayland. Il passe aussi WebKitGTK en rendu logiciel (`WEBKIT_DISABLE_DMABUF_RENDERER=1`, `LIBGL_ALWAYS_SOFTWARE=1`) : selon le GPU et son pilote Windows, le rendu accéléré laisse des zones non redessinées, comme des rectangles blancs sur le graphe. Une variable déjà définie est respectée : `LIBGL_ALWAYS_SOFTWARE=0 merathon` réactive l'accélération matérielle.

Les versions jusqu'à la 2.0.0 incluse demandent glibc ≥ 2.39 (Ubuntu 24.04, Debian 13) : sur un système plus ancien, le paquet s'installe mais l'application ne démarre pas (« version `GLIBC_2.39' not found »).

### Android

Merathon existe aussi pour Android (téléphones et tablettes), hors Play Store. L'APK est joint à chaque release à partir de la 2.16.0.

**Télécharger et installer**

1. Sur le téléphone, ouvrir la [dernière release](https://github.com/J-Dudek/merathon/releases/latest) et télécharger `Merathon_X.Y.Z_arm64.apk` (rubrique *Assets*).
2. Ouvrir le fichier téléchargé. La première fois, Android demande d'autoriser le navigateur (ou le gestionnaire de fichiers) à installer des applications : accepter, puis revenir à l'installation. Play Protect peut signaler une application inconnue : choisir d'installer quand même.
3. L'empreinte du fichier est dans `SHA256SUMS.txt`, comme pour les autres paquets.

Configuration : Android 7.0 ou plus récent, processeur 64 bits ARM (arm64, presque tous les téléphones actuels).

**Mises à jour** : au démarrage, et via Préférences → À propos → « Rechercher des mises à jour », Merathon signale une nouvelle version, en affiche les nouveautés et propose de télécharger le nouvel APK. Il s'installe par-dessus l'ancien : comptes, dépôts et réglages sont conservés.

**Fonctionnalités sur Android**

- **Interface tactile** : sur téléphone, un écran à la fois avec une barre en bas (Dépôt, Historique, Détails) ; sur tablette (plus petit côté d'au moins 600 dp), les trois colonnes du bureau. Pull, Push et Fetch à côté du nom du dépôt, les autres actions (pull avec rebase, push forcé, nouvelle branche, stash, synchronisation) dans le menu ⋯, menu principal dans le tiroir ☰. Le bouton Retour d'Android ferme ce qui est ouvert, revient à l'écran précédent, puis quitte.
- **Git au quotidien** : graphe des commits, détail d'un commit et diff de ses fichiers, modifications en cours, commit, branches, stash, onglets de dépôts. Un appui long ou le bouton ⋮ ouvre le menu d'une branche.
- **Dépôts et comptes** : clone en HTTPS avec le token des comptes GitHub, GitHub Enterprise et GitLab ; dépôts et identifiants restent dans le dossier privé de l'application. Les fichiers du dépôt se parcourent et se modifient dans l'application (menu → « Fichiers du dépôt… »).
- **Pull requests et merge requests** : liste, détail, conversation, revue des fichiers modifiés et commentaires de ligne (sur téléphone, toucher le numéro de la ligne), approbation.
- **Notifications** : pendant l'utilisation, fetch des dépôts ouverts et actualisation des PR / MR. En option, Merathon vérifie aussi l'activité de vos PR / MR quand il est fermé (Préférences → Synchronisation → « Quand Merathon est fermé », toutes les 15 min à 3 h), uniquement via les API de GitHub / GitLab, pour ménager la batterie.
- **SSH (expérimental)** : à activer dans Préférences → SSH (« Activer le SSH sur cet appareil »). Sans OpenSSH, avec une clé créée dans le coffre de l'appareil (Android Keystore), qui n'en sort jamais ; chaque utilisation est confirmée par le déverrouillage de l'appareil. Détails : [docs/android-ssh](docs/android-ssh/README.md).
- **Mémo Git**, avec les équivalents tactiles des raccourcis clavier.

Restent propres au bureau : le terminal intégré, les nouvelles fenêtres, l'installation automatique des mises à jour, le zoom de l'interface et la pastille sur l'icône de l'application.

### Dépôts WSL ouverts depuis la version Windows

> [!WARNING]
> La version Windows peut ouvrir un dépôt situé dans WSL (`\\wsl.localhost\<distribution>\…`), mais elle y sera **nettement plus lente** que sur un disque Windows. C'est normal : chaque lecture de fichier traverse la frontière entre Windows et la machine virtuelle WSL (protocole 9P), et afficher l'état d'un dépôt demande d'examiner chacun de ses fichiers. Pour des dépôts WSL, préférez la version Linux lancée dans WSL : elle lit le disque directement.

Ces dépôts appartiennent, vus de Windows, à un autre utilisateur : Git refuse de les ouvrir tant qu'ils ne sont pas déclarés sûrs (`safe.directory`). À la première ouverture, Merathon propose de leur faire confiance et ajoute l'entrée dans la configuration Git globale (`%USERPROFILE%\.gitconfig`).

### NAS Synology et Docker

Merathon peut aussi tourner sur un NAS : un service sans fenêtre sert l'interface à votre navigateur, et les dépôts restent sur le
NAS. Un paquet `.spk` s'installe depuis le Centre de paquets de DSM 7 (x86_64 et ARM 64 bits), et une image Docker est fournie.
Voir [Merathon sur un NAS](docs/nas.fr.md).

## Fonctionnalités

- **Dépôts et onglets** : ouvrir, initialiser, cloner (avec la liste des dépôts de tes comptes), dépôts récents. Chaque dépôt s'ouvre dans un **onglet** ; pull, push, fetch… s'appliquent à l'onglet affiché, qui garde son état (sélection, diff, message de commit en cours) quand on passe à un autre. Un dépôt déjà ouvert est simplement réaffiché, et les onglets sont rouverts au démarrage. Plusieurs fenêtres restent possibles.
- **Terminal intégré** : panneau repliable sous le graphe (Ctrl+J), avec un vrai shell ouvert dans le dossier du dépôt de l'onglet. Le graphe et le statut se rafraîchissent tout seuls après chaque commande.
- **Journal des opérations** : à côté du terminal, chaque action de l'application (commit, pull, push, rebase, stash…) est affichée sous la forme de la commande `git` équivalente, avec son statut, sa durée et le message d'erreur complet en cas d'échec. Les identifiants contenus dans une URL ne sont jamais affichés.
- **Historique** : graphe de toutes les branches (locales, distantes, tags), recherche, détail d'un commit (message, auteur, fichiers modifiés) et diff de chaque fichier. Chaque point du graphe porte les initiales de l'auteur, dont le nom s'affiche au survol. Sélection de plusieurs commits avec Ctrl+clic (ou Cmd+clic) et Maj+clic pour une plage, puis clic droit → **Squasher les commits sélectionnés** : ils sont fusionnés dans le plus ancien, avec un message modifiable (pré-rempli avec les messages d'origine).
- **Copie de travail** : indexer / désindexer / annuler par fichier, par bloc (hunk) ou ligne par ligne depuis le diff (clic, Maj+clic pour une plage), commit avec résumé + description, amend. Clic droit sur un fichier non suivi → **Ajouter au .gitignore** : le fichier lui-même, tous ceux de son extension (`*.log`) ou son dossier ; avec plusieurs fichiers sélectionnés, ils sont ajoutés en une fois. Le motif est écrit dans le `.gitignore` à la racine du dépôt (créé au besoin), sans doublon.
- **Branches** : création, checkout (y compris d'une branche distante avec suivi, ou d'un commit en HEAD détaché), renommage, suppression, branche suivie, ahead/behind. **Informations sur la branche** (menu d'une branche) indique d'où elle est tirée, par qui et depuis quand, et son dernier commit ; ce que le reflog local ne dit pas est estimé d'après l'historique et signalé comme tel. Un badge `local` signale, dans la barre latérale et sur le graphe, les branches qui n'existent sur aucun remote, et un badge `PR #12` (ou `MR !12`) celles qui ont une pull / merge request ouverte. Plusieurs branches locales peuvent être sélectionnées (Ctrl+clic, Maj+clic) et supprimées en une fois.
- **Intégration** : merge (fast-forward ou commit de merge), rebase, cherry-pick, revert, reset soft/mixed/hard, avec résolution de conflits et continuer / annuler.
- **Clic droit dans le graphe** : sur l'étiquette d'une branche, le même menu que dans la barre latérale (checkout, merge, rebase, fast-forward, push, PR / MR, renommer, supprimer…). Sur un commit qui porte une autre branche, ses actions principales en tête du menu : checkout de la branche (et non du commit en HEAD détaché), merge et rebase par son nom, fast-forward quand il est possible : la branche courante jusqu'à cette branche, ou cette branche jusqu'à la branche courante ou jusqu'à sa branche distante suivie, sans la checkout (comme `git fetch . origin/main:main`). Les actions sans objet sur un commit déjà contenu dans la branche courante (cherry-pick, merge, rebase) sont désactivées, et le rebase interactif n'est proposé que depuis un ancêtre de HEAD. Avec plusieurs commits sélectionnés (Ctrl + clic, Maj + clic) : cherry-pick de tous, du plus ancien au plus récent (arrêt sur le premier conflit, avec la liste des commits restants), et comparaison de deux commits (fichiers modifiés de l'un à l'autre dans le panneau de droite, diff de chaque fichier au centre). Sur le dernier commit de la branche courante : modifier son message (sans y ajouter les fichiers indexés), amend (ouvre le panneau de commit en mode amend, message pré-rempli) et annuler le commit (ses modifications restent indexées, message repris dans le brouillon), avec un avertissement si le commit est déjà poussé.
- **Solo / masquer des branches** (menu d'une branche, dans le graphe ou la barre latérale) : n'afficher que certaines branches (solo, cumulable) ou en cacher, avec leurs commits propres ; l'historique qu'elles partagent avec les branches affichées reste visible. Un bandeau au-dessus du graphe rappelle le filtre et permet de tout réafficher ; dans la barre latérale, les branches hors du graphe sont grisées et celles en solo marquées. Le filtre est mémorisé par dépôt. La branche courante ne peut pas être masquée.
- **Rebase interactif** (clic droit sur un commit) : réordonner (glisser-déposer ou flèches), renommer, modifier (arrêt pour amender ou ajouter des commits), fusionner (squash / fixup) ou supprimer des commits. Avec des merges dans l'historique, au choix : *aplatir* (comme `git rebase -i`) ou *préserver les merges* (comme `--rebase-merges` : forme conservée, résolutions de conflits des merges gardées). Le rebase s'arrête sur un conflit à résoudre puis « Continuer », et peut être annulé à tout moment pour revenir exactement à l'état initial ; l'ancienne position reste accessible via `ORIG_HEAD`. Comme avec git, un commit devenu vide (ses changements sont déjà présents) est sauté.
- **Sous-modules** : liste et état, initialisation / mise à jour récursive (avec les identifiants des comptes), récupération automatique après un clone, ouverture dans un nouvel onglet ou une nouvelle fenêtre.
- **Git LFS** (nécessite [git-lfs](https://git-lfs.com)) : les fichiers LFS sont indexés via `git add` (pointeur, pas le binaire), les objets LFS sont envoyés avant chaque push et récupérés après clone / pull / checkout ; suivi de motifs, liste des fichiers non téléchargés.
- **Remotes** : fetch, pull (merge ou rebase), push (forcé en option), suppression de branche distante, ajout / suppression de remotes.
- **Synchronisation automatique** : toutes les 5 minutes (intervalle réglable dans les préférences, ou désactivable), chaque dépôt ouvert dans un onglet est fetché et ses PR / MR ouvertes sont rechargées. Une notification résume ce qui a changé : branches distantes nouvelles, mises à jour ou supprimées, PR ouvertes ou fermées, nouveaux commits ou commentaires sur une PR déjà consultée. La synchronisation est silencieuse en cas d'erreur (hors ligne, accès refusé) et attend la fin d'une opération en cours (pull, push…). Le bouton ⟳ à côté du nom de la branche, dans la barre d'outils, la lance à la demande (il tourne pendant chaque synchronisation, automatique ou non).
- **Notifications des PR / MR** : à chaque synchronisation, les PR / MR à traiter (assignées ou relecture demandée) et celles que j'ai ouvertes, tous projets confondus, sont comparées à la liste précédente (y compris celle de la session précédente). Sont signalées : une nouvelle PR / MR à traiter, de nouveaux commits (sauf sur mes propres PR), de nouveaux commentaires, une CI passée ou en échec, une approbation ou des modifications demandées. Quand Merathon est en arrière-plan ou réduit, c'est une notification du système (Windows, macOS, Linux), groupée s'il y a plusieurs PR ; sinon, un simple bandeau. Sous WSL, sans serveur de notifications Linux (le cas par défaut, WSLg ne les relayant pas), Merathon affiche une notification Windows via `powershell.exe`, au nom de Windows PowerShell. Sous Linux, une notification est retirée de la liste du système dès que toutes les PR qu'elle mentionne ont été consultées dans Merathon (le dock d'Ubuntu affiche leur nombre sur l'icône). Une pastille sur l'icône de l'application indique le nombre de PR / MR avec du nouveau : modifiées depuis leur dernière consultation, ou à traiter et jamais ouvertes. Elle s'affiche sur le Dock (macOS), en icône superposée dans la barre des tâches (Windows), dans l'icône de la fenêtre que la barre des tâches Windows affiche (WSL) et dans les lanceurs qui la gèrent (KDE, dock d'Ubuntu, Dash to Dock). Elle diminue à mesure que les PR sont consultées. Un point sur l'onglet d'un dépôt ouvert indique que ces PR / MR le concernent (le nombre est dans l'infobulle) ; il disparaît quand elles ont toutes été consultées. Chaque type d'événement, et la pastille, se désactivent dans les préférences, qui proposent aussi une notification d'essai. Rien n'arrive quand l'application est fermée.
- **Tags et stash** : tags légers ou annotés (création, push, suppression), stash (avec fichiers non suivis), apply, pop, drop.
- **Comptes** : GitHub, GitLab.com et GitLab auto-hébergé, par connexion navigateur (OAuth, voir plus bas) ou token personnel. Le token est validé à l'ajout puis stocké dans le trousseau du système (Secret Service, Keychain, Credential Manager). À défaut de trousseau, il est écrit dans `tokens.json` (droits 600) du dossier de configuration de l'app. Le compte dont l'hôte correspond au remote est utilisé automatiquement pour clone / fetch / pull / push en HTTPS ; en SSH, l'agent puis les clés `~/.ssh` sont utilisés. L'onglet **Comptes** liste aussi les PR / MR de tous les projets (voir plus bas) et les issues ouvertes du dépôt courant.
- **Identité Git** : nom et email, globaux ou propres au dépôt.
- **Profils Git** (Préférences → Profils Git) : une configuration par dossier, par exemple `~/dev/pro` avec un compte GitLab, `~/dev/client` avec une instance auto-hébergée et `~/dev/perso` avec GitHub. Chaque profil définit le nom et l'e-mail des commits, le compte associé et une clé SSH, existante ou créée pour l'occasion, et peut enregistrer cette clé sur le compte. Les profils reposent sur la règle native `includeIf "gitdir:…"` de `~/.gitconfig`, donc `git` en ligne de commande les suit aussi ; seuls les fichiers `~/.gitconfig-merathon-*` et leur règle sont modifiés, les règles écrites à la main sont listées et conservées, et une copie de `~/.gitconfig` est gardée avant chaque écriture. Le fetch, le pull, le push, le clone, les sous-modules et LFS utilisent la clé du profil du dossier ; en HTTPS, le token reste choisi d'après l'instance. L'onglet **Comptes** indique le profil du dépôt ouvert, une alerte au-dessus du résumé du commit signale un dépôt qui signerait avec un autre e-mail que son profil, et le clone propose le dossier du profil lié au compte. Les chevauchements de dossiers sont refusés.
- **Configuration SSH** (onglet **Comptes**, clic droit sur un compte → « Configurer SSH… ») : réutilise une clé de `~/.ssh` (`id_ed25519`, `id_ecdsa`, `id_rsa`) ou crée `~/.ssh/id_ed25519`, avec une passphrase en option, sans jamais écraser un fichier existant ; l'enregistre sur le compte GitHub ou GitLab ; vérifie l'empreinte du serveur (comparée à celle publiée pour github.com et gitlab.com, à valider soi-même pour une autre instance) ; puis teste la connexion et signale si la clé appartient à un autre compte. Si le token n'a pas le droit d'ajouter des clés (GitHub : scope `write:public_key`), Merathon propose de copier la clé publique et ouvre la page de la forge. Les remotes ne sont pas modifiés : les dépôts en HTTPS continuent d'utiliser le token. `~/.ssh/config` n'est jamais modifié, et un seul compte par hôte est pris en charge pour l'instant. La création de clé fonctionne sans OpenSSH, mais la vérification de la connexion en a besoin.
- **Worktrees** : la section **Worktrees** de la barre latérale liste les copies de travail du dépôt avec leur branche. Le bouton + en crée une sur une nouvelle branche, le menu d'une branche locale l'extrait dans un nouveau worktree (par défaut dans un dossier voisin, `<dépôt>-<branche>`). Un clic ouvre le worktree dans un onglet ; une branche extraite ailleurs ne peut pas être extraite, déplacée ni supprimée, et son menu mène à son worktree. La suppression retire le dossier et prévient s'il reste des modifications ; la branche est conservée. Les sous-modules d'un nouveau worktree s'initialisent depuis son onglet. Le fonctionnement est expliqué dans le **Mémo Git**, rubrique Worktrees. Un nom de branche incompatible avec une branche existante (`toto/a5` quand `toto` existe) est refusé avec un message explicite, à la création comme au renommage.
- **Préférences** (Ctrl+,) : langue de l'interface (français ou anglais, demandée au premier lancement ; à défaut, celle du navigateur ou du système), thème clair, sombre ou celui du système (suivi en direct), taille de toute l'interface de 80 à 200 % (Ctrl+= / Ctrl+- / Ctrl+0), taille du texte du terminal, densité du graphe (compacte, normale, aérée), intervalle de la synchronisation automatique (avec un bouton « Synchroniser maintenant »), notifications des PR / MR par type d'événement et liste des raccourcis clavier. Les réglages s'appliquent immédiatement à toutes les fenêtres.
- **Mémo Git** (menu Merathon → « Mémo Git ») : un aide-mémoire des opérations git, classées par rubrique (modifications, branches, synchronisation, intégration, réécriture de l'historique, stash, tags, worktrees, sous-modules et LFS…). Chaque fiche donne la commande équivalente, ce qu'elle fait, un cas d'usage concret, la marche à suivre dans l'application et, s'il y a lieu, une mise en garde (perte de données, historique réécrit). Une recherche filtre l'ensemble des fiches.
- **Mises à jour automatiques** : au démarrage, l'application vérifie s'il existe une nouvelle release, propose de l'installer en listant les nouveautés de toutes les versions publiées depuis celle installée, puis redémarre (aussi via le menu Merathon → « Rechercher des mises à jour… »). Les paquets sont signés et la signature est vérifiée avant toute installation (AppImage, `.deb`, `.exe`, `.msi`).

### Pull requests et merge requests

Avec un compte GitHub ou GitLab correspondant à un remote du dépôt, les PR (GitHub) et MR (GitLab) se gèrent sans quitter l'application :

- **Liste** : dans la barre latérale du dépôt, sous les branches distantes. Filtres par état (ouvertes, mergées, fermées, toutes) et par personne (les miennes, à relire par moi, assignées à moi). Clic droit : checkout de la branche, ouverture dans le navigateur, marquer comme lue / non lue.
- **Lues et non lues** : une PR jamais ouverte est en gras avec un point bleu ; une fois son détail consulté, elle est grisée. Si elle change ensuite, une étiquette l'indique : `commits` (nouveau push), `commentaires` ou `activité` (relecture, label…). Le badge de la branche porte aussi un point tant qu'une de ses PR n'est pas lue. Ce suivi est mémorisé localement, et oublié dès que la PR est mergée, fermée ou supprimée.
- **Tous les projets** (onglet **Comptes**) : pour chaque compte, les PR / MR **à traiter** (assigné ou relecteur demandé), regroupées par projet, et **les miennes** avec leur état : brouillon, conflits, changements demandés, CI en échec, en attente de relecture ou approuvée, plus une pastille de CI. Elles s'ouvrent dans le même panneau de détail, y compris pour un projet qui n'est pas cloné (l'onglet des fichiers modifiés et le checkout demandent alors d'ouvrir le dépôt).
- **Création** : clic droit sur une branche → **Créer une pull request GitHub…** (ou **merge request GitLab…**) : branche cible, titre, description, relecteurs, assignés, labels, jalon, brouillon, squash et suppression de la branche source (GitLab), avec push préalable de la branche locale si besoin. La description est pré-remplie avec le modèle du dépôt, comme sur la forge : `pull_request_template.md` (dans `.github/`, à la racine ou dans `docs/`) sur GitHub, le modèle « Default » de `.gitlab/merge_request_templates/` (ou celui des réglages du projet) sur GitLab. Les autres modèles se choisissent dans une liste.
- **Lier une issue** (formulaire de création) : taper `#` dans la description propose les issues ouvertes du projet, filtrées par numéro ou par mot du titre, sans tenir compte de la casse ni des accents. Les autres issues, fermées comprises, sont cherchées sur la forge. **Entrée** insère `#12`, **Maj+Entrée** insère `Closes #12`, que GitHub et GitLab comprennent comme « fermer l'issue au merge ». Si le nom de la branche contient un numéro d'issue (`feat/12-…`, `fix/issue-12`, `gh-12`) et que l'issue est ouverte, un bandeau propose **Fermer au merge**.
- **Détail** (clic sur une PR ou sur le badge d'une branche) : description, relecteurs et leur avis, approbations requises (GitLab), statut de chaque job de CI, conversation. La description et les commentaires, y compris ceux des lignes de code, sont affichés en Markdown (tableaux, listes de tâches et HTML courant compris, sans script ni contenu actif), avec les emojis, écrits directement ou en code comme `:tada:`. Les liens s'ouvrent dans le navigateur. Les images ne sont pas chargées, car l'interface n'a aucun accès réseau : chacune devient un lien vers sa source.
- **Insérer un emoji** (description, commentaires, message de commit) : taper `:` suivi d'un mot propose les emojis correspondants, en anglais comme sur la forge (`:rocket`) ou pour les plus courants en français (`:fusee`, `:coeur`), sans tenir compte des accents. **Entrée** ou **Tab** insère l'emoji. Le bouton à droite du champ ouvre un sélecteur avec recherche, emojis récents et catégories.
- **Modifier le titre et la description** (auteur de la PR / MR seulement) : **Modifier**, au-dessus de la description, ouvre un formulaire où `#` propose aussi les issues. **Ctrl+Entrée** enregistre. Sur GitLab, le préfixe « Draft: » n'apparaît pas dans le titre modifiable, et le statut brouillon est conservé. Fermer la fenêtre avec des modifications non enregistrées demande confirmation.
- **Actions** : commenter ; approuver, demander des changements (GitHub) ou retirer son approbation (GitLab) ; passer de brouillon à prête et inversement ; mettre à jour la branche avec la cible (merge sur GitHub, rebase sur GitLab) ; merger selon les modes autorisés par le dépôt (commit de merge, squash, rebase), après confirmation et seulement si la branche n'a pas bougé entre-temps ; fermer ou rouvrir. Quand le merge est bloqué, la raison est affichée (conflits, CI, approbations, brouillon, droits…).
- **Retard sur la branche cible** (dépôt ouvert localement) : à l'ouverture d'une PR, le remote est fetché et le panneau indique si la branche est à jour ou en retard de N commits sur sa cible. **Rebaser sur …** rejoue ses commits au-dessus de la cible, en mémoire : ni la copie de travail ni les branches locales ne bougent. L'historique obtenu est linéaire, sans commits de merge, et les commits déjà présents dans la cible sont retirés, comme avec `git rebase`. En cas de conflit, rien n'est modifié et le panneau propose de faire un checkout de la branche pour rebaser à la main. Sinon, **Force push** remplace la branche distante, avec la sécurité de `git push --force-with-lease` : le push est annulé si quelqu'un a poussé entre-temps. La branche locale du même nom suit si elle était à l'ancienne tête. Indisponible pour une PR venant d'un fork.
- **Fichiers modifiés** : diff de la PR calculé en local avec git, depuis l'ancêtre commun avec la branche cible (un fetch est lancé si des commits manquent). Les commentaires de ligne de la forge s'affichent sous leurs lignes, avec réponse et résolution des fils.
- **Revue** : survoler une ligne puis **+** pour la commenter, tout de suite ou en attente. **Terminer la revue** publie les commentaires en attente avec un commentaire général et un avis (commentaire, approbation, demande de changements sur GitHub). Sur GitHub, la revue est publiée en une seule fois ; sur GitLab, commentaire par commentaire, ceux qui échouent restant en attente.
- **Fils traités par un commit** : quand la branche courante a une PR ouverte, **Lier des fils de revue…** sous le message de commit liste ses commentaires de ligne. Pour chaque fil, on choisit **Répondre** ou **Répondre et résoudre**. Le choix est écrit en trailer à la fin du message (`Resolves-Thread: <id>` ou `Addresses-Thread: <id>`). Après un push depuis Merathon, chaque fil cité par les commits poussés reçoit une réponse « Traité dans `<sha>` » (la forge en fait un lien vers le commit), puis est résolu si demandé. Il n'y a qu'une réponse par fil, même après un rebase et un nouveau push. Les trailers sont conservés par un amend et regroupés à la fin du message par un squash.
- **Fichiers vus** : chaque fichier se coche « vu » au fil de la relecture (passage automatique au suivant), avec un compteur. Ce suivi est mémorisé localement et repart de zéro au push suivant.

Limites : les PR venant d'un fork ne sont pas récupérées par le fetch du remote (leur diff est alors à consulter dans le navigateur), et la liste est limitée aux 50 PR les plus récentes (50 par catégorie dans l'onglet **Comptes**), les fils de commentaires aux 100 premiers. Sur GitHub, un avis de relecture sans commentaire de ligne compte comme `activité`, pas comme commentaire.

### Raccourcis clavier

| Action | Raccourci |
|---|---|
| Ouvrir un dépôt | <kbd>Ctrl</kbd>+<kbd>O</kbd> |
| Nouvel onglet / fermer l'onglet | <kbd>Ctrl</kbd>+<kbd>T</kbd> / <kbd>Ctrl</kbd>+<kbd>W</kbd> |
| Onglet suivant / précédent | <kbd>Ctrl</kbd>+<kbd>Tab</kbd> / <kbd>Ctrl</kbd>+<kbd>Maj</kbd>+<kbd>Tab</kbd> |
| Nouvelle fenêtre | <kbd>Ctrl</kbd>+<kbd>Maj</kbd>+<kbd>N</kbd> |
| Afficher / masquer le terminal et le journal | <kbd>Ctrl</kbd>+<kbd>J</kbd> |
| Agrandir / réduire / taille par défaut | <kbd>Ctrl</kbd>+<kbd>=</kbd> / <kbd>Ctrl</kbd>+<kbd>-</kbd> / <kbd>Ctrl</kbd>+<kbd>0</kbd> |
| Préférences | <kbd>Ctrl</kbd>+<kbd>,</kbd> |
| Rafraîchir le dépôt | <kbd>F5</kbd> |
| Copier / coller dans le terminal | <kbd>Ctrl</kbd>+<kbd>Maj</kbd>+<kbd>C</kbd> / <kbd>Ctrl</kbd>+<kbd>Maj</kbd>+<kbd>V</kbd> |

Quand le terminal a le focus, les touches vont au shell (Ctrl+R, Ctrl+W, Échap…).

Le code de l'application se trouve dans le dossier [`git-client/`](git-client/).

## Choix techniques

Un client Git de bureau doit être **rapide sur de gros historiques**, **sûr** (il manipule des tokens et des dépôts qu'on ne connaît pas toujours), **léger** (il reste ouvert toute la journée, à côté de l'IDE) et **multiplateforme**. Chaque brique a été choisie pour l'une de ces contraintes.

### Tauri 2 plutôt qu'Electron

- **Léger** : Tauri utilise le moteur web du système (WebKitGTK sous Linux, WebView2 sous Windows) au lieu d'embarquer Chromium et Node.js. Le paquet `.deb` pèse environ 8 Mo, quand une application Electron dépasse souvent les 80 Mo. La mémoire consommée au repos est aussi bien plus faible, ce qui compte pour un outil qu'on ne ferme jamais.
- **Sûr par construction** : le webview n'a aucun accès au système. Il ne peut appeler que les commandes Rust déclarées une à une, avec les permissions listées dans `capabilities/`. Une faille dans l'interface ne donne donc accès ni aux fichiers, ni au réseau, ni aux tokens (voir [Sécurité](#sécurité)).
- **Livré clé en main** : installeurs Linux et Windows, mises à jour signées, multi-fenêtres et boîtes de dialogue natives sont fournis par Tauri et ses plugins, sans outillage maison.

### Rust et libgit2 (`git2`) pour le moteur Git

- **Pas d'analyse de la sortie de `git`** : beaucoup de clients lancent la commande `git` et lisent son texte, qui varie selon la version, la langue et la configuration. libgit2 donne un accès direct et typé aux objets, à l'index et aux références : statut, diff, graphe, rebase ou patch ligne par ligne sont calculés sans intermédiaire.
- **Performance** : lire des milliers de commits ou calculer un diff se fait en Rust natif, hors du thread de l'interface (`spawn_blocking`). L'interface reste fluide pendant un fetch ou un rebase.
- **Sécurité face aux dépôts inconnus** : libgit2 n'exécute ni hooks, ni filtres, ni commandes définies dans la configuration d'un dépôt. Cloner et ouvrir un dépôt malveillant ne lance donc rien. Le seul appel à `git` (pour Git LFS, qui n'existe pas dans libgit2) neutralise explicitement ces mécanismes.
- **Fiabilité du code** : le typage strict de Rust et la gestion d'erreurs explicite (`Result`, `thiserror`) évitent les plantages au milieu d'une opération qui modifie le dépôt. Les opérations sensibles (rebase interactif, merge, patch) sont couvertes par des tests sur de vrais dépôts temporaires.
- **Tokens côté Rust uniquement** : les appels aux API GitHub / GitLab (`ureq` + `rustls`) et le stockage dans le trousseau du système (`keyring`) sont faits dans le backend. Le token n'est jamais transmis à l'interface.

### React 19, TypeScript et Vite pour l'interface

- **Une interface très interactive** : graphe, diff, staging, revue de PR, menus contextuels, glisser-déposer du rebase interactif… React, avec ses composants et son rendu déclaratif, est fait pour ces écrans qui changent en permanence.
- **TypeScript** : les données échangées avec Rust (commits, statut, PR…) sont typées des deux côtés (`src/types/`). Une incohérence se voit à la compilation, pas chez l'utilisateur.
- **Vite** : rechargement à chaud instantané en développement et build optimisé pour la production.
- **Graphe dessiné dans un `<canvas>`, et seulement sa partie visible** : les lignes et les points de l'historique ne créent pas un élément DOM chacun, le défilement reste fluide quelle que soit la taille du graphe affiché.

### Zustand pour l'état, Tailwind pour le style

- **Zustand** : un état global simple, sans le cérémonial de Redux. Chaque onglet de dépôt garde son état (sélection, diff, brouillon de commit) et chaque composant ne se réabonne qu'à ce qu'il affiche, ce qui limite les rendus inutiles.
- **Tailwind CSS** : le style est écrit à côté du composant, avec des couleurs et des tailles cohérentes. Le CSS livré ne contient que les classes réellement utilisées.

### Le reste de l'outillage

- **xterm.js + `portable-pty`** : un vrai terminal (le même moteur que celui de VS Code) relié à un pseudo-terminal natif, sous Linux comme sous Windows.
- **Vitest, ESLint (SonarJS), Clippy, `cargo test`, `npm audit` / `cargo audit`** : la même chaîne de vérification en local et en CI, à chaque push.
- **Conventional Commits et releases automatiques** : la version, le changelog, les paquets signés et la mise à jour automatique découlent des messages de commit, sans étape manuelle.

### Les compromis assumés

- **Moteur web du système** : WebKitGTK et WebView2 ne rendent pas exactement pareil. L'interface évite donc les fonctionnalités web trop récentes, et la CI fait tourner les tests sous Linux et sous Windows.
- **libgit2 ne couvre pas tout Git** : Git LFS passe par la commande `git` (qui doit alors être installée), et certaines options avancées de Git n'ont pas d'équivalent.
- **Deux langages** : Rust et TypeScript demandent deux compétences. En échange, chacun fait ce qu'il fait le mieux : Rust la sécurité et la performance, TypeScript l'interface.

## Prérequis pour le développement

- **Node.js** 22.12+ et npm
- **Rust** stable (via [rustup](https://rustup.rs/))
- Les dépendances système de Tauri :

  **Linux (Debian/Ubuntu)**

  ```bash
  sudo apt-get update
  sudo apt-get install -y \
    pkg-config libssl-dev libgit2-dev libdbus-1-dev \
    libwebkit2gtk-4.1-dev libgtk-3-dev \
    libayatana-appindicator3-dev librsvg2-dev
  ```

  **Windows** : Microsoft C++ Build Tools et WebView2 (préinstallé sur Windows 10/11).

- Optionnel : [git](https://git-scm.com) et [git-lfs](https://git-lfs.com) dans le `PATH` pour les dépôts utilisant Git LFS.
  Voir la [doc Tauri](https://v2.tauri.app/start/prerequisites/) pour les autres plateformes.

## Sécurité

- **Tokens** : stockés dans le trousseau du système ; ils ne quittent jamais le backend Rust (les appels aux API GitHub / GitLab, REST comme GraphQL, sont faits côté Rust, l'interface n'a pas accès aux tokens). L'interface ne peut demander que des lectures, créations et modifications : toute requête de suppression (`DELETE`) est refusée côté Rust, et les chemins d'API sont validés pour ne viser que le serveur du compte. Sans trousseau disponible, repli sur un fichier `tokens.json` (droits 600) avec un avertissement.
- **Envoi des identifiants** : uniquement au serveur du compte et en HTTPS (pas après une redirection vers un autre hôte, pas à un serveur LFS tiers déclaré par un dépôt). Les instances doivent être en HTTPS (HTTP accepté seulement pour `localhost`).
- **Dépôts non fiables** : libgit2 n'exécute aucune commande définie par un dépôt ; les rares appels à `git` (Git LFS) imposent leurs réglages (pas de hooks, fsmonitor, helpers ou filtres définis par la configuration locale du dépôt).
- **Interface** : CSP stricte (scripts locaux uniquement, aucun accès réseau depuis le webview), `freezePrototype`, chemins de fichiers validés côté Rust (pas de sortie du dépôt).
- **Terminal intégré** : il lance le shell de l'utilisateur, avec ses droits, comme un terminal classique ; ses processus sont arrêtés à la fermeture de l'onglet ou de la fenêtre.
- **Dépendances** : `npm audit` et `cargo audit` exécutés à chaque CI.

## Connexion OAuth

La connexion par navigateur utilise le *device flow* : l'application affiche un code à saisir sur la forge. Elle ne contient aucun secret, mais a besoin de l'identifiant client d'une application OAuth enregistrée :

- **GitHub** : *Settings → Developer settings → OAuth Apps → New OAuth App*, cocher **Enable Device Flow** (l'URL de callback n'est pas utilisée).
- **GitLab** (gitlab.com ou instance ≥ 17.2) : *Préférences → Applications*, application **non confidentielle**, scopes `api`, `read_user`, `write_repository`.

L'identifiant se saisit dans le formulaire d'ajout de compte (il est mémorisé par instance), ou se fournit par variable d'environnement, lue au lancement de l'application puis, à défaut, intégrée au build :

```bash
export MERATHON_GITHUB_CLIENT_ID=Ov23li...
export MERATHON_GITLAB_CLIENT_ID=abc123...
npm run tauri dev     # à lancer depuis ce même terminal
```

En CI, le workflow de release intègre au binaire les variables (ou secrets) de dépôt `MERATHON_GITHUB_CLIENT_ID` et `MERATHON_GITLAB_CLIENT_ID` (les anciens noms `GIT_CLIENT_…` restent acceptés, au lancement comme au build).

Les tokens GitLab expirent au bout de 2 h : ils sont renouvelés automatiquement grâce au refresh token.

## Lancer en local

```bash
cd git-client
npm install
npm run tauri dev
```

`npm run tauri dev` démarre le serveur Vite sur `http://localhost:1420` puis compile et ouvre l'application Tauri. Le premier lancement est long (compilation des crates Rust) ; les suivants sont incrémentaux. Le frontend se recharge à chaud, et les modifications du code Rust déclenchent une recompilation automatique.

> Le port 1420 doit être libre (`strictPort` est activé dans `vite.config.ts`).

> Pour utiliser l'application sur son propre dépôt (rebase, merge…), passer par la version installée ou lancer le mode dev depuis un worktree séparé (`git worktree add ../merathon-dev main`) : un conflit écrit des marqueurs `<<<<<<<` dans les sources que Vite compile, et l'application en cours de développement ne démarre plus.

## Tests et vérifications

Depuis `git-client/` :

```bash
npx tsc --noEmit      # vérification TypeScript
npm run lint          # ESLint : règles TypeScript, SonarJS et hooks React
npx vitest run        # tests frontend (Vitest + Testing Library)
npm run check:i18n    # traductions : aussi lancé par npm run build, qu'il fait échouer s'il en manque
```

Un nouveau texte de l'interface s'écrit `tr("Texte français")`, avec sa traduction dans `src/i18n/en.ts` ; côté Rust, `tr!("Texte français", "English text")`.

Depuis `git-client/src-tauri/` :

```bash
cargo clippy -- -D warnings   # lint Rust
cargo test                    # tests Rust
```

Ce sont les mêmes étapes que la CI (`.github/workflows/ci.yml`).

## Build de production

```bash
cd git-client
npm run tauri build
```

Les installeurs sont générés dans `git-client/src-tauri/target/release/bundle/` (`.deb` / `.AppImage` sous Linux, `.msi` / `.exe` sous Windows).

## Intégration continue et releases

- **Sur les pull requests** : tests Rust et frontend sous Linux, lint, audit des dépendances, et serveur du NAS (tests, interface, assemblage du paquet `.spk`) (`.github/workflows/ci.yml`). Un nouveau push annule les tests du précédent, et une PR qui ne modifie que de la documentation (`*.md`, `docs/`) ne les lance pas. Une PR qui touche au code propre à Android lance aussi le parcours sur émulateur (`android-e2e.yml`). Les tests sous Windows tournent au merge, avec la release, ou sur une PR en lui posant l'étiquette `tests-windows` (`ci-windows.yml`).
- **À chaque merge sur `main`** (`.github/workflows/release.yml`) :
  1. les mêmes tests, sous Linux et Windows, et, **en parallèle**, le calcul de la prochaine version et la génération des paquets ;
  2. calcul de la version d'après les messages de commit depuis le dernier tag ([Conventional Commits](https://www.conventionalcommits.org)) :
     - `feat!:` ou `BREAKING CHANGE:` → version majeure,
     - `feat:` → version mineure,
     - `fix:`, `perf:`, `refactor:`, `build:` ou message libre → correctif,
     - uniquement `docs:`, `ci:`, `test:`, `chore:`, `style:` ou `build(deps-dev):` (dépendances de développement) → pas de release ;
     - les commits de merge (« Merge pull request … ») sont ignorés : seuls comptent ceux de la branche fusionnée ;
  3. génération des paquets Linux (`.deb`, `.AppImage`), Windows (`.msi`, `.exe`), Android (`.apk` arm64 signé) et NAS (`.spk` x86_64 et ARM 64 bits, interface web pour la recette SynoCommunity, image Docker sur `ghcr.io`) avec la nouvelle version appliquée (`package.json`, `package-lock.json`, `Cargo.toml`, `Cargo.lock`, `tauri.conf.json`), pendant que les tests tournent ; rien n'est encore publié ;
  4. seulement si **les tests et tous les paquets** réussissent : commit `chore(release): vX.Y.Z` sur `main`, tag `vX.Y.Z` et release GitHub, publiée automatiquement. Le commit de version est vérifié identique aux fichiers dont les paquets ont été générés. Si un test ou une plateforme échoue, rien n'est tagué ni publié ; seul le NAS fait exception : son échec n'empêche pas la release du bureau et d'Android, qui paraît alors sans ses paquets. La release publie aussi `packages.json`, la source de paquets à ajouter dans le Centre de paquets de DSM.

La branche `main` étant protégée, le commit de version est poussé avec le secret `RELEASE_TOKEN` : un token autorisé à contourner la protection (GitHub App ou token *fine-grained* limité à ce dépôt, permission « Contents : read and write »).

Pour prévenir les utilisateurs d'un point particulier d'une version (action à faire après la mise à jour, changement de nom…), ajouter au corps d'un commit une ligne `Release-Note: le message`. Elle est reprise en tête des notes de version, dans une rubrique « À savoir », et s'affiche donc aussi dans la fenêtre de mise à jour de l'application.

Vérifier localement la prochaine version : `node git-client/scripts/version.mjs next`.

Les pull requests du dépôt partent du modèle [`.github/pull_request_template.md`](.github/pull_request_template.md) (type de changement, zone concernée, vérifications de la CI).

Le mode de merge de la pull request compte : avec un **commit de merge** ou un **rebase**, tous les commits de la branche sont analysés ; avec un **squash**, seul le titre de la pull request l'est (le préfixer par `feat:` ou `fix:` pour déclencher une release).

Les mises à jour automatiques reposent sur une clé de signature dédiée : la clé publique est dans `tauri.conf.json` (`plugins > updater > pubkey`), la clé privée et son mot de passe dans les secrets `TAURI_SIGNING_PRIVATE_KEY` et `TAURI_SIGNING_PRIVATE_KEY_PASSWORD`. Le build signe chaque paquet et publie `latest.json`, le manifeste que l'application consulte. **Si la clé privée est perdue, les versions installées ne pourront plus être mises à jour** : la conserver dans un gestionnaire de mots de passe.

## Structure

```
git-client/
├── branding/            # Sources du logo et de l'icône (SVG) et signature J6N
├── src/                 # Frontend React
│   ├── components/      # UI : Toolbar, TabBar, Sidebar, StagingPanel, BottomPanel (terminal / journal),
│   │                    # PreferencesDialog, GitMemoDialog, DiffViewer, ConflictViewer, PullRequest* (liste,
│   │                    # création, revue, fichiers modifiés), MyPullRequests (PR de tous les projets)…
│   ├── graph/           # Rendu du graphe de commits
│   ├── store/           # État global (Zustand) : dépôt affiché, onglets, journal, réglages, PR lues…
│   ├── ipc/commands.ts  # Appels aux commandes Tauri (et inscription au journal)
│   ├── lib/             # Actions git, synchronisation périodique, état des PR, terminaux (xterm.js),
│   │                    # commandes du journal, plan de squash, commentaires de revue, fils liés aux commits,
│   │                    # fichiers vus, motifs .gitignore, contenu du mémo git…
│   └── api/             # Clients GitHub / GitLab (PR / MR, revues, CI, modèles) et interface commune
└── src-tauri/           # Backend Rust
    ├── macros/          # Macro #[command] : une commande sert à Tauri et au serveur du NAS
    └── src/
        ├── lib.rs       # Enregistrement des commandes Tauri
        ├── host.rs      # Hôte des commandes : Tauri (bureau, Android) ou serveur du NAS
        ├── server/      # Serveur du NAS (merathon-server) : HTTP, WebSocket, authentification, opérations réseau en file
        ├── commands.rs  # Commandes exposées au frontend (réseau hors thread UI)
        ├── accounts.rs  # Comptes GitHub / GitLab et stockage des tokens
        ├── forge.rs     # Appels aux API GitHub / GitLab (REST, GraphQL) avec le token du compte
        ├── oauth.rs     # Connexion OAuth (device flow) et renouvellement des tokens
        ├── terminal.rs  # Terminal intégré (pseudo-terminal, shell de l'utilisateur)
        ├── window.rs    # Gestion multi-fenêtres
        └── git/         # Opérations Git (git2) : status, diff (dont diff de PR), patch (hunks), history, merge, rebase,
                         # interactive (rebase -i), stash, submodule, lfs, remote, auth…
packaging/               # NAS : paquet Synology (.spk), recette SynoCommunity (spksrc), image Docker
tools/                   # Tests de bout en bout Android, enregistrement de la démo
```

## Licence

Distribué sous licence [MIT](LICENSE). La police [Noto Color Emoji](https://github.com/googlefonts/noto-emoji) embarquée pour l'affichage des emojis est distribuée sous licence [SIL Open Font License 1.1](git-client/public/fonts/NotoColorEmoji-OFL.txt).
