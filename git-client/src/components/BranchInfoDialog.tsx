import { useEffect, useState } from "react";
import { branchOrigin } from "../ipc/commands";
import { errorMessage } from "../lib/actions";
import { copyText } from "../lib/clipboard";
import type { BranchInfo, BranchOrigin, OriginCommit } from "../types/git";
import { Modal } from "./Modal";
import { tr, locale } from "../i18n";

const formatDate = (seconds: number) => new Date(seconds * 1000).toLocaleString(locale, { dateStyle: "long", timeStyle: "short" });

const RELATIVE_UNITS: [Intl.RelativeTimeFormatUnit, number][] = [
  ["year", 31_536_000], ["month", 2_592_000], ["day", 86_400], ["hour", 3600], ["minute", 60],
];

/** Ancienneté dans la plus grande unité entière : « il y a 3 jours ». */
function formatAge(seconds: number): string {
  const elapsed = Math.max(0, Date.now() / 1000 - seconds);
  const [unit, length] = RELATIVE_UNITS.find(([, size]) => elapsed >= size) ?? ["minute", 60];
  return new Intl.RelativeTimeFormat(locale, { numeric: "auto" }).format(-Math.floor(elapsed / length), unit);
}

/** Origine d'une branche (d'où, par qui, depuis quand) et son dernier commit. */
export function BranchInfoDialog({ path, branch, onClose }: { path: string; branch: BranchInfo; onClose: () => void }) {
  const [origin, setOrigin] = useState<BranchOrigin | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    branchOrigin(path, branch.name, branch.is_remote)
      .then((o) => !cancelled && setOrigin(o))
      .catch((e) => !cancelled && setError(errorMessage(e)));
    return () => {
      cancelled = true;
    };
  }, [path, branch.name, branch.is_remote]);

  return (
    <Modal title={tr("Informations sur la branche")} onClose={onClose} width="w-[480px]">
      <div className="p-4 flex flex-col gap-3">
        <p className="text-sm font-semibold text-[var(--color-text)] break-all select-text">{branch.name}</p>
        {error && <p className="text-xs text-red-400 break-words">{error}</p>}
        {!origin && !error && <p className="text-xs text-[var(--color-muted)]">{tr("Chargement…")}</p>}
        {origin && <Details origin={origin} />}
      </div>
    </Modal>
  );
}

function Details({ origin }: { origin: BranchOrigin }) {
  const estimated = origin.parent_estimated || origin.created_estimated;
  return (
    <>
      <dl className="flex flex-col gap-3 text-xs">
        <Field label={tr("Tirée de")}>
          {origin.parent ? <Value estimated={origin.parent_estimated}>{origin.parent}</Value> : <Unknown />}
          {origin.base && <CommitLine commit={origin.base} />}
        </Field>
        <Field label={tr("Créée par")}>
          {origin.created_by ? <Value estimated={origin.created_estimated}>{origin.created_by}</Value> : <Unknown />}
        </Field>
        <Field label={tr("Créée le")}>
          {origin.created_at !== null ? <Value estimated={origin.created_estimated}><When seconds={origin.created_at} /></Value> : <Unknown />}
        </Field>
        <Field label={tr("Dernier commit")}>
          <When seconds={origin.last_commit.timestamp} />
          <CommitLine commit={origin.last_commit} />
        </Field>
      </dl>
      {estimated && (
        <p className="text-[11px] text-[var(--color-muted)]">
          {tr("Git n'enregistre pas l'origine d'une branche : sans trace de sa création sur ce poste, elle est estimée d'après l'historique (branche la plus proche, auteur et date du premier commit propre).")}
        </p>
      )}
    </>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex gap-3">
      <dt className="w-28 shrink-0 text-[var(--color-muted)]">{label}</dt>
      <dd className="flex-1 min-w-0 flex flex-col gap-0.5 text-[var(--color-text)] break-words select-text">{children}</dd>
    </div>
  );
}

function Value({ estimated, children }: { estimated: boolean; children: React.ReactNode }) {
  return (
    <span>
      {children}
      {estimated && <span className="text-[var(--color-muted)]"> {tr("(estimation)")}</span>}
    </span>
  );
}

function Unknown() {
  return <span className="text-[var(--color-muted)]">{tr("Inconnu")}</span>;
}

function When({ seconds }: { seconds: number }) {
  return <span>{formatDate(seconds)} <span className="text-[var(--color-muted)]">({formatAge(seconds)})</span></span>;
}

function CommitLine({ commit }: { commit: OriginCommit }) {
  return (
    <span className="text-[11px] text-[var(--color-muted)]">
      <button
        className="font-mono text-[var(--color-accent-text)] hover:underline"
        title={tr("Copier le hash complet")}
        aria-label={tr("{short_hash}, copier le hash complet", { short_hash: commit.short_hash })}
        onClick={() => copyText(commit.hash)}
      >
        {commit.short_hash}
      </button>{" "}
      {commit.summary} · {commit.author}
    </span>
  );
}
