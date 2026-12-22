"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { api, ApiError, errorMessage } from "@/lib/api";
import type { Issue, RunBrief, ScenarioDefinition, ScenarioDetail } from "@/lib/types";
import { localIssues } from "./model";

/** Draft state for the scenario editor: local edits, live validation, save and run. */
export function useScenarioEditor(id: string) {
  const [detail, setDetail] = useState<ScenarioDetail | null>(null);
  const [draft, setDraft] = useState<ScenarioDefinition | null>(null);
  const [saved, setSaved] = useState<string>("");
  const [loadError, setLoadError] = useState<string | null>(null);
  const [serverIssues, setServerIssues] = useState<Issue[]>([]);
  const [validatedKey, setValidatedKey] = useState<string>("");
  const [saving, setSaving] = useState(false);
  const [conflict, setConflict] = useState(false);
  const [phase, setPhase] = useState<"idle" | "saving" | "simulating">("idle");

  const fetchDetail = useCallback(
    () =>
      api<ScenarioDetail>(`/scenarios/${id}`)
        .then((d) => {
          setDetail(d);
          setDraft(d.definition);
          setSaved(JSON.stringify(d.definition));
          setServerIssues(d.issues);
          setConflict(false);
          setLoadError(null);
        })
        .catch((e) => setLoadError(errorMessage(e))),
    [id],
  );
  const load = useCallback(() => {
    setLoadError(null);
    return fetchDetail();
  }, [fetchDetail]);

  useEffect(() => {
    fetchDetail();
  }, [fetchDetail]);

  const draftKey = useMemo(() => (draft ? JSON.stringify(draft) : ""), [draft]);
  const dirty = !!draft && draftKey !== saved;
  const validating = dirty && validatedKey !== draftKey;

  // Debounced server-side validation of the draft (single source of truth for graph rules).
  const seq = useRef(0);
  useEffect(() => {
    if (!draft || !dirty) return;
    const n = ++seq.current;
    const t = setTimeout(async () => {
      try {
        const r = await api<{ issues: Issue[] }>("/scenarios/validate", { method: "POST", body: { definition: draft } });
        if (n === seq.current) setServerIssues(r.issues);
      } catch (e) {
        if (n !== seq.current) return;
        if (e instanceof ApiError && e.fields.length) {
          setServerIssues(e.fields.map((f) => ({ level: "error", code: "invalid_field", message: `${f.path.replace(/^definition\./, "")}: ${f.message}`, path: f.path, refs: [] })));
        }
      } finally {
        if (n === seq.current) setValidatedKey(draftKey);
      }
    }, 450);
    return () => clearTimeout(t);
  }, [draft, dirty, draftKey]);

  // Warn before leaving with unsaved changes.
  useEffect(() => {
    if (!dirty) return;
    const h = (e: BeforeUnloadEvent) => {
      e.preventDefault();
    };
    window.addEventListener("beforeunload", h);
    return () => window.removeEventListener("beforeunload", h);
  }, [dirty]);

  const issues = useMemo(() => {
    if (!draft) return [];
    const local = localIssues(draft);
    const seen = new Set(local.map((i) => i.code + i.path));
    return [...local, ...serverIssues.filter((i) => !seen.has(i.code + i.path))];
  }, [draft, serverIssues]);
  const errors = issues.filter((i) => i.level === "error");

  const update = useCallback((fn: (d: ScenarioDefinition) => ScenarioDefinition) => {
    setDraft((d) => (d ? fn(d) : d));
  }, []);

  const save = useCallback(async (note = ""): Promise<boolean> => {
    if (!draft || !detail) return false;
    setSaving(true);
    try {
      const r = await api<ScenarioDetail>(`/scenarios/${id}`, {
        method: "PUT",
        body: { definition: draft, expected_version: detail.scenario.version, note },
      });
      setDetail(r);
      setDraft(r.definition);
      setSaved(JSON.stringify(r.definition));
      setServerIssues(r.issues);
      return true;
    } catch (e) {
      if (e instanceof ApiError && e.status === 409) setConflict(true);
      if (e instanceof ApiError && e.issues.length) setServerIssues(e.issues);
      throw e;
    } finally {
      setSaving(false);
    }
  }, [draft, detail, id]);

  const run = useCallback(async (label = ""): Promise<RunBrief> => {
    try {
      if (dirty) {
        setPhase("saving");
        await save("Saved before simulation");
      }
      setPhase("simulating");
      const r = await api<{ run: RunBrief }>(`/scenarios/${id}/runs`, { method: "POST", body: { label } });
      return r.run;
    } catch (e) {
      if (e instanceof ApiError && e.issues.length) setServerIssues(e.issues);
      throw e;
    } finally {
      setPhase("idle");
    }
  }, [dirty, save, id]);

  const discard = useCallback(() => {
    if (saved) setDraft(JSON.parse(saved));
    if (detail) setServerIssues(detail.issues);
  }, [saved, detail]);

  return { detail, draft, update, dirty, issues, errors, validating, saving, save, run, phase, load, loadError, conflict, discard, setDetail };
}

export type Editor = ReturnType<typeof useScenarioEditor>;
