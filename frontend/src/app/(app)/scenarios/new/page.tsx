"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { blankDefinition } from "@/components/editor/model";
import { Button, ButtonLink, Field, NumberInput, PageHeader, Panel } from "@/components/ui";
import { api, errorMessage } from "@/lib/api";
import { useToast } from "@/lib/hooks";
import type { ScenarioDetail } from "@/lib/types";

export default function NewScenarioPage() {
  const router = useRouter();
  const toast = useToast();
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [duration, setDuration] = useState<number | null>(12);
  const [stepLabel, setStepLabel] = useState("week");
  const [busy, setBusy] = useState(false);
  const [touched, setTouched] = useState(false);

  const titleError = touched && !title.trim() ? "Give the scenario a title." : null;
  const durationError = touched && (!duration || duration < 1 || duration > 520) ? "Enter a whole number from 1 to 520." : null;
  const stepError = touched && !stepLabel.trim() ? "Enter a step unit, such as week." : null;

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setTouched(true);
    if (!title.trim() || !duration || duration < 1 || duration > 520 || !stepLabel.trim()) return;
    setBusy(true);
    try {
      const r = await api<ScenarioDetail>("/scenarios", { method: "POST", body: { definition: blankDefinition(title.trim(), description.trim(), duration, stepLabel.trim()) } });
      toast("success", "Scenario created. Add variables to describe the situation.");
      router.push(`/scenarios/${r.scenario.id}`);
    } catch (err) {
      toast("error", errorMessage(err));
      setBusy(false);
    }
  }

  return (
    <>
      <PageHeader title="New scenario" description="Start with the basics. You will add variables, relationships and decisions in the scenario workspace." />
      <form onSubmit={submit} noValidate className="max-w-[640px]">
        <Panel title="Basic information">
          <div className="space-y-3">
            <Field label="Title" htmlFor="title" error={titleError}>
              <input id="title" className="ctl" maxLength={120} value={title} onChange={(e) => setTitle(e.target.value)} aria-invalid={!!titleError} autoFocus />
            </Field>
            <Field label="Description" htmlFor="description" hint="Optional. What situation and decision are you exploring?">
              <textarea id="description" className="ctl" rows={3} maxLength={4000} value={description} onChange={(e) => setDescription(e.target.value)} />
            </Field>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Duration (steps)" htmlFor="duration" error={durationError}>
                <NumberInput id="duration" integer allowEmpty min={1} max={520} value={duration} onChange={setDuration} invalid={!!durationError} />
              </Field>
              <Field label="Step unit" htmlFor="step" error={stepError}>
                <input id="step" className="ctl" maxLength={16} value={stepLabel} onChange={(e) => setStepLabel(e.target.value)} list="step-units" />
                <datalist id="step-units"><option value="day" /><option value="week" /><option value="month" /><option value="quarter" /><option value="year" /></datalist>
              </Field>
            </div>
          </div>
        </Panel>
        <div className="mt-4 flex gap-2">
          <Button type="submit" variant="primary" loading={busy}>Create scenario</Button>
          <ButtonLink href="/templates">Use a template instead</ButtonLink>
        </div>
      </form>
    </>
  );
}
