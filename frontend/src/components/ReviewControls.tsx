"use client";
import { useState } from "react";
import { Incident, VERDICTS, VERDICT_META, Verdict, reviewIncident } from "@/lib/api";
import { Notice } from "@/components/ui";

// The analyst's final call: keep the model's verdict, or pick another one.
// The saved label is what turns a prediction into ground truth.
export default function ReviewControls({ incident, onDone }: { incident: Incident; onDone: () => void | Promise<void> }) {
  const [choice, setChoice] = useState<Verdict | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const predicted = incident.triage.verdict;

  async function save() {
    if (!choice) return;
    setBusy(true);
    setError(null);
    try {
      await reviewIncident(incident.id, choice);
      await onDone();
      setChoice(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not save the review. Try again.");
    } finally {
      setBusy(false);
    }
  }

  if (incident.review) {
    const agreed = incident.review.verdict === predicted;
    return (
      <p className="text-sm" style={{ color: "var(--muted)" }}>
        Labelled <span style={{ color: VERDICT_META[incident.review.verdict].color }}>{VERDICT_META[incident.review.verdict].label}</span>{" "}
        by an analyst. {agreed ? "This matches the automatic classification." : `It was classified ${VERDICT_META[predicted].label}.`}
      </p>
    );
  }

  return (
    <div className="space-y-3">
      <div className="grid gap-2 sm:grid-cols-3" role="group" aria-label="Choose the final classification">
        {VERDICTS.map((v) => {
          const m = VERDICT_META[v];
          const on = choice === v;
          return (
            <button
              key={v}
              onClick={() => { setChoice(v); setError(null); }}
              aria-pressed={on}
              className="border px-3 py-2 text-left text-sm"
              style={{ borderColor: on ? m.color : "var(--border)", background: on ? "var(--panel-raised)" : "transparent", color: on ? m.color : "var(--text)" }}
            >
              <span className="block font-medium">{m.label}</span>
              <span className="mono block text-xs" style={{ color: "var(--muted)" }}>{v === predicted ? "Suggested" : "Override"}</span>
            </button>
          );
        })}
      </div>
      {choice && (
        <div className="flex flex-wrap items-center gap-3">
          <button disabled={busy} onClick={save} className="border px-5 py-2 text-sm font-medium disabled:opacity-50"
            style={{ borderColor: VERDICT_META[choice].color, color: VERDICT_META[choice].color }}>
            {busy ? "Saving…" : choice === predicted ? `Confirm ${VERDICT_META[choice].label}` : `Override to ${VERDICT_META[choice].label}`}
          </button>
          <button disabled={busy} onClick={() => setChoice(null)} className="border px-5 py-2 text-sm disabled:opacity-50"
            style={{ borderColor: "var(--border)", color: "var(--muted)" }}>
            Cancel
          </button>
        </div>
      )}
      {error && <Notice kind="error">{error}</Notice>}
    </div>
  );
}
