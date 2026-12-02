"use client";

import { Printer } from "lucide-react";
import { buttonClass } from "@/components/ui";

export function PrintButton() {
  return (
    <button className={buttonClass("secondary", "sm")} onClick={() => window.print()}>
      <Printer className="size-3.5" /> Print
    </button>
  );
}
