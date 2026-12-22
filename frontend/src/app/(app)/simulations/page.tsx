"use client";

import { RunList } from "@/components/RunList";
import { PageHeader } from "@/components/ui";

export default function SimulationsPage() {
  return (
    <>
      <PageHeader title="Simulations" description="Every simulation run is stored with a frozen copy of the inputs it used, so results stay reproducible after you edit a scenario." />
      <RunList mode="simulations" />
    </>
  );
}
