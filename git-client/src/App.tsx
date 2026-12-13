import { useEffect, useRef, useState } from "react";
import { exit, onBackButtonPress } from "@tauri-apps/api/app";
import { browserTabShortcut } from "./lib/tabShortcuts";
import { currentWindowLabel, setViewZoom } from "./lib/nativeWindow";
import { Toolbar } from "./components/Toolbar";
import { MobileNav, type MobilePane } from "./components/MobileNav";
import { TabBar } from "./components/TabBar";
import { BottomPanel } from "./components/BottomPanel";
import { Sidebar } from "./components/Sidebar";
import { AccountsPanel } from "./components/AccountsPanel";
import { CommitGraph } from "./graph/CommitGraph";
import { StagingPanel } from "./components/StagingPanel";
import { CommitDetails } from "./components/CommitDetails";
import { CompareDetails } from "./components/CompareDetails";
import { CenterDiff } from "./components/CenterDiff";
import { FolderPicker } from "./components/FolderPicker";
import { Welcome } from "./components/Welcome";
import { Dialog } from "./components/Dialog";
import { LanguageChooser } from "./components/LanguageChooser";
import { Toasts } from "./components/Toasts";
import { Celebration, DevCelebrationButton } from "./components/Celebration";
import { AdventCalendar, DevAdventButton } from "./components/AdventCalendar";
import { DevNewYearButton, NewYearWishes } from "./components/NewYearWishes";
import { openContextMenuFromKeyboard } from "./lib/keyboardContextMenu";
import { useRepoStore } from "./store/useRepoStore";
import { useAccountsStore } from "./store/useAccountsStore";
import { useAdventStore } from "./store/useAdventStore";
import { defaultSideWidths, fitSideWidths, SIDE_LIMITS, useUiStore, type Side } from "./store/useUiStore";
import { persistTabSession, useTabsStore, whenSessionRestored } from "./store/useTabsStore";
import { stepZoom, useDisplayStore } from "./store/useDisplayStore";
import { loadEmojiData } from "./components/EmojiAssist";
import { InteractiveRebaseDialog } from "./components/InteractiveRebaseDialog";
import { AdventCalendarDialog, BlameViewer, CloneDialog, ConflictViewer, FileEditorDialog, GitMemoDialog, PreferencesDialog } from "./components/lazy";
import { openNewWindow, workdirUnwatch, workdirWatch } from "./ipc/commands";
import { debugLog } from "./store/useDebugLogStore";
import { chooseAndOpenRepo as openRepoDialog } from "./lib/repoActions";
import { errorMessage } from "./lib/actions";
import { chooseAndInitRepo, chooseAndOpenRepo, openRepoAt } from "./lib/repoActions";
import { checkForUpdatesOnStartup } from "./lib/updater";
import { hasNativeShell, isAndroid, isMobile, isPhone, isServer } from "./lib/platform";
import { backAction, closeOverlay, overlayOpen, paneAfterCenterChange } from "./lib/androidBack";
import { pullOpenRepos, startAutoSync, syncAndPull } from "./lib/autoSync";
import { usePullToRefresh } from "./lib/usePullToRefresh";
import { PullIndicator } from "./components/PullIndicator";
import { startDebugLogging } from "./lib/debugLog";
import { useIconBadge } from "./lib/iconBadge";
import { usePrWatch } from "./lib/prWatch";
import { openDevtools } from "./ipc/commands";
import { resizeKeyDelta } from "./lib/resizeKeys";
import { tr } from "./i18n";

type LeftTab = "repo" | "accounts";

