import "./globals.css";
import NavLinks from "@/components/NavLinks";
import { USING_MOCK } from "@/lib/api";

export const metadata = { title: "Sentinel" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className="flex min-h-screen">
        <aside className="flex w-60 shrink-0 flex-col border-r px-5 py-6" style={{ borderColor: "var(--border)" }}>
          <div className="mb-10 flex items-center gap-3">
            <span className="sweep-ring relative flex h-8 w-8 items-center justify-center rounded-full border" style={{ borderColor: "var(--border)" }}>
              <span className="h-2 w-2 rounded-full" style={{ background: "var(--accent)" }} />
            </span>
            <div>
              <p className="text-sm font-semibold">Sentinel</p>
            </div>
          </div>
          <NavLinks />
          <div className="mt-auto space-y-1 text-xs" style={{ color: "var(--muted)" }}>
            <p className="flex items-center gap-2">
              <span className="h-1.5 w-1.5 rounded-full" style={{ background: USING_MOCK ? "var(--medium)" : "var(--accent)" }} />
              {USING_MOCK ? "Demo data" : "Triage API connected"}
            </p>
            {USING_MOCK && <p className="text-xs leading-snug">Showing sample data. Set NEXT_PUBLIC_USE_MOCK=false to connect the live service.</p>}
          </div>
        </aside>
        <main className="min-w-0 flex-1 overflow-x-auto p-8">{children}</main>
      </body>
    </html>
  );
}
