import { buildIncident, makeMockIncidents } from "./mock";
import type { AnalystReply, Incident, Stats, TriageEvent } from "./types";
import { VERDICTS, VERDICT_META, Verdict } from "./verdicts";

export * from "./types";
export * from "./verdicts";
export type { EvidenceRow, IncidentFeatures } from "./features";
export { fmtFeature as fmtFeatureValue } from "./features";

// The ML triage service (FastAPI) listens on :8000 by default.
const BASE = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8000";
const WS = process.env.NEXT_PUBLIC_WS_URL ?? "ws://localhost:8000/ws/triage";
export const USING_MOCK = process.env.NEXT_PUBLIC_USE_MOCK !== "false";

const incidents: Incident[] = makeMockIncidents();

async function call<T>(path: string, init?: RequestInit): Promise<T> {
  const token = typeof window !== "undefined" ? localStorage.getItem("token") : null;
  const res = await fetch(`${BASE}${path}`, {
    ...init,
    headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
  });
  if (!res.ok) throw new Error(`API ${res.status}`);
  return res.json();
}

const isPending = (i: Incident) => i.status === "pending_review";

// ---- Overview numbers -----------------------------------------------------
// Pending and agreement come from the live incident list, so a review on one
// page shows on the dashboard the next time it loads.
function computeStats(): Stats {
  const reviewed = incidents.filter((i) => i.review);
  const agreed = reviewed.filter((i) => i.review!.verdict === i.triage.verdict).length;
  const base = { TruePositive: 71, BenignPositive: 38, FalsePositive: 55 };
  const counts = [8, 12, 15, 19, 31, 22];
  const now = new Date();
  const timeline = counts.map((incidents, i) => {
    const h = (now.getHours() - (counts.length - 1 - i) + 24) % 24;
    return { hour: `${String(h).padStart(2, "0")}:00`, incidents };
  });
  return {
    evidence_rows_today: 1284,
    triaged_today: base.TruePositive + base.BenignPositive + base.FalsePositive,
    pending_review: incidents.filter(isPending).length,
    verdict_counts: base,
    agreement: { reviewed: reviewed.length, agreed, rate: reviewed.length ? agreed / reviewed.length : null },
    timeline,
  };
}

export const getStats = async (): Promise<Stats> => (USING_MOCK ? computeStats() : call("/api/stats/overview"));
export const getIncidents = async (): Promise<Incident[]> => (USING_MOCK ? incidents : call("/api/incidents"));
export const getIncident = async (id: number): Promise<Incident | undefined> =>
  USING_MOCK ? incidents.find((i) => i.id === id) : call(`/api/incidents/${id}`);

// Analyst's final label for an incident: confirm the model's pick or change it.
export async function reviewIncident(id: number, verdict: Verdict) {
  if (!USING_MOCK) return call(`/api/incidents/${id}/review`, { method: "POST", body: JSON.stringify({ verdict }) });
  const inc = incidents.find((i) => i.id === id);
  if (inc) {
    inc.review = { verdict, at: new Date().toISOString() };
    inc.status = verdict === inc.triage.verdict ? "confirmed" : "overridden";
  }
}

// ---- Live feed ---------------------------------------------------------------
let nextLiveId = 4900;
export function subscribeTriage(onEvent: (e: TriageEvent) => void): () => void {
  if (USING_MOCK) {
    const t = setInterval(() => {
      // Skewed like real queues: most incidents are noise or expected activity.
      const roll = Math.random();
      const grade: Verdict = roll < 0.35 ? "TruePositive" : roll < 0.65 ? "BenignPositive" : "FalsePositive";
      const inc = buildIncident(nextLiveId++, grade, new Date().toISOString(), Math.floor(Math.random() * 1e9));
      incidents.unshift(inc);
      incidents.splice(30);
      onEvent({
        id: crypto.randomUUID().slice(0, 6), incident_id: inc.id, title: inc.title, triage: inc.triage,
        n_alerts: inc.features.n_alerts,
        n_evidence: inc.features.n_evidence_rows,
        n_entities: inc.features.n_ips + inc.features.n_devices + inc.features.n_accounts,
        timestamp: new Date().toISOString(),
      });
    }, 4000);
    return () => clearInterval(t);
  }
  const ws = new WebSocket(WS);
  ws.onmessage = (e) => onEvent(JSON.parse(e.data));
  return () => ws.close();
}