export default function App() {
  const [leftTab, setLeftTab] = useState<LeftTab>("repo");
  const [showClone, setShowClone] = useState(false);
  // Appareil tactile (Android, iOS) ; seul le téléphone affiche un panneau à la fois, la tablette garde les trois colonnes.
  const device = isMobile();
  const mobile = isPhone();
  const [pane, setPane] = useState<MobilePane>("main");
  const zoom = useDisplayStore((s) => s.zoom);
  const syncInterval = useDisplayStore((s) => s.syncInterval);
  const debugMode = useDisplayStore((s) => s.debugMode);
  const repoPath = useRepoStore((s) => s.repoPath);
  const center = useRepoStore((s) => s.center);
  const selectedCommit = useRepoStore((s) => s.selectedCommit);
  const comparison = useRepoStore((s) => s.comparison);
  const setCenter = useRepoStore((s) => s.setCenter);
  const refresh = useRepoStore((s) => s.refresh);
  const loadAccounts = useAccountsStore((s) => s.load);
  const notify = useUiStore((s) => s.notify);
  const activeTab = useTabsStore((s) => s.activeId);
  const rebaseBase = useUiStore((s) => s.interactiveRebaseBase);
  const preferencesOpen = useUiStore((s) => s.preferencesOpen);
  const setPreferencesOpen = useUiStore((s) => s.setPreferencesOpen);
  const memoOpen = useUiStore((s) => s.memoOpen);
  const fileEditor = useUiStore((s) => s.fileEditor);
  const closeFileEditor = useUiStore((s) => s.closeFileEditor);
  const setMemoOpen = useUiStore((s) => s.setMemoOpen);
  const adventOpen = useAdventStore((s) => s.dialogOpen);
  const setAdventOpen = useAdventStore((s) => s.setDialogOpen);
  const rebaseOnto = useUiStore((s) => s.interactiveRebaseOnto);
  const setRebaseBase = useUiStore((s) => s.setInteractiveRebaseBase);
  // Mobile : tirer vers le bas depuis le haut d'un panneau synchronise puis tire (comme l'actualisation d'une messagerie).
  const panesRef = useRef<HTMLDivElement>(null);
  const uiBusy = useUiStore((s) => s.busy);
  const uiDialog = useUiStore((s) => s.dialog);
  const pull = usePullToRefresh(panesRef, mobile && !!repoPath && !uiBusy && !uiDialog && !preferencesOpen && !showClone, syncAndPull);
  const chosenWidths = useUiStore((s) => s.sideWidths);
  // Tablette en portrait : les panneaux latéraux rétrécissent pour laisser le centre lisible.
  const windowWidth = useWindowWidth(device);
  const sideWidths = device && windowWidth ? fitSideWidths(chosenWidths, windowWidth, MIN_CENTER_WIDTH) : chosenWidths;
  const folderPicker = useUiStore((s) => s.folderPicker);
  const paneRef = useRef(pane);
  paneRef.current = pane;

  useEffect(() => {
    loadAccounts().catch((e) => notify("error", tr("Comptes : {error}", { error: errorMessage(e) })));
  }, [loadAccounts, notify]);

  // Pas de menu contextuel natif du webview (Recharger, Inspecter…) hors des champs de saisie.
  useEffect(() => {
    function onContextMenu(e: MouseEvent) {
      const target = e.target as HTMLElement | null;
      if (!target?.closest("input, textarea, [contenteditable=true]")) e.preventDefault();
    }
    window.addEventListener("contextmenu", onContextMenu);
    return () => window.removeEventListener("contextmenu", onContextMenu);
  }, []);

  // Touche Menu ou Maj+F10 : menu contextuel de l'élément qui a le focus.
  useEffect(() => {
    window.addEventListener("keydown", openContextMenuFromKeyboard);
    return () => window.removeEventListener("keydown", openContextMenuFromKeyboard);
  }, []);

  useEffect(() => {
    checkForUpdatesOnStartup();
  }, []);

  // Mobile : choisir un commit (ou en comparer deux) ouvre son détail ; ouvrir un diff ou un autre dépôt ramène au centre.
  useEffect(() => {
    if (mobile && (selectedCommit || comparison)) setPane("right");
  }, [mobile, selectedCommit, comparison]);
  // Un diff ouvert depuis le détail d'un commit (ou « Détails ») y ramène en se refermant, au lieu du graphe.
  const returnPane = useRef<MobilePane | null>(null);
  useEffect(() => {
    if (!mobile) return;
    const next = paneAfterCenterChange({ pane: paneRef.current, returnTo: returnPane.current }, center.kind === "graph");
    returnPane.current = next.returnTo;
    setPane(next.pane);
  }, [mobile, center]);
  useEffect(() => {
    if (!mobile) return;
    returnPane.current = null;
    setPane("main");
  }, [mobile, repoPath, activeTab]);

  // Bouton retour d'Android : ferme ce qui est ouvert, puis revient à l'historique, puis quitte l'application.
  useEffect(() => {
    if (!isAndroid()) return;
    const listener = onBackButtonPress(() => {
      const action = backAction({
        overlayOpen: overlayOpen(),
        centerIsGraph: useRepoStore.getState().center.kind === "graph",
        onHistory: paneRef.current === "main",
      });
      if (action === "close-overlay") closeOverlay();
      else if (action === "show-graph") setCenter({ kind: "graph" });
      else if (action === "show-history") setPane("main");
      else exit().catch(() => {});
    });
    return () => {
      listener.then((l) => l.unregister()).catch(() => {});
    };
  }, [setCenter]);

  // Fetch et PR de chaque dépôt ouvert à intervalle régulier (Préférences) : les changements sont notifiés.
  useEffect(() => startAutoSync(syncInterval), [syncInterval]);

  // Android : au lancement, pull (fast-forward seulement) des dépôts rouverts, une fois les onglets restaurés.
  const launchPulled = useRef(false);
  useEffect(() => {
    if (launchPulled.current || !isAndroid() || currentWindowLabel() !== "main" || !useDisplayStore.getState().pullOnLaunch) return;
    launchPulled.current = true;
    void whenSessionRestored().then(pullOpenRepos);
  }, []);

  // Mode débug (Préférences > À propos) : logs de l'interface et du backend, jusque dans l'onglet « Logs ».
  useEffect(() => (debugMode ? startDebugLogging() : undefined), [debugMode]);

  // Nombre de PR / MR avec du nouveau sur l'icône de l'application (Dock, barre des tâches, lanceur).
  useIconBadge();
  usePrWatch();

  // Taille de l'interface : zoom du webview (net, y compris le graphe dessiné en canvas).
  useEffect(() => {
    if (device) return;
    setViewZoom(zoom).catch((e) => notify("error", tr("Zoom : {error}", { error: errorMessage(e) })));
  }, [zoom, notify, device]);

  // Titre de la page (RGAA 8.6) : le dépôt de l'onglet actif, restitué par les technologies d'assistance.
  useEffect(() => {
    const name = repoPath?.split(/[\\/]/).pop();
    document.title = name ? `${name} — Merathon` : "Merathon — Git Repository Manager";
  }, [repoPath]);

  // Fenêtre ouverte sur un dépôt précis (ex. un sous-module) : voir window.rs.
  // La fenêtre principale rouvre les onglets de la session précédente et les mémorise.
  useEffect(() => {
    const repo = (window as { __MERATHON_OPEN_REPO__?: string | null }).__MERATHON_OPEN_REPO__;
    if (repo) openRepoAt(repo);
    if (currentWindowLabel() === "main") return persistTabSession(!repo);
  }, []);

  // Données des emojis hors du démarrage : chargées une fois l'interface affichée et au repos, pour que le premier « : »
  // propose tout de suite des emojis.
  useEffect(() => {
    const idle = window.requestIdleCallback ?? ((run: () => void) => window.setTimeout(run, 2000));
    idle(() => void loadEmojiData());
  }, []);

  // Les fichiers ont pu changer dans un éditeur externe : on rafraîchit au retour sur la fenêtre,
  // même pendant une opération réseau, qui peut durer longtemps ou ne jamais se terminer.
  // La WebView d'Android n'émet pas `focus` au retour dans l'application, seulement `visibilitychange`.
  useEffect(() => {
    if (!repoPath) return;
    const onFocus = () => {
      refresh().catch(() => {});
    };
    const onVisible = () => {
      if (document.visibilityState === "visible") onFocus();
    };
    window.addEventListener("focus", onFocus);
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      window.removeEventListener("focus", onFocus);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [repoPath, refresh]);

  // Modification faite sans quitter la fenêtre (terminal intégré, éditeur sur un autre écran) : le dépôt est surveillé,
  // le statut et le diff ouvert sont relus sans attendre le retour sur la fenêtre.
  useEffect(() => {
    if (!repoPath) {
      workdirUnwatch().catch(() => {});
      return;
    }
    let active = true;
    workdirWatch(repoPath, (change) => {
      if (!active) return; // signal de l'ancien dépôt, arrivé après le changement d'onglet
      const { refresh, refreshStatus } = useRepoStore.getState();
      (change.refs ? refresh() : refreshStatus()).catch(() => {});
    }).catch((e) => debugLog("error", `workdir_watch: ${errorMessage(e)}`));
    return () => {
      active = false;
    };
  }, [repoPath]);

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      // Dans le terminal intégré, les touches vont au shell (Ctrl+R, Ctrl+W, Échap…).
      if ((e.target as HTMLElement | null)?.closest?.(".xterm")) return;
      if (e.key === "Escape" && !useUiStore.getState().dialog && useRepoStore.getState().center.kind !== "graph") {
        setCenter({ kind: "graph" });
      }
      if (e.key === "F12" && import.meta.env.DEV) openDevtools().catch(() => {});
      if (e.key === "F5" || ((e.ctrlKey || e.metaKey) && e.key === "r")) {
        e.preventDefault();
        refresh().catch((err) => notify("error", errorMessage(err)));
      }
      if (!useUiStore.getState().dialog && windowShortcut(e)) e.preventDefault();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [setCenter, refresh, notify]);

  function leftPane() {
    if (leftTab === "accounts") return <AccountsPanel />;
    return repoPath ? <Sidebar /> : <p className="p-3 text-xs text-[var(--color-muted)] italic">{tr("Aucun dépôt ouvert")}</p>;
  }

  /** Mobile : le panneau actif prend tout l'espace, les autres sont masqués. */
  function paneClass(name: MobilePane): string {
    if (!mobile) return "";
    return pane === name ? "flex-1! w-full! h-auto! min-h-0 border-0!" : "hidden!";
  }

  function rightPaneLabel() {
    if (comparison) return tr("Comparaison");
    return selectedCommit ? tr("Détail du commit") : tr("Modifications en cours");
  }

  function rightPane() {
    if (comparison) return <CompareDetails comparison={comparison} />;
    return selectedCommit ? <CommitDetails commit={selectedCommit} /> : <StagingPanel />;
  }

  function mainPane() {
    if (!repoPath) {
      return (
        <Welcome
          onOpen={chooseAndOpenRepo}
          onInit={chooseAndInitRepo}
          onClone={() => setShowClone(true)}
          onOpenPath={openRepoAt}
        />
      );
    }
    if (center.kind === "diff") return <CenterDiff view={center} />;
    if (center.kind === "conflict") return <ConflictViewer path={center.path} />;
    if (center.kind === "blame") return <BlameViewer view={center} />;
    return <CommitGraph />;
  }

  return (
    // Mobile : `clip` plutôt que `hidden`, qu'un focus ou un scrollIntoView peut encore faire défiler (page décalée sur le côté).
    <div
      className={`flex flex-col h-screen w-screen overflow-hidden max-[760px]:overflow-y-auto max-[760px]:overflow-x-hidden ${device ? "overflow-clip!" : ""}`}
      // Tablette : pas de barre de navigation en bas, la marge de la barre de gestes d'Android est ajoutée ici.
      style={device ? { paddingTop: "env(safe-area-inset-top)", paddingBottom: mobile ? undefined : "env(safe-area-inset-bottom)" } : undefined}
    >
      {/* Lien d'évitement (RGAA 12.7) : premier arrêt de tabulation, visible quand il a le focus. */}
      <a
        href="#contenu"
        onClick={(e) => {
          e.preventDefault();
          // Le graphe (ou la vue centrale) prend le focus : la tabulation reprend depuis le contenu principal.
          const main = document.getElementById("contenu");
          (main?.querySelector<HTMLElement>("[role=listbox], [tabindex='0'], button, input") ?? main)?.focus();
        }}
        className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-[10002] focus:px-3 focus:py-2 focus:rounded focus:bg-[var(--color-bg-elevated)] focus:text-[var(--color-text)] focus:text-xs focus:outline-2 focus:outline-[var(--color-accent)]"
      >
        {tr("Aller au contenu principal")}
      </a>
      <Toolbar
        onClone={() => setShowClone(true)}
        onAccounts={() => {
          setLeftTab("accounts");
          setPane("left");
        }}
      />
      <TabBar />

      {/* Remonté à chaque changement d'onglet : pas de sélection d'un dépôt appliquée à un autre. */}
      {/* Fenêtre étroite ou zoom fort (RGAA 10.4, 10.11) : les panneaux s'empilent et la page défile verticalement. */}
      <div ref={panesRef} key={activeTab} className={`relative flex flex-1 overflow-hidden max-[760px]:flex-col max-[760px]:flex-none max-[760px]:overflow-visible ${mobile ? "flex-col! flex-1! min-h-0 overflow-hidden!" : ""}`}>
        {mobile && <PullIndicator distance={pull.distance} refreshing={pull.refreshing} />}
        <aside
          aria-label={leftTab === "accounts" ? tr("Comptes") : tr("Dépôt : branches, tags et stashes")}
          className={`relative shrink-0 flex flex-col overflow-hidden border-r border-overlay/10 bg-[var(--color-bg-secondary)] max-[760px]:w-full! max-[760px]:h-80 max-[760px]:border-r-0 max-[760px]:border-b ${paneClass("left")}`}
          style={mobile ? undefined : { width: sideWidths.left }}
        >
          <SideResizer side="left" />
          <div role="group" aria-label={tr("Contenu du panneau de gauche")} className="flex shrink-0 border-b border-overlay/10">
            <LeftTabBtn active={leftTab === "repo"} onClick={() => setLeftTab("repo")}>{tr("Dépôt")}</LeftTabBtn>
            <LeftTabBtn active={leftTab === "accounts"} onClick={() => setLeftTab("accounts")}>{tr("Comptes")}</LeftTabBtn>
          </div>
          <div className="flex-1 overflow-hidden">{leftPane()}</div>
        </aside>

        <main id="contenu" tabIndex={-1} className={`flex-1 min-w-0 overflow-hidden flex flex-col bg-[var(--color-bg-primary)] outline-none max-[760px]:flex-none max-[760px]:h-96 ${paneClass("main")}`}>
          <div className="flex-1 min-h-0 overflow-hidden">{mainPane()}</div>
          <BottomPanel />
        </main>

        {repoPath && (
          <aside
            aria-label={rightPaneLabel()}
            className={`relative shrink-0 overflow-hidden border-l border-overlay/10 max-[760px]:w-full! max-[760px]:h-96 max-[760px]:border-l-0 max-[760px]:border-t ${paneClass("right")}`}
            style={mobile ? undefined : { width: sideWidths.right }}
          >
            <SideResizer side="right" />
            {rightPane()}
          </aside>
        )}
      </div>

      {mobile && <MobileNav pane={pane} onChange={setPane} hasRepo={!!repoPath} />}

      {showClone && <CloneDialog onClose={() => setShowClone(false)} />}
      {preferencesOpen && <PreferencesDialog onClose={() => setPreferencesOpen(false)} />}
      {memoOpen && <GitMemoDialog onClose={() => setMemoOpen(false)} />}
      {adventOpen && <AdventCalendarDialog onClose={() => setAdventOpen(false)} />}
      {fileEditor && repoPath && <FileEditorDialog key={repoPath} repoPath={repoPath} initialFile={fileEditor.file} initialLine={fileEditor.line} onClose={closeFileEditor} />}
      {rebaseBase && repoPath && <InteractiveRebaseDialog base={rebaseBase} onto={rebaseOnto} onClose={() => setRebaseBase(null)} />}
      {folderPicker && <FolderPicker />}
      <Dialog />
      <LanguageChooser />
      <Toasts />
      <Celebration />
      <AdventCalendar />
      <NewYearWishes />
      {import.meta.env.DEV && <DevCelebrationButton />}
      {import.meta.env.DEV && <DevAdventButton />}
      {import.meta.env.DEV && <DevNewYearButton />}
    </div>
  );
}

