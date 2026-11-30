import { VERDICTS, VerdictProbs, Verdict } from "./verdicts";

// One row of raw GUIDE evidence. Only the columns the triage layer reads.
export type EvidenceRow = {
  IncidentId: number;
  AlertId: number;
  Timestamp: string;                 // ISO 8601
  AlertTitle?: string;
  Category?: string;
  MitreTechniques?: string | null;   // "T1078;T1566.001"
  EntityType?: string;
  EvidenceRole?: "Impacted" | "Related";
  IpAddress?: string | null;
  DeviceId?: string | null;
  AccountSid?: string | null;
  IncidentGrade?: Verdict | null;    // only present in labelled (training) data
};

// The 12 incident-level behavioural features, one row per incident.
// Keep in sync with the feature list in build.py (they arrive in metadata.json).
export type IncidentFeatures = {
  n_alerts: number;
  n_evidence_rows: number;
  evidence_per_alert: number;
  duration_min: number;
  first_hour: number;
  n_ips: number;
  n_devices: number;
  n_accounts: number;
  n_impacted_rows: number;
  impacted_ratio: number;
  n_mitre_techniques: number;
  n_mitre_rows: number;
};
export type FeatureKey = keyof IncidentFeatures;

export type FeatureGroup = "Volume" | "Timing" | "Entities" | "Impact" | "MITRE ATT&CK";

export const FEATURE_META: { key: FeatureKey; label: string; group: FeatureGroup; hint: string; fmt?: (n: number) => string }[] = [
  { key: "n_alerts", label: "Alerts", group: "Volume", hint: "Distinct AlertId in the incident" },
  { key: "n_evidence_rows", label: "Evidence rows", group: "Volume", hint: "Raw evidence rows collapsed into this incident" },
  { key: "evidence_per_alert", label: "Evidence per alert", group: "Volume", hint: "Average evidence rows per alert", fmt: (n) => n.toFixed(1) },
  { key: "duration_min", label: "Duration", group: "Timing", hint: "Earliest to latest timestamp", fmt: (n) => (n >= 120 ? `${(n / 60).toFixed(1)} h` : `${Math.round(n)} min`) },
  { key: "first_hour", label: "First activity", group: "Timing", hint: "Hour of day (UTC) of the first alert", fmt: (n) => `${String(n).padStart(2, "0")}:00` },
  { key: "n_ips", label: "IP addresses", group: "Entities", hint: "Distinct IpAddress" },
  { key: "n_devices", label: "Devices", group: "Entities", hint: "Distinct DeviceId" },
  { key: "n_accounts", label: "Accounts", group: "Entities", hint: "Distinct AccountSid" },
  { key: "n_impacted_rows", label: "Impacted rows", group: "Impact", hint: "Evidence rows with role Impacted" },
  { key: "impacted_ratio", label: "Impacted share", group: "Impact", hint: "Impacted rows / all evidence rows", fmt: (n) => `${Math.round(n * 100)}%` },
  { key: "n_mitre_techniques", label: "Techniques", group: "MITRE ATT&CK", hint: "Distinct MITRE ATT&CK techniques parsed from the rows" },
  { key: "n_mitre_rows", label: "Rows with a technique", group: "MITRE ATT&CK", hint: "Evidence rows that carry any technique" },
];

export const FEATURE_GROUPS: FeatureGroup[] = ["Volume", "Timing", "Entities", "Impact", "MITRE ATT&CK"];

export function fmtFeature(key: FeatureKey, value: number): string {
  const m = FEATURE_META.find((f) => f.key === key);
  return m?.fmt ? m.fmt(value) : String(Math.round(value));
}

// A small lookup so technique IDs read as names in the UI. GUIDE only ships IDs.
const MITRE_NAMES: Record<string, string> = {
  T1046: "Network Service Discovery", T1059: "Command and Scripting Interpreter", "T1059.001": "PowerShell",
  T1003: "OS Credential Dumping", T1021: "Remote Services", T1078: "Valid Accounts", T1110: "Brute Force",
  T1566: "Phishing", T1087: "Account Discovery", T1190: "Exploit Public-Facing Application",
  T1595: "Active Scanning", T1071: "Application Layer Protocol",
};
export const mitreName = (id: string) => MITRE_NAMES[id] ?? "";
export const mitreUrl = (id: string) => `https://attack.mitre.org/techniques/${id.replace(".", "/")}/`;

