// Pilotage de Merathon sur un appareil Android (émulateur) : adb pour les gestes, le protocole DevTools (CDP) de la
// WebView pour lire l'interface. Un APK de debug expose sa WebView en CDP ; un APK de release, non.
import { execFileSync } from "node:child_process";
import { writeFileSync } from "node:fs";

export const PKG = "fr.byj6n.merathon";
/** Paquet des classes Kotlin (namespace), distinct de l'identifiant de l'application. */
export const CODE_PKG = "com.gitclient.app";
export const ACTIVITY = `${PKG}/${CODE_PKG}.MainActivity`;
const CDP_PORT = Number(process.env.E2E_CDP_PORT ?? 9333);

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** Appareil momentanément injoignable (vu en CI) : la commande n'a pas été exécutée, elle peut être relancée. */
const OFFLINE = /device offline|device '.*' not found|no devices\/emulators found/;

/** Redirections de ports ouvertes (`adb reverse` / `adb forward`), par sens et port d'écoute. */
const redirections = new Map();

export function adb(...args) {
  for (let attempt = 1; ; attempt++) {
    try {
      const out = execFileSync("adb", args, { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim();
      if (args[0] === "reverse" || args[0] === "forward") {
        if (args[1] === "--remove-all") {
          for (const [key, r] of redirections) if (r[0] === args[0]) redirections.delete(key);
        } else if (args[1] === "--remove") redirections.delete(`${args[0]} ${args[2]}`);
        else if (args.length === 3) redirections.set(`${args[0]} ${args[1]}`, args);
      }
      return out;
    } catch (e) {
      if (attempt === 3 || !OFFLINE.test(`${e.stderr ?? ""}${e.message ?? ""}`)) throw e;
      process.stderr.write(`(adb : appareil hors ligne, nouvel essai de « adb ${args.join(" ")} »)\n`);
      execFileSync("adb", ["wait-for-device"], { stdio: "ignore", timeout: 60000 });
      // Une reconnexion efface les redirections : sans elles, l'application ne joint plus les serveurs de test.
      for (const r of redirections.values()) execFileSync("adb", r, { stdio: "ignore" });
    }
  }
}

/**
 * Rétablit les redirections `adb reverse` disparues : une reconnexion d'adb entre deux commandes les efface sans
 * qu'aucune ne signale d'erreur.
 */
export function ensureReverse() {
  const open = adb("reverse", "--list");
  for (const r of redirections.values()) {
    if (r[0] !== "reverse" || open.includes(` ${r[1]} ${r[2]}`)) continue;
    process.stdout.write(`(redirection ${r[1]} perdue par adb, rétablie) `);
    adb(...r);
  }
}

/**
 * Fenêtre système d'Android au premier plan : « … isn't responding » (ANR) ou « … has stopped » d'une autre application
 * (vu en CI : com.google.android.googlesdksetup sur l'image google_apis). Elle reçoit les gestes d'adb à la place de
 * Merathon, alors que la lecture de l'interface (CDP) ne la voit pas.
 */
const SYSTEM_DIALOG = /Application (Not Responding|Error)/;

function focusedWindow() {
  return adb("shell", "dumpsys", "window").split("\n").find((l) => l.includes("mCurrentFocus")) ?? "";
}

/**
 * Ferme une fenêtre système qui recouvrirait Merathon : Retour vaut « Attendre » (ANR) ou « Fermer » (erreur), et ne
 * touche pas à l'interface de Merathon puisque celle-ci n'a pas le focus. Renvoie le nombre de fenêtres fermées.
 */
export async function dismissSystemDialogs() {
  let closed = 0;
  for (let window = focusedWindow(); SYSTEM_DIALOG.test(window); window = focusedWindow()) {
    if (closed === 5) throw new Error(`fenêtre système toujours au premier plan : ${window.trim()}`);
    process.stdout.write(`(fenêtre système fermée : ${window.match(/Application [^}]*/)?.[0] ?? window.trim()}) `);
    adb("shell", "input", "keyevent", "KEYCODE_BACK");
    closed++;
    await sleep(800);
  }
  return closed;
}

/** Attend que `fn` renvoie une valeur vraie ; échoue avec `what` après `timeout` ms. */
export async function waitUntil(fn, { timeout = 20000, interval = 300, what = "condition" } = {}) {
  const end = Date.now() + timeout;
  let last;
  for (;;) {
    try {
      const value = await fn();
      if (value) return value;
    } catch (e) {
      last = e;
    }
    if (Date.now() > end) throw new Error(`délai dépassé : ${what}${last ? ` (${last.message ?? last})` : ""}`);
    await sleep(interval);
  }
}

// Exécuté dans la page : éléments visibles dont un libellé (aria-label, title, texte, placeholder, <label>)
// vaut `want`, ou commence par `want` (« ^ » en tête) ; « css: » pour un sélecteur. Le plus petit d'abord.
const FINDER = String.raw`
(want, within, n) => {
  const visible = (e) => { const b = e.getBoundingClientRect(); const s = getComputedStyle(e); return b.width > 0 && b.height > 0 && s.visibility !== "hidden"; };
  // Conteneur : le dernier visible (fenêtre du dessus, panneau affiché sur mobile).
  const root = within ? [...document.querySelectorAll(within)].filter(visible).pop() : document;
  if (!root) return null;
  let els;
  if (want.startsWith("css:")) els = [...root.querySelectorAll(want.slice(4))].filter(visible);
  else {
    const prefix = want.startsWith("^");
    const text = prefix ? want.slice(1) : want;
    const labels = (e) => [e.getAttribute("aria-label"), e.getAttribute("title"), e.innerText, e.textContent, e.placeholder,
      ...[...(e.labels ?? [])].map((l) => l.textContent)].filter(Boolean).map((x) => x.trim());
    const all = [...root.querySelectorAll("button,a,[role=button],[role=menuitem],[role=tab],[role=option],[role=checkbox],label,summary,li,input,select,textarea,span,div,td,p,strong,b,h1,h2,h3,h4")].filter(visible);
    els = all.filter((e) => labels(e).some((l) => (prefix ? l.startsWith(text) : l === text)));
    const area = (e) => { const b = e.getBoundingClientRect(); return b.width * b.height; };
    els.sort((a, b) => area(a) - area(b));
    els = els.filter((e, i) => !els.slice(0, i).some((o) => e.contains(o)));
  }
  return els[n] ?? null;
}`;

export class App {
  constructor(ws) {
    this.ws = ws;
    this.id = 0;
    this.pending = new Map();
    ws.onmessage = (m) => {
      const d = JSON.parse(m.data);
      this.pending.get(d.id)?.(d);
      this.pending.delete(d.id);
    };
  }

  /** (Re)lance l'application et se connecte à sa WebView. */
  static async launch() {
    adb("shell", "am", "force-stop", PKG);
    // Juste après l'installation ou un « pm clear », Android peut ignorer le lancement (vu en local) : relancé toutes les 5 s.
    let started = 0;
    const pid = await waitUntil(() => {
      if (Date.now() - started > 5000) {
        adb("shell", "am", "start", "-n", ACTIVITY);
        started = Date.now();
      }
      return adb("shell", "pidof", PKG);
    }, { timeout: 40000, what: "processus de l'application" });
    const socket = `webview_devtools_remote_${pid}`;
    await waitUntil(() => adb("shell", "cat", "/proc/net/unix").includes(socket), { what: "WebView en mode débogage (APK de debug ?)" });
    try {
      adb("forward", "--remove", `tcp:${CDP_PORT}`);
    } catch {
      // pas de redirection précédente
    }
    adb("forward", `tcp:${CDP_PORT}`, `localabstract:${socket}`);
    const page = await waitUntil(async () => {
      const list = await (await fetch(`http://localhost:${CDP_PORT}/json`)).json();
      return list.find((p) => p.type === "page");
    }, { what: "page de la WebView" });
    const ws = new WebSocket(page.webSocketDebuggerUrl);
    await new Promise((resolve, reject) => {
      ws.onopen = resolve;
      ws.onerror = reject;
    });
    const app = new App(ws);
    await waitUntil(() => app.eval("return document.readyState === 'complete' && !!document.querySelector('header')"), { what: "interface chargée" });
    return app;
  }

  close() {
    this.ws.close();
  }

  send(method, params = {}) {
    return new Promise((resolve) => {
      const id = ++this.id;
      this.pending.set(id, resolve);
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }

  /** Évalue le corps d'une fonction asynchrone dans la page et renvoie son résultat (JSON). */
  async eval(body) {
    const r = await this.send("Runtime.evaluate", { expression: `(async () => { ${body} })()`, awaitPromise: true, returnByValue: true });
    if (r.result?.exceptionDetails) throw new Error(r.result.exceptionDetails.exception?.description ?? "erreur dans la page");
    return r.result?.result?.value;
  }

  /** Centre de l'élément en pixels de l'écran, après l'avoir fait défiler à l'écran. */
  async locate(want, { within = null, nth = 0 } = {}) {
    return this.eval(`
      const e = (${FINDER})(${JSON.stringify(want)}, ${JSON.stringify(within)}, ${nth});
      if (!e) return null;
      e.scrollIntoView({ block: "center", inline: "nearest" });
      await new Promise((r) => setTimeout(r, 200));
      const b = e.getBoundingClientRect();
      return { x: Math.round((b.left + b.width / 2) * devicePixelRatio), y: Math.round((b.top + b.height / 2) * devicePixelRatio) };`);
  }

  /**
   * Point à toucher, ou null tant que le toucher risquerait d'être perdu : élément désactivé, encore en mouvement (défilement,
   * panneau qui glisse, liste rafraîchie) ou recouvert par un autre (notification, fond d'une fenêtre). Le toucher d'un vrai doigt
   * irait alors ailleurs ; c'est la cause des échecs intermittents vus en CI (« Tout indexer », « Push » sans effet).
   */
  async target(want, { within = null, nth = 0 } = {}) {
    return this.eval(`
      const e = (${FINDER})(${JSON.stringify(want)}, ${JSON.stringify(within)}, ${nth});
      if (!e) return null;
      const control = e.closest("button,input,select,textarea,[role=button],[role=menuitem],[role=tab],[role=option],[role=checkbox]");
      if (control && (control.disabled || control.getAttribute("aria-disabled") === "true")) return null;
      e.scrollIntoView({ block: "center", inline: "nearest" });
      await new Promise((r) => setTimeout(r, 200));
      const a = e.getBoundingClientRect();
      await new Promise((r) => setTimeout(r, 150));
      const b = e.getBoundingClientRect();
      if (Math.abs(a.left - b.left) > 1 || Math.abs(a.top - b.top) > 1 || Math.abs(a.width - b.width) > 1 || Math.abs(a.height - b.height) > 1) return null;
      const x = b.left + b.width / 2, y = b.top + b.height / 2;
      // elementFromPoint ignore, comme le doigt, les éléments en pointer-events: none.
      const hit = document.elementFromPoint(x, y);
      // Le texte trouvé peut être un libellé masqué (sr-only) dans le bouton : tout point du bouton qui le porte convient.
      if (!hit || !(e.contains(hit) || hit.contains(e) || e.control === hit || control?.contains(hit))) return null;
      return { x: Math.round(x * devicePixelRatio), y: Math.round(y * devicePixelRatio) };`);
  }

  /** Touche l'élément (vrai geste, via adb), en l'attendant au besoin : visible, activé, immobile et non recouvert. */
  async tap(want, options = {}) {
    const at = await waitUntil(() => this.target(want, options), { timeout: options.timeout ?? 15000, what: `élément « ${want} » (activé, immobile, non recouvert)` });
    await dismissSystemDialogs();
    adb("shell", "input", "tap", String(at.x), String(at.y));
    await sleep(options.settle ?? 400);
  }

  /**
   * Touche l'élément puis attend `effect`. Un toucher resté sans effet est rejoué (trois essais au plus, tracés dans le journal),
   * seulement si `retryIf` l'autorise (par défaut : l'élément est toujours là) et qu'aucune erreur n'est affichée : une vraie
   * erreur de l'application fait échouer l'étape au lieu d'être masquée par un nouvel essai.
   */
  async tapUntil(want, effect, { what = `effet du toucher sur « ${want} »`, wait = 8000, retryIf = null, ...options } = {}) {
    for (let attempt = 1; ; attempt++) {
      await this.tap(want, options);
      try {
        return await waitUntil(effect, { timeout: wait, what });
      } catch (e) {
        const error = await this.eval(`return [...document.querySelectorAll("[role=alert]")].map((a) => a.textContent.trim()).filter(Boolean).join(" | ");`);
        if (error) throw new Error(`${e.message} ; erreur affichée : ${error}`);
        const retry = retryIf ? await retryIf() : await this.locate(want, options);
        if (!retry) return waitUntil(effect, { timeout: 30000, what }); // l'action a démarré : elle est seulement lente
        if (attempt === 3) throw e;
        process.stdout.write(`(toucher sans effet sur « ${want} », essai ${attempt + 1}) `);
      }
    }
  }

  async longPress(want, options = {}) {
    const at = await waitUntil(() => this.target(want, options), { what: `élément « ${want} »` });
    await dismissSystemDialogs();
    adb("shell", "input", "swipe", String(at.x), String(at.y), String(at.x), String(at.y), "900");
    await sleep(600);
  }

  /** Saisit du texte à l'emplacement du curseur (comme le clavier, accents compris). */
  async type(text) {
    await this.send("Input.insertText", { text });
  }

  /** Touche le champ, remplace son contenu par `text`. */
  async fill(want, text, options = {}) {
    // Le formulaire peut encore bouger au moment du toucher : le focus est vérifié avant de saisir.
    const focused = () => this.eval(`
      const e = (${FINDER})(${JSON.stringify(want)}, ${JSON.stringify(options.within ?? null)}, ${options.nth ?? 0});
      const a = document.activeElement;
      return !!e && (a === e || e.contains(a) || e.control === a);`);
    for (let attempt = 0; ; attempt++) {
      await this.tap(want, options);
      if (await focused()) break;
      if (attempt === 2) throw new Error(`champ « ${want} » sans le focus après le toucher`);
    }
    await this.eval("const e = document.activeElement; if (e && 'select' in e) e.select(); return true;");
    await this.type(text);
  }

  /** Ferme le clavier (sans toucher à l'interface). */
  async blur() {
    await this.eval("document.activeElement?.blur(); return true;");
    await sleep(300);
  }

  text() {
    return this.eval("return document.body.innerText;");
  }

  async waitText(pattern, { timeout = 20000 } = {}) {
    const test = (t) => (typeof pattern === "string" ? t.includes(pattern) : pattern.test(t));
    return waitUntil(async () => test(await this.text()), { timeout, what: `texte ${pattern}` });
  }

  /**
   * Premier lancement : valide la langue proposée (français) et attend que la fenêtre se ferme. Un toucher perdu (fenêtre
   * système passée devant) laissait la fenêtre ouverte sur l'écran d'accueil, et l'étape suivante échouait.
   */
  async chooseLanguage() {
    const open = async () => (await this.text()).includes("Langue / Language");
    if (!(await open())) return;
    // Tant que rien n'est choisi, l'interface suit la langue de l'appareil : anglais sur un émulateur par défaut.
    await this.tapUntil("Français", async () => (await this.text()).includes("Continuer"), { what: "passage de l'interface en français", within: "[role=dialog]" });
    await this.tapUntil("Continuer", async () => !(await open()), { what: "fermeture du choix de la langue", within: "[role=dialog]" });
  }

  /** Commande Tauri, comme l'interface l'appelle. */
  invoke(cmd, args) {
    return this.eval(`return await window.__TAURI_INTERNALS__.invoke(${JSON.stringify(cmd)}, ${JSON.stringify(args)});`);
  }
}

export function screenshot(file) {
  const png = execFileSync("adb", ["exec-out", "screencap", "-p"], { maxBuffer: 64 * 1024 * 1024 });
  writeFileSync(file, png);
}
