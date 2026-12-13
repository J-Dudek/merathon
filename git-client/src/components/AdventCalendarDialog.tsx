import { useState } from "react";
import { Modal } from "./Modal";
import { ADVENT_DAYS, ADVENT_LAYOUT, adventDay, surpriseOf } from "../lib/advent";
import { loadAdvent, useAdventStore } from "../store/useAdventStore";
import { tr, trn } from "../i18n";

/** Ce qu'une case permet : la revoir, l'ouvrir (jour passé ou jour même), ou rien (jour à venir). */
type CellKind = "opened" | "closed" | "future";

function cellLabel(day: number, kind: CellKind, today: boolean): string {
  if (kind === "opened") return tr("Revoir la case {day}", { day });
  if (kind === "future") return tr("Case {day} : patience, elle s'ouvrira le {day} décembre", { day });
  return today ? tr("Ouvrir la case {day}, celle du jour", { day }) : tr("Ouvrir la case {day}", { day });
}

function Cell({ day, kind, today, selected, swinging, onPick }: {
  day: number;
  kind: CellKind;
  today: boolean;
  selected: boolean;
  /** Ouverte à l'instant : la porte pivote encore. */
  swinging: boolean;
  onPick: (day: number) => void;
}) {
  const label = cellLabel(day, kind, today);
  const ring = selected ? "ring-2 ring-amber-400" : "";
  return (
    <button
      type="button"
      onClick={() => onPick(day)}
      aria-disabled={kind === "future" || undefined}
      aria-current={selected || undefined}
      aria-label={label}
      title={label}
      className={`advent-cell relative aspect-square rounded-lg ${ring} ${today && kind !== "opened" ? "advent-today" : ""} ${
        kind === "future" ? "cursor-not-allowed opacity-45 saturate-50" : ""
      }`}
    >
      {/* Derrière la porte : la surprise, visible une fois la case ouverte. */}
      {kind === "opened" && (
        <span className="absolute inset-0 rounded-lg bg-gradient-to-br from-red-800 to-emerald-900 flex items-center justify-center shadow-inner">
          <span className={`text-2xl leading-none ${swinging ? "advent-cell-gift" : ""}`}>{surpriseOf(day).emoji}</span>
          <span className="absolute left-1 top-0.5 text-[9px] font-semibold text-amber-200/90 tabular-nums">{day}</span>
        </span>
      )}
      {(kind !== "opened" || swinging) && (
        <span
          className={`absolute inset-0 rounded-lg border-2 border-amber-400/70 bg-gradient-to-br from-red-700 to-red-900 flex items-center justify-center ${
            swinging ? "advent-cell-door" : ""
          }`}
        >
          <span className="text-lg font-bold text-amber-300 tabular-nums drop-shadow">{day}</span>
          <span className="absolute right-1 top-1/2 -translate-y-1/2 w-1 h-1 rounded-full bg-amber-300" />
        </span>
      )}
    </button>
  );
}

/**
 * Calendrier de l'Avent ouvert depuis le menu : les cases des jours passés restées fermées et celle du jour
 * s'ouvrent d'un clic, celles déjà ouvertes se revoient, celles à venir restent fermées.
 */
export function AdventCalendarDialog({ onClose }: { onClose: () => void }) {
  const open = useAdventStore((s) => s.open);
  // Date figée à l'ouverture : la fenêtre laissée ouverte à minuit garde le même calendrier.
  const [now] = useState(() => new Date());
  const today = adventDay(now) ?? 0;
  const [opened, setOpened] = useState(() => new Set(loadAdvent(now).opened));
  const [selected, setSelected] = useState<number | null>(() => (opened.has(today) ? today : null));
  const [swinging, setSwinging] = useState<number | null>(null);
  const closed = Array.from({ length: today }, (_, i) => i + 1).filter((d) => !opened.has(d)).length;

  function kindOf(day: number): CellKind {
    if (opened.has(day)) return "opened";
    return day <= today ? "closed" : "future";
  }

  function pick(day: number) {
    if (day > today) return;
    if (!opened.has(day)) {
      setOpened(new Set(open(day, now).opened));
      setSwinging(day);
    }
    setSelected(day);
  }

  const surprise = selected ? surpriseOf(selected) : null;
  return (
    <Modal title={tr("Calendrier de l'Avent")} onClose={onClose} width="w-[440px]">
      <div className="flex flex-col gap-3 p-4 text-[var(--color-text)]">
        <div className="grid grid-cols-6 gap-1.5" role="group" aria-label={tr("Cases du calendrier de l'Avent")}>
          {ADVENT_LAYOUT.map((day) => (
            <Cell
              key={day}
              day={day}
              kind={kindOf(day)}
              today={day === today}
              selected={day === selected}
              swinging={day === swinging}
              onPick={pick}
            />
          ))}
        </div>

        <div aria-live="polite" className="min-h-20 flex items-center gap-3 px-3 py-2 rounded-lg bg-shade/10 border border-overlay/10">
          {surprise && selected ? (
            <>
              <span key={selected} className="advent-cell-gift text-4xl leading-none shrink-0">{surprise.emoji}</span>
              <div className="flex flex-col gap-0.5 min-w-0">
                <span className="text-[11px] uppercase tracking-wider text-[var(--color-muted)]">{tr("{day} décembre", { day: selected })}</span>
                <p className="text-sm">{surprise.message}</p>
              </div>
            </>
          ) : (
            <p className="text-xs text-[var(--color-muted)]">
              {closed > 0
                ? tr("Choisis une case : celles des jours passés et celle d'aujourd'hui s'ouvrent, les suivantes attendront leur jour.")
                : tr("Choisis une case pour revoir sa surprise. Les suivantes attendront leur jour.")}
            </p>
          )}
        </div>

        <span className="text-[11px] text-[var(--color-muted)] text-center tabular-nums">
          {trn(opened.size, "{n} case ouverte sur {total}", "{n} cases ouvertes sur {total}", { total: ADVENT_DAYS })}
          {closed > 0 && ` · ${trn(closed, "{n} case à ouvrir", "{n} cases à ouvrir")}`}
        </span>
      </div>
    </Modal>
  );
}