export const parseMitre = (raw?: string | null): string[] =>
  (raw ?? "").split(";").map((s) => s.trim()).filter(Boolean);

export type IncidentAggregate = {
  incident_id: number;
  features: IncidentFeatures;
  mitre: string[];
  entities: { ips: string[]; devices: string[]; accounts: string[] };
  first_seen: string;
  last_seen: string;
  resolved_label: Verdict | null; // majority vote over IncidentGrade, if the rows carry labels
};

// Mirror of build.py: collapse evidence rows into one summary row per incident.
export function aggregateEvidence(rows: EvidenceRow[]): IncidentAggregate[] {
  const groups = new Map<number, EvidenceRow[]>();
  for (const r of rows) groups.set(r.IncidentId, [...(groups.get(r.IncidentId) ?? []), r]);

  return [...groups.entries()].map(([incident_id, g]) => {
    const times = g.map((r) => new Date(r.Timestamp).getTime()).filter((t) => !Number.isNaN(t));
    const t0 = Math.min(...times);
    const t1 = Math.max(...times);
    const distinct = (pick: (r: EvidenceRow) => string | null | undefined) =>
      [...new Set(g.map(pick).filter((v): v is string => !!v))];
    const ips = distinct((r) => r.IpAddress);
    const devices = distinct((r) => r.DeviceId);
    const accounts = distinct((r) => r.AccountSid);
    const alerts = new Set(g.map((r) => r.AlertId)).size;
    const mitre = [...new Set(g.flatMap((r) => parseMitre(r.MitreTechniques)))];
    const impacted = g.filter((r) => r.EvidenceRole === "Impacted").length;

    const votes = new Map<Verdict, number>();
    for (const r of g) if (r.IncidentGrade) votes.set(r.IncidentGrade, (votes.get(r.IncidentGrade) ?? 0) + 1);
    const resolved_label = votes.size
      ? VERDICTS.reduce((best, v) => ((votes.get(v) ?? 0) > (votes.get(best) ?? 0) ? v : best), VERDICTS[0])
      : null;

    return {
      incident_id,
      features: {
        n_alerts: alerts,
        n_evidence_rows: g.length,
        evidence_per_alert: g.length / Math.max(alerts, 1),
        duration_min: Number.isFinite(t0) ? (t1 - t0) / 60000 : 0,
        first_hour: Number.isFinite(t0) ? new Date(t0).getUTCHours() : 0,
        n_ips: ips.length,
        n_devices: devices.length,
        n_accounts: accounts.length,
        n_impacted_rows: impacted,
        impacted_ratio: impacted / g.length,
        n_mitre_techniques: mitre.length,
        n_mitre_rows: g.filter((r) => parseMitre(r.MitreTechniques).length > 0).length,
      },
      mitre,
      entities: { ips, devices, accounts },
      first_seen: Number.isFinite(t0) ? new Date(t0).toISOString() : "",
      last_seen: Number.isFinite(t1) ? new Date(t1).toISOString() : "",
      resolved_label,
    };
  });
}

// Demo-only stand-in for the XGBoost model so the UI works with no API attached.
// It is a hand-written heuristic, NOT the trained model. Real verdicts come from
// POST /api/triage once NEXT_PUBLIC_USE_MOCK=false.
export function demoScore(f: IncidentFeatures): VerdictProbs {
  const businessHours = f.first_hour >= 8 && f.first_hour <= 18;
  const tp = 0.8 * Math.log1p(f.n_mitre_techniques) + 0.5 * Math.log1p(f.n_accounts) + 0.4 * Math.log1p(f.n_devices)
    + 1.2 * f.impacted_ratio + (businessHours ? 0 : 0.5) - 0.6;
  const bp = 0.5 * Math.log1p(f.n_alerts) + (businessHours ? 0.8 : 0) + 0.3 * Math.log1p(f.duration_min / 60) - 0.2;
  const fp = 0.9 - 0.5 * Math.log1p(f.n_mitre_techniques) - 0.6 * f.impacted_ratio + (f.n_alerts <= 2 ? 0.8 : 0);
  const logits = [tp, bp, fp];
  const m = Math.max(...logits);
  const exps = logits.map((l) => Math.exp(l - m));
  const sum = exps.reduce((a, b) => a + b, 0);
  return { TruePositive: exps[0] / sum, BenignPositive: exps[1] / sum, FalsePositive: exps[2] / sum };
}
