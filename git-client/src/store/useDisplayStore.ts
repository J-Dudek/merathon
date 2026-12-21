import { create } from "zustand";
import { defaultLanguage, LANGUAGES, type Language } from "../i18n";
import { isMobile } from "../lib/platform";

/** Réglages d'affichage, communs à toutes les fenêtres. */
export interface DisplaySettings {
  /** Échelle de toute l'interface (1 = 100 %). */
  zoom: number;
  /** Taille du texte du terminal intégré, en pixels (avant zoom). */
  terminalFontSize: number;
  /** Hauteur des lignes du graphe des commits. */
  density: Density;
  /** Minutes entre deux synchronisations des dépôts ouverts (fetch + PR) ; 0 : désactivée. */
  syncInterval: number;
  /** Thème de couleurs ; « system » suit le réglage clair / sombre du système. */
  theme: ThemePreference;
  /** Langue de l'interface. */
  language: Language;
  /** La langue a été choisie : sinon elle est demandée au démarrage (première installation, ou mise à jour depuis une version sans ce choix). */
  languageChosen: boolean;
  /** Notifications de l'activité des PR / MR à traiter ou ouvertes par moi (relevée à chaque synchronisation). */
  notifications: NotificationSettings;
  /** Android : pull (fast-forward seulement) des dépôts ouverts au lancement de l'application. */
  pullOnLaunch: boolean;
  /** Android : minutes entre deux vérifications des PR / MR quand l'application est fermée (`notifications.background`). */
  backgroundInterval: number;
  /** Mode débug (À propos) : collecte les logs et affiche l'onglet « Logs » du panneau du bas. */
  debugMode: boolean;
  /** Android : SSH avec la clé de l'appareil (Android Keystore), en essai (issue #38). Sans effet sur le bureau. */
  experimentalSsh: boolean;
  /** Du 1er au 24 décembre, la première action du jour ouvre une case du calendrier de l'Avent (animation). */
  adventCalendar: boolean;
}

/** Interrupteur général, puis un réglage par type d'événement. */
export interface NotificationSettings {
  enabled: boolean;
  opened: boolean;
  commits: boolean;
  comments: boolean;
  ci: boolean;
  review: boolean;
  /** Pastille sur l'icône de l'application : nombre de PR / MR avec du nouveau. */
  badge: boolean;
  /** Android : vérifier aussi quand l'application est fermée (tâche WorkManager, voir pr_watch.rs). Désactivé par défaut. */
  background: boolean;
}

export type ThemePreference = "system" | "dark" | "light";
const THEMES: ThemePreference[] = ["system", "dark", "light"];

export type Density = "compact" | "normal" | "comfortable";

export const ROW_HEIGHTS: Record<Density, number> = { compact: 22, normal: 28, comfortable: 36 };
export const ZOOM_STEPS = [0.8, 0.9, 1, 1.1, 1.25, 1.5, 1.75, 2];
export const TERMINAL_FONT_MIN = 9;
export const TERMINAL_FONT_MAX = 24;
/** Intervalles de synchronisation proposés, en minutes (0 : désactivée). */
export const SYNC_INTERVALS = [0, 1, 2, 5, 10, 15, 30, 60];
/** Intervalles de la vérification en arrière-plan (Android), en minutes : WorkManager n'accepte pas moins de 15. */
export const BACKGROUND_INTERVALS = [15, 30, 60, 180];

export const defaultNotifications: NotificationSettings = { enabled: true, opened: true, commits: true, comments: true, ci: true, review: true, badge: true, background: false };

export const defaultDisplay: DisplaySettings = {
  zoom: 1, terminalFontSize: 12, density: isMobile() ? "comfortable" : "normal", syncInterval: 5, theme: "system", language: defaultLanguage, languageChosen: false, notifications: defaultNotifications, debugMode: false,
  backgroundInterval: 30, experimentalSsh: false, pullOnLaunch: true, adventCalendar: true,
};

const KEY = "merathon.display";

/** Palier de zoom suivant (`direction` = 1) ou précédent (-1), borné aux paliers proposés. */
export function stepZoom(current: number, direction: 1 | -1): number {
  if (direction > 0) return ZOOM_STEPS.find((z) => z > current + 1e-6) ?? ZOOM_STEPS[ZOOM_STEPS.length - 1];
  return [...ZOOM_STEPS].reverse().find((z) => z < current - 1e-6) ?? ZOOM_STEPS[0];
}

