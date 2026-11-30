import type { EvidenceRow, IncidentFeatures } from "./features";
import type { Triage, Verdict } from "./verdicts";

// pending_review: model has spoken, no analyst yet.
// confirmed:      analyst agreed with the model's verdict.
// overridden:     analyst chose a different verdict.
export type ReviewStatus = "pending_review" | "confirmed" | "overridden";

export type Incident = {
  id: number;
  title: string;
  first_seen: string;
  last_seen: string;
  status: ReviewStatus;
  triage: Triage;
  features: IncidentFeatures;
  mitre: string[];
  entities: { ips: string[]; devices: string[]; accounts: string[] };
  evidence: EvidenceRow[];           // a capped sample of the raw rows
  review?: { verdict: Verdict; at: string };
};

// Live feed item: one incident the moment it has been triaged.
export type TriageEvent = {
  id: string;
  incident_id: number;
  title: string;
  triage: Triage;
  n_alerts: number;
  n_evidence: number;
  n_entities: number;
  timestamp: string;
};

export type Stats = {
  evidence_rows_today: number;
  triaged_today: number;
  pending_review: number;
  verdict_counts: Record<Verdict, number>;
  agreement: { reviewed: number; agreed: number; rate: number | null };
  timeline: { hour: string; incidents: number }[];
};

export type AnalystReply = { answer: string; evidence: string[]; incident_id?: number };
