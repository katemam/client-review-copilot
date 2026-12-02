"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import clsx from "clsx";
import { Compass } from "lucide-react";

const NAV = [
  { href: "/reviews", label: "Reviews" },
  { href: "/dashboard", label: "Dashboard" },
  { href: "/evals", label: "Evals" },
  { href: "/audit", label: "Audit log" },
  { href: "/how-it-works", label: "How it works" },
];

/** Floating navigation: home on the left, sections in the centre, environment on the right. */
export function TopBar({ llm, backend, asOf }: { llm: string; backend: string; asOf: string }) {
  const pathname = usePathname();
  return (
    <header className="relative z-30 flex flex-wrap items-center justify-between gap-2 px-3 pb-2 pt-3 sm:px-5 md:grid md:grid-cols-[1fr_auto_1fr] md:gap-4 md:pb-3 md:pt-4 print:hidden">
      <Link href="/reviews" aria-label="Client Review Copilot, home"
        className="glass-dark flex h-10 w-fit items-center gap-2.5 rounded-full pl-1.5 pr-4 text-[13px] font-medium text-white/90 transition-colors hover:bg-[rgba(14,32,24,0.7)]">
        <span className="grid size-7 place-items-center rounded-full bg-white text-[11px] font-semibold tracking-tight text-pine">CR</span>
        <span className="hidden sm:inline">Client Review Copilot</span>
      </Link>

      <nav className="glass-dark no-scrollbar order-last flex h-10 w-full items-center gap-0.5 overflow-x-auto rounded-full p-1 md:order-none md:w-auto" aria-label="Sections">
        {NAV.map(({ href, label }) => {
          const active = pathname === href || pathname.startsWith(`${href}/`);
          return (
            <Link key={href} href={href} aria-current={active ? "page" : undefined}
              className={clsx(
                "shrink-0 whitespace-nowrap rounded-full px-3.5 py-1.5 text-[13px] font-medium transition-colors",
                active ? "bg-white text-pine shadow-[0_1px_2px_rgba(0,0,0,0.2)]" : "text-white/70 hover:text-white",
              )}>
              {label}
            </Link>
          );
        })}
      </nav>

      <div className="flex items-center justify-end gap-2">
        <button onClick={() => window.dispatchEvent(new Event("crc:tour"))}
          className="glass-dark flex h-10 items-center gap-1.5 rounded-full px-4 text-[12.5px] font-medium text-white/85 transition-colors hover:text-white">
          <Compass className="size-3.5 text-[#9fe3bb]" /> <span className="hidden sm:inline">Guided tour</span><span className="sm:hidden">Tour</span>
        </button>
        <div data-tour="env" className="glass-dark hidden h-10 items-center gap-2 rounded-full px-4 text-[12.5px] text-white/75 lg:flex" title={`Data: ${backend} · Files as of ${asOf}`}>
          <span className="size-1.5 rounded-full bg-[#8fe0b0] shadow-[0_0_8px_#8fe0b0]" />
          <span className="text-white/90">{llm}</span>
          <span className="text-white/40">/</span>
          <span>rules-v2</span>
        </div>
        <span className="grid size-10 place-items-center rounded-full bg-[#dfe9e2] text-[13px] font-semibold text-pine" title="Demo reviewer">R</span>
      </div>
    </header>
  );
}
