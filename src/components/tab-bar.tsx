"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import clsx from "clsx";
import { Gauge, Layers, LayoutGrid, ListChecks, ScrollText, type LucideIcon } from "lucide-react";

const ICONS: Record<string, LucideIcon> = {
  "/reviews": ListChecks,
  "/dashboard": LayoutGrid,
  "/evals": Gauge,
  "/audit": ScrollText,
  "/how-it-works": Layers,
};
const SHORT: Record<string, string> = { "/audit": "Audit" };

/** Phone navigation: a tab bar at the bottom, above the home indicator. Not rendered from md up. */
export function TabBar({ items }: { items: { href: string; label: string }[] }) {
  const pathname = usePathname();
  return (
    <nav aria-label="Sections"
      className="tab-bar fixed inset-x-0 bottom-0 z-30 border-t border-white/10 bg-[rgba(9,26,18,0.82)] px-2 pt-1.5 backdrop-blur-xl md:hidden print:hidden">
      <ul className="mx-auto grid max-w-[520px] grid-cols-5">
        {items.map(({ href, label }) => {
          const Icon = ICONS[href] ?? ListChecks;
          const active = pathname === href || pathname.startsWith(`${href}/`);
          return (
            <li key={href}>
              <Link href={href} aria-current={active ? "page" : undefined}
                className="group flex flex-col items-center gap-1 rounded-xl py-1 text-[10.5px] font-medium tracking-[-0.005em]">
                <span className={clsx("grid h-7 w-12 place-items-center rounded-full transition-colors",
                  active ? "bg-white/[0.14] text-white" : "text-white/55 group-active:bg-white/[0.08]")}>
                  <Icon className="size-[19px]" strokeWidth={active ? 2.1 : 1.8} />
                </span>
                <span className={clsx("whitespace-nowrap", active ? "text-white" : "text-white/55")}>{SHORT[href] ?? label}</span>
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
