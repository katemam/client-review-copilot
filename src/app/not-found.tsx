import Link from "next/link";
import { buttonClass } from "@/components/ui";

export default function NotFound() {
  return (
    <div className="py-24 text-center">
      <div className="text-[13px] text-muted">404</div>
      <h1 className="mt-1 text-[24px] font-semibold tracking-tight">This page does not exist</h1>
      <Link href="/reviews" className={`${buttonClass("secondary")} mt-6`}>Back to the review queue</Link>
    </div>
  );
}
