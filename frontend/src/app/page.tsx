"use client";
import { memo, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Area, AreaChart, Bar, BarChart, Cell, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import {
  Incident, Stats, TriageEvent, VERDICTS, VERDICT_META, Verdict,
  getIncidents, getStats, subscribeTriage,
} from "@/lib/api";
import { Notice, Panel, ProbBar, Skeleton, StatCard, VerdictTag } from "@/components/ui";

const FEED_MAX = 50;
const FLUSH_MS = 1000; // apply incoming incidents in 1-second batches

type Filter = "all" | Verdict;
const FILTERS: Filter[] = ["all", ...VERDICTS];

function applyEvents(s: Stats, batch: TriageEvent[]): Stats {
  const verdict_counts = { ...s.verdict_counts };
  for (const e of batch) verdict_counts[e.triage.verdict] += 1;
  const last = s.timeline.length - 1;
  const timeline = s.timeline.map((p, i) => (i === last ? { ...p, incidents: p.incidents + batch.length } : p));
  return {
    ...s,
    evidence_rows_today: s.evidence_rows_today + batch.reduce((n, e) => n + e.n_evidence, 0),
    triaged_today: s.triaged_today + batch.length,
    pending_review: s.pending_review + batch.length,
    verdict_counts, timeline,
  };
}

const FeedRow = memo(function FeedRow({ e }: { e: TriageEvent }) {
  return (
    <li>
      <Link href={`/incidents/${e.incident_id}`} className="flex items-center gap-4 rounded px-2 py-2.5 hover:bg-[var(--panel-raised)]">
        <span className="mono w-16" style={{ color: "var(--data)" }}>#{e.incident_id}</span>
        <span className="min-w-0 flex-1 truncate">{e.title}</span>
        <VerdictTag verdict={e.triage.verdict} confidence={e.triage.confidence} />
        <span className="mono hidden text-xs xl:inline" style={{ color: "var(--muted)" }}>{e.n_alerts} alerts, {e.n_entities} entities</span>
        <span className="mono text-xs" style={{ color: "var(--muted)" }}>{new Date(e.timestamp).toLocaleTimeString()}</span>
      </Link>
    </li>
  );
});

export default function Dashboard() {
  const [stats, setStats] = useState<Stats | null>(null);
  const [top, setTop] = useState<Incident[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [feed, setFeed] = useState<TriageEvent[]>([]);
  const [filter, setFilter] = useState<Filter>("all");
  const [paused, setPaused] = useState(false);
  const [queued, setQueued] = useState(0);
  const [updated, setUpdated] = useState("");

  const incoming = useRef<TriageEvent[]>([]);
  const held = useRef<TriageEvent[]>([]);
  const pausedRef = useRef(false);

  useEffect(() => {
    getStats()
      .then((s) => { setStats(s); setUpdated(new Date().toLocaleTimeString()); })
      .catch((e) => setError(e instanceof Error ? e.message : "Failed to load stats"));
    getIncidents()
      .then((list) => setTop(
        list.filter((i) => i.status === "pending_review")
          .sort((a, b) => b.triage.probabilities.TruePositive - a.triage.probabilities.TruePositive)
          .slice(0, 4),
      ))
      .catch(() => setTop([]));
  }, []);

  useEffect(() => {
    const unsubscribe = subscribeTriage((e) => incoming.current.push(e));
    const timer = setInterval(() => {
      const batch = incoming.current;
      if (batch.length === 0) return;
      incoming.current = [];
      setStats((s) => (s ? applyEvents(s, batch) : s));
      setUpdated(new Date().toLocaleTimeString());
      const newestFirst = batch.slice().reverse();
      if (pausedRef.current) {
        held.current = [...newestFirst, ...held.current];
        setQueued(held.current.length);
      } else {
        setFeed((f) => [...newestFirst, ...f].slice(0, FEED_MAX));
      }
    }, FLUSH_MS);
    return () => { unsubscribe(); clearInterval(timer); };
  }, []);

  function togglePause() {
    const next = !pausedRef.current;
    pausedRef.current = next;
    setPaused(next);
    if (!next) {
      const h = held.current;
      held.current = [];
      setQueued(0);
      setFeed((f) => [...h, ...f].slice(0, FEED_MAX));
    }
  }

  if (error) {
    return (
      <div className="space-y-2">
        <h1 className="text-2xl font-semibold">Overview</h1>
        <Notice kind="error">Could not load the overview: {error}</Notice>
      </div>
    );
  }

  if (!stats) {
    return (
      <div className="space-y-6">
        <Skeleton className="h-8 w-40" />
        <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">{[0, 1, 2, 3].map((n) => <Skeleton key={n} className="h-28" />)}</div>
        <div className="grid gap-4 lg:grid-cols-2"><Skeleton className="h-60" /><Skeleton className="h-60" /></div>
      </div>
    );
  }

  const visible = filter === "all" ? feed : feed.filter((e) => e.triage.verdict === filter);
  const tooltipStyle = { background: "var(--panel-raised)", border: "1px solid var(--border)", fontSize: 14 };
  const chartData = VERDICTS.map((v) => ({ name: VERDICT_META[v].label, count: stats.verdict_counts[v], color: VERDICT_META[v].color }));
  const a = stats.agreement;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold">Overview</h1>
        <p className="mono text-sm" style={{ color: "var(--muted)" }}>Last updated {updated}</p>
      </div>

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <StatCard label="Incidents today" value={stats.triaged_today} />
        <StatCard label="Waiting for review" value={stats.pending_review} accent="var(--medium)" href="/incidents" />
        <StatCard label="Likely real threats" value={stats.verdict_counts.TruePositive} accent="var(--tp)" href="/incidents" hint="Classified True Positive" />
        <StatCard
          label="Analyst agreement"
          value={a.rate === null ? "—" : `${Math.round(a.rate * 100)}`}
          unit={a.rate === null ? undefined : "%"}
          accent="var(--accent)"
          hint={a.reviewed ? `${a.agreed} of ${a.reviewed} reviewed` : "No reviews yet"}
        />
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Panel title="Incidents by classification">
          <ResponsiveContainer width="100%" height={220}>
            <BarChart data={chartData}>
              <XAxis dataKey="name" stroke="var(--muted)" fontSize={13} />
              <YAxis stroke="var(--muted)" fontSize={13} />
              <Tooltip contentStyle={tooltipStyle} cursor={{ fill: "rgba(255,255,255,0.05)" }} />
              <Bar dataKey="count" isAnimationActive={false}>
                {chartData.map((d) => <Cell key={d.name} fill={d.color} />)}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </Panel>
        <Panel title="Incidents per hour">
          <ResponsiveContainer width="100%" height={220}>
            <AreaChart data={stats.timeline}>
              <XAxis dataKey="hour" stroke="var(--muted)" fontSize={13} />
              <YAxis stroke="var(--muted)" fontSize={13} />
              <Tooltip contentStyle={tooltipStyle} cursor={{ stroke: "var(--border)" }} />
              <Area dataKey="incidents" stroke="var(--data)" fill="var(--data)" fillOpacity={0.15} strokeWidth={2} isAnimationActive={false} />
            </AreaChart>
          </ResponsiveContainer>
        </Panel>
      </div>

      <Panel title="Review these first" action={<Link href="/incidents" className="text-sm hover:underline" style={{ color: "var(--data)" }}>All incidents</Link>}>
        {top.length === 0 ? <Notice>Nothing is waiting for review.</Notice> : (
          <ul className="divide-y" style={{ borderColor: "var(--border)" }}>
            {top.map((i) => (
              <li key={i.id}>
                <Link href={`/incidents/${i.id}`} className="flex flex-wrap items-center gap-4 rounded px-2 py-3 hover:bg-[var(--panel-raised)]">
                  <span className="mono w-16" style={{ color: "var(--data)" }}>#{i.id}</span>
                  <span className="min-w-0 flex-1 truncate">{i.title}</span>
                  <span className="w-36"><ProbBar probs={i.triage.probabilities} /></span>
                  <VerdictTag verdict={i.triage.verdict} confidence={i.triage.confidence} />
                </Link>
              </li>
            ))}
          </ul>
        )}
      </Panel>

      <Panel title="Live incident feed">
        <div className="mb-3 flex flex-wrap items-center gap-2 text-sm">
          {FILTERS.map((f) => (
            <button key={f} onClick={() => setFilter(f)} aria-pressed={filter === f} className="rounded border px-3 py-1"
              style={{ borderColor: "var(--border)", background: filter === f ? "var(--panel-raised)" : "transparent", color: filter === f ? "var(--accent)" : "var(--muted)" }}>
              {f === "all" ? "All" : VERDICT_META[f].label}
            </button>
          ))}
          <button onClick={togglePause} className="ml-auto rounded border px-3 py-1" style={{ borderColor: "var(--border)", color: "var(--text)" }}>
            {paused ? (queued > 0 ? `Resume (${queued} new)` : "Resume") : "Pause"}
          </button>
        </div>
        {visible.length === 0 && <Notice>{feed.length === 0 ? "Waiting for incidents…" : "No incidents match this filter."}</Notice>}
        <ul className="max-h-[440px] divide-y overflow-y-auto" style={{ borderColor: "var(--border)" }}>
          {visible.map((e) => <FeedRow key={e.id + e.timestamp} e={e} />)}
        </ul>
      </Panel>
    </div>
  );
}
