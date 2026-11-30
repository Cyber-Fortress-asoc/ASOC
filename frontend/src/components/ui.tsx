import Link from "next/link";
import { ReviewStatus, VERDICTS, VERDICT_META, Verdict, VerdictProbs } from "@/lib/api";

const pct = (p: number) => `${Math.round(p * 100)}%`;

// Dashed border = the model's prediction. Solid = a human has confirmed it.
export function VerdictTag({ verdict, confidence, final = false }: { verdict: Verdict; confidence?: number; final?: boolean }) {
  const { label, color } = VERDICT_META[verdict];
  return (
    <span
      className={`mono inline-flex items-center gap-1.5 whitespace-nowrap border px-2 py-0.5 text-xs ${final ? "" : "border-dashed"}`}
      style={{ borderColor: color, color }}
      title={final ? "Final label set by an analyst" : "Automatic classification, before analyst review"}
    >
      <span className="h-1.5 w-1.5 rounded-full" style={{ background: color }} aria-hidden="true" />
      {label}{confidence !== undefined && ` ${pct(confidence)}`}
    </span>
  );
}

// One bar split into the three verdict probabilities. The same shape is used
// in tables and the incident header.
export function ProbBar({ probs, size = "sm" }: { probs: VerdictProbs; size?: "sm" | "lg" }) {
  const summary = VERDICTS.map((v) => `${VERDICT_META[v].label} ${pct(probs[v])}`).join(", ");
  return (
    <div>
      <div className={`flex w-full overflow-hidden ${size === "lg" ? "h-3" : "h-1.5"}`} role="img" aria-label={summary} style={{ background: "var(--panel-raised)" }}>
        {VERDICTS.map((v) => (
          <div key={v} style={{ width: `${probs[v] * 100}%`, background: VERDICT_META[v].color }} />
        ))}
      </div>
      {size === "lg" && (
        <div className="mt-3 grid grid-cols-3 gap-3">
          {VERDICTS.map((v) => (
            <div key={v}>
              <p className="flex items-center gap-1.5 text-xs" style={{ color: "var(--muted)" }}>
                <span className="h-1.5 w-1.5 rounded-full" style={{ background: VERDICT_META[v].color }} aria-hidden="true" />
                {VERDICT_META[v].label}
              </p>
              <p className="mono mt-0.5 text-xl font-semibold tabular-nums">{pct(probs[v])}</p>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

const statusStyle: Record<ReviewStatus, { color: string; label: string }> = {
  pending_review: { color: "var(--medium)", label: "Pending review" },
  confirmed: { color: "var(--accent)", label: "Confirmed" },
  overridden: { color: "var(--high)", label: "Overridden" },
};

export function StatusPill({ s }: { s: ReviewStatus }) {
  const { color, label } = statusStyle[s];
  return (
    <span className="inline-block whitespace-nowrap border px-2 py-0.5 text-xs" style={{ borderColor: color, color }}>
      {label}
    </span>
  );
}

export function Panel({ title, children, className = "", action }: { title?: string; children: React.ReactNode; className?: string; action?: React.ReactNode }) {
  return (
    <section className={`border bg-[var(--panel)] ${className}`} style={{ borderColor: "var(--border)" }}>
      {title && (
        <div className="flex items-center justify-between border-b px-4 py-2.5" style={{ borderColor: "var(--border)" }}>
          <h2 className="text-sm font-medium" style={{ color: "var(--muted)" }}>{title}</h2>
          {action}
        </div>
      )}
      <div className="p-4">{children}</div>
    </section>
  );
}

// Passing href makes the whole card a link. hint is a short note under the number.
export function StatCard({ label, value, unit, accent, href, hint }: {
  label: string; value: string | number; unit?: string; accent?: string; href?: string; hint?: string;
}) {
  const body = (
    <Panel className={href ? "transition-colors hover:bg-[var(--panel-raised)]" : ""}>
      <p className="text-xs" style={{ color: "var(--muted)" }}>{label}</p>
      <p className="mono mt-2 text-4xl font-semibold tabular-nums" style={{ color: accent ?? "var(--text)" }}>
        {value}{unit && <span className="ml-1 text-base font-normal" style={{ color: "var(--muted)" }}>{unit}</span>}
      </p>
      {hint && <p className="mono mt-1 text-xs" style={{ color: "var(--muted)" }}>{hint}</p>}
    </Panel>
  );
  return href ? <Link href={href} className="block">{body}</Link> : body;
}

export function Skeleton({ className = "" }: { className?: string }) {
  return <div className={`animate-pulse ${className}`} style={{ background: "var(--panel-raised)" }} aria-hidden="true" />;
}

export function Notice({ kind = "muted", children }: { kind?: "muted" | "error"; children: React.ReactNode }) {
  return (
    <p className="text-sm" role={kind === "error" ? "alert" : undefined}
       style={{ color: kind === "error" ? "var(--critical)" : "var(--muted)" }}>
      {children}
    </p>
  );
}
