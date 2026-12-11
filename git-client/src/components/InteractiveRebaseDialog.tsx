import { ChevronDown, ChevronUp, GripVertical } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { useRepoStore } from "../store/useRepoStore";
import { interactiveRebase, rebaseTodo, type RebaseAction, type RebaseMode } from "../ipc/commands";
import { errorMessage, reportInteractive } from "../lib/actions";
import { Button, Modal, inputClass } from "./Modal";
import type { TodoCommit } from "../types/git";
import { fieldLabel } from "../lib/fieldLabel";
import { isPhone } from "../lib/platform";
import { tr, trn } from "../i18n";

interface Row {
  commit: TodoCommit;
  action: RebaseAction;
  message: string;
}

const ACTIONS: { value: RebaseAction; label: string; hint: string; merge: boolean }[] = [
  { value: "pick", label: tr("Garder"), hint: tr("Conserver le commit tel quel"), merge: true },
  { value: "reword", label: tr("Renommer"), hint: tr("Conserver le commit en changeant son message"), merge: true },
  { value: "edit", label: tr("Modifier"), hint: tr("S'arrêter après ce commit pour le modifier (amend) ou ajouter des commits"), merge: true },
  { value: "squash", label: tr("Fusionner"), hint: tr("Fusionner avec le commit précédent (messages combinés)"), merge: false },
  { value: "fixup", label: "Fixup", hint: tr("Fusionner avec le commit précédent en gardant son message"), merge: false },
  { value: "drop", label: tr("Supprimer"), hint: tr("Retirer le commit de l'historique"), merge: true },
];

export const actionLabel = (action: RebaseAction) => ACTIONS.find((a) => a.value === action)?.label ?? action;

/** Vérifie le plan avant de l'envoyer ; renvoie un message d'erreur ou null. */
export function validatePlan(rows: Pick<Row, "action" | "message">[]): string | null {
  const kept = rows.filter((r) => r.action !== "drop");
  if (kept.length === 0) return tr("Le plan supprime tous les commits : utilise plutôt un reset.");
  if (kept[0].action === "squash" || kept[0].action === "fixup")
    return tr("Le premier commit conservé ne peut pas être fusionné : il n'a pas de commit précédent.");
  if (rows.some((r) => r.action === "reword" && !r.message.trim())) return tr("Un commit à renommer n'a pas de message.");
  return null;
}

/** Déplace l'élément `from` à la position `to`. */
export function moveItem<T>(list: T[], from: number, to: number): T[] {
  if (from === to) return list;
  const next = [...list];
  const [item] = next.splice(from, 1);
  next.splice(to, 0, item);
  return next;
}

/** Même action pour tous les commits, sans changer leur ordre ; les messages repartent de ceux d'origine. */
export function setAllActions<T extends Pick<Row, "action" | "message"> & { commit: { message: string } }>(rows: T[], action: "pick" | "drop"): T[] {
  return rows.map((r) => ({ ...r, action, message: r.commit.message }));
}

function rowsFor(todo: TodoCommit[], mode: RebaseMode): Row[] {
  return todo
    .filter((c) => mode === "preserve" || !c.is_merge)
    .map((commit) => ({ commit, action: "pick" as RebaseAction, message: commit.message }));
}

