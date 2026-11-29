import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import type { BoardData, UiState } from "@/host/index.ts";
import { resolveScope } from "@host-src/sprint-scope.ts";

/** Which sprint every view shows. Drawn only when sprints are on. A viewing preference, never committed. */
export function SprintSwitcher({ ui, board, onChange }: { ui: UiState; board: BoardData | null; onChange: (p: Partial<UiState>) => void }) {
  const data = board?.sprints;
  if (!data) return null;
  if (!data.list.length) return <span className="opacity-70">No sprint yet</span>;
  const scope = resolveScope(ui.sprintScope, data);
  // "Active sprint" keeps following the active one; picking a sprint by name pins it.
  const followsActive = scope.kind === "sprint" && scope.sprint.id === data.active && (ui.sprintScope === undefined || ui.sprintScope === "active");
  const value = followsActive ? "active" : scope.kind === "sprint" ? scope.sprint.id : scope.kind;
  return (
    <>
      <span>Sprint:</span>
      <Select value={value} onValueChange={(sprintScope) => onChange({ sprintScope })}>
        <SelectTrigger aria-label="Sprint" className="h-6 text-xs"><SelectValue /></SelectTrigger>
        <SelectContent>
          {data.active && <SelectItem value="active">Active sprint</SelectItem>}
          {[...data.list].reverse().map((s) => (
            <SelectItem key={s.id} value={s.id}>{`${s.name} (${s.id}, ${s.state})`}</SelectItem>
          ))}
          <SelectItem value="backlog">Backlog</SelectItem>
          <SelectItem value="all">All</SelectItem>
        </SelectContent>
      </Select>
    </>
  );
}
