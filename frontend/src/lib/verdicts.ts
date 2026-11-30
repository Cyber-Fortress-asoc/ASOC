// The three IncidentGrade classes the triage model predicts. These names match
// the GUIDE dataset's IncidentGrade column and the REST API exactly.
export const VERDICTS = ["TruePositive", "BenignPositive", "FalsePositive"] as const;
export type Verdict = (typeof VERDICTS)[number];
export type VerdictProbs = Record<Verdict, number>;

export type Triage = {
  verdict: Verdict;
  confidence: number; // probability of the predicted verdict, 0..1
  probabilities: VerdictProbs;
  model_version: string;
};

export const VERDICT_META: Record<Verdict, { label: string; short: string; color: string; meaning: string; action: string }> = {
  TruePositive: {
    label: "True Positive", short: "TP", color: "var(--tp)",
    meaning: "Malicious activity. The detection found a real threat.",
    action: "Escalate and start response",
  },
  BenignPositive: {
    label: "Benign Positive", short: "BP", color: "var(--bp)",
    meaning: "Real activity that the detector correctly saw, but it is expected, such as a pen test or an admin task.",
    action: "Acknowledge and close",
  },
  FalsePositive: {
    label: "False Positive", short: "FP", color: "var(--fp)",
    meaning: "The detector fired on harmless activity. Nothing happened.",
    action: "Dismiss and tune the detector",
  },
};

export function topVerdict(p: VerdictProbs): Verdict {
  return VERDICTS.reduce((best, v) => (p[v] > p[best] ? v : best), VERDICTS[0]);
}

export function toTriage(probabilities: VerdictProbs, model_version: string): Triage {
  const verdict = topVerdict(probabilities);
  return { verdict, confidence: probabilities[verdict], probabilities, model_version };
}