export function InteractiveRebaseDialog({ base, onto = null, onClose }: { base: string; onto?: string | null; onClose: () => void }) {
  const repoPath = useRepoStore((s) => s.repoPath);
  const info = useRepoStore((s) => s.info);
  const refresh = useRepoStore((s) => s.refresh);
  const [todo, setTodo] = useState<TodoCommit[] | null>(null);
  const [mode, setMode] = useState<RebaseMode>("linear");
  const [rows, setRows] = useState<Row[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [running, setRunning] = useState(false);
  const [dragging, setDragging] = useState<number | null>(null);
  /** Dernier déplacement au clavier, annoncé aux technologies d'assistance. */
  const [moved, setMoved] = useState("");

  function move(i: number, step: -1 | 1) {
    setRows((p) => moveItem(p, i, i + step));
    setMoved(tr("{short_hash} en position {value} sur {length}", { short_hash: rows[i].commit.short_hash, value: i + step + 1, length: rows.length }));
  }
  const listRef = useRef<HTMLDivElement>(null);
  // Téléphone : une liste déroulante (peu de place) ; PC et tablette : des boutons radio, toutes les actions visibles.
  const phone = isPhone();

  useEffect(() => {
    if (!repoPath) return;
    rebaseTodo(repoPath, base)
      .then((list) => {
        setTodo(list);
        setRows(rowsFor(list, "linear"));
      })
      .catch((e) => setError(errorMessage(e)));
  }, [repoPath, base]);

  const merges = useMemo(() => todo?.filter((c) => c.is_merge).length ?? 0, [todo]);
  const canReorder = mode === "linear";

  function switchMode(next: RebaseMode) {
    if (!todo || next === mode) return;
    setMode(next);
    setRows(rowsFor(todo, next));
  }

  function update(i: number, patch: Partial<Row>) {
    setRows((prev) => prev.map((r, j) => (j === i ? { ...r, ...patch } : r)));
  }

  function changeAction(i: number, action: RebaseAction) {
    // Squash : vide = messages combinés ; reword : on part du message actuel.
    update(i, { action, message: action === "squash" ? "" : rows[i].commit.message });
  }

  // Glisser-déposer à la souris : la liste se réordonne pendant le déplacement.
  function onHandleDown(e: React.PointerEvent, i: number) {
    if (!canReorder) return;
    e.preventDefault();
    (e.currentTarget as Element).setPointerCapture?.(e.pointerId);
    setDragging(i);
  }

  function onHandleMove(e: React.PointerEvent) {
    if (dragging === null || !listRef.current) return;
    const items = Array.from(listRef.current.querySelectorAll<HTMLElement>("[data-row]"));
    let target = items.findIndex((el) => {
      const r = el.getBoundingClientRect();
      return e.clientY < r.top + r.height / 2;
    });
    if (target === -1) target = items.length - 1;
    else if (target > dragging) target -= 1;
    if (target !== dragging) {
      setRows((prev) => moveItem(prev, dragging, target));
      setDragging(target);
    }
  }

  function onHandleUp(e: React.PointerEvent) {
    (e.currentTarget as Element).releasePointerCapture?.(e.pointerId);
    setDragging(null);
  }

  const planError = rows.length ? validatePlan(rows) : null;
  const original = useMemo(() => (todo ? rowsFor(todo, mode).map((r) => r.commit.hash) : []), [todo, mode]);
  // Plan identique à l'historique : rien à faire (sauf aplatir des merges en mode linéaire).
  const noop = !onto && rows.every((r, i) => r.action === "pick" && r.commit.hash === original[i]) && (mode === "preserve" || merges === 0);

  async function start() {
    if (!repoPath || planError) return;
    setRunning(true);
    setError(null);
    try {
      const outcome = await interactiveRebase(
        repoPath,
        base,
        rows.map((r) => ({
          hash: r.commit.hash,
          action: r.action,
          message: r.action === "reword" || r.action === "squash" ? r.message : null,
        })),
        mode,
        onto,
      );
      reportInteractive(outcome);
      await refresh();
      onClose();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setRunning(false);
    }
  }

  return (
    <Modal title={tr("Rebase interactif de {value} sur {base}", { value: info?.head_branch ?? "HEAD", base: (onto ?? base).slice(0, 7) })} onClose={() => !running && onClose()} width="w-[760px]">
      <div className="p-4 flex flex-col gap-3">
        {merges > 0 && (
          <div className="flex flex-col gap-1.5 p-2 rounded border border-overlay/10 bg-shade/20">
            <p className="text-[11px] text-[var(--color-text)]">
              {trn(merges, "L'historique contient {n} commit de merge.", "L'historique contient {n} commits de merge.")}
            </p>
            <div className="grid grid-cols-2 gap-1">
              <ModeBtn active={mode === "linear"} onClick={() => switchMode("linear")} title={tr("Aplatir l'historique")}>
                {tr("Les merges disparaissent, leurs commits sont rejoués à la suite. Ordre libre.")}
              </ModeBtn>
              <ModeBtn active={mode === "preserve"} onClick={() => switchMode("preserve")} title={tr("Préserver les merges")}>
                {tr("La forme de l'historique est conservée. Ordre fixe ; les résolutions de conflits des merges sont gardées.")}
              </ModeBtn>
            </div>
          </div>
        )}

        <p className="text-[11px] text-[var(--color-muted)]">
          {tr("Du plus ancien (en haut) au plus récent.")}
          {canReorder ? tr("Réordonne en glissant la poignée ou avec les flèches. ") : ""}
          {tr("Le rebase s'arrête sur un conflit (à résoudre) ou sur un commit « Modifier » ; tu peux l'annuler à tout moment.")}
        </p>

        {!todo && !error && <p className="text-xs text-[var(--color-muted)]">{tr("Chargement…")}</p>}
        {todo && rows.length === 0 && <p className="text-xs text-[var(--color-muted)] italic">{tr("Aucun commit à réécrire.")}</p>}

        <p role="status" className="sr-only">{moved}</p>
        {rows.length > 1 && (
          // Point de départ rapide : tout supprimer puis garder les quelques commits voulus, ou revenir à « tout garder ».
          <div className="flex justify-end gap-3 -mb-1.5">
            <AllBtn disabled={rows.every((r) => r.action === "pick")} onClick={() => setRows((prev) => setAllActions(prev, "pick"))}>
              {tr("Tout garder")}
            </AllBtn>
            <AllBtn disabled={rows.every((r) => r.action === "drop")} onClick={() => setRows((prev) => setAllActions(prev, "drop"))}>
              {tr("Tout supprimer")}
            </AllBtn>
          </div>
        )}
        {rows.length > 0 && (
          <div ref={listRef} role="list" aria-label={tr("Commits à réécrire, du plus ancien au plus récent")} className="flex flex-col border border-overlay/10 rounded divide-y divide-overlay/5 max-h-[50vh] overflow-y-auto">
            {rows.map((row, i) => {
              const editable = row.action === "reword" || row.action === "squash";
              const isMerge = row.commit.is_merge;
              const actions = ACTIONS.filter((a) => !isMerge || a.merge);
              // Téléphone : le message s'aligne sous la liste déroulante ; ailleurs, les boutons radio ont leur propre ligne.
              let noteIndent = "";
              if (phone) noteIndent = canReorder ? "ml-[10rem]" : "ml-[7.5rem]";
              return (
                <div
                  key={row.commit.hash}
                  role="listitem"
                  data-row
                  className={`flex flex-col gap-1 px-2 py-1.5 ${row.action === "drop" ? "bg-shade/20" : ""} ${
                    dragging === i ? "bg-[var(--color-accent)]/15" : ""
                  }`}
                >
                  <div className="flex items-center gap-2">
                    {canReorder && (
                      <>
                        {/* Poignée réservée à la souris : Monter / Descendre font de même au clavier. */}
                        <span
                          aria-hidden
                          title={tr("Glisser pour déplacer")}
                          className="cursor-grab active:cursor-grabbing select-none text-[var(--color-muted)] hover:text-[var(--color-text)] px-0.5 touch-none"
                          onPointerDown={(e) => onHandleDown(e, i)}
                          onPointerMove={onHandleMove}
                          onPointerUp={onHandleUp}
                        >
                          <GripVertical size={14} />
                        </span>
                        <div className="flex">
                          <button className="h-6 w-6 text-[9px] leading-3 text-[var(--color-muted)] hover:text-[var(--color-text)] disabled:opacity-30" disabled={i === 0} onClick={() => move(i, -1)} aria-label={tr("Monter {short_hash}", { short_hash: row.commit.short_hash })}><ChevronUp size={14} className="mx-auto" /></button>
                          <button className="h-6 w-6 text-[9px] leading-3 text-[var(--color-muted)] hover:text-[var(--color-text)] disabled:opacity-30" disabled={i === rows.length - 1} onClick={() => move(i, 1)} aria-label={tr("Descendre {short_hash}", { short_hash: row.commit.short_hash })}><ChevronDown size={14} className="mx-auto" /></button>
                        </div>
                      </>
                    )}
                    {phone && (
                      <ActionSelect row={row} actions={actions} onChange={(action) => changeAction(i, action)} />
                    )}
                    <span className="font-mono text-[11px] text-[var(--color-accent-text)]">{row.commit.short_hash}</span>
                    {isMerge && (
                      <span className="text-[9px] px-1 rounded border border-sky-400/40 text-sky-300 shrink-0">
                        merge<span className="sr-only">{" "}{tr("(commit de fusion)")}</span>
                      </span>
                    )}
                    <span className={`text-xs truncate flex-1 ${row.action === "drop" ? "line-through" : "text-[var(--color-text)]"}`}>
                      {row.commit.summary}
                    </span>
                    <span className="text-[10px] text-[var(--color-muted)] shrink-0">{row.commit.author}</span>
                  </div>
                  {!phone && <ActionRadios row={row} actions={actions} onChange={(action) => changeAction(i, action)} />}
                  {editable && (
                    <textarea
                      rows={row.action === "squash" ? 3 : 2}
                      className={`${inputClass} resize-y ${noteIndent} w-auto!`}
                      placeholder={row.action === "squash" ? tr("Message du commit fusionné (vide : messages combinés)") : tr("Nouveau message")}
                      {...fieldLabel(tr("{value} pour {short_hash}", { value: row.action === "squash" ? tr("Message du commit fusionné") : tr("Nouveau message"), short_hash: row.commit.short_hash }))}
                      value={row.message}
                      onChange={(e) => update(i, { message: e.target.value })}
                    />
                  )}
                </div>
              );
            })}
          </div>
        )}

        {(error || planError) && <p className="text-xs text-red-400 break-words">{error ?? planError}</p>}

        <div className="flex justify-end gap-2">
          <Button onClick={onClose} disabled={running}>{tr("Annuler")}</Button>
          <Button variant="primary" onClick={start} disabled={running || !rows.length || !!planError || noop}>
            {running ? tr("Rebase…") : tr("Lancer le rebase")}
          </Button>
        </div>
      </div>
    </Modal>
  );
}

function AllBtn({ disabled, onClick, children }: { disabled: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      className="text-[11px] text-[var(--color-accent-text)] hover:underline disabled:opacity-40 disabled:no-underline disabled:cursor-default"
      disabled={disabled}
      onClick={onClick}
    >
      {children}
    </button>
  );
}

function ModeBtn({ active, onClick, title, children }: { active: boolean; onClick: () => void; title: string; children: React.ReactNode }) {
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onClick}
      className={`text-left p-2 rounded border transition-colors ${
        active ? "border-[var(--color-accent)]/60 bg-overlay/5" : "border-overlay/10 hover:bg-overlay/5"
      }`}
    >
      <span className={`block text-xs font-semibold ${active ? "text-[var(--color-text)]" : "text-[var(--color-muted)]"}`}>{title}</span>
      <span className="block text-[10px] text-[var(--color-muted)]">{children}</span>
    </button>
  );
}

