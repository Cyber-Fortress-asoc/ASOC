"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { Incident, VERDICTS, VERDICT_META, Verdict, getIncidents, reviewIncident } from "@/lib/api";
import { Notice, Panel, ProbBar, Skeleton, VerdictTag } from "@/components/ui";

export default function Incidents() {
  const [list, setList] = useState<Incident[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<number | null>(null);
  const [filter, setFilter] = useState<"all" | Verdict>("all");

  useEffect(() => {
    getIncidents()
      .then((d) => setList([...d]))
      .catch((e) => setError(e instanceof Error ? e.message : "Failed to load incidents"))
      .finally(() => setLoading(false));
  }, []);

  // Approve = accept the suggested classification. The incident then moves to the Approved page.
  async function approve(i: Incident) {
    setBusyId(i.id);
    setActionError(null);
    try {
      await reviewIncident(i.id, i.triage.verdict);
      setList([...(await getIncidents())]);
    } catch (e) {
      setActionError(e instanceof Error ? e.message : "Could not approve. Try again.");
    } finally {
      setBusyId(null);
    }
  }

  // Highest True Positive likelihood first, so likely real threats are seen first.
  const waiting = list
    .filter((i) => i.status === "pending_review")
    .filter((i) => filter === "all" || i.triage.verdict === filter)
    .sort((a, b) => b.triage.probabilities.TruePositive - a.triage.probabilities.TruePositive);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold">Incidents</h1>
          <p className="mono text-sm" style={{ color: "var(--muted)" }}>
            {loading ? "Loading…" : `${waiting.length} waiting for approval, likeliest threats first`}
          </p>
        </div>
        <select aria-label="Filter by classification" value={filter} onChange={(e) => setFilter(e.target.value as "all" | Verdict)}
          className="mono border bg-[var(--panel)] px-3 py-1.5 text-sm" style={{ borderColor: "var(--border)" }}>
          <option value="all">All classifications</option>
          {VERDICTS.map((v) => <option key={v} value={v}>{VERDICT_META[v].label}</option>)}
        </select>
      </div>

      {error && <Notice kind="error">Could not load incidents: {error}</Notice>}
      {actionError && <Notice kind="error">{actionError}</Notice>}
      {loading && <Skeleton className="h-64" />}
      {!loading && !error && (
        <Panel>
          {waiting.length === 0 ? (
            <Notice>{filter === "all" ? "Every incident has been approved." : "No waiting incidents match this filter."}</Notice>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm [&_td]:pr-4 [&_th]:pr-4">
                <thead className="text-xs" style={{ color: "var(--muted)" }}>
                  <tr className="border-b" style={{ borderColor: "var(--border)" }}>
                    <th className="pb-3 font-normal">ID</th>
                    <th className="font-normal">Title</th>
                    <th className="font-normal">Classification</th>
                    <th className="font-normal">Likelihood</th>
                    <th className="font-normal">Alerts</th>
                    <th className="font-normal">First seen</th>
                    <th className="font-normal">Action</th>
                  </tr>
                </thead>
                <tbody>
                  {waiting.map((i) => (
                    <tr key={i.id} className="border-b align-middle hover:bg-[var(--panel-raised)]" style={{ borderColor: "var(--border)" }}>
                      <td className="mono py-3" style={{ color: "var(--data)" }}><Link href={`/incidents/${i.id}`}>#{i.id}</Link></td>
                      <td className="max-w-[240px] py-3"><Link href={`/incidents/${i.id}`} className="hover:underline">{i.title}</Link></td>
                      <td className="py-3"><VerdictTag verdict={i.triage.verdict} confidence={i.triage.confidence} /></td>
                      <td className="w-40 py-3"><ProbBar probs={i.triage.probabilities} /></td>
                      <td className="mono py-3 tabular-nums">{i.features.n_alerts}</td>
                      <td className="mono py-3 text-xs" style={{ color: "var(--muted)" }}>{new Date(i.first_seen).toLocaleString([], { dateStyle: "short", timeStyle: "short" })}</td>
                      <td className="py-3">
                        <div className="flex items-center gap-3">
                          <button onClick={() => approve(i)} disabled={busyId === i.id}
                            className="border px-3 py-1 text-sm font-medium disabled:opacity-50"
                            style={{ borderColor: "var(--accent)", color: "var(--accent)" }}
                            title={`Approve as ${VERDICT_META[i.triage.verdict].label}`}>
                            {busyId === i.id ? "Saving…" : "Approve"}
                          </button>
                          <Link href={`/incidents/${i.id}`} className="text-sm hover:underline" style={{ color: "var(--muted)" }}>Change</Link>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Panel>
      )}
    </div>
  );
}
