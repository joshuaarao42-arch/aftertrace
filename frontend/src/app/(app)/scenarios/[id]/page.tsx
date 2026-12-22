"use client";

import { useParams } from "next/navigation";
import { ScenarioEditor } from "@/components/editor/ScenarioEditor";

export default function ScenarioPage() {
  const { id } = useParams<{ id: string }>();
  return <ScenarioEditor key={id} id={id} />;
}
