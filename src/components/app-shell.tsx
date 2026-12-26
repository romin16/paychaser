"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  CheckCircle2,
  Clock,
  ExternalLink,
  FileSpreadsheet,
  LayoutDashboard,
  ShieldAlert,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { formatIstDateTime } from "@/lib/format";
import { SEED_SETTINGS } from "@/lib/seed-data";

const NAV_ITEMS = [
  { href: "/", label: "Dashboard", icon: LayoutDashboard },
  { href: "/approvals", label: "Approvals", icon: CheckCircle2 },
  { href: "/upload", label: "Upload CSV", icon: FileSpreadsheet },
  {
    href: "/pay/pc_demo_tok_d4e5f6g7h8i9j0k1",
    label: "Demo Pay",
    icon: ExternalLink,
  },
];

export function AppShell({
  children,
  simNow = SEED_SETTINGS.sim_now,
}: {
  children: React.ReactNode;
  simNow?: string;
}) {
  const pathname = usePathname();

  return (
    <div className="min-h-screen bg-[var(--background)]">
      {/* Persistent fictional-data notice required by spec */}
      <div className="border-b border-amber-200 bg-amber-50 px-4 py-1.5 text-center text-xs font-medium text-amber-950">
        <span className="inline-flex items-center gap-1.5">
          <ShieldAlert className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span>
            Fictional demo data — messages, inbox replies, and payments are simulated. No real money or SMS is sent.
          </span>
        </span>
      </div>

      <header className="sticky top-0 z-30 border-b border-[var(--border)] bg-[var(--card)]/95 backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-2 px-4 py-3 sm:gap-4 sm:px-6">
          <div className="flex min-w-0 items-center gap-6">
            <Link href="/" className="flex shrink-0 items-center gap-2.5">
              <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-[var(--primary)] text-sm font-bold text-white">
                P
              </span>
              <span className="text-base font-semibold tracking-tight text-[var(--foreground)]">
                PayChaser
              </span>
            </Link>

            <nav className="hidden items-center gap-1 md:flex" aria-label="Primary">
              {NAV_ITEMS.map((item) => {
                const isActive =
                  item.href === "/"
                    ? pathname === "/"
                    : pathname.startsWith(item.href.split("/").slice(0, 2).join("/"));
                const Icon = item.icon;
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    className={cn(
                      "inline-flex items-center gap-2 rounded-lg px-3 py-2 text-sm font-medium transition-colors",
                      isActive
                        ? "bg-[var(--muted)] text-[var(--foreground)]"
                        : "text-[var(--muted-foreground)] hover:bg-[var(--muted)]/60 hover:text-[var(--foreground)]"
                    )}
                  >
                    <Icon className="h-4 w-4" aria-hidden="true" />
                    {item.label}
                  </Link>
                );
              })}
            </nav>
          </div>

          <div
            className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border border-[var(--border)] bg-[var(--muted)]/60 px-2.5 py-1 text-[11px] font-medium text-[var(--foreground)] tabular-nums sm:px-3 sm:text-xs"
            title="Simulated clock (Asia/Kolkata)"
          >
            <Clock className="h-3.5 w-3.5 text-[var(--primary)]" aria-hidden="true" />
            <span className="hidden sm:inline">Simulated:</span>
            <span>{formatIstDateTime(simNow)} IST</span>
          </div>
        </div>

        {/* Mobile navigation grid (fits all 4 links at 390px without clipping) */}
        <nav
          className="grid grid-cols-2 gap-1.5 border-t border-[var(--border)] px-3 py-2 md:hidden"
          aria-label="Mobile"
        >
          {NAV_ITEMS.map((item) => {
            const isActive =
              item.href === "/"
                ? pathname === "/"
                : pathname.startsWith(item.href.split("/").slice(0, 2).join("/"));
            const Icon = item.icon;
            return (
              <Link
                key={item.href}
                href={item.href}
                className={cn(
                  "inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-lg px-3 py-2 text-xs font-medium transition-colors",
                  isActive
                    ? "bg-[var(--primary)] text-white"
                    : "bg-[var(--muted)]/70 text-[var(--foreground)]"
                )}
              >
                <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>{item.label}</span>
              </Link>
            );
          })}
        </nav>
      </header>

      <main className="mx-auto max-w-6xl px-4 py-6 sm:px-6 sm:py-8">{children}</main>
    </div>
  );
}
