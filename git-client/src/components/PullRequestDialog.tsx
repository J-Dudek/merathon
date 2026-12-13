import { ArrowRight, X } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { openUrl } from "../lib/openExternal";
import { useRepoStore } from "../store/useRepoStore";
import { confirmAction, useUiStore } from "../store/useUiStore";
import { useCelebrationStore } from "../store/useCelebrationStore";
import { useNewYearStore } from "../store/useNewYearStore";
import { forgeClient } from "../api/forge";
import { push } from "../ipc/commands";
import { errorMessage } from "../lib/actions";
import { pullRequestTitle } from "../lib/branches";
import type { ForgeAccount, ForgeIssue, ForgeMilestone, ForgeUser, PrTemplate, PullRequestOptions } from "../types/forge";
import { Button, Modal, inputClass } from "./Modal";
import { CLOSING_KEYWORD, addClosingRef, closesIssue, issueNumberFromBranch } from "../lib/issueRefs";
import { IssueRefTextarea } from "./IssueRefTextarea";
import { TagPicker, UserPicker } from "./UserPicker";
import { tr, LIST_SEPARATOR } from "../i18n";

/** Pull request à préparer : branche source, projet visé et, pour une branche locale, de quoi la pousser avant. */
export interface PullRequestTarget {
  account: ForgeAccount;
  /** Chemin du projet sur la forge : "owner/repo" ou "group/sub/repo". */
  projectPath: string;
  /** Remote local correspondant au projet. */
  remoteName: string;
  /** Nom de la branche sur le remote. */
  sourceBranch: string;
  /** Branche locale à pousser avant la création (absente pour une branche distante). */
  localBranch?: string;
  /** La branche locale n'est pas publiée ou a des commits en avance. */
  needsPush?: boolean;
}

const labelClass = "text-[10px] font-bold uppercase tracking-widest text-[var(--color-muted)]";

