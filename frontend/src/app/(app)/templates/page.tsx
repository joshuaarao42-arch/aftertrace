"use client";

import { TemplateRow, useTemplateAction } from "@/components/TemplateCard";
import { ErrorBox, Loading, Notice, PageHeader, Panel } from "@/components/ui";
import { useResource } from "@/lib/hooks";
import type { TemplateBrief } from "@/lib/types";

export default function TemplatesPage() {
  const { data, error, loading, reload } = useResource<{ templates: TemplateBrief[] }>("/templates");
  const { use, busyKey } = useTemplateAction();
  return (
    <>
      <PageHeader title="Templates" description="Five complete starter models with real variables, relationships, decisions and thresholds. Using a template creates your own editable copy." />
      <div className="mb-4">
        <Notice>
          Template numbers are illustrative assumptions for a typical case, not measured data. Each template documents its assumptions;
          review and adjust them to match your own situation before relying on the results.
        </Notice>
      </div>
      {error && <ErrorBox message={error} onRetry={reload} />}
      {loading && !data && <Loading />}
      {data && (
        <Panel bodyClassName="p-0">
          <div className="divide-y divide-border">
            {data.templates.map((t) => <TemplateRow key={t.key} t={t} onUse={() => use(t.key)} busy={busyKey === t.key} />)}
          </div>
        </Panel>
      )}
    </>
  );
}