/** Passe à l'onglet suivant (1) ou précédent (-1). */
function cycleTab(direction: 1 | -1) {
  const tabs = useTabsStore.getState();
  const i = tabs.tabs.findIndex((t) => t.id === tabs.activeId);
  const n = tabs.tabs.length;
  tabs.switchTab(tabs.tabs[(i + direction + n) % n].id);
}

/** Largeur minimale laissée à la zone centrale pendant le redimensionnement d'un panneau latéral. */
const MIN_CENTER_WIDTH = 320;

/** Largeur de la fenêtre, suivie seulement si `enabled` (rotation d'une tablette). */
function useWindowWidth(enabled: boolean): number | null {
  const [width, setWidth] = useState(() => (enabled ? window.innerWidth : null));
  useEffect(() => {
    if (!enabled) return;
    const update = () => setWidth(window.innerWidth);
    update();
    window.addEventListener("resize", update);
    return () => window.removeEventListener("resize", update);
  }, [enabled]);
  return width;
}

/** Poignée sur le bord intérieur d'un panneau latéral : tirer pour l'élargir, double-clic pour la largeur par défaut. */
function SideResizer({ side }: { side: Side }) {
  const setSideWidth = useUiStore((s) => s.setSideWidth);
  const sideWidth = useUiStore((s) => s.sideWidths[side]);

  function startResize(e: React.PointerEvent) {
    e.preventDefault();
    const startX = e.clientX;
    // Largeur affichée (réduite sur une tablette en portrait), pas forcément celle enregistrée.
    const startWidth = e.currentTarget.parentElement?.getBoundingClientRect().width || useUiStore.getState().sideWidths[side];
    // Le panneau ne grandit qu'aux dépens de la zone centrale.
    const center = e.currentTarget.parentElement?.parentElement?.querySelector("main")?.clientWidth ?? Infinity;
    const max = startWidth + center - MIN_CENTER_WIDTH;
    const direction = side === "left" ? 1 : -1;
    const move = (ev: PointerEvent) => setSideWidth(side, Math.min(max, startWidth + direction * (ev.clientX - startX)));
    const up = () => {
      document.body.style.cursor = "";
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
    };
    document.body.style.cursor = "col-resize";
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
  }

  // Au clavier : flèches gauche / droite (Maj : pas plus grand), Entrée : largeur par défaut.
  function onKeyDown(e: React.KeyboardEvent) {
    const delta = resizeKeyDelta(e, "x");
    if (e.key === "Enter") setSideWidth(side, defaultSideWidths[side]);
    else if (delta === null) return;
    else setSideWidth(side, useUiStore.getState().sideWidths[side] + (side === "left" ? delta : -delta));
    e.preventDefault();
  }

  return (
    <div
      role="separator"
      aria-orientation="vertical"
      aria-label={side === "left" ? tr("Largeur du panneau de gauche") : tr("Largeur du panneau de droite")}
      aria-valuenow={sideWidth}
      aria-valuemin={SIDE_LIMITS[side].min}
      aria-valuemax={SIDE_LIMITS[side].max}
      tabIndex={0}
      onKeyDown={onKeyDown}
      className={`absolute inset-y-0 ${side === "left" ? "right-0" : "left-0"} w-1 cursor-col-resize z-10 hover:bg-sky-400/40 active:bg-sky-400/60 focus-visible:bg-[var(--color-accent)] outline-none max-[760px]:hidden touch-none [@media(pointer:coarse)]:w-3`}
      onPointerDown={startResize}
      onDoubleClick={() => setSideWidth(side, defaultSideWidths[side])}
      title={tr("Redimensionner (double-clic ou Entrée : largeur par défaut ; flèches au clavier)")}
    />
  );
}

