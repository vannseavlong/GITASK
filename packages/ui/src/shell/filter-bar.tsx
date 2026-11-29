import type * as React from "react";
import { Search } from "lucide-react";
import { DateRangePicker } from "@/components/ui/date-range-picker";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Button } from "@/components/ui/button";
import type { BoardData, UiState } from "@/host/index.ts";
import { PeopleFilter } from "./people-filter.tsx";
import { SprintSwitcher } from "./sprint-switcher.tsx";
import { resolveScope } from "@host-src/sprint-scope.ts";
import { FieldFilters } from "@/components/fields.tsx";
import { pruneFieldSelection } from "@core-src/field-filter.ts";
import { countTasks, rangeActive, rangeNorm, type Range } from "./logic.ts";

/** Text filter plus the date range. The state is shared by every tab and remembered. */
export function FilterBar({ ui, range, board, matched, onChange, extra }: { ui: UiState; range: Range; board: BoardData | null; /** The board after every filter, from `derive`. */ matched: BoardData | null; onChange: (p: Partial<UiState>) => void; extra?: React.ReactNode }) {
  const active = rangeActive(range);
  const peopleOn = (ui.people?.length ?? 0) > 0;
  const fieldSel = pruneFieldSelection(ui.fields, board?.config?.fields);
  const fieldsOn = Object.keys(fieldSel).length > 0;
  const total = countTasks(board);
  const sprintOn = resolveScope(ui.sprintScope, board?.sprints).kind !== "all";
  const shown = countTasks(matched);
  return (
    <div role="group" aria-label="Filters" className="flex shrink-0 flex-wrap items-center gap-2 border-b border-border px-3 py-1.5 text-xs">
      <div className="relative">
        <Search className="pointer-events-none absolute left-1.5 top-1.5 size-3.5 opacity-60" />
        <Input type="search" value={ui.filter ?? ""} placeholder="Filter tasks" aria-label="Filter tasks" className="w-56 pl-6" onChange={(e) => onChange({ filter: e.target.value })} />
      </div>
      <SprintSwitcher ui={ui} board={board} onChange={onChange} />
      <PeopleFilter ui={ui} board={board} onChange={onChange} />
      <FieldFilters ui={ui} board={board} onChange={onChange} />
      <span>Date:</span>
      <Select value={range.field} onValueChange={(field) => onChange({ range: rangeNorm({ ...range, field }) })}>
        <SelectTrigger aria-label="Filter by date" className="h-6 text-xs"><SelectValue /></SelectTrigger>
        <SelectContent>
          <SelectItem value="due">Due</SelectItem>
          <SelectItem value="updated">Updated</SelectItem>
        </SelectContent>
      </Select>
      <DateRangePicker value={{ from: range.from, to: range.to }} onChange={(r) => onChange({ range: rangeNorm({ ...r, field: range.field }) })} />
      {extra}
      {active && (
        <>
          <Button variant="ghost" size="sm" onClick={() => onChange({ range: rangeNorm({ field: range.field }) })}>Clear dates</Button>
        </>
      )}
      {fieldsOn && <Button variant="ghost" size="sm" onClick={() => onChange({ fields: {} })}>Clear fields</Button>}
      {(active || peopleOn || fieldsOn || sprintOn) && <span aria-live="polite" className="opacity-80">{shown} of {total} match</span>}
    </div>
  );
}