interface ActionPickerProps {
  row: Row;
  /** Actions permises pour ce commit (un commit de fusion n'a pas toutes les actions). */
  actions: typeof ACTIONS;
  onChange: (action: RebaseAction) => void;
}

/** Choix de l'action d'un commit en liste déroulante (téléphone). */
function ActionSelect({ row, actions, onChange }: ActionPickerProps) {
  return (
    <select
      className="w-28 shrink-0 bg-shade/30 border border-overlay/50 rounded px-1.5 py-1 text-xs text-[var(--color-text)] outline-none focus:border-[var(--color-accent)]/60"
      value={row.action}
      aria-label={tr("Action pour le commit {short_hash}", { short_hash: row.commit.short_hash })}
      title={ACTIONS.find((a) => a.value === row.action)?.hint}
      onChange={(e) => onChange(e.target.value as RebaseAction)}
    >
      {actions.map((a) => (
        <option key={a.value} value={a.value}>{a.label}</option>
      ))}
    </select>
  );
}

/** Choix de l'action d'un commit en boutons radio (PC et tablette) : toutes les actions sont visibles d'un coup d'œil. */
function ActionRadios({ row, actions, onChange }: ActionPickerProps) {
  return (
    <div
      role="radiogroup"
      aria-label={tr("Action pour le commit {short_hash}", { short_hash: row.commit.short_hash })}
      className="flex flex-wrap gap-x-1 gap-y-1 pl-1"
    >
      {actions.map((a) => {
        const checked = row.action === a.value;
        return (
          <label
            key={a.value}
            title={a.hint}
            className={`inline-flex items-center gap-1.5 px-2 py-1 rounded border text-xs cursor-pointer select-none has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-[var(--color-accent)] ${
              checked
                ? "border-[var(--color-accent)]/60 bg-overlay/10 text-[var(--color-text)]"
                : "border-overlay/10 text-[var(--color-muted)] hover:bg-overlay/5 hover:text-[var(--color-text)]"
            }`}
          >
            <input
              type="radio"
              name={`rebase-action-${row.commit.hash}`}
              value={a.value}
              checked={checked}
              onChange={() => onChange(a.value)}
              className="accent-[var(--color-accent)] m-0"
            />
            {a.label}
          </label>
        );
      })}
    </div>
  );
}