function zoomBy(direction: 1 | -1) {
  const display = useDisplayStore.getState();
  display.update({ zoom: stepZoom(display.zoom, direction) });
}

/** Raccourcis de la fenêtre (avec Ctrl), par touche en minuscules ; "shift+…" quand Maj est enfoncée. */
const SHORTCUTS: Record<string, () => void> = {
  ",": () => useUiStore.getState().setPreferencesOpen(true),
  o: () => openRepoDialog(),
  "shift+n": () => {
    // Pas sur le NAS : dans un navigateur, les onglets de Merathon (et ceux du navigateur) en tiennent lieu.
    if (hasNativeShell()) openNewWindow().catch(() => {});
  },
  "=": () => zoomBy(1),
  "+": () => zoomBy(1),
  "shift++": () => zoomBy(1),
  "-": () => zoomBy(-1),
  "0": () => useDisplayStore.getState().update({ zoom: 1 }),
  j: () => {
    const ui = useUiStore.getState();
    ui.setPanel({ open: !ui.panel.open });
  },
  t: () => useTabsStore.getState().newTab(),
  w: () => {
    const tabs = useTabsStore.getState();
    tabs.closeTab(tabs.activeId);
  },
  tab: () => cycleTab(1),
  "shift+tab": () => cycleTab(-1),
  pagedown: () => cycleTab(1),
  pageup: () => cycleTab(-1),
};

