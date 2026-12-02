"use client";

import { buttonClass } from "@/components/ui";

export default function ErrorPage({ reset }: { error: Error; reset: () => void }) {
  return (
    <div className="py-24 text-center">
      <h1 className="text-[22px] font-semibold tracking-tight">Something went wrong</h1>
      <p className="mt-1 text-[13.5px] text-muted">The error was logged. Your demo session is safe.</p>
      <button onClick={reset} className={`${buttonClass("secondary")} mt-6`}>Try again</button>
    </div>
  );
}
