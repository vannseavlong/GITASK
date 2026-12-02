import type * as React from "react";
import { cn } from "@/lib/utils";

/** The big-number tile of Overview and Sprint. `warn` outlines it in red (only when the number is worth a warning). */
export function StatTile({ value, label, warn }: { value: React.ReactNode; label: string; warn?: boolean }) {
  return (
    <div className={cn("rounded-lg border border-border bg-sidebar px-5 py-4", warn && "border-destructive")}>
      <div className="text-4xl font-semibold tabular-nums leading-none">{value}</div>
      <div className="mt-2 text-sm opacity-80">{label}</div>
    </div>
  );
}