const ZOOM_KEYS = new Set(["=", "+", "-", "0"]);

/** Exécute le raccourci correspondant à la touche ; renvoie vrai s'il y en avait un. */
function windowShortcut(e: KeyboardEvent): boolean {
  // NAS : les onglets passent aussi par Alt, le navigateur gardant Ctrl+T, Ctrl+W, Ctrl+Tab… (voir tabShortcuts).
  const browserTab = browserTabShortcut(e);
  if (browserTab) {
    SHORTCUTS[browserTab]();
    return true;
  }
  if (!e.ctrlKey && !e.metaKey) return false;
  const key = e.key.toLowerCase();
  // NAS : Ctrl+= / - / 0 restent au navigateur, dont le zoom est la seule taille de l'interface (voir setViewZoom).
  if (isServer() && ZOOM_KEYS.has(key)) return false;
  const action = (e.shiftKey && SHORTCUTS[`shift+${key}`]) || SHORTCUTS[key];
  if (!action || (key === "n" && !e.shiftKey)) return false;
  action();
  return true;
}

function LeftTabBtn({ active, onClick, children }: { active: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      onClick={onClick}
      aria-pressed={active}
      className={`flex-1 text-[10px] font-bold uppercase tracking-widest py-2 transition-colors ${
        active
          ? "text-[var(--color-text)] border-b-2 border-[var(--color-accent)]"
          : "text-[var(--color-muted)] hover:text-[var(--color-text)] border-b-2 border-transparent"
      }`}
    >
      {children}
    </button>
  );
}
