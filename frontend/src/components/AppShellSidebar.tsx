"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import {
  Activity,
  Calculator,
  CalendarDays,
  ChevronLeft,
  Database,
  LayoutDashboard,
  Leaf,
  LogOut,
  Menu,
  MessageCircle,
  Settings,
  ShieldCheck,
  X,
} from "lucide-react";

type ShellNavItem = {
  id: string;
  label: string;
  href: string;
  icon: "dashboard" | "calc" | "calendar" | "wa" | "account" | "admin" | "dataset" | "audit";
  badge?: string;
};

const APP_ITEMS: ShellNavItem[] = [
  { id: "dashboard", label: "Dashboard Harian", href: "/app", icon: "dashboard" },
  { id: "progres", label: "Progres & Bobot", href: "/app/progres", icon: "audit" },
  { id: "calc", label: "Ubah Profil & Target", href: "/onboarding", icon: "calc" },
  { id: "calendar", label: "Jadwal Makan", href: "/app/jadwal", icon: "calendar" },
  { id: "wa", label: "Asisten MBG", href: "/app/asisten", icon: "wa", badge: "WA/TG" },
  { id: "account", label: "Pengaturan Akun", href: "/app/akun", icon: "account" },
  { id: "admin", label: "Panel Admin", href: "/admin", icon: "admin" },
];

const ADMIN_ITEMS: ShellNavItem[] = [
  { id: "admin", label: "Ringkasan Sistem", href: "/admin", icon: "admin" },
  { id: "dataset", label: "Dataset Nutrisi TKPI", href: "/admin#dataset", icon: "dataset" },
  { id: "audit", label: "Audit jev & OpenWA", href: "/admin#audit", icon: "audit" },
  { id: "dashboard", label: "Kembali ke App", href: "/app", icon: "dashboard" },
];

function NavIcon({ kind }: { kind: ShellNavItem["icon"] }) {
  switch (kind) {
    case "dashboard":
      return <LayoutDashboard size={17} strokeWidth={1.9} />;
    case "calc":
      return <Calculator size={17} strokeWidth={1.9} />;
    case "calendar":
      return <CalendarDays size={17} strokeWidth={1.9} />;
    case "wa":
      return <MessageCircle size={17} strokeWidth={1.9} />;
    case "account":
      return <Settings size={17} strokeWidth={1.9} />;
    case "dataset":
      return <Database size={17} strokeWidth={1.9} />;
    case "audit":
      return <Activity size={17} strokeWidth={1.9} />;
    default:
      return <ShieldCheck size={17} strokeWidth={1.9} />;
  }
}

