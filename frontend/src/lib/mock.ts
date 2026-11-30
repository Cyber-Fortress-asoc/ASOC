// Demo data used while NEXT_PUBLIC_USE_MOCK is not "false".
// The generator below plays the role of load.py's schema-matched synthetic
// incidents: same columns as GUIDE evidence, no raw dataset needed.
import { EvidenceRow, aggregateEvidence, demoScore } from "./features";
import type { Incident, ReviewStatus } from "./types";
import { VERDICTS, Verdict, toTriage } from "./verdicts";

export const DEMO_MODEL_VERSION = "demo-0";

function rng(seed: number) {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
type Rand = () => number;
const int = (r: Rand, [lo, hi]: [number, number]) => lo + Math.floor(r() * (hi - lo + 1));
const pick = <T,>(r: Rand, xs: T[]) => xs[Math.floor(r() * xs.length)];
const sample = <T,>(r: Rand, xs: T[], n: number) => [...xs].sort(() => r() - 0.5).slice(0, n);

const IP_POOL = ["203.0.113.9", "203.0.113.41", "198.51.100.23", "198.51.100.77", "192.0.2.14", "192.0.2.88", "10.0.0.15", "10.0.3.22", "10.0.7.4", "172.16.4.9"];
const DEVICE_POOL = Array.from({ length: 16 }, (_, i) => `dev-${4001 + i * 7}`);
const ACCOUNT_POOL = Array.from({ length: 10 }, (_, i) => `acct-${1101 + i * 13}`);

type Archetype = {
  grade: Verdict; titles: string[];
  alerts: [number, number]; rowsPerAlert: [number, number]; durationMin: [number, number]; hours: [number, number];
  ips: [number, number]; devices: [number, number]; accounts: [number, number];
  impacted: number; mitre: string[]; mitreCount: [number, number];
  alertTypes: { title: string; category: string }[];
};

export const ARCHETYPES: Record<Verdict, Archetype> = {
  TruePositive: {
    grade: "TruePositive",
    titles: ["Credential theft followed by lateral movement", "Password spray then privileged sign-in", "Phishing payload and credential dumping"],
    alerts: [6, 11], rowsPerAlert: [3, 5], durationMin: [180, 900], hours: [0, 5],
    ips: [2, 4], devices: [3, 6], accounts: [2, 4], impacted: 0.6,
    mitre: ["T1078", "T1110", "T1021", "T1003", "T1059.001", "T1566"], mitreCount: [3, 5],
    alertTypes: [
      { title: "Sign-in from anonymous IP", category: "InitialAccess" }, { title: "Credential dumping attempt", category: "CredentialAccess" },
      { title: "Lateral movement over SMB", category: "LateralMovement" }, { title: "Suspicious PowerShell command", category: "Execution" },
    ],
  },
  BenignPositive: {
    grade: "BenignPositive",
    titles: ["Scheduled red-team exercise", "Authorised vulnerability scan", "Admin remote-management activity"],
    alerts: [3, 7], rowsPerAlert: [2, 4], durationMin: [40, 240], hours: [9, 16],
    ips: [1, 2], devices: [2, 4], accounts: [1, 2], impacted: 0.35,
    mitre: ["T1046", "T1595", "T1087"], mitreCount: [1, 2],
    alertTypes: [
      { title: "Network service scan", category: "Discovery" }, { title: "Repeated failed sign-ins", category: "CredentialAccess" },
      { title: "Remote service enumeration", category: "Discovery" },
    ],
  },
  FalsePositive: {
    grade: "FalsePositive",
    titles: ["Single noisy anomaly detector", "Unusual sign-in location, known traveller", "Large download by backup service"],
    alerts: [1, 2], rowsPerAlert: [1, 3], durationMin: [0, 6], hours: [6, 22],
    ips: [1, 1], devices: [1, 2], accounts: [0, 1], impacted: 0.1,
    mitre: ["T1071"], mitreCount: [0, 1],
    alertTypes: [{ title: "Anomalous file download", category: "Exfiltration" }, { title: "Unfamiliar sign-in properties", category: "InitialAccess" }],
  },
};

export function generateEvidence(incidentId: number, grade: Verdict, baseIso: string, r: Rand): EvidenceRow[] {
  const a = ARCHETYPES[grade];
  const nAlerts = int(r, a.alerts);
  const duration = int(r, a.durationMin);
  const start = new Date(baseIso);
  start.setUTCHours(int(r, a.hours), int(r, [0, 59]), 0, 0);

  const ips = sample(r, IP_POOL, int(r, a.ips));
  const devices = sample(r, DEVICE_POOL, int(r, a.devices));
  const accounts = sample(r, ACCOUNT_POOL, int(r, a.accounts));
  const entities = [
    ...ips.map((v) => ({ EntityType: "Ip", IpAddress: v })),
    ...devices.map((v) => ({ EntityType: "Machine", DeviceId: v })),
    ...accounts.map((v) => ({ EntityType: "User", AccountSid: v })),
  ];
  const techniques = sample(r, a.mitre, int(r, a.mitreCount));
  const rowsPerAlert = Array.from({ length: nAlerts }, () => int(r, a.rowsPerAlert));
  const total = Math.max(rowsPerAlert.reduce((x, y) => x + y, 0), entities.length);
  while (rowsPerAlert.reduce((x, y) => x + y, 0) < total) rowsPerAlert[0] += 1;

  const rows: EvidenceRow[] = [];
  let k = 0;
  rowsPerAlert.forEach((n, alertIdx) => {
    const type = a.alertTypes[alertIdx % a.alertTypes.length];
    const offset = nAlerts === 1 ? 0 : alertIdx === nAlerts - 1 ? duration : Math.floor(r() * duration);
    const ts = new Date(start.getTime() + offset * 60000).toISOString();
    const withTechnique = techniques.length > 0 && r() < 0.85;
    for (let j = 0; j < n; j++, k++) {
      const entity = k < entities.length ? entities[k] : pick(r, entities.length ? entities : [{ EntityType: "Ip", IpAddress: ips[0] ?? IP_POOL[0] }]);
      const noisy = r() < 0.05; // a few rows carry a stray label, so the majority vote has work to do
      rows.push({
        IncidentId: incidentId, AlertId: incidentId * 100 + alertIdx, Timestamp: ts,
        AlertTitle: type.title, Category: type.category,
        MitreTechniques: withTechnique ? sample(r, techniques, Math.min(techniques.length, 1 + (r() < 0.4 ? 1 : 0))).join(";") : null,
        EvidenceRole: r() < a.impacted ? "Impacted" : "Related",
        IncidentGrade: noisy ? pick(r, VERDICTS.filter((v) => v !== grade)) : grade,
        ...entity,
      });
    }
  });
  return rows;
}

export function buildIncident(id: number, grade: Verdict, baseIso: string, seed: number, status: ReviewStatus = "pending_review", reviewed?: Verdict): Incident {
  const r = rng(seed);
  const rows = generateEvidence(id, grade, baseIso, r);
  const agg = aggregateEvidence(rows)[0];
  return {
    id, title: pick(r, ARCHETYPES[grade].titles),
    first_seen: agg.first_seen, last_seen: agg.last_seen,
    status, triage: toTriage(demoScore(agg.features), DEMO_MODEL_VERSION),
    features: agg.features, mitre: agg.mitre, entities: agg.entities,
    evidence: rows.sort((x, y) => x.Timestamp.localeCompare(y.Timestamp)).slice(0, 40),
    review: reviewed ? { verdict: reviewed, at: "2026-11-29T08:30:00.000Z" } : undefined,
  };
}

export function makeMockIncidents(): Incident[] {
  const day = "2026-11-29T00:00:00Z";
  const prev = "2026-11-28T00:00:00Z";
  return [
    buildIncident(4821, "TruePositive", day, 11),
    buildIncident(4820, "TruePositive", day, 23),
    buildIncident(4819, "BenignPositive", day, 37),
    buildIncident(4818, "FalsePositive", day, 41),
    buildIncident(4817, "BenignPositive", day, 53),
    buildIncident(4816, "TruePositive", prev, 61, "confirmed", "TruePositive"),
    buildIncident(4815, "FalsePositive", prev, 73, "confirmed", "FalsePositive"),
    buildIncident(4814, "BenignPositive", prev, 89, "overridden", "FalsePositive"),
  ];
}