// ---- AI analyst (rule-based in demo mode) ------------------------------------
const has = (q: string, words: string[]) => words.some((w) => q.includes(w));
const pTP = (i: Incident) => i.triage.probabilities.TruePositive;
const line = (i: Incident) => `#${i.id} ${VERDICT_META[i.triage.verdict].label} ${Math.round(i.triage.confidence * 100)}% — ${i.title}`;

export async function askAnalyst(question: string): Promise<AnalystReply> {
  if (!USING_MOCK) return call("/api/analyst/ask", { method: "POST", body: JSON.stringify({ question }) });
  await new Promise((r) => setTimeout(r, 600));

  const q = question.toLowerCase();
  const inc = incidents.find((i) => q.includes(`#${i.id}`) || q.includes(`incident ${i.id}`));

  if (inc) {
    const m = VERDICT_META[inc.triage.verdict];
    const f = inc.features;
    if (has(q, ["recommend", "action", "respond", "should we", "what to do"])) {
      return { answer: `Incident #${inc.id} is classified ${m.label} (${Math.round(inc.triage.confidence * 100)}%). Suggested next step: ${m.action}.`, evidence: [m.meaning], incident_id: inc.id };
    }
    if (has(q, ["mitre", "technique", "tactic"])) {
      return { answer: `Incident #${inc.id} carries ${inc.mitre.length} MITRE ATT&CK technique(s).`, evidence: inc.mitre, incident_id: inc.id };
    }
    if (has(q, ["entity", "entities", "ip", "device", "account", "affected", "impact"])) {
      return { answer: `Incident #${inc.id} touches ${f.n_ips} IP address(es), ${f.n_devices} device(s) and ${f.n_accounts} account(s).`, evidence: [...inc.entities.ips, ...inc.entities.devices, ...inc.entities.accounts].slice(0, 8), incident_id: inc.id };
    }
    if (has(q, ["why", "feature", "evidence", "proof", "probab"])) {
      return {
        answer: `Key facts for incident #${inc.id}.`,
        evidence: [
          `${f.n_alerts} alerts, ${f.n_evidence_rows} evidence rows over ${Math.round(f.duration_min)} min`,
          `first activity at ${String(f.first_hour).padStart(2, "0")}:00 UTC`,
          `${f.n_mitre_techniques} MITRE techniques, ${Math.round(f.impacted_ratio * 100)}% impacted evidence`,
          ...VERDICTS.map((v) => `${v}: ${Math.round(inc.triage.probabilities[v] * 100)}%`),
        ],
        incident_id: inc.id,
      };
    }
    return {
      answer: `Incident #${inc.id} is classified ${m.label} at ${Math.round(inc.triage.confidence * 100)}% confidence. ${m.meaning}`,
      evidence: [`${f.n_alerts} alerts across ${f.n_ips + f.n_devices + f.n_accounts} entities`, `Status: ${inc.status.replaceAll("_", " ")}`],
      incident_id: inc.id,
    };
  }

  const pending = incidents.filter(isPending);
  const wanted = has(q, ["false positive", "dismiss"]) ? "FalsePositive" : has(q, ["benign"]) ? "BenignPositive" : null;
  if (wanted) {
    const hits = incidents.filter((i) => i.triage.verdict === wanted);
    return { answer: `${hits.length} incident(s) are classified ${VERDICT_META[wanted].label}.`, evidence: hits.slice(0, 8).map(line) };
  }
  if (has(q, ["pending", "review", "open", "queue"])) {
    return { answer: `${pending.length} incident(s) are waiting for analyst review.`, evidence: pending.slice(0, 8).map(line) };
  }
  if (has(q, ["first", "priority", "urgent", "worst", "highest", "true positive"])) {
    const top = [...pending].sort((a, b) => pTP(b) - pTP(a))[0];
    if (top) return { answer: `Review #${top.id} first: it has the highest True Positive probability (${Math.round(pTP(top) * 100)}%). ${top.title}.`, evidence: [line(top)], incident_id: top.id };
    return { answer: "No incidents are waiting for review.", evidence: [] };
  }
  return {
    answer: "Ask about one incident by number, for example “Why was incident #4821 flagged?”, or about the review queue.",
    evidence: [],
  };
}
