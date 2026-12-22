"use client";

import { RunList } from "@/components/RunList";
import { PageHeader } from "@/components/ui";

export default function ReportsPage() {
  return (
    <>
      <PageHeader title="Reports"
        description="Download a printable PDF for any simulation run. Each report contains the run's inputs, decisions, assumptions, methodology, relationships, timeline, results, threshold violations, explanations and limitations." />
      <RunList mode="reports" />
    </>
  );
}
