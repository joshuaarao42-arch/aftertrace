"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { api, errorMessage } from "@/lib/api";
import { fmt, timeAgo } from "@/lib/format";
import { useResource, useToast } from "@/lib/hooks";
import type { RunBrief, ScenarioDetail, ScenarioSummary } from "@/lib/types";
import { Badge, Button, ButtonLink, ConfirmDialog, Dialog, ErrorBox, Field, Loading, Notice, Panel, TabPanel, Tabs } from "../ui";
import { GraphEditor } from "./GraphEditor";
import { DecisionsTab, OverviewTab, RelationshipList, ThresholdsTab, VariablesTab } from "./tabs";
import { useScenarioEditor } from "./useScenarioEditor";

type TabId = "overview" | "variables" | "graph" | "decisions" | "thresholds" | "runs";

export function ScenarioEditor({ id }: { id: string }) {
  const editor = useScenarioEditor(id);
  const { detail, draft, dirty, issues, errors, validating, saving, save, run, phase, loadError, load, conflict, discard } = editor;
  const router = useRouter();
  const toast = useToast();
  const [tab, setTab] = useState<TabId>("graph");
  const [branchOpen, setBranchOpen] = useState(false);
  const [branchLabel, setBranchLabel] = useState("");
  const [branchBusy, setBranchBusy] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [dupBusy, setDupBusy] = useState(false);
  const runs = useResource<{ runs: RunBrief[] }>(`/scenarios/${id}/runs`);
  const family = useResource<{ root_id: string; scenarios: ScenarioSummary[] }>(`/scenarios/${id}/family`);

  if (loadError) return <ErrorBox message={loadError} onRetry={load} />;
  if (!detail || !draft) return <Loading label="Loading scenario…" />;

  const s = detail.scenario;
  const canRun = errors.length === 0 && draft.variables.length > 0 && !validating;
  const saveBlocked = errors.some((i) => i.code !== "no_variables");

  const onSave = async () => {
    try {
      await save();
      toast("success", "Scenario saved.");
      family.reload();
    } catch (e) {
      toast("error", errorMessage(e));
    }
  };
  const onRun = async () => {
    try {
      const r = await run();
      toast("success", "Simulation complete.");
      router.push(`/simulations/${r.id}`);
    } catch (e) {
      toast("error", errorMessage(e));
    }
  };
  const onBranch = async () => {
    if (!branchLabel.trim()) return;
    setBranchBusy(true);
    try {
      if (dirty) await save("Saved before branching");
      const r = await api<ScenarioDetail>(`/scenarios/${id}/branch`, { method: "POST", body: { branch_label: branchLabel.trim() } });
      toast("success", `Branch “${branchLabel.trim()}” created. The original is unchanged.`);
      setBranchOpen(false);
      router.push(`/scenarios/${r.scenario.id}`);
    } catch (e) {
      toast("error", errorMessage(e));
    } finally {
      setBranchBusy(false);
    }
  };
  const onDuplicate = async () => {
    setDupBusy(true);
    try {
      const r = await api<ScenarioDetail>(`/scenarios/${id}/duplicate`, { method: "POST", body: {} });
      toast("success", "Duplicate created as an independent scenario.");
      router.push(`/scenarios/${r.scenario.id}`);
    } catch (e) {
      toast("error", errorMessage(e));
    } finally {
      setDupBusy(false);
    }
  };
  const onDelete = async () => {
    setDeleting(true);
    try {
      await api(`/scenarios/${id}`, { method: "DELETE" });
      toast("success", `Deleted “${s.title}”.`);
      router.push("/scenarios");
    } catch (e) {
      toast("error", errorMessage(e));
      setDeleting(false);
    }
  };

  const errorCount = errors.length;
  const warnCount = issues.length - errorCount;
  const tabs: { id: TabId; label: string; count?: number; tone?: "critical" | "neutral" }[] = [
    { id: "graph", label: "Causal graph", count: draft.relationships.length },
    { id: "variables", label: "Variables", count: draft.variables.length },
    { id: "decisions", label: "Decisions", count: draft.decisions.length },
    { id: "thresholds", label: "Thresholds & constraints", count: draft.thresholds.length },
    { id: "overview", label: "Details & settings" },
    { id: "runs", label: "Runs & branches", count: runs.data?.runs.length },
  ];

  return (
    <>
      <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-[12px] text-muted">
            <Link href="/scenarios" className="hover:underline">Scenarios</Link>
            {s.parent_id && <> / branch of <Link href={`/scenarios/${s.parent_id}`} className="text-primary hover:underline">{s.parent_title || "original"}</Link></>}
          </p>
          <h1 className="mt-0.5 flex flex-wrap items-center gap-2 text-[20px] font-semibold tracking-[-0.015em]">
            <span className="truncate">{draft.title || "Untitled scenario"}</span>
            {s.branch_label && <Badge tone="primary">Branch: {s.branch_label}</Badge>}
          </h1>
          <p className="mt-0.5 text-[12.5px] text-muted">
            Version <span className="num">{s.version}</span> · saved {timeAgo(s.updated_at)} ·{" "}
            <Link href={`/scenarios/${id}/history`} className="text-primary hover:underline">Version history</Link>
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <span aria-live="polite" className="text-[12.5px] text-muted">
            {saving ? "Saving…" : dirty ? "Unsaved changes" : "All changes saved"}
          </span>
          {dirty && <Button size="sm" variant="ghost" onClick={discard}>Discard</Button>}
          <Button onClick={onSave} loading={saving && phase === "idle"} disabled={!dirty || saveBlocked}>Save</Button>
          <Button variant="primary" onClick={onRun} loading={phase !== "idle"} disabled={!canRun}
            title={!canRun ? "Fix validation errors before running" : undefined}>
            {phase === "saving" ? "Saving…" : phase === "simulating" ? "Simulating…" : dirty ? "Save & run simulation" : "Run simulation"}
          </Button>
        </div>
      </div>

      {conflict && (
        <div className="mb-3"><Notice tone="critical" title="This scenario was changed elsewhere">Reload to get the latest version. Your unsaved edits will be lost. <Button size="sm" className="ml-2" onClick={load}>Reload</Button></Notice></div>
      )}

      <section aria-label="Validation" className="mb-4">
        {errorCount > 0 ? (
          <Notice tone="critical" title={saveBlocked ? `${errorCount} problem${errorCount > 1 ? "s" : ""} must be fixed before this scenario can be saved or simulated` : "Add at least one variable before simulating"}>
            <ul className="mt-1 list-disc space-y-0.5 pl-4 text-ink">{errors.slice(0, 6).map((i, n) => <li key={n}>{i.message}</li>)}</ul>
            {errorCount > 6 && <p className="mt-1">…and {errorCount - 6} more.</p>}
          </Notice>
        ) : warnCount > 0 ? (
          <details className="rounded-[10px] border border-warning/40 bg-warning-soft px-3.5 py-2.5 text-[13px]">
            <summary className="cursor-pointer font-medium">{warnCount} warning{warnCount > 1 ? "s" : ""} (simulation can still run)</summary>
            <ul className="mt-1.5 list-disc space-y-0.5 pl-5 text-muted">{issues.filter((i) => i.level === "warning").map((i, n) => <li key={n}>{i.message}</li>)}</ul>
          </details>
        ) : draft.variables.length > 0 ? (
          <p className="text-[12.5px] text-positive-ink">✓ {validating ? "Checking…" : "No validation problems. Ready to simulate."}</p>
        ) : null}
      </section>

      <Tabs label="Scenario sections" tabs={tabs} value={tab} onChange={setTab} />
      <div className="pt-4">
        {tab === "graph" && <TabPanel id="graph" className="space-y-4"><GraphEditor editor={editor} /><RelationshipList editor={editor} /></TabPanel>}
        {tab === "variables" && <TabPanel id="variables"><VariablesTab editor={editor} /></TabPanel>}
        {tab === "decisions" && <TabPanel id="decisions"><DecisionsTab editor={editor} /></TabPanel>}
        {tab === "thresholds" && <TabPanel id="thresholds"><ThresholdsTab editor={editor} /></TabPanel>}
        {tab === "overview" && <TabPanel id="overview"><OverviewTab editor={editor} /></TabPanel>}
        {tab === "runs" && (
          <TabPanel id="runs" className="grid gap-4 lg:grid-cols-2">
            <Panel title="Simulation runs" bodyClassName="p-0">
              {runs.loading && !runs.data && <Loading />}
              {runs.data?.runs.length === 0 && <p className="px-4 py-4 text-[13px] text-muted">No runs yet. Select Run simulation to calculate the consequences.</p>}
              <ul className="divide-y divide-border">
                {runs.data?.runs.map((r) => (
                  <li key={r.id}>
                    <Link href={`/simulations/${r.id}`} className="block px-4 py-2.5 hover:bg-bg">
                      <span className="flex justify-between gap-2 text-[13px]"><span className="truncate font-medium">{r.label}</span><span className="shrink-0 text-[12px] text-muted">{timeAgo(r.created_at)}</span></span>
                      <span className="mt-0.5 flex flex-wrap gap-x-3 text-[12px] text-muted">
                        <span>v{r.scenario_version}{r.scenario_version !== s.version ? " (older version)" : ""}</span>
                        {r.summary.outcomes.slice(0, 2).map((o) => <span key={o.key}>{o.name}: <span className="num text-ink">{fmt(o.final, { unit: o.unit })}</span></span>)}
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            </Panel>
            <Panel title="Branches" actions={<Button size="sm" onClick={() => setBranchOpen(true)}>New branch</Button>} bodyClassName="p-0">
              <p className="border-b border-border px-4 py-2.5 text-[12.5px] text-muted">Branches copy this scenario with identical starting conditions so you can change a decision and compare outcomes. The original is never overwritten.</p>
              {family.data && (
                <>
                  <ul className="divide-y divide-border">
                    {family.data.scenarios.map((f) => (
                      <li key={f.id} className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 text-[13px]">
                        <span className="min-w-0">
                          {f.id === id ? <span className="font-medium">{f.branch_label || "Original"} (this scenario)</span> : <Link href={`/scenarios/${f.id}`} className="font-medium text-primary hover:underline">{f.branch_label || "Original"}</Link>}
                          <span className="block text-[12px] text-muted">{f.active_decisions.length ? `Active: ${f.active_decisions.join(", ")}` : "No active decisions"}</span>
                        </span>
                        <span className="text-[12px] text-muted">{f.run_count} run{f.run_count === 1 ? "" : "s"}</span>
                      </li>
                    ))}
                  </ul>
                  {family.data.scenarios.filter((f) => f.last_run_id).length >= 2 && (
                    <div className="border-t border-border px-4 py-3">
                      <ButtonLink size="sm" variant="primary" href={`/compare?runs=${family.data.scenarios.filter((f) => f.last_run_id).slice(0, 4).map((f) => f.last_run_id).join(",")}`}>
                        Compare latest run of each branch
                      </ButtonLink>
                    </div>
                  )}
                </>
              )}
            </Panel>
            <Panel title="Scenario actions" className="lg:col-span-2">
              <div className="flex flex-wrap gap-2">
                <Button onClick={() => setBranchOpen(true)}>Create branch</Button>
                <Button onClick={onDuplicate} loading={dupBusy}>Duplicate as new scenario</Button>
                <ButtonLink href={`/scenarios/${id}/history`}>Version history</ButtonLink>
                <Button variant="danger" onClick={() => setDeleteOpen(true)}>Delete scenario</Button>
              </div>
            </Panel>
          </TabPanel>
        )}
      </div>

      <Dialog open={branchOpen} onClose={() => setBranchOpen(false)} title="Create a branch"
        footer={<><Button onClick={() => setBranchOpen(false)}>Cancel</Button><Button variant="primary" loading={branchBusy} disabled={!branchLabel.trim()} onClick={onBranch}>Create branch</Button></>}>
        <form onSubmit={(e) => { e.preventDefault(); onBranch(); }}>
          <p className="mb-3 text-muted">The branch starts as an exact copy{dirty ? " of this scenario including your unsaved changes (they will be saved first)" : ""}. Change its decisions or settings, run it, then compare.</p>
          <Field label="Branch name" htmlFor="branch-label" hint="For example: Alternative decision, Delayed decision, Optimised.">
            <input id="branch-label" className="ctl" maxLength={80} value={branchLabel} onChange={(e) => setBranchLabel(e.target.value)} />
          </Field>
        </form>
      </Dialog>
      <ConfirmDialog open={deleteOpen} onClose={() => setDeleteOpen(false)} onConfirm={onDelete} loading={deleting} danger confirmLabel="Delete scenario" title={`Delete “${s.title}”?`}>
        <p>This permanently deletes the scenario, its version history and its {runs.data?.runs.length ?? 0} simulation run{runs.data?.runs.length === 1 ? "" : "s"}. Branches made from it are kept.</p>
      </ConfirmDialog>
    </>
  );
}
