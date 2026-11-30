import * as React from "react";
import type { HomeData, MultiHost } from "@/host/index.ts";
import { ProjectSwatch } from "@/shell/project-swatch.tsx";

/** Home. Replaced by the full Planner-style page in Ext-ui-home; for now the project list as links. */
export function HomePage({ multi }: { multi: MultiHost }) {
  const [data, setData] = React.useState<HomeData | undefined>();
  const [error, setError] = React.useState("");
  React.useEffect(() => { multi.summaries().then(setData, (e: unknown) => setError(e instanceof Error ? e.message : String(e))); }, [multi]);
  return (
    <main className="p-6">
      <h1 className="text-xl font-semibold">Home</h1>
      {error && <p role="alert" className="text-destructive">{error}</p>}
      {data && data.projects.length === 0 && <p className="mt-3 text-muted-foreground">No projects yet. Run <code>gitask open</code> in a repo that has a Tasks folder.</p>}
      <ul className="mt-3 grid gap-2">
        {data?.projects.map((p) => (
          <li key={p.id}>
            <button type="button" disabled={p.missing} onClick={() => multi.navigate({ project: p.id })} className="flex items-center gap-2 rounded-md border border-border px-3 py-2 text-left hover:bg-accent disabled:opacity-60">
              <ProjectSwatch id={p.id} />
              <span>{p.name}</span>
              <span className="text-xs text-muted-foreground">{p.missing ? "missing" : `${p.open} open`}</span>
            </button>
          </li>
        ))}
      </ul>
    </main>
  );
}
