"use client";
import "@xyflow/react/dist/style.css";
import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Background, Controls, Edge, MarkerType, Node, Position, ReactFlow } from "@xyflow/react";
import { Incident, VERDICTS, VERDICT_META, Verdict, getIncidents } from "@/lib/api";
import { Notice, Panel, Skeleton } from "@/components/ui";

const HEX: Record<Verdict, string> = { TruePositive: "#FF5C72", BenignPositive: "#B58CFF", FalsePositive: "#5FD3A8" };
const COL_X = { ip: 0, incident: 340, target: 700 };
const ROW_GAP = 80;
const PER_TYPE = 4; // entities drawn per type and incident, to keep the graph readable

function nodeStyle(color: string, width: number) {
  return { width, background: "var(--panel)", color: "var(--text)", border: `1px solid ${color}`, borderRadius: 2, padding: "8px 10px", fontSize: 12 };
}

// IpAddress -> Incident -> DeviceId / AccountSid. Entities shared by several
// incidents become a single node, which is how related campaigns show up.
function buildGraph(incidents: Incident[]): { nodes: Node[]; edges: Edge[] } {
  const ips = new Set<string>();
  const targets = new Map<string, { label: string; kind: "device" | "account" }>();
  const edges = new Map<string, Edge>();
  const unique = [...new Map(incidents.map((i) => [i.id, i])).values()];

  const link = (source: string, target: string, v: Verdict) => {
    const id = `e:${source}:${target}`;
    edges.set(id, {
      id, source, target, animated: v === "TruePositive",
      style: { stroke: VERDICT_META[v].color },
      markerEnd: { type: MarkerType.ArrowClosed, color: HEX[v] },
    });
  };

  for (const inc of unique) {
    const incId = `inc:${inc.id}`;
    const v = inc.review?.verdict ?? inc.triage.verdict;
    for (const ip of inc.entities.ips.slice(0, PER_TYPE)) { ips.add(ip); link(`ip:${ip}`, incId, v); }
    for (const d of inc.entities.devices.slice(0, PER_TYPE)) { targets.set(`dev:${d}`, { label: d, kind: "device" }); link(incId, `dev:${d}`, v); }
    for (const a of inc.entities.accounts.slice(0, PER_TYPE)) { targets.set(`acct:${a}`, { label: a, kind: "account" }); link(incId, `acct:${a}`, v); }
  }

  const rows = Math.max(ips.size, unique.length, targets.size, 1);
  const height = rows * ROW_GAP;
  const offset = (count: number) => (height - count * ROW_GAP) / 2;
  const base = { sourcePosition: Position.Right, targetPosition: Position.Left };
  const nodes: Node[] = [];

  [...ips].forEach((ip, i) => nodes.push({
    id: `ip:${ip}`, position: { x: COL_X.ip, y: offset(ips.size) + i * ROW_GAP }, data: { label: `IpAddress\n${ip}` },
    style: { ...nodeStyle("var(--data)", 170), whiteSpace: "pre-line", fontFamily: "var(--font-mono, monospace)" }, ...base,
  }));
  unique.forEach((inc, i) => {
    const v = inc.review?.verdict ?? inc.triage.verdict;
    nodes.push({
      id: `inc:${inc.id}`, position: { x: COL_X.incident, y: offset(unique.length) + i * ROW_GAP },
      data: { label: `Incident #${inc.id} · ${VERDICT_META[v].label}\n${inc.title}` },
      style: { ...nodeStyle(VERDICT_META[v].color, 240), whiteSpace: "pre-line", cursor: "pointer" }, ...base,
    });
  });
  [...targets.entries()].forEach(([id, t], i) => nodes.push({
    id, position: { x: COL_X.target, y: offset(targets.size) + i * ROW_GAP },
    data: { label: `${t.kind === "device" ? "DeviceId" : "AccountSid"}\n${t.label}` },
    style: { ...nodeStyle(t.kind === "device" ? "var(--low)" : "var(--medium)", 170), whiteSpace: "pre-line", fontFamily: "var(--font-mono, monospace)" }, ...base,
  }));
  return { nodes, edges: [...edges.values()] };
}

const LEGEND = [
  ...VERDICTS.map((v) => ({ color: VERDICT_META[v].color, label: `Incident, ${VERDICT_META[v].label}` })),
  { color: "var(--data)", label: "IpAddress" },
  { color: "var(--low)", label: "DeviceId" },
  { color: "var(--medium)", label: "AccountSid" },
];

export default function EntityGraph() {
  const router = useRouter();
  const [list, setList] = useState<Incident[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    getIncidents()
      .then((d) => setList([...d]))
      .catch((e) => setError(e instanceof Error ? e.message : "Failed to load graph data"))
      .finally(() => setLoading(false));
  }, []);

  const { nodes, edges } = useMemo(() => buildGraph(list), [list]);

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-xl font-semibold">Entity graph</h1>
        <p className="mono text-xs" style={{ color: "var(--muted)" }}>{loading ? "Loading…" : `${nodes.length} nodes · ${edges.length} links`}</p>
      </div>
      <div className="flex flex-wrap gap-4 text-xs" style={{ color: "var(--muted)" }}>
        {LEGEND.map((l) => (
          <span key={l.label} className="inline-flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-full" style={{ background: l.color }} aria-hidden="true" />{l.label}
          </span>
        ))}
      </div>
      {error ? <Panel><Notice kind="error">Could not load graph: {error}</Notice></Panel>
        : loading ? <Skeleton className="h-[560px]" />
        : nodes.length === 0 ? <Panel><Notice>No incidents to draw yet.</Notice></Panel>
        : (
          <div className="h-[calc(100vh-300px)] min-h-[440px] border" style={{ borderColor: "var(--border)", background: "var(--panel)" }}>
            <ReactFlow nodes={nodes} edges={edges} colorMode="dark" style={{ "--xy-background-color": "var(--panel)" } as React.CSSProperties}
              fitView fitViewOptions={{ padding: 0.2 }} nodesConnectable={false}
              onNodeClick={(_, node) => { if (node.id.startsWith("inc:")) router.push(`/incidents/${node.id.replace("inc:", "")}`); }}>
              <Background color="var(--border)" gap={24} />
              <Controls showInteractive={false} />
            </ReactFlow>
          </div>
        )}
      <p className="text-xs" style={{ color: "var(--muted)" }}>
        Shows up to {PER_TYPE} entities of each type per incident. An entity linked to several incidents points to a shared campaign. Click an incident to open it.
      </p>
    </div>
  );
}
