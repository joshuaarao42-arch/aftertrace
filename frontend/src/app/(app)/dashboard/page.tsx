"use client";

import Link from "next/link";
import { TemplateRow, useTemplateAction } from "@/components/TemplateCard";
import { Badge, ButtonLink, EmptyState, ErrorBox, Loading, PageHeader, Panel } from "@/components/ui";
import { fmt, timeAgo } from "@/lib/format";
import { useAuth, useResource } from "@/lib/hooks";
import type { ActivityItem, RunBrief, ScenarioSummary } from "@/lib/types";

interface Dashboard {
  counts: { scenarios: number; runs: number; branches: number };
  recent_scenarios: ScenarioSummary[];
  recent_runs: RunBrief[];
  activity: ActivityItem[];
  templates: { key: string; name: string; english_name: string; summary: string }[];
}

export default function DashboardPage() {
  const { user } = useAuth();
  const { data, error, loading, reload } = useResource<Dashboard>("/dashboard");
  const { use, busyKey } = useTemplateAction();

  const firstName = user?.display_name?.split(" ")[0];
  return (
    <>
      <PageHeader
        title={firstName ? `Welcome back, ${firstName}` : "Dashboard"}
        description="Continue where you left off, start a new scenario, or open a starter template."
        actions={<>
          <ButtonLink href="/templates">Browse templates</ButtonLink>
          <ButtonLink href="/scenarios/new" variant="primary">New scenario</ButtonLink>
        </>}
      />
      {error && <ErrorBox message={error} onRetry={reload} />}
      {loading && !data && <Loading />}
      {data && (
        <div className="grid gap-4 lg:grid-cols-[1fr_340px]">
          <div className="space-y-4">
            {data.counts.scenarios === 0 ? (
              <Panel title="Get started">
                <p className="text-[13.5px] text-muted">
                  You have no scenarios yet. A scenario describes a situation as variables connected by cause-and-effect relationships.
                  The quickest way to learn is to open a starter template, run it, then change a decision.
                </p>
                <ol className="mt-3 list-decimal space-y-1 pl-5 text-[13px]">
                  <li>Pick a template below (each is a complete, runnable model).</li>
                  <li>Run the simulation and read the explanations.</li>
                  <li>Create a branch, switch on a decision, and compare the two runs.</li>
                </ol>
              </Panel>
            ) : (
              <Panel title="Recently opened scenarios" actions={<Link href="/scenarios" className="text-[12.5px] font-medium text-primary hover:underline">All scenarios</Link>} bodyClassName="p-0">
                <ul className="divide-y divide-border">
                  {data.recent_scenarios.map((s) => (
                    <li key={s.id}>
                      <Link href={`/scenarios/${s.id}`} className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 hover:bg-bg">
                        <span className="min-w-0">
                          <span className="block truncate text-[13.5px] font-medium">{s.title}</span>
                          <span className="block text-[12px] text-muted">
                            {s.variable_count} variables · {s.relationship_count} relationships · {s.run_count} run{s.run_count === 1 ? "" : "s"}
                          </span>
                        </span>
                        <span className="flex items-center gap-2">
                          {s.branch_label && <Badge tone="primary">Branch: {s.branch_label}</Badge>}
                          <span className="text-[12px] text-muted">opened {timeAgo(s.last_opened_at)}</span>
                        </span>
                      </Link>
                    </li>
                  ))}
                </ul>
              </Panel>
            )}

            <Panel title="Recent simulation runs" actions={data.recent_runs.length > 0 && <Link href="/simulations" className="text-[12.5px] font-medium text-primary hover:underline">All runs</Link>} bodyClassName="p-0">
              {data.recent_runs.length === 0 ? (
                <p className="px-4 py-4 text-[13px] text-muted">No simulations yet. Open a scenario and select <strong className="font-medium text-ink">Run simulation</strong>.</p>
              ) : (
                <ul className="divide-y divide-border">
                  {data.recent_runs.map((r) => (
                    <li key={r.id}>
                      <Link href={`/simulations/${r.id}`} className="block px-4 py-3 hover:bg-bg">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="truncate text-[13.5px] font-medium">{r.scenario_title}</span>
                          <span className="text-[12px] text-muted">{timeAgo(r.created_at)}</span>
                        </div>
                        <div className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[12px] text-muted">
                          <span>{r.label}</span>
                          {r.summary.outcomes.slice(0, 3).map((o) => (
                            <span key={o.key}>{o.name}: <span className="num text-ink">{fmt(o.final, { unit: o.unit })}</span></span>
                          ))}
                          {r.summary.critical_violations > 0 && <Badge tone="critical">{r.summary.critical_violations} critical</Badge>}
                        </div>
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </Panel>

            <Panel title="Starter templates" actions={<Link href="/templates" className="text-[12.5px] font-medium text-primary hover:underline">Details</Link>} bodyClassName="p-0">
              <div className="divide-y divide-border">
                {data.templates.map((t) => <TemplateRow key={t.key} t={t} compact onUse={() => use(t.key)} busy={busyKey === t.key} />)}
              </div>
            </Panel>
          </div>

          <aside className="space-y-4">
            <Panel title="Your workspace">
              <dl className="grid grid-cols-3 gap-2 text-center">
                {([["Scenarios", data.counts.scenarios], ["Branches", data.counts.branches], ["Runs", data.counts.runs]] as const).map(([k, v]) => (
                  <div key={k} className="flex flex-col-reverse rounded-[8px] bg-bg py-2">
                    <dt className="text-[12px] text-muted">{k}</dt>
                    <dd className="num text-[18px] font-medium">{v}</dd>
                  </div>
                ))}
              </dl>
            </Panel>
            <Panel title="Recent activity" bodyClassName="p-0">
              {data.activity.length === 0 ? (
                <EmptyState title="No activity yet" />
              ) : (
                <ol className="divide-y divide-border">
                  {data.activity.map((a) => {
                    const href = a.run_id ? `/simulations/${a.run_id}` : a.scenario_id ? `/scenarios/${a.scenario_id}` : null;
                    const body = (
                      <>
                        <span className="block text-[13px]">{a.summary}</span>
                        <span className="block text-[11.5px] text-muted">{timeAgo(a.created_at)}</span>
                      </>
                    );
                    return (
                      <li key={a.id}>
                        {href ? <Link href={href} className="block px-4 py-2.5 hover:bg-bg">{body}</Link> : <div className="px-4 py-2.5">{body}</div>}
                      </li>
                    );
                  })}
                </ol>
              )}
            </Panel>
          </aside>
        </div>
      )}
    </>
  );
}
