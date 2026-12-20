"use client";
// components/AppShell.tsx — Auth guard + layout wrapper + notification popup
import { useState, useEffect, useCallback, useRef } from "react";
import { useRouter, usePathname } from "next/navigation";
import { isLoggedIn } from "@/lib/api";
import { useInactivityTimeout } from "@/lib/useInactivityTimeout";
import { fetchNotifications, StockNotification } from "@/lib/notifications";
import Header  from "./Header";
import Sidebar from "./Sidebar";
import { AlertTriangle, X, Bell, ArrowRight, ExternalLink } from "lucide-react";

// ─────────────────────────────────────────────────────────────
// Notification popup — bottom-right, shows CRITICAL/HIGH/MEDIUM
// alerts with direct links to the relevant page + item search.
// Re-shows on every fresh page navigation (not on soft re-renders).
// ─────────────────────────────────────────────────────────────

const URGENCY_COLOR: Record<string, { dot: string; row: string; text: string }> = {
  CRITICAL: { dot: "bg-red-500",    row: "bg-red-50 dark:bg-red-900/10",    text: "text-red-500"    },
  HIGH:     { dot: "bg-orange-500", row: "bg-orange-50 dark:bg-orange-900/10", text: "text-orange-500" },
  MEDIUM:   { dot: "bg-amber-400",  row: "bg-amber-50 dark:bg-amber-900/10",  text: "text-amber-500"  },
};

// Build a direct link for an alert — links to its module page with
// the item name pre-filled as the search query so it appears highlighted.
function alertLink(alert: StockNotification): string {
  const q = encodeURIComponent(alert.name);
  if (alert.type === "raw_material") return `/raw-materials?search=${q}`;
  return `/notifications`;
}

function alertPageLabel(alert: StockNotification): string {
  if (alert.type === "raw_material") return "Raw Materials";
  return "View";
}

const AUTO_DISMISS_MS = 15_000; // 15 seconds

