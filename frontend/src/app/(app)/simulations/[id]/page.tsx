"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { ConsequenceGraph } from "@/components/results/ConsequenceGraph";
import { EventBadge, TimelineExplorer } from "@/components/results/Timeline";
import { Badge, Button, ButtonLink, ConfirmDialog, Dialog, ErrorBox, Field, Loading, Notice, Panel, TabPanel, Tabs } from "@/components/ui";
import { api, errorMessage } from "@/lib/api";
import { dateTime, fmt, OP_SYMBOL } from "@/lib/format";
import { useResource, useToast } from "@/lib/hooks";
import type { RunBrief, RunDetail, ScenarioDetail } from "@/lib/types";

type TabId = "timeline" | "graph" | "explanations" | "events" | "inputs";

export default function RunPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const toast = useToast();
  const { data: run, error, loading, reload } = useResource<RunDetail>(`/runs/${id}`);
  const [tab, setTab] = useState<TabId>("timeline");
  const [eventFilter, setEventFilter] = useState("all");
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [branchOpen, setBranchOpen] = useState(false);
  const [branchLabel, setBranchLabel] = useState("");
  const [compareOpen, setCompareOpen] = useState(false);
  const others = useResource<{ runs: RunBrief[] }>(compareOpen ? "/runs?limit=100" : null);

  const events = useMemo(() => (run ? run.events.filter((e) => eventFilter === "all" || e.type === eventFilter || (eventFilter === "threshold" && e.type === "threshold_recovered")) : []), [run, eventFilter]);

  if (error) return <ErrorBox message={error} onRetry={reload} />;
  if (loading || !run) return <Loading label="Loading simulation results…" />;

  const def = run.definition;
  const sl = def.settings.step_label;
  const T = run.steps.length - 1;
  const outcomes = run.summary.outcomes;
  const violated = run.thresholds.filter((t) => t.violated);

  const onDelete = async () => {
    setBusy(true);
    try {
      await api(`/runs/${id}`, { method: "DELETE" });
      toast("success", "Simulation run deleted.");
      router.push("/simulations");
    } catch (e) {
      toast("error", errorMessage(e));
      setBusy(false);
    }
  };
  const onBranch = async () => {
    if (!branchLabel.trim()) return;
    setBusy(true);
    try {
      const r = await api<ScenarioDetail>(`/scenarios/${run.scenario_id}/branch`, { method: "POST", body: { branch_label: branchLabel.trim() } });
      toast("success", "Branch created from the scenario. Change a decision and run it to compare.");
      router.push(`/scenarios/${r.scenario.id}`);
    } catch (e) {
      toast("error", errorMessage(e));
      setBusy(false);
    }
  };

  return (
    <>
      <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-[12px] text-muted"><Link href="/simulations" className="hover:underline">Simulations</Link> / <Link href={`/scenarios/${run.scenario_id}`} className="text-primary hover:underline">{run.scenario_title}</Link></p>
          <h1 className="mt-0.5 text-[20px] font-semibold tracking-[-0.015em]">{run.label}</h1>
          <p className="mt-0.5 text-[12.5px] text-muted">
            {dateTime(run.created_at)} · scenario v{run.scenario_version} · {T} {sl}s · engine {run.engine_version} · computed in <span className="num">{run.compute_ms} ms</span>
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <a href={`/api/runs/${id}/report.pdf`} download className="inline-flex h-[34px] items-center rounded-[8px] border border-border bg-surface px-3 text-[13.5px] font-medium hover:bg-surface-2">Download PDF report</a>
          <Button onClick={() => setCompareOpen(true)}>Compare with…</Button>
          <Button onClick={() => setBranchOpen(true)}>Branch scenario</Button>
          <ButtonLink href={`/scenarios/${run.scenario_id}`} variant="primary">Edit & re-run</ButtonLink>
        </div>
      </div>

      <div className="mb-4 space-y-2">
        <Notice>These results are calculated from the rules and assumptions in this scenario. They show what follows from those assumptions — they are not predictions.</Notice>
        {run.is_stale && <Notice tone="warning" title="The scenario has changed since this run">This run used version {run.scenario_version}; the scenario is now at version {run.scenario_current_version}. The results below reflect the inputs frozen at the time of this run.</Notice>}
      </div>

      <section aria-label="Calculated results" className="mb-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {outcomes.map((o) => {
          const th = run.thresholds.filter((t) => t.variable === o.key);
          const crit = th.some((t) => t.violated && t.severity === "critical");
          const warn = th.some((t) => t.violated);
          return (
            <div key={o.key} className="rounded-[10px] border border-border bg-surface p-3.5">
              <p className="text-[12.5px] text-muted">{o.name}</p>
              <p className="num mt-0.5 text-[20px] font-medium">{fmt(o.final, { unit: o.unit })}</p>
              <p className="num text-[12px] text-muted">from {fmt(o.initial)} ({fmt(o.change, { sign: true })})</p>
              {o.decision_impact !== null && <p className="num text-[12px]">vs no decisions: <span className="font-medium">{fmt(o.decision_impact, { sign: true })}</span></p>}
              <div className="mt-1.5">{crit ? <Badge tone="critical">! Critical threshold</Badge> : warn ? <Badge tone="warning">! Warning threshold</Badge> : th.length ? <Badge tone="positive">✓ Within thresholds</Badge> : null}</div>
            </div>
          );
        })}
        {outcomes.length === 0 && <p className="text-[13px] text-muted sm:col-span-4">No outcome variables were marked in this scenario. All variables are available in the timeline.</p>}
      </section>

      {violated.length > 0 && (
        <Panel title="Threshold violations" className="mb-5" bodyClassName="p-0">
          <ul className="divide-y divide-border">
            {violated.map((t) => (
              <li key={t.key} className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 text-[13px]">
                <span className="flex items-center gap-2"><Badge tone={t.severity === "critical" ? "critical" : "warning"}>{t.severity === "critical" ? "Critical" : "Warning"}</Badge>{t.label}</span>
                <span className="num text-[12px] text-muted">first at {sl} {t.first_step} · {t.steps_violated} {sl}{t.steps_violated === 1 ? "" : "s"} · worst {fmt(t.worst_value)} ({OP_SYMBOL[t.operator]} {fmt(t.value)}){t.final_violated ? " · still violated at end" : ""}</span>
              </li>
            ))}
          </ul>
        </Panel>
      )}

      <Tabs label="Result views" value={tab} onChange={setTab} tabs={[
        { id: "timeline", label: "Timeline" },
        { id: "graph", label: "Consequence graph" },
        { id: "explanations", label: "Explanations" },
        { id: "events", label: "Events", count: run.events.length },
        { id: "inputs", label: "Inputs & method" },
      ]} />
      <div className="pt-4">
        {tab === "timeline" && <TabPanel id="timeline"><TimelineExplorer run={run} /></TabPanel>}
        {tab === "graph" && <TabPanel id="graph"><ConsequenceGraph run={run} /></TabPanel>}
        {tab === "explanations" && (
          <TabPanel id="explanations" className="space-y-3">
            {def.variables.slice().sort((a, b) => Number(b.is_outcome) - Number(a.is_outcome)).map((v) => {
              const ex = run.variables[v.key].explanation;
              const maxAbs = Math.max(...ex.drivers.map((d) => Math.abs(d.amount)), 1e-9);
              return (
                <Panel key={v.key} title={<span className="flex items-center gap-2">{v.name}{v.is_outcome && <Badge tone="primary">Outcome</Badge>}</span>}>
                  <p className="text-[13.5px] leading-relaxed">{ex.text}</p>
                  {ex.drivers.length > 0 && (
                    <div className="mt-3">
                      <p className="mb-1 text-[12px] text-muted">Contributions {v.kind === "stock" ? "summed over all steps" : `in ${sl} ${T}`}</p>
                      <ul className="space-y-1">
                        {ex.drivers.slice(0, 6).map((d) => (
                          <li key={d.source} className="grid grid-cols-[minmax(0,1fr)_110px] items-center gap-3 text-[12.5px] sm:grid-cols-[minmax(0,240px)_1fr_90px]">
                            <span className="truncate" title={d.description || d.label}>{d.label}</span>
                            <span className="hidden h-2 rounded-[2px] bg-surface-2 sm:block" aria-hidden>
                              <span className={`block h-2 rounded-[2px] ${d.amount >= 0 ? "bg-primary" : "bg-muted"}`} style={{ width: `${(Math.abs(d.amount) / maxAbs) * 100}%` }} />
                            </span>
                            <span className="num text-right">{fmt(d.amount, { sign: true })}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                </Panel>
              );
            })}
          </TabPanel>
        )}
        {tab === "events" && (
          <TabPanel id="events">
            <div className="mb-3 flex items-center gap-2">
              <label htmlFor="ev-filter" className="text-[12.5px] font-medium">Show</label>
              <select id="ev-filter" className="ctl max-w-[220px]" value={eventFilter} onChange={(e) => setEventFilter(e.target.value)}>
                <option value="all">All events</option>
                <option value="decision">Decision points</option>
                <option value="threshold">Thresholds</option>
                <option value="constraint">Constraints</option>
                <option value="change">Significant changes</option>
              </select>
            </div>
            {events.length === 0 ? <p className="text-[13px] text-muted">No events of this type.</p> : (
              <div className="overflow-x-auto rounded-[10px] border border-border bg-surface">
                <table className="w-full text-[13px]">
                  <thead className="bg-surface-2 text-left text-[12px]"><tr><th className="px-3 py-2 font-medium">{sl}</th><th className="px-3 py-2 font-medium">Type</th><th className="px-3 py-2 font-medium">Event</th></tr></thead>
                  <tbody className="divide-y divide-border">
                    {events.map((e, i) => (
                      <tr key={i} className="align-top"><td className="num px-3 py-2">{e.step}</td><td className="px-3 py-2"><EventBadge type={e.type} severity={e.severity} /></td><td className="px-3 py-2">{e.message}</td></tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </TabPanel>
        )}
        {tab === "inputs" && (
          <TabPanel id="inputs" className="grid gap-4 lg:grid-cols-2">
            <Panel title="Starting conditions" bodyClassName="p-0">
              <table className="w-full text-[12.5px]">
                <thead className="text-left text-muted"><tr><th className="px-4 py-2 font-medium">Variable</th><th className="px-4 py-2 font-medium">Initial</th><th className="px-4 py-2 font-medium">Limits</th></tr></thead>
                <tbody className="divide-y divide-border border-t border-border">
                  {def.variables.map((v) => (
                    <tr key={v.key}><td className="px-4 py-1.5">{v.name} <span className="text-muted">({v.kind})</span></td>
                      <td className="num px-4 py-1.5">{fmt(v.initial_value, { unit: v.unit })}{v.estimate_low !== null && <span className="block text-[11.5px] text-warning-ink">estimate {fmt(v.estimate_low)}–{fmt(v.estimate_high)}</span>}</td>
                      <td className="num px-4 py-1.5 text-muted">{v.min_value ?? "−∞"} to {v.max_value ?? "∞"}</td></tr>
                  ))}
                </tbody>
              </table>
            </Panel>
            <div className="space-y-4">
              <Panel title="Decisions in this run">
                {def.decisions.filter((d) => d.active).length === 0 ? <p className="text-[13px] text-muted">No decisions applied (baseline run).</p> : (
                  <ul className="space-y-1.5 text-[13px]">{def.decisions.filter((d) => d.active).map((d) => <li key={d.key}><span className="font-medium">{d.name}</span>{d.description && <span className="text-muted"> — {d.description}</span>}</li>)}</ul>
                )}
              </Panel>
              <Panel title="Assumptions">
                {def.assumptions.trim() ? <ul className="list-disc space-y-1 pl-4 text-[13px]">{def.assumptions.split("\n").filter((l) => l.trim()).map((l, i) => <li key={i}>{l}</li>)}</ul> : <p className="text-[13px] text-muted">No assumptions documented.</p>}
              </Panel>
            </div>
            <Panel title="How the results were calculated" className="lg:col-span-2">
              <ul className="list-disc space-y-1 pl-4 text-[13px]">{run.methodology.map((m, i) => <li key={i}>{m}</li>)}</ul>
            </Panel>
            <Panel title="Limitations" className="lg:col-span-2">
              <ul className="list-disc space-y-1 pl-4 text-[13px]">{run.limitations.map((m, i) => <li key={i}>{m}</li>)}</ul>
            </Panel>
            <div className="lg:col-span-2"><Button variant="danger" onClick={() => setDeleteOpen(true)}>Delete this run</Button></div>
          </TabPanel>
        )}
      </div>

      <ConfirmDialog open={deleteOpen} onClose={() => setDeleteOpen(false)} onConfirm={onDelete} loading={busy} danger confirmLabel="Delete run" title="Delete this simulation run?">
        <p>The run&apos;s results and events are permanently deleted. The scenario itself is not affected.</p>
      </ConfirmDialog>
      <Dialog open={branchOpen} onClose={() => setBranchOpen(false)} title="Branch this scenario"
        footer={<><Button onClick={() => setBranchOpen(false)}>Cancel</Button><Button variant="primary" loading={busy} disabled={!branchLabel.trim()} onClick={onBranch}>Create branch</Button></>}>
        <p className="mb-3 text-muted">Creates a copy of the current saved scenario with identical starting conditions. The original is not changed.</p>
        <Field label="Branch name" htmlFor="b-label"><input id="b-label" className="ctl" maxLength={80} value={branchLabel} onChange={(e) => setBranchLabel(e.target.value)} placeholder="e.g. Alternative decision" /></Field>
      </Dialog>
      <Dialog open={compareOpen} onClose={() => setCompareOpen(false)} title="Compare with another run" width={560}>
        {others.loading && <Loading />}
        {others.data && (
          others.data.runs.filter((r) => r.id !== id).length === 0 ? <p className="text-muted">There are no other runs yet. Create a branch, change a decision, and run it.</p> : (
            <ul className="max-h-[50vh] divide-y divide-border overflow-y-auto rounded-[8px] border border-border">
              {others.data.runs.filter((r) => r.id !== id).map((r) => (
                <li key={r.id}>
                  <Link href={`/compare?runs=${id},${r.id}`} className="block px-3 py-2 hover:bg-bg">
                    <span className="block text-[13px] font-medium">{r.scenario_title} <span className="font-normal text-muted">— {r.label}</span></span>
                    <span className="text-[12px] text-muted">{dateTime(r.created_at)}{r.scenario_id === run.scenario_id ? " · same scenario" : ""}</span>
                  </Link>
                </li>
              ))}
            </ul>
          )
        )}
      </Dialog>
    </>
  );
}
