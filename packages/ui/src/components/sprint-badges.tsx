import { Badge } from "@/components/ui/badge";
import type { SprintData } from "gitask-core";
import { estimateUnit } from "@host-src/sprint-scope.ts";

/** Sprint id and estimate of one task. Nothing when sprints are off, even if the file has the headers. */
export function SprintBadges({ sprints, sprint, estimate, className }: { sprints?: SprintData; sprint?: string; estimate?: number; className?: string }) {
  if (!sprints) return null;
  const unit = estimateUnit(sprints);
  const name = sprints.list.find((s) => s.id === sprint)?.name;
  if (!sprint && (!unit || estimate === undefined)) return null;
  return (
    <span className={`inline-flex gap-1 ${className ?? ""}`}>
      {sprint && <Badge variant="outline" title={name ?? `No sprint file for ${sprint}`}>{sprint}</Badge>}
      {unit && estimate !== undefined && <Badge variant="outline" title="Estimate">{estimate} {unit}</Badge>}
    </span>
  );
}