function NotificationPopup() {
  const pathname                      = usePathname();
  const [alerts,    setAlerts]        = useState<StockNotification[]>([]);
  const [visible,   setVisible]       = useState(false);
  const [countdown, setCountdown]     = useState(AUTO_DISMISS_MS / 1000);
  const timerRef                      = useRef<ReturnType<typeof setTimeout> | null>(null);
  const intervalRef                   = useRef<ReturnType<typeof setInterval> | null>(null);

  // Key: show popup fresh on every new page navigation.
  // We track the last pathname that triggered the popup so it re-fires on route change.
  const shownForPath = useRef<string>("");

  const dismiss = useCallback(() => {
    setVisible(false);
    if (timerRef.current)    clearTimeout(timerRef.current);
    if (intervalRef.current) clearInterval(intervalRef.current);
  }, []);

  useEffect(() => {
    // Don't re-show on the notifications page itself
    if (pathname === "/notifications") return;
    // Don't re-show for the same pathname twice in this component lifetime
    if (shownForPath.current === pathname) return;

    fetchNotifications().then(data => {
      // Show CRITICAL + HIGH + MEDIUM (all actionable)
      const actionable = data.filter(a =>
        a.urgency === "CRITICAL" || a.urgency === "HIGH" || a.urgency === "MEDIUM"
      );
      if (actionable.length === 0) return;

      shownForPath.current = pathname ?? "";
      setAlerts(actionable);
      setCountdown(AUTO_DISMISS_MS / 1000);
      setVisible(true);

      // Countdown ticker
      intervalRef.current = setInterval(() => {
        setCountdown(c => {
          if (c <= 1) {
            if (intervalRef.current) clearInterval(intervalRef.current);
            return 0;
          }
          return c - 1;
        });
      }, 1000);

      // Auto-dismiss
      timerRef.current = setTimeout(() => {
        setVisible(false);
        if (intervalRef.current) clearInterval(intervalRef.current);
      }, AUTO_DISMISS_MS);
    }).catch(() => {});

    return () => {
      if (timerRef.current)    clearTimeout(timerRef.current);
      if (intervalRef.current) clearInterval(intervalRef.current);
    };
  // pathname changes trigger a fresh show
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pathname]);

  if (!visible || alerts.length === 0) return null;

  const hasCritical = alerts.some(a => a.urgency === "CRITICAL");
  const hasHigh     = alerts.some(a => a.urgency === "HIGH");
  const headerColor = hasCritical ? "bg-red-600" : hasHigh ? "bg-orange-500" : "bg-amber-500";
  const headerLabel = hasCritical ? "⛔ Critical Stock Alert"
                    : hasHigh     ? "⚠️ High Stock Alert"
                    :               "🔔 Stock Alert";

  // Show top 5, sorted CRITICAL first
  const sorted  = [...alerts].sort((a, b) => {
    const order: Record<string, number> = { CRITICAL: 0, HIGH: 1, MEDIUM: 2 };
    return (order[a.urgency] ?? 3) - (order[b.urgency] ?? 3);
  });
  const visible5 = sorted.slice(0, 5);
  const extra    = alerts.length - visible5.length;

  return (
    <div
      className="fixed bottom-5 right-5 z-[200] w-[22rem] shadow-2xl
                 bg-white dark:bg-gray-900
                 border border-gray-200 dark:border-gray-700
                 rounded-xl overflow-hidden
                 animate-in slide-in-from-bottom-4 fade-in duration-300"
      role="alert"
      aria-live="assertive"
    >
      {/* ── Header strip ──────────────────────────────────── */}
      <div className={`flex items-center justify-between px-4 py-2.5 ${headerColor} text-white`}>
        <div className="flex items-center gap-2">
          <Bell size={14} />
          <span className="text-xs font-bold uppercase tracking-wide">
            {headerLabel}
          </span>
          <span className="text-[10px] bg-white/20 rounded-full px-1.5 py-0.5 font-bold">
            {alerts.length}
          </span>
        </div>
        <button
          onClick={dismiss}
          className="p-1 rounded hover:bg-white/20 transition"
          aria-label="Dismiss"
        >
          <X size={13} />
        </button>
      </div>

      {/* ── Alert list ────────────────────────────────────── */}
      <div className="divide-y divide-gray-100 dark:divide-gray-800 max-h-56 overflow-y-auto">
        {visible5.map(alert => {
          const cfg  = URGENCY_COLOR[alert.urgency] ?? URGENCY_COLOR.MEDIUM;
          const link = alertLink(alert);
          const page = alertPageLabel(alert);
          return (
            <div key={alert.id} className={`flex items-start gap-3 px-4 py-2.5 ${cfg.row}`}>
              {/* urgency dot */}
              <span className={`mt-1.5 w-2 h-2 rounded-full shrink-0 ${cfg.dot}`} />

              {/* content */}
              <div className="flex-1 min-w-0">
                <p className="text-sm font-semibold text-gray-800 dark:text-white leading-tight truncate">
                  {alert.name}
                </p>
                <p className="text-xs text-gray-500 dark:text-gray-400 mt-0.5">
                  {alert.category}
                  {alert.supplier && (
                    <span className="text-gray-400"> · {alert.supplier}</span>
                  )}
                </p>
                <p className="text-xs mt-0.5">
                  <span className={`font-bold ${cfg.text}`}>
                    {alert.current} {alert.unit}
                  </span>
                  <span className="text-gray-400"> / min </span>
                  <span className="font-semibold text-gray-600 dark:text-gray-300">
                    {alert.min} {alert.unit}
                  </span>
                </p>
              </div>

              {/* direct link to page + search */}
              <a
                href={link}
                onClick={dismiss}
                title={`Go to ${page}`}
                className="shrink-0 mt-1 flex items-center gap-0.5 text-[11px] font-bold
                           text-blue-600 dark:text-blue-400 hover:underline"
              >
                {page}
                <ExternalLink size={10} />
              </a>
            </div>
          );
        })}

        {extra > 0 && (
          <div className="px-4 py-2 text-center">
            <a
              href="/notifications"
              onClick={dismiss}
              className="text-xs text-blue-600 dark:text-blue-400 font-semibold hover:underline"
            >
              +{extra} more alert{extra > 1 ? "s" : ""} — view all
            </a>
          </div>
        )}
      </div>

      {/* ── Footer ────────────────────────────────────────── */}
      <div className="flex items-center justify-between px-4 py-2
                      border-t border-gray-100 dark:border-gray-800
                      bg-gray-50 dark:bg-gray-800/60">
        {/* countdown bar */}
        <div className="flex items-center gap-2 flex-1 mr-3">
          <div className="flex-1 h-1 bg-gray-200 dark:bg-gray-700 rounded-full overflow-hidden">
            <div
              className="h-1 rounded-full transition-all duration-1000"
              style={{
                width: `${(countdown / (AUTO_DISMISS_MS / 1000)) * 100}%`,
                backgroundColor: hasCritical ? "#ef4444" : hasHigh ? "#f97316" : "#f59e0b",
              }}
            />
          </div>
          <span className="text-[10px] text-gray-400 shrink-0 w-5 text-right">
            {countdown}s
          </span>
        </div>

        <a
          href="/notifications"
          onClick={dismiss}
          className="flex items-center gap-1 text-xs font-semibold text-blue-600
                     dark:text-blue-400 hover:underline shrink-0"
        >
          View all <ArrowRight size={11} />
        </a>
      </div>
    </div>
  );
}

// ─────────────────────────────────────────────────────────────
export default function AppShell({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const [sidebarOpen,      setSidebarOpen]      = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mounted,          setMounted]          = useState(false);

  // Auth guard
  useEffect(() => {
    if (!isLoggedIn()) {
      router.replace("/login");
      return;
    }
    setMounted(true);
  }, [router]);

  // 5-minute inactivity logout
  useInactivityTimeout();

  useEffect(() => {
    setSidebarCollapsed(localStorage.getItem("s2r2-sidebar-collapsed") === "1");
  }, []);

  const handleCollapse = useCallback(() => {
    const next = !sidebarCollapsed;
    setSidebarCollapsed(next);
    localStorage.setItem("s2r2-sidebar-collapsed", next ? "1" : "0");
  }, [sidebarCollapsed]);

  const handleMenuToggle  = useCallback(() => setSidebarOpen(v => !v), []);
  const handleSidebarClose = useCallback(() => setSidebarOpen(false), []);

  if (!mounted) return null;

  return (
    <div className="flex flex-col min-h-screen bg-gray-50 dark:bg-gray-950">

      <Header
        sidebarOpen={sidebarOpen}
        sidebarCollapsed={sidebarCollapsed}
        onMenuToggle={handleMenuToggle}
        onSidebarCollapse={handleCollapse}
      />

      <div className="flex flex-1 pt-20">
        <Sidebar
          open={sidebarOpen}
          collapsed={false}
          onClose={handleSidebarClose}
        />
        <main className={`flex-1 p-5 md:p-7 overflow-x-hidden transition-all duration-300 ${
          sidebarOpen ? "md:ml-[15rem]" : "md:ml-[4.5rem]"
        }`}>
          {children}
        </main>
      </div>

      {/* Bottom-right notification popup */}
      <NotificationPopup />
    </div>
  );
}
