import * as React from "react";
import { Search } from "lucide-react";
import type { MultiHost, SearchGroup } from "@/host/index.ts";
import { isMac, isSearchShortcut, shortcutLabel } from "@/lib/shortcut.ts";

/** "Search all projects": task title, file id or T-number. Results are grouped by project; a result opens that task in its project. */
export function HomeSearch({ multi }: { multi: MultiHost }) {
  const [q, setQ] = React.useState("");
  const [groups, setGroups] = React.useState<SearchGroup[] | undefined>();
  const [error, setError] = React.useState("");
  const [open, setOpen] = React.useState(true);
  React.useEffect(() => {
    const text = q.trim();
    if (!text) { setGroups(undefined); setError(""); return; }
    setOpen(true);
    let live = true;
    const t = setTimeout(() => {
      multi.search(text).then((g) => { if (live) { setGroups(g); setError(""); } }, (e: unknown) => { if (live) { setGroups(undefined); setError(e instanceof Error ? e.message : String(e)); } });
    }, 200);
    return () => { live = false; clearTimeout(t); };
  }, [q, multi]);
  const input = React.useRef<HTMLInputElement>(null);
  const mac = isMac(typeof navigator === "undefined" ? "" : navigator.platform || navigator.userAgent);
  React.useEffect(() => {
    const on = (e: KeyboardEvent) => { if (isSearchShortcut(e, mac)) { e.preventDefault(); input.current?.focus(); input.current?.select(); } };
    addEventListener("keydown", on);
    return () => removeEventListener("keydown", on);
  }, [mac]);
  const count = groups?.reduce((n, g) => n + g.tasks.length, 0) ?? 0;
  return (
    <div className="relative w-full max-w-md" onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setOpen(false); }} onKeyDown={(e) => { if (e.key === "Escape") setOpen(false); }}>
      <label htmlFor="home-search" className="sr-only">Search all projects</label>
      <Search aria-hidden className="pointer-events-none absolute left-2.5 top-2.5 size-4 text-muted-foreground" />
      <input ref={input} id="home-search" type="search" value={q} onChange={(e) => setQ(e.target.value)} onFocus={() => setOpen(true)} placeholder="Search all projects (title or ID)" aria-keyshortcuts={mac ? "Meta+K" : "Control+K"} autoComplete="off"
        className="h-9 w-full rounded-md border border-input-border bg-input pl-8 pr-14 text-sm text-input-foreground outline-none focus-visible:ring-1 focus-visible:ring-ring" />
      {!q && <kbd aria-hidden className="pointer-events-none absolute right-2 top-2 rounded border border-border bg-secondary px-1.5 text-[11px] leading-5 text-muted-foreground">{shortcutLabel(mac)}</kbd>}
      {open && (groups || error) && (
        <div className="absolute z-20 mt-1 max-h-80 w-full overflow-auto rounded-md border border-border bg-popover p-1 text-popover-foreground shadow-md">
          <p role="status" className="px-2 py-1 text-xs text-muted-foreground">{error || `${count} ${count === 1 ? "task" : "tasks"} found`}</p>
          {groups?.map((g) => (
            <section key={g.project} aria-label={g.name}>
              <h3 className="px-2 pt-1.5 text-xs font-semibold uppercase tracking-wide text-muted-foreground">{g.name}</h3>
              <ul>
                {g.tasks.map((t) => (
                  <li key={t.path}>
                    <button type="button" onClick={() => multi.navigate({ project: g.project, task: t.path })} className="flex w-full items-baseline gap-2 rounded-sm px-2 py-1 text-left text-sm outline-none hover:bg-accent focus-visible:ring-1 focus-visible:ring-ring">
                      <span className="font-mono text-xs text-muted-foreground">{t.displayId ?? t.id}</span>
                      <span className="truncate">{t.title}</span>
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      )}
    </div>
  );
}
