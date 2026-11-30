"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { Incident, getIncidents } from "@/lib/api";
import { Notice, Panel, Skeleton, StatusPill, VerdictTag } from "@/components/ui";

export default function Approved() {
  const [list, setList] = useState<Incident[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    getIncidents()
      .then((d) => setList([...d]))
      .catch((e) => setError(e instanceof Error ? e.message : "Failed to load approved incidents"))
      .finally(() => setLoading(false));
  }, []);

  const done = list.filter((i) => i.review).sort((a, b) => b.review!.at.localeCompare(a.review!.at));
  const matched = done.filter((i) => i.review!.verdict === i.triage.verdict).length;

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-2xl font-semibold">Approved</h1>
        <p className="mono text-sm" style={{ color: "var(--muted)" }}>
          {loading ? "Loading…" : `${done.length} approved${done.length ? `, ${matched} kept the suggested classification` : ""}`}
        </p>
      </div>

      {error && <Notice kind="error">Could not load approved incidents: {error}</Notice>}
      {loading && <Skeleton className="h-64" />}
      {!loading && !error && (
        <Panel>
          {done.length === 0 ? (
            <Notice>Nothing approved yet. Approve an incident on the Incidents page and it will appear here.</Notice>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm [&_td]:pr-4 [&_th]:pr-4">
                <thead className="text-xs" style={{ color: "var(--muted)" }}>
                  <tr className="border-b" style={{ borderColor: "var(--border)" }}>
                    <th className="pb-3 font-normal">ID</th>
                    <th className="font-normal">Title</th>
                    <th className="font-normal">Suggested</th>
                    <th className="font-normal">Final classification</th>
                    <th className="font-normal">Result</th>
                    <th className="font-normal">Approved at</th>
                  </tr>
                </thead>
                <tbody>
                  {done.map((i) => (
                    <tr key={i.id} className="border-b align-middle hover:bg-[var(--panel-raised)]" style={{ borderColor: "var(--border)" }}>
                      <td className="mono py-3" style={{ color: "var(--data)" }}><Link href={`/incidents/${i.id}`}>#{i.id}</Link></td>
                      <td className="max-w-[240px] py-3"><Link href={`/incidents/${i.id}`} className="hover:underline">{i.title}</Link></td>
                      <td className="py-3"><VerdictTag verdict={i.triage.verdict} confidence={i.triage.confidence} /></td>
                      <td className="py-3"><VerdictTag verdict={i.review!.verdict} final /></td>
                      <td className="py-3"><StatusPill s={i.status} /></td>
                      <td className="mono py-3 text-xs" style={{ color: "var(--muted)" }}>{new Date(i.review!.at).toLocaleString([], { dateStyle: "short", timeStyle: "short" })}</td>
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
