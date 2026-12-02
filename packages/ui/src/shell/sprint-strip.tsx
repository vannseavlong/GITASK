import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import type { BoardData, UiState } from "@/host/index.ts";
import { resolveScope, sprintDates, sprintProgress } from "@host-src/sprint-scope.ts";
import { cn } from "@/lib/utils";

const localToday = () => {
  const d = new Date();
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
};

/** Goal, dates and progress of the sprint in scope, plus any sprint warnings. */
export function SprintStrip({ ui, board, onComplete }: { ui: UiState; board: BoardData | null; onComplete: (id: string) => void }) {
  const data = board?.sprints;
  if (!board || !data) return null;
  const scope = resolveScope(ui.sprintScope, data);
  const sprint = scope.kind === "sprint" ? scope.sprint : undefined;
  const dates = sprint && sprintDates(sprint, localToday());
  // A close moves unfinished tasks out, so counting a closed sprint would always read as all done.
  const progress = sprint && sprint.state !== "closed" ? sprintProgress(board, sprint.id) : undefined;
  return (
    <>
      {data.warnings?.map((w) => (
        <div key={w} role="status" className="shrink-0 px-3 py-1 text-xs text-destructive">{w}</div>
      ))}
      {sprint && dates && (
        <section aria-label="Sprint" data-testid="sprint-strip" className="flex shrink-0 flex-wrap items-center gap-x-3 gap-y-1 border-b border-border px-4 py-2.5 text-sm">
          <strong className="text-base">{sprint.name}</strong>
          {sprint.state === "closed" && <Badge variant="outline">closed · read only</Badge>}
          {sprint.goal && <span className="min-w-0 break-words opacity-80">{sprint.goal}</span>}
          <span className={cn("whitespace-nowrap", dates.overdue && "font-semibold text-destructive")}>
            {[dates.range, sprint.state === "closed" ? "" : dates.status].filter(Boolean).join(" · ")}
          </span>
          {progress && <span className="ml-auto flex items-center gap-2 whitespace-nowrap">
            {progress.total > 0 && <Progress value={(100 * progress.done) / progress.total} className="w-32" />}
            <span>
              {progress.done}/{progress.total} tasks
              {progress.points && ` · ${progress.points.done}/${progress.points.total} ${progress.points.unit}`}
            </span>
          </span>}
          {sprint.id === data.active && <Button size="sm" variant={dates.overdue ? "default" : "secondary"} onClick={() => onComplete(sprint.id)}>Complete sprint</Button>}
        </section>
      )}
    </>
  );
}
