"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { Badge, ButtonLink, EmptyState, ErrorBox, Loading, PageHeader, Panel } from "@/components/ui";
import { timeAgo } from "@/lib/format";
import { useResource } from "@/lib/hooks";
import type { ScenarioSummary } from "@/lib/types";

export default function ScenariosPage() {
  const { data, error, loading, reload } = useResource<{ scenarios: ScenarioSummary[] }>("/scenarios");
  const [q, setQ] = useState("");

  // Group branches under their original scenario.
  const groups = useMemo(() => {
    const list = (data?.scenarios || []).filter((s) => !q || s.title.toLowerCase().includes(q.toLowerCase()) || s.branch_label.toLowerCase().includes(q.toLowerCase()));
    const byId = new Map((data?.scenarios || []).map((s) => [s.id, s]));
    const roots: { root: ScenarioSummary | null; rootId: string; items: ScenarioSummary[] }[] = [];
    const idx = new Map<string, number>();
    for (const s of list) {
      const rid = s.root_id || s.id;
      if (!idx.has(rid)) {
        idx.set(rid, roots.length);
        roots.push({ root: byId.get(rid) || null, rootId: rid, items: [] });
      }
      roots[idx.get(rid)!].items.push(s);
    }
    roots.forEach((g) => g.items.sort((a, b) => (a.id === g.rootId ? -1 : b.id === g.rootId ? 1 : a.created_at.localeCompare(b.created_at))));
    return roots;
  }, [data, q]);

  return (
    <>
      <PageHeader title="Scenarios" description="Your saved scenarios. Branches are listed under the scenario they came from."
        actions={<><ButtonLink href="/templates">From a template</ButtonLink><ButtonLink href="/scenarios/new" variant="primary">New scenario</ButtonLink></>} />
      {error && <ErrorBox message={error} onRetry={reload} />}
      {loading && !data && <Loading />}
      {data && data.scenarios.length === 0 && (
        <EmptyState title="No scenarios yet" action={<><ButtonLink href="/templates">Open a template</ButtonLink><ButtonLink href="/scenarios/new" variant="primary">Create a blank scenario</ButtonLink></>}>
          Build one from scratch or start from a template that already has variables, relationships and decisions.
        </EmptyState>
      )}
      {data && data.scenarios.length > 0 && (
        <>
          <div className="mb-3 max-w-[320px]">
            <label htmlFor="scenario-search" className="sr-only">Search scenarios</label>
            <input id="scenario-search" className="ctl" placeholder="Search scenarios" value={q} onChange={(e) => setQ(e.target.value)} />
          </div>
          {groups.length === 0 && <p className="text-[13px] text-muted">No scenarios match “{q}”.</p>}
          <div className="space-y-3">
            {groups.map((g) => (
              <Panel key={g.rootId} bodyClassName="p-0">
                <ul className="divide-y divide-border">
                  {g.items.map((s) => {
                    const isBranch = s.id !== g.rootId;
                    return (
                      <li key={s.id}>
                        <Link href={`/scenarios/${s.id}`} className={`grid gap-1 px-4 py-3 hover:bg-bg sm:grid-cols-[1fr_auto] sm:items-center ${isBranch ? "sm:pl-9" : ""}`}>
                          <span className="min-w-0">
                            <span className="flex flex-wrap items-center gap-2">
                              {isBranch && <span aria-hidden className="text-muted">↳</span>}
                              <span className="truncate text-[13.5px] font-medium">{s.title}</span>
                              {s.branch_label && <Badge tone="primary">Branch: {s.branch_label}</Badge>}
                              {s.template_key && !isBranch && <Badge>Template: {s.template_key}</Badge>}
                            </span>
                            <span className="mt-0.5 block text-[12px] text-muted">
                              {s.variable_count} variables · {s.relationship_count} relationships · {s.decision_count} decisions
                              {s.active_decisions.length > 0 && <> · active: {s.active_decisions.join(", ")}</>}
                            </span>
                          </span>
                          <span className="text-[12px] text-muted sm:text-right">
                            v{s.version} · edited {timeAgo(s.updated_at)}<br className="hidden sm:block" />
                            <span className="sm:hidden"> · </span>{s.run_count} run{s.run_count === 1 ? "" : "s"}
                          </span>
                        </Link>
                      </li>
                    );
                  })}
                </ul>
              </Panel>
            ))}
          </div>
        </>
      )}
    </>
  );
}
