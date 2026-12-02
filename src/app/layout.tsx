import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import { GeistMono } from "geist/font/mono";
import { GeistSans } from "geist/font/sans";
import { TopBar } from "@/components/top-bar";
import { Tour } from "@/components/tour/tour";
import { formatShort } from "@/domain/dates";
import { llmDescription } from "@/server/ai";
import { env } from "@/server/env";
import "./globals.css";

// Phones: draw under the notch and home indicator (the tab bar pads for it) and tint the browser bar.
export const viewport: Viewport = {
  viewportFit: "cover",
  themeColor: [{ media: "(max-width: 767px)", color: "#0d271c" }],
};

export const metadata: Metadata = {
  title: { default: "Client Review Copilot", template: "%s · Client Review Copilot" },
  description: "KYC periodic reviews prepared by rules and an LLM, decided by a person, with an append-only audit trail. Fictional data only.",
  robots: { index: false, follow: false },
};

export default function RootLayout({ children }: { children: ReactNode }) {
  const backend = env.dataBackend === "postgres" ? "PostgreSQL" : "In-memory";
  return (
    <html lang="en" className={`${GeistSans.variable} ${GeistMono.variable}`}>
      <body>
        <div className="app-frame">
          <div className="app-scroll">
            <TopBar llm={llmDescription().label} backend={backend} asOf={formatShort(env.demoAsOf)} />
            <main className="mx-auto max-w-[1240px] px-4 pb-16 pt-5 sm:px-8 sm:pt-8 print:max-w-none print:p-0">{children}</main>
            <footer className="mx-auto max-w-[1240px] px-4 pb-8 sm:px-8 text-[12px] text-ink/45 print:hidden">
              Fictional data only. Not affiliated with any bank. Files as of {formatShort(env.demoAsOf)}.
            </footer>
          </div>
        </div>
        <Tour repoUrl={/^https:\/\//.test(process.env.REPO_URL ?? "") ? process.env.REPO_URL! : ""} />
      </body>
    </html>
  );
}
