import * as React from "react";
import { MoreVertical } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import type { HomeProject, MultiHost } from "@/host/index.ts";
import { readableOn, idColor } from "@/lib/cover.ts";
import { isLive, statusLabel, statusSegments, timeAgo } from "@/lib/home.ts";

/** The banner of a card: its colour cover, else the colour its id picks; an image cover is a CSS background from the server's own `/api/cover`. */
function Banner({ multi, p }: { multi: MultiHost; p: Extract<HomeProject, { open: number }> }) {
  const [img, setImg] = React.useState<string | undefined>();
  const cover = p.cover;
  const imageKey = cover?.type === "image" ? `${cover.path}|${cover.version ?? ""}` : "";
  React.useEffect(() => {
    setImg(undefined);
    if (cover?.type !== "image") return;
    let live = true;
    void multi.projectCoverSrc(p.id, cover).then((s) => { if (live) setImg(s); }, () => undefined);
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- imageKey stands for the cover
  }, [multi, p.id, imageKey]);
  const bg = cover?.type === "color" ? cover.value : idColor(p.id);
  const style: React.CSSProperties = cover?.type === "image" && img
    ? { backgroundColor: idColor(p.id), backgroundImage: `url("${img}")`, backgroundSize: "cover", backgroundPosition: cover.position }
    : { backgroundColor: bg };
  return <div aria-hidden className="h-20 w-full" style={style} />;
}

/** The logo (an `<img>` only) or, without one, the first letter on the cover colour with text that passes 4.5:1. */
function Chip({ multi, p }: { multi: MultiHost; p: Extract<HomeProject, { open: number }> }) {
  const [src, setSrc] = React.useState<string | undefined>();
  const [failed, setFailed] = React.useState(false);
  const logoKey = p.logo ? `${p.logo.path}|${p.logo.version ?? ""}` : "";
  React.useEffect(() => {
    setSrc(undefined); setFailed(false);
    if (!p.logo) return;
    let live = true;
    void multi.projectLogoSrc(p.id, p.logo).then((s) => { if (live) setSrc(s); }, () => undefined);
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- logoKey stands for the logo
  }, [multi, p.id, logoKey]);
  const bg = p.cover?.type === "color" ? p.cover.value : idColor(p.id);
  return (
    <span aria-hidden className="grid size-10 place-items-center overflow-hidden rounded-md border-2 border-background text-lg font-semibold" style={{ background: src && !failed ? "#ffffff" : bg, color: readableOn(bg) }}>
      {src && !failed ? <img src={src} alt="" className="size-full object-contain" onError={() => setFailed(true)} /> : (p.name.trim()[0] ?? "?").toUpperCase()}
    </span>
  );
}

export function StatusBar({ columns }: { columns: readonly { id: string; label: string; count: number; color?: string }[] }) {
  const segs = statusSegments(columns);
  return (
    <div role="img" aria-label={`Status: ${statusLabel(columns)}`} className="flex h-2 w-full overflow-hidden rounded-full bg-muted">
      {segs.map((s) => <span key={s.id} style={{ width: `${s.pct}%`, background: s.color }} />)}
    </div>
  );
}

export function ProjectCard({ multi, p, now, onRename, onRemove }: { multi: MultiHost; p: HomeProject; now: number; onRename: () => void; onRemove: () => void }) {
  const menu = (live: boolean) => (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button type="button" aria-label={`Actions for ${p.name}`} className="absolute right-2 top-2 z-10 grid size-7 place-items-center rounded-md bg-background/85 text-foreground outline-none hover:bg-background focus-visible:ring-2 focus-visible:ring-ring">
          <MoreVertical className="size-4" aria-hidden />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        {live && <DropdownMenuItem onSelect={() => multi.navigate({ project: p.id })}>Open</DropdownMenuItem>}
        {live && <DropdownMenuItem onSelect={() => multi.navigate({ project: p.id, customize: true })}>Change cover</DropdownMenuItem>}
        <DropdownMenuItem onSelect={onRename}>Rename</DropdownMenuItem>
        <DropdownMenuItem onSelect={onRemove}>Remove from list</DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );

  if (!isLive(p)) {
    return (
      <article aria-label={`${p.name} (missing)`} className="relative overflow-hidden rounded-lg border border-border bg-card opacity-70">
        <div aria-hidden className="h-20 w-full bg-muted" />
        {menu(false)}
        <div className="grid gap-1 p-3 pt-6">
          <h3 className="flex items-center gap-2 text-sm font-semibold">{p.name}<Badge variant="outline">missing</Badge></h3>
          <p className="truncate text-xs text-muted-foreground" title={p.path}>{p.path}</p>
          <p className="text-xs text-muted-foreground">The folder is gone. Remove it from the list, or restore it.</p>
        </div>
      </article>
    );
  }
  const done = p.columns.filter((c) => c.done).reduce((n, c) => n + c.count, 0);
  const ago = timeAgo(p.lastActivity, now);
  const shown = p.people.slice(0, 4);
  return (
    <article className="group relative overflow-hidden rounded-lg border border-border bg-card focus-within:ring-2 focus-within:ring-ring hover:shadow-md">
      <Banner multi={multi} p={p} />
      {menu(true)}
      <div className="-mt-5 px-3"><Chip multi={multi} p={p} /></div>
      <div className="grid gap-2 p-3 pt-1.5">
        <div className="min-w-0">
          <h3 className="truncate text-sm font-semibold">
            {/* the name is the card's one link: its ::after covers the whole card */}
            <button type="button" onClick={() => multi.navigate({ project: p.id })} className="outline-none after:absolute after:inset-0 after:content-['']">{p.name}</button>
          </h3>
          <p className="truncate text-xs text-muted-foreground" title={p.path}>{p.path}</p>
        </div>
        <StatusBar columns={p.columns} />
        <dl className="flex gap-4 text-xs">
          <div><dt className="inline text-muted-foreground">Open </dt><dd className="inline font-semibold tabular-nums">{p.open}</dd></div>
          <div><dt className="inline text-muted-foreground">Late </dt><dd className={`inline font-semibold tabular-nums ${p.late > 0 ? "text-destructive" : ""}`}>{p.late}</dd></div>
          <div><dt className="inline text-muted-foreground">Done </dt><dd className="inline font-semibold tabular-nums">{done}</dd></div>
        </dl>
        <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
          <span className="flex -space-x-1.5" role="img" aria-label={p.people.length ? `${p.people.length} ${p.people.length === 1 ? "person" : "people"}` : "No people"}>
            {shown.map((x) => <span key={x.id} aria-hidden title={x.id} className="grid size-6 place-items-center rounded-full border-2 border-card bg-secondary text-[10px] font-medium text-secondary-foreground">{x.initials}</span>)}
            {p.people.length > shown.length && <span aria-hidden className="grid size-6 place-items-center rounded-full border-2 border-card bg-secondary text-[10px] text-secondary-foreground">+{p.people.length - shown.length}</span>}
          </span>
          <span>{ago ? `Active ${ago}` : "No activity yet"}</span>
        </div>
      </div>
    </article>
  );
}
