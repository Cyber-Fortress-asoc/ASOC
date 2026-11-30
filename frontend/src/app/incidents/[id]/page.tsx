"use client";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useEffect, useState } from "react";
import { FEATURE_GROUPS, FEATURE_META } from "@/lib/features";
import { mitreName, mitreUrl } from "@/lib/features";
import { Incident, VERDICT_META, fmtFeatureValue, getIncident } from "@/lib/api";
import ReviewControls from "@/components/ReviewControls";
import { Notice, Panel, ProbBar, Skeleton, StatusPill, VerdictTag } from "@/components/ui";

const when = (iso: string) => new Date(iso).toLocaleString([], { dateStyle: "medium", timeStyle: "short" });

export default function IncidentDetail() {
  const { id } = useParams<{ id: string }>();
  const [inc, setInc] = useState<Incident | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  async function load() {
    const fresh = await getIncident(Number(id));
    setInc(fresh ? { ...fresh } : null);
  }

  useEffect(() => {
    let cancelled = false;
    getIncident(Number(id))
      .then((i) => { if (!cancelled) setInc(i ? { ...i } : null); })
      .catch((e) => { if (!cancelled) setError(e instanceof Error ? e.message : "Failed to load incident"); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [id]);

  const back = <Link href="/incidents" className="mono text-xs hover:underline" style={{ color: "var(--muted)" }}>← All incidents</Link>;

  if (loading) {
    return (
      <div className="space-y-5">
        <Skeleton className="h-4 w-28" /><Skeleton className="h-8 w-80" />
        <Skeleton className="h-36" />
        <div className="grid gap-5 lg:grid-cols-[1.1fr_0.9fr]"><Skeleton className="h-72" /><Skeleton className="h-72" /></div>
      </div>
    );
  }
  if (error) return <div className="space-y-3">{back}<Notice kind="error">Could not load incident: {error}</Notice></div>;
  if (!inc) return <div className="space-y-3">{back}<Notice>Incident #{id} not found.</Notice></div>;

  const m = VERDICT_META[inc.triage.verdict];

  return (
    <div className="space-y-5">
      {back}
      <div>
        <div className="flex flex-wrap items-center gap-4">
          <h1 className="text-xl font-semibold">Incident #{inc.id}</h1>
          <VerdictTag verdict={inc.review?.verdict ?? inc.triage.verdict} confidence={inc.review ? undefined : inc.triage.confidence} final={!!inc.review} />
          <StatusPill s={inc.status} />
        </div>
        <p className="mt-1" style={{ color: "var(--muted)" }}>{inc.title}</p>
        <p className="mono mt-1 text-xs" style={{ color: "var(--muted)" }}>{when(inc.first_seen)} to {when(inc.last_seen)}</p>
      </div>

      <Panel title="Classification">
        <ProbBar probs={inc.triage.probabilities} size="lg" />
        <p className="mt-4 text-sm"><span style={{ color: m.color }}>{m.label}.</span> {m.meaning}</p>
        <p className="mt-1 text-sm" style={{ color: "var(--muted)" }}>Suggested next step: {m.action}.</p>
      </Panel>

      <div className="grid gap-5 lg:grid-cols-[1.1fr_0.9fr]">
        <div className="min-w-0 space-y-5">
          <Panel title="Incident summary">
            <div className="space-y-4">
              {FEATURE_GROUPS.map((g) => (
                <div key={g}>
                  <p className="text-xs font-medium" style={{ color: "var(--muted)" }}>{g}</p>
                  <dl className="mt-1.5 grid grid-cols-2 gap-x-4 gap-y-2 sm:grid-cols-3">
                    {FEATURE_META.filter((f) => f.group === g).map((f) => (
                      <div key={f.key} title={f.hint}>
                        <dt className="text-xs" style={{ color: "var(--muted)" }}>{f.label}</dt>
                        <dd className="mono text-base tabular-nums">{fmtFeatureValue(f.key, inc.features[f.key])}</dd>
                      </div>
                    ))}
                  </dl>
                </div>
              ))}
            </div>
          </Panel>

          <Panel title={`Evidence rows (${inc.evidence.length} of ${inc.features.n_evidence_rows})`}>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead style={{ color: "var(--muted)" }}>
                  <tr className="border-b" style={{ borderColor: "var(--border)" }}>
                    <th className="pb-2 font-normal">Time</th><th className="font-normal">Alert</th><th className="font-normal">Entity</th>
                    <th className="font-normal">Role</th><th className="font-normal">Technique</th>
                  </tr>
                </thead>
                <tbody>
                  {inc.evidence.slice(0, 15).map((r, i) => (
                    <tr key={i} className="border-b align-top" style={{ borderColor: "var(--border)" }}>
                      <td className="mono py-2 pr-3 whitespace-nowrap" style={{ color: "var(--data)" }}>{new Date(r.Timestamp).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}</td>
                      <td className="py-2 pr-3">{r.AlertTitle ?? `Alert ${r.AlertId}`}</td>
                      <td className="mono py-2 pr-3">{r.IpAddress ?? r.DeviceId ?? r.AccountSid ?? "—"}</td>
                      <td className="py-2 pr-3" style={{ color: r.EvidenceRole === "Impacted" ? "var(--high)" : "var(--muted)" }}>{r.EvidenceRole ?? "—"}</td>
                      <td className="mono py-2">{r.MitreTechniques?.replaceAll(";", ", ") || "—"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Panel>
        </div>

        <div className="min-w-0 space-y-5">
          <Panel title="Analyst review">
            <ReviewControls incident={inc} onDone={load} />
            {!inc.review && (
              <p className="mono mt-3 text-xs" style={{ color: "var(--muted)" }}>
                Your label becomes the ground truth for this incident and feeds the agreement rate on the overview.
              </p>
            )}
          </Panel>

          <Panel title="MITRE ATT&CK techniques">
            {inc.mitre.length === 0 ? <Notice>No techniques tagged on this incident.</Notice> : (
              <div className="flex flex-wrap gap-2">
                {inc.mitre.map((t) => (
                  <a key={t} href={mitreUrl(t)} target="_blank" rel="noopener noreferrer" title="Open on attack.mitre.org"
                    className="mono border px-2 py-1 text-xs hover:bg-[var(--panel-raised)]" style={{ borderColor: "var(--border)", color: "var(--muted)" }}>
                    <span style={{ color: "var(--data)" }}>{t}</span> {mitreName(t)} ↗
                  </a>
                ))}
              </div>
            )}
          </Panel>

          <Panel title="Entities">
            {([["IpAddress", inc.entities.ips], ["DeviceId", inc.entities.devices], ["AccountSid", inc.entities.accounts]] as const).map(([label, items]) => (
              <div key={label} className="mb-3 last:mb-0">
                <p className="text-xs" style={{ color: "var(--muted)" }}>{label} ({items.length})</p>
                <div className="mt-1.5 flex flex-wrap gap-2">
                  {items.length === 0 ? <span className="text-xs" style={{ color: "var(--muted)" }}>None</span> : items.map((e) => (
                    <span key={e} className="mono border px-2 py-0.5 text-xs" style={{ borderColor: "var(--border)" }}>{e}</span>
                  ))}
                </div>
              </div>
            ))}
          </Panel>
        </div>
      </div>
    </div>
  );
}