export function AppShellSidebar({
  variant,
  activeId,
  userSummary,
}: {
  variant: "app" | "admin";
  activeId: string;
  userSummary?: string;
}) {
  const [collapsed, setCollapsed] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [isAdmin, setIsAdmin] = useState(false);

  useEffect(() => {
    let active = true;
    const supabase = createSupabaseBrowserClient();
    if (!supabase) return;

    supabase.auth.getUser().then(async ({ data: { user } }) => {
      if (!active || !user) return;
      const { data: profile } = await supabase
        .from("user_profiles")
        .select("role")
        .eq("id", user.id)
        .maybeSingle();
      if (active && profile?.role === "admin") {
        setIsAdmin(true);
      }
    });

    return () => {
      active = false;
    };
  }, []);

  const homeHref = variant === "admin" ? "/admin" : "/app";
  const items =
    variant === "admin"
      ? ADMIN_ITEMS
      : APP_ITEMS.filter((item) => item.id !== "admin" || isAdmin);

  useEffect(() => {
    if (!drawerOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setDrawerOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [drawerOpen]);

  return (
    <>
      {/* Mobile Header Bar */}
      <div className="lg:hidden sticky top-0 z-40 h-14 px-4 glass-sidebar border-b flex items-center justify-between">
        <Link href={homeHref} className="flex items-center gap-2">
          <span className="w-7 h-7 rounded-full bg-[#15803D] text-white flex items-center justify-center">
            <Leaf size={14} strokeWidth={2.2} />
          </span>
          <span className="font-editorial text-lg font-medium text-[#112219]">
            MBG
          </span>
        </Link>

        <button
          type="button"
          onClick={() => setDrawerOpen(true)}
          aria-label="Buka navigasi samping"
          className="w-11 h-11 rounded-xl border border-[#E2EAE3] bg-white text-[#112219] flex items-center justify-center"
        >
          <Menu size={18} />
        </button>
      </div>

      {/* Mobile Drawer */}
      {drawerOpen && (
        <div
          className="lg:hidden fixed inset-0 z-50 flex"
          role="dialog"
          aria-modal="true"
          aria-label="Menu navigasi"
        >
          <div
            className="fixed inset-0 bg-[#112219]/25 backdrop-blur-xs"
            onClick={() => setDrawerOpen(false)}
          />
          <aside className="relative z-10 w-72 max-w-[85vw] glass-sidebar border-r h-full p-4 flex flex-col justify-between shadow-2xl">
            <div>
              <div className="flex items-center justify-between pb-4 mb-4 border-b border-[#E2EAE3]">
                <Link href={homeHref} onClick={() => setDrawerOpen(false)} className="flex items-center gap-2.5">
                  <span className="w-8 h-8 rounded-full bg-[#15803D] text-white flex items-center justify-center">
                    <Leaf size={16} strokeWidth={2.2} />
                  </span>
                  <span className="font-editorial text-lg font-medium text-[#112219]">
                    MBG
                  </span>
                </Link>
                <button
                  type="button"
                  onClick={() => setDrawerOpen(false)}
                  aria-label="Tutup menu"
                  className="w-11 h-11 rounded-xl border border-[#E2EAE3] bg-white text-[#112219] flex items-center justify-center"
                >
                  <X size={18} />
                </button>
              </div>

              <nav className="flex flex-col gap-1.5" aria-label="Menu aplikasi">
                {items.map((item) => {
                  const active = item.id === activeId;
                  return (
                    <Link
                      key={item.id}
                      href={item.href}
                      onClick={() => setDrawerOpen(false)}
                      className={`min-h-[44px] px-3.5 rounded-xl text-sm font-medium flex items-center justify-between transition-colors ${
                        active
                          ? "bg-[#112219] text-white"
                          : "text-[#47554B] hover:bg-[#EBF2EC] hover:text-[#112219]"
                      }`}
                    >
                      <span className="flex items-center gap-2.5">
                        <NavIcon kind={item.icon} />
                        <span>{item.label}</span>
                      </span>
                      {active && (
                        <span className="w-2 h-2 rounded-full bg-[#16A34A]" aria-hidden="true" />
                      )}
                    </Link>
                  );
                })}
              </nav>
            </div>

            <div className="space-y-3">
              <div className="p-3.5 rounded-2xl glass-well text-xs text-[#47554B]">
                <p className="font-semibold text-[#112219] mb-0.5">
                  {variant === "admin" ? "Mode Admin Console" : "Profil Aktif"}
                </p>
                <p>{userSummary ?? "Defisit Sehat · TKPI + USDA"}</p>
              </div>
              <form action="/auth/signout" method="post">
                <button
                  type="submit"
                  className="w-full min-h-[44px] px-3.5 rounded-xl border border-[#E2EAE3] bg-white hover:bg-[#FEF2F2] hover:border-[#FECACA] text-[#47554B] hover:text-[#991B1B] text-sm font-medium flex items-center justify-center gap-2 transition-colors"
                >
                  <LogOut size={16} strokeWidth={1.9} aria-hidden="true" />
                  <span>Keluar</span>
                </button>
              </form>
            </div>
          </aside>
        </div>
      )}

      {/* Desktop Collapsible Sidebar */}
      <aside
        className={`hidden lg:flex shrink-0 flex-col justify-between glass-sidebar border-r sticky top-0 h-screen transition-all duration-200 ${
          collapsed ? "w-20 p-3" : "w-64 p-4"
        }`}
      >
        <div className="flex flex-col gap-5">
          <div
            className={
              collapsed
                ? "flex flex-col items-center gap-2.5"
                : "flex items-center justify-between gap-2 px-1"
            }
          >
            <Link href={homeHref} className="flex items-center gap-2.5 overflow-hidden">
              <span className="w-8 h-8 shrink-0 rounded-full bg-[#15803D] text-white flex items-center justify-center shadow-[0_2px_8px_rgba(21,128,61,0.25)]">
                <Leaf size={16} strokeWidth={2.2} />
              </span>
              {!collapsed && (
                <div className="flex flex-col">
                  <span className="font-editorial text-lg font-medium leading-none text-[#112219]">
                    MBG
                  </span>
                  <span className="text-[11px] text-[#5C6B60] mt-0.5">
                    {variant === "admin" ? "MBG Admin Console" : "Manajemen Bobot & Gizi"}
                  </span>
                </div>
              )}
            </Link>

            <button
              type="button"
              onClick={() => setCollapsed((c) => !c)}
              aria-label={collapsed ? "Perluas sidebar" : "Ciutkan sidebar"}
              className="w-8 h-8 rounded-lg border border-[#E2EAE3] bg-white text-[#47554B] hover:text-[#112219] flex items-center justify-center shrink-0"
            >
              <ChevronLeft
                size={15}
                className={`transition-transform ${collapsed ? "rotate-180" : ""}`}
              />
            </button>
          </div>

          <nav className="flex flex-col gap-1" aria-label="Menu aplikasi desktop">
            {items.map((item) => {
              const active = item.id === activeId;
              return (
                <Link
                  key={item.id}
                  href={item.href}
                  title={collapsed ? item.label : undefined}
                  className={`min-h-[42px] rounded-xl text-sm font-medium flex items-center transition-colors ${
                    collapsed ? "justify-center px-0" : "justify-between px-3"
                  } ${
                    active
                      ? "bg-[#112219] text-white shadow-[0_4px_12px_rgba(17,34,25,0.12)]"
                      : "text-[#47554B] hover:bg-[#EBF2EC] hover:text-[#112219]"
                  }`}
                >
                  <span className="flex items-center gap-2.5 overflow-hidden">
                    <NavIcon kind={item.icon} />
                    {!collapsed && <span className="truncate">{item.label}</span>}
                  </span>
                  {!collapsed && active && (
                    <span className="w-2 h-2 rounded-full bg-[#16A34A] shrink-0" aria-hidden="true" />
                  )}
                  {!collapsed && !active && item.badge && (
                    <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-[#EBF2EC] text-[#15803D]">
                      {item.badge}
                    </span>
                  )}
                </Link>
              );
            })}
          </nav>
        </div>

        <div className="space-y-3">
          {!collapsed && (
            <div className="p-3.5 rounded-2xl glass-well text-xs text-[#47554B]">
              <div className="flex items-center gap-2 mb-1">
                <span className="w-2 h-2 rounded-full bg-[#16A34A]" />
                <span className="font-semibold text-[#112219]">
                  {variant === "admin" ? "Supabase & OpenWA" : "Target Harian Aktif"}
                </span>
              </div>
              <p className="leading-relaxed">
                {userSummary ?? "Mifflin-St Jeor + Data TKPI Kemkes"}
              </p>
            </div>
          )}

          <form action="/auth/signout" method="post">
            <button
              type="submit"
              title={collapsed ? "Keluar" : undefined}
              aria-label="Keluar dari akun"
              className={`w-full min-h-[42px] rounded-xl border border-[#E2EAE3] bg-white hover:bg-[#FEF2F2] hover:border-[#FECACA] text-[#47554B] hover:text-[#991B1B] text-sm font-medium flex items-center transition-colors ${
                collapsed ? "justify-center px-0" : "justify-start gap-2.5 px-3"
              }`}
            >
              <LogOut size={16} strokeWidth={1.9} aria-hidden="true" />
              {!collapsed && <span>Keluar</span>}
            </button>
          </form>
        </div>
      </aside>
    </>
  );
}
