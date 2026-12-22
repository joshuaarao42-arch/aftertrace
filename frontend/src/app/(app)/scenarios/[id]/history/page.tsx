"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useState } from "react";
import { Badge, Button, ConfirmDialog, ErrorBox, Loading, PageHeader, Panel } from "@/components/ui";
import { api, errorMessage } from "@/lib/api";
import { dateTime } from "@/lib/format";
import { useResource, useToast } from "@/lib/hooks";

interface Versions {
  current_version: number;
  versions: { version: number; note: string; created_at: string; variable_count: number; relationship_count: number; active_decisions: string[]; title: string }[];
}

export default function HistoryPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const toast = useToast();
  const { data, error, loading, reload } = useResource<Versions>(`/scenarios/${id}/versions`);
  const [restore, setRestore] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);

  const doRestore = async () => {
    setBusy(true);
    try {
      await api(`/scenarios/${id}/versions/${restore}/restore`, { method: "POST" });
      toast("success", `Restored version ${restore} as a new version.`);
      router.push(`/scenarios/${id}`);
    } catch (e) {
      toast("error", errorMessage(e));
      setBusy(false);
    }
  };

  return (
    <>
      <PageHeader eyebrow={<Link href={`/scenarios/${id}`} className="hover:underline">← Back to scenario</Link>} title="Version history"
        description="Every save creates a version. Restoring copies an old version into a new one, so nothing is lost." />
      {error && <ErrorBox message={error} onRetry={reload} />}
      {loading && !data && <Loading />}
      {data && (
        <Panel bodyClassName="p-0">
          <ol className="divide-y divide-border">
            {data.versions.map((v) => (
              <li key={v.version} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
                <div className="min-w-0">
                  <p className="flex flex-wrap items-center gap-2 text-[13.5px]">
                    <span className="num font-medium">v{v.version}</span>
                    <span>{v.note || "Saved"}</span>
                    {v.version === data.current_version && <Badge tone="primary">Current</Badge>}
                  </p>
                  <p className="text-[12px] text-muted">
                    {dateTime(v.created_at)} · {v.title} · {v.variable_count} variables · {v.relationship_count} relationships
                    {v.active_decisions.length > 0 && <> · active: {v.active_decisions.join(", ")}</>}
                  </p>
                </div>
                {v.version !== data.current_version && <Button size="sm" onClick={() => setRestore(v.version)}>Restore</Button>}
              </li>
            ))}
          </ol>
        </Panel>
      )}
      <ConfirmDialog open={restore !== null} onClose={() => setRestore(null)} onConfirm={doRestore} loading={busy} confirmLabel="Restore" title={`Restore version ${restore}?`}>
        <p>The scenario will be replaced with version {restore}, saved as a new version. Existing simulation runs are not affected.</p>
      </ConfirmDialog>
    </>
  );
}