/** Réglages relus depuis le stockage, valeurs invalides remplacées par les valeurs par défaut. */
export function sanitize(raw: unknown): DisplaySettings {
  const r = (raw ?? {}) as Partial<DisplaySettings>;
  const zoom = typeof r.zoom === "number" && r.zoom >= ZOOM_STEPS[0] && r.zoom <= ZOOM_STEPS[ZOOM_STEPS.length - 1] ? r.zoom : defaultDisplay.zoom;
  const font = typeof r.terminalFontSize === "number" ? Math.round(r.terminalFontSize) : defaultDisplay.terminalFontSize;
  return {
    zoom,
    terminalFontSize: Math.min(TERMINAL_FONT_MAX, Math.max(TERMINAL_FONT_MIN, font)),
    density: r.density && r.density in ROW_HEIGHTS ? r.density : defaultDisplay.density,
    syncInterval: SYNC_INTERVALS.includes(r.syncInterval as number) ? r.syncInterval! : defaultDisplay.syncInterval,
    theme: THEMES.includes(r.theme as ThemePreference) ? r.theme! : defaultDisplay.theme,
    language: LANGUAGES.includes(r.language as Language) ? r.language! : defaultDisplay.language,
    languageChosen: r.languageChosen === true,
    notifications: sanitizeNotifications(r.notifications),
    backgroundInterval: BACKGROUND_INTERVALS.includes(r.backgroundInterval as number) ? r.backgroundInterval! : defaultDisplay.backgroundInterval,
    debugMode: r.debugMode === true,
    experimentalSsh: r.experimentalSsh === true,
    pullOnLaunch: typeof r.pullOnLaunch === "boolean" ? r.pullOnLaunch : defaultDisplay.pullOnLaunch,
    adventCalendar: typeof r.adventCalendar === "boolean" ? r.adventCalendar : defaultDisplay.adventCalendar,
  };
}

function sanitizeNotifications(raw: unknown): NotificationSettings {
  const r = (raw ?? {}) as Partial<Record<keyof NotificationSettings, unknown>>;
  const keys = Object.keys(defaultNotifications) as (keyof NotificationSettings)[];
  return Object.fromEntries(keys.map((k) => [k, typeof r[k] === "boolean" ? r[k] : defaultNotifications[k]])) as unknown as NotificationSettings;
}

function load(): DisplaySettings {
  try {
    const raw = localStorage.getItem(KEY);
    return raw ? sanitize(JSON.parse(raw)) : defaultDisplay;
  } catch {
    return defaultDisplay;
  }
}

interface DisplayStore extends DisplaySettings {
  update: (patch: Partial<DisplaySettings>) => void;
  reset: () => void;
}

export const useDisplayStore = create<DisplayStore>((set, get) => {
  function save(next: DisplaySettings) {
    try {
      localStorage.setItem(KEY, JSON.stringify(next));
    } catch {
      // stockage indisponible : réglages gardés pour la session
    }
    set(next);
  }
  const current = (): DisplaySettings => {
    const { zoom, terminalFontSize, density, syncInterval, theme, language, languageChosen, notifications, backgroundInterval, debugMode, experimentalSsh, pullOnLaunch, adventCalendar } = get();
    return { zoom, terminalFontSize, density, syncInterval, theme, language, languageChosen, notifications, backgroundInterval, debugMode, experimentalSsh, pullOnLaunch, adventCalendar };
  };
  return {
    ...load(),
    update: (patch) => save(sanitize({ ...current(), ...patch })),
    // La langue n'est pas un réglage d'affichage à remettre à zéro : elle reste celle choisie.
    reset: () => {
      const { language, languageChosen } = get();
      save({ ...defaultDisplay, language, languageChosen });
    },
  };
});

// Une autre fenêtre a changé les réglages : on les reprend.
if (typeof window !== "undefined") {
  // Les textes sont traduits au chargement (voir i18n) : changer de langue, ici ou dans une autre fenêtre, recharge la fenêtre.
  useDisplayStore.subscribe((state, previous) => {
    if (state.language !== previous.language) window.location.reload();
  });
  window.addEventListener("storage", (e) => {
    if (e.key === KEY) useDisplayStore.setState(load());
  });
}