export function PullRequestDialog({ target, onClose }: { target: PullRequestTarget; onClose: () => void }) {
  const { account, projectPath, remoteName, sourceBranch } = target;
  const isGitHub = account.provider === "github";
  const noun = isGitHub ? tr("pull request") : tr("merge request");
  const forgeName = isGitHub ? "GitHub" : "GitLab";
  const repoPath = useRepoStore((s) => s.repoPath);
  const branches = useRepoStore((s) => s.branches);
  const notify = useUiStore((s) => s.notify);

  const [options, setOptions] = useState<PullRequestOptions | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [targetBranch, setTargetBranch] = useState("");
  const [title, setTitle] = useState(() => pullRequestTitle(sourceBranch));
  const [description, setDescription] = useState("");
  const [templates, setTemplates] = useState<PrTemplate[]>([]);
  /** Modèle choisi ("" : aucun). */
  const [templateName, setTemplateName] = useState("");
  /** Description à jour, lue à l'arrivée des modèles : on ne remplace pas ce qui a déjà été saisi. */
  const descriptionRef = useRef(description);
  useEffect(() => {
    descriptionRef.current = description;
  }, [description]);
  const [draft, setDraft] = useState(false);
  const [assignees, setAssignees] = useState<ForgeUser[]>([]);
  const [reviewers, setReviewers] = useState<ForgeUser[]>([]);
  const [labels, setLabels] = useState<string[]>([]);
  const [milestone, setMilestone] = useState<ForgeMilestone | null>(null);
  const [squash, setSquash] = useState(false);
  const [removeSource, setRemoveSource] = useState(false);
  const [pushFirst, setPushFirst] = useState(!!target.needsPush);
  const [openAfter, setOpenAfter] = useState(true);
  const [creating, setCreating] = useState(false);
  /** Issues ouvertes du projet, proposées après un « # » dans la description. */
  const [issues, setIssues] = useState<ForgeIssue[]>([]);
  /** Issue ouverte évoquée par le nom de la branche (« feat/123-… »), proposée à la fermeture au merge. */
  const [branchIssue, setBranchIssue] = useState<ForgeIssue | null>(null);
  const [branchIssueDismissed, setBranchIssueDismissed] = useState(false);

  useEffect(() => {
    let cancelled = false;
    forgeClient(account)
      .getPullRequestOptions(projectPath)
      .then((o) => {
        if (cancelled) return;
        setOptions(o);
        setTargetBranch((current) => current || o.defaultBranch);
        setSquash(o.squashDefault);
        setRemoveSource(o.removeSourceBranchDefault);
      })
      .catch((e) => !cancelled && setLoadError(errorMessage(e)));
    return () => {
      cancelled = true;
    };
  }, [account, projectPath]);

  // Modèle de description du projet : celui que la forge applique d'office pré-remplit la description, si elle est vide.
  useEffect(() => {
    let cancelled = false;
    forgeClient(account)
      .getPullRequestTemplates(projectPath)
      .then(({ templates: list, defaultName }) => {
        if (cancelled) return;
        setTemplates(list);
        const initial = list.find((t) => t.name === defaultName);
        if (!initial || descriptionRef.current.trim()) return;
        setTemplateName(initial.name);
        setDescription(initial.content);
      })
      .catch(() => {}); // sans modèle, la description reste libre
    return () => {
      cancelled = true;
    };
  }, [account, projectPath]);

  useEffect(() => {
    let cancelled = false;
    const client = forgeClient(account);
    const wanted = issueNumberFromBranch(sourceBranch);
    client
      .getIssues(projectPath)
      .catch(() => [] as ForgeIssue[]) // sans issues, la description reste libre
      .then(async (list) => {
        if (cancelled) return;
        setIssues(list);
        if (wanted === null) return;
        // Hors des issues chargées (les plus récentes), on la cherche par son numéro.
        const found = list.find((i) => i.number === wanted)
          ?? (await client.searchIssues(projectPath, String(wanted)).catch(() => []))[0];
        if (!cancelled && found?.number === wanted && found.state === "open") setBranchIssue(found);
      });
    return () => {
      cancelled = true;
    };
  }, [account, projectPath, sourceBranch]);

  const searchIssues = useCallback((term: string) => forgeClient(account).searchIssues(projectPath, term), [account, projectPath]);

  /** Applique un modèle ; une description déjà modifiée n'est remplacée qu'après confirmation. */
  async function chooseTemplate(name: string) {
    const current = templates.find((t) => t.name === templateName)?.content ?? "";
    if (description.trim() && description !== current && !(await confirmAction(
      tr("Remplacer la description ?"),
      tr("La description saisie sera remplacée par le modèle choisi."),
      true,
    ))) return;
    setTemplateName(name);
    setDescription(templates.find((t) => t.name === name)?.content ?? "");
  }

  // Branches cibles : celles du remote connues localement, plus la branche par défaut du projet.
  const targetBranches = useMemo(() => {
    const prefix = `${remoteName}/`;
    const names = branches
      .filter((b) => b.is_remote && b.name.startsWith(prefix))
      .map((b) => b.name.slice(prefix.length))
      .filter((n) => n !== "HEAD" && n !== sourceBranch);
    if (options && !names.includes(options.defaultBranch)) names.unshift(options.defaultBranch);
    return names;
  }, [branches, remoteName, sourceBranch, options]);

  // On ne se demande pas soi-même en relecture sur GitHub (refusé par l'API).
  const reviewerChoices = useMemo(
    () => (options?.users ?? []).filter((u) => !isGitHub || u.username !== account.username),
    [options, isGitHub, account.username],
  );

  const canCreate = !creating && !!title.trim() && !!targetBranch && targetBranch !== sourceBranch;

  async function handleCreate() {
    if (!canCreate) return;
    setCreating(true);
    try {
      if (pushFirst && target.localBranch && repoPath) {
        useUiStore.getState().setBusy(tr("Push…"));
        try {
          await push(repoPath, { branch: target.localBranch, remote: remoteName });
        } finally {
          useUiStore.getState().setBusy(null);
        }
        useRepoStore.getState().refresh().catch(() => {});
      }
      const { pr, warnings } = await forgeClient(account).createPullRequest(projectPath, {
        sourceBranch,
        targetBranch,
        title: title.trim(),
        description,
        draft,
        assignees,
        reviewers,
        labels,
        milestone,
        squash,
        removeSourceBranch: removeSource,
      });
      const ref = isGitHub ? `#${pr.number}` : `!${pr.number}`;
      notify("success", tr("{value} {ref} créée", { value: isGitHub ? "Pull request" : "Merge request", ref }));
      useCelebrationStore.getState().track("pr");
      useNewYearStore.getState().record();
      if (warnings.length) notify("error", tr("{ref} créée, mais échec pour {list}", { ref, list: warnings.join(LIST_SEPARATOR) }));
      if (openAfter && pr.url) openUrl(pr.url);
      onClose();
    } catch (e) {
      notify("error", errorMessage(e));
    } finally {
      setCreating(false);
    }
  }

  return (
    <Modal title={tr("Nouvelle {noun} {forgeName}", { noun, forgeName })} onClose={() => !creating && onClose()} width="w-[620px]" resizeKey="pull-request-create">
      <div className="p-4 flex flex-col gap-3 min-h-full">
        <div className="flex items-center gap-2 text-xs text-[var(--color-muted)]">
          <span className="px-1.5 py-0.5 rounded bg-overlay/10 text-[var(--color-text)] font-semibold">{forgeName}</span>
          <span className="font-mono truncate">{projectPath}</span>
          <span className="ml-auto truncate">{account.label}</span>
        </div>

        <div className="flex items-end gap-2">
          <label className="flex flex-col gap-1 flex-1 min-w-0">
            <span className={labelClass}>{tr("Branche source")}</span>
            <input className={`${inputClass} font-mono`} readOnly value={sourceBranch} />
          </label>
          <ArrowRight size={14} className="mb-2 shrink-0 text-[var(--color-muted)]" />
          <label className="flex flex-col gap-1 flex-1 min-w-0">
            <span className={labelClass}>{tr("Branche cible")}</span>
            <select className={`${inputClass} font-mono`} value={targetBranch} onChange={(e) => setTargetBranch(e.target.value)}>
              {!targetBranch && <option value="">{tr("Chargement…")}</option>}
              {targetBranches.map((b) => (
                <option key={b} value={b}>{b}</option>
              ))}
            </select>
          </label>
        </div>

        <label className="flex flex-col gap-1">
          <span className={labelClass}>{tr("Titre")}</span>
          <input autoFocus className={inputClass} value={title} onChange={(e) => setTitle(e.target.value)} />
        </label>

        <div className="flex-1 flex flex-col gap-1">
          <div className="flex items-center gap-2">
            <span className={labelClass}>{tr("Description (Markdown)")}</span>
            {templates.length > 0 && (
              <div className="ml-auto w-56 shrink-0">
                <select
                  className={`${inputClass} text-[11px]`}
                  value={templateName}
                  onChange={(e) => chooseTemplate(e.target.value)}
                  aria-label={tr("Modèle de description")}
                  title={tr("Modèles de description définis dans le projet")}
                >
                  <option value="">{tr("Sans modèle")}</option>
                  {templates.map((t) => <option key={t.name} value={t.name}>{t.name}</option>)}
                </select>
              </div>
            )}
          </div>
          {branchIssue && !branchIssueDismissed && !closesIssue(description, branchIssue.number) && (
            <div className="flex items-center gap-2 px-2 py-1 rounded bg-overlay/5 text-[11px] text-[var(--color-muted)]">
              <span className="min-w-0 truncate">
                {tr("La branche évoque l'issue")}{" "}<span className="font-mono">#{branchIssue.number}</span>{" "}
                <span className="text-[var(--color-text)]">{branchIssue.title}</span>
              </span>
              <button
                className="ml-auto shrink-0 text-[var(--color-accent-text)] hover:underline"
                title={tr("Ajoute « {CLOSING_KEYWORD} #{number} » : l'issue sera fermée au merge", { CLOSING_KEYWORD, number: branchIssue.number })}
                onClick={() => setDescription((d) => addClosingRef(d, branchIssue.number))}
              >
                {tr("Fermer au merge")}
              </button>
              <button
                className="shrink-0 hover:text-[var(--color-text)]"
                aria-label={tr("Ignorer la suggestion d'issue")}
                onClick={() => setBranchIssueDismissed(true)}
              >
                <X size={11} />
              </button>
            </div>
          )}
          <IssueRefTextarea
            label={tr("Description")}
            wrapperClassName="flex-1 flex flex-col"
            className={`${inputClass} ${templateName ? "h-56" : "h-28"} flex-auto resize-y font-mono`}
            placeholder={tr("Contexte, changements, comment tester… « # » pour citer une issue, « : » pour un emoji")}
            value={description}
            onChange={setDescription}
            issues={issues}
            search={searchIssues}
          />
        </div>

        {loadError && (
          <p className="text-[11px] text-amber-300 break-words">
            {tr("Membres, labels et jalons indisponibles : {loadError}", { loadError })}
          </p>
        )}
        {!options && !loadError && <p className="text-[11px] text-[var(--color-muted)]">{tr("Chargement des options du projet…")}</p>}

        {options && (
          <div className="grid grid-cols-2 gap-3">
            <UserPicker
              label={isGitHub ? tr("Relecteurs") : "Relecteurs (reviewers)"}
              choices={reviewerChoices}
              value={reviewers}
              onChange={setReviewers}
            />
            <UserPicker
              label={tr("Assignés")}
              choices={options.users}
              value={assignees}
              onChange={setAssignees}
              self={options.users.find((u) => u.username === account.username)}
            />
            <TagPicker
              label="Labels"
              choices={options.labels.map((l) => ({ key: l.name, label: l.name, color: l.color }))}
              value={labels}
              onChange={setLabels}
            />
            <label className="flex flex-col gap-1 min-w-0">
              <span className={labelClass}>{tr("Jalon")}</span>
              <select
                className={inputClass}
                value={milestone?.id ?? ""}
                onChange={(e) => setMilestone(options.milestones.find((m) => String(m.id) === e.target.value) ?? null)}
              >
                <option value="">{tr("Aucun")}</option>
                {options.milestones.map((m) => (
                  <option key={m.id} value={m.id}>{m.title}</option>
                ))}
              </select>
            </label>
          </div>
        )}

        <div className="flex flex-col gap-1.5 pt-1">
          <Check checked={draft} onChange={setDraft}>
            {isGitHub ? tr("Créer en brouillon (draft)") : tr("Marquer comme brouillon (Draft:)")}
          </Check>
          {!isGitHub && (
            <>
              <Check checked={removeSource} onChange={setRemoveSource}>{tr("Supprimer la branche source après le merge")}</Check>
              <Check checked={squash} onChange={setSquash}>{tr("Squasher les commits au merge")}</Check>
            </>
          )}
          {target.localBranch && (
            <Check checked={pushFirst} onChange={setPushFirst}>
              {tr("Pousser {localBranch} sur {remoteName} avant", { localBranch: target.localBranch, remoteName })}
              {target.needsPush && <span className="text-amber-300">{" "}{tr("(commits non publiés)")}</span>}
            </Check>
          )}
          <Check checked={openAfter} onChange={setOpenAfter}>{tr("Ouvrir dans le navigateur après la création")}</Check>
        </div>

        <div className="flex justify-end gap-2 pt-1">
          <Button onClick={onClose} disabled={creating}>{tr("Annuler")}</Button>
          <Button variant="primary" onClick={handleCreate} disabled={!canCreate}>
            {creating ? tr("Création…") : tr("Créer la {noun}", { noun })}
          </Button>
        </div>
      </div>
    </Modal>
  );
}

function Check({ checked, onChange, children }: { checked: boolean; onChange: (v: boolean) => void; children: React.ReactNode }) {
  return (
    <label className="flex items-center gap-2 text-xs text-[var(--color-text)] cursor-pointer">
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      <span>{children}</span>
    </label>
  );
}
