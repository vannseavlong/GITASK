import * as React from "react";
import type { ProjectLayout } from "gitask-core";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { LogoDrop } from "@/components/logo-drop.tsx";
import { CoverPicker, CoverPreview } from "@/components/cover-picker.tsx";
import type { BoardData, Host } from "@/host/index.ts";
import { logoFileProblem, toBase64 } from "@/lib/logo-file.ts";
import { hasChanges, projectChanges, projectSavedReply } from "@/lib/project-diff.ts";
import { coverFileProblem, coverSavedReply, hasCoverPlan, planCover, type CoverDraft } from "@/lib/cover-diff.ts";
import { HeaderView } from "@/shell/project-header.tsx";
import { MAX_SUBTITLE, MAX_TITLE, PROJECT_LAYOUT_DEFAULTS } from "@host-src/protocol.ts";

type Logo = { kind: "keep" } | { kind: "remove" } | { kind: "new"; name: string; data: string; preview: string; size: number };

const OPTIONS: { key: "align" | "size" | "logoPosition"; label: string; values: readonly string[] }[] = [
  { key: "align", label: "Alignment", values: ["left", "center", "right"] },
  { key: "size", label: "Size", values: ["sm", "md", "lg"] },
  { key: "logoPosition", label: "Logo position", values: ["left", "top", "right", "hidden"] },
];

function Choice({ label, value, values, onChange }: { label: string; value: string; values: readonly string[]; onChange: (v: string) => void }) {
  return (
    <div role="radiogroup" aria-label={label} className="grid gap-1">
      <span className="text-xs text-muted-foreground">{label}</span>
      <div className="flex gap-1">
        {values.map((v) => (
          <Button key={v} type="button" size="sm" role="radio" aria-checked={v === value} variant={v === value ? "default" : "outline"} className="h-7 px-2 text-xs" onClick={() => onChange(v)}>{v}</Button>
        ))}
      </div>
    </div>
  );
}

/**
 * "Customize header": edits the project title, subtitle, layout and logo with a live preview that uses the same
 * `HeaderView` as the real header. Save sends one `setProject` message with only the changed fields and waits for the host's `projectSaved` reply; the host validates it again. A picked logo is
 * sent as base64 (the host copies it into Tasks/ under a name it generates).
 */
/** How long the dialog waits for the host before it gives the draft back. */
const SAVE_TIMEOUT_MS = 15_000;

export function ProjectDialog({ host, project, currentLogoSrc, open, onOpenChange, onSaved }: { host: Host; project: BoardData["project"]; currentLogoSrc?: string; open: boolean; onOpenChange: (o: boolean) => void; onSaved: () => void }) {
  const [title, setTitle] = React.useState("");
  const [subtitle, setSubtitle] = React.useState("");
  const [layout, setLayout] = React.useState<ProjectLayout>({ ...PROJECT_LAYOUT_DEFAULTS });
  const [logo, setLogo] = React.useState<Logo>({ kind: "keep" });
  const [error, setError] = React.useState("");
  const [fileError, setFileError] = React.useState("");
  const [saving, setSaving] = React.useState(false);
  const wasOpen = React.useRef(false);
  // Cover
  const [cover, setCover] = React.useState<CoverDraft>({ kind: "none" });
  const [useLocal, setUseLocal] = React.useState(false);
  const [localCur, setLocalCur] = React.useState<string | undefined>();
  const [coverFile, setCoverFile] = React.useState<{ name: string; size: number; preview: string } | undefined>();
  const [coverFileError, setCoverFileError] = React.useState("");
  const [savedCoverSrc, setSavedCoverSrc] = React.useState<string | undefined>();
  const multi = host.multi;
  const touchedCover = React.useRef(false); // the user has changed the cover draft: a late answer must not replace it
  const openToken = React.useRef(0);
  /** What the host already has, after a step succeeded (so a retry sends only what is left). */
  const base = React.useRef<{ title?: string; subtitle?: string; layout: ProjectLayout; hasLogo: boolean } | undefined>(undefined);
  const changeCover = (d: CoverDraft) => {
    touchedCover.current = true;
    if (d.kind !== "image" || !d.upload) setCoverFile(undefined); // a removed or replaced file must not keep its preview
    setCover(d);
  };

  // Start from the saved values each time the dialog opens.
  React.useEffect(() => {
    if (open && !wasOpen.current) {
      setTitle(project?.title ?? "");
      setSubtitle(project?.subtitle ?? "");
      setLayout({ ...PROJECT_LAYOUT_DEFAULTS, ...project?.layout });
      setLogo({ kind: "keep" });
      const sc = project?.cover;
      setCover(sc?.type === "color" ? { kind: "color", value: sc.value } : sc?.type === "image" ? { kind: "image", position: sc.position } : { kind: "none" });
      setUseLocal(false); setLocalCur(undefined); setCoverFile(undefined); setCoverFileError("");
      touchedCover.current = false;
      base.current = undefined;
      runId.current++; // a save still running from an earlier opening must not carry on
      const token = ++openToken.current;
      if (multi?.projectId) {
        const id = multi.projectId;
        void multi.listProjects().then((l) => {
          const c = l.find((p) => p.id === id)?.cover?.value;
          if (!c || token !== openToken.current) return; // another opening, or closed
          setLocalCur(c);
          if (touchedCover.current) return; // the user has already chosen: keep their choice
          setUseLocal(true); setCover({ kind: "color", value: c }); // the colour in effect on this machine
        }, () => undefined);
      }
      setError("");
      setFileError("");
      setSaving(false);
      unsub.current?.(); // a late reply to an earlier, cancelled save is ignored
      unsub.current = undefined;
      clearTimeout(timer.current);
    }
    wasOpen.current = open;
  }, [open, project]);

  // The saved cover image, for the preview (a host without `coverSrc`, like VS Code, shows none).
  const savedImage = project?.cover?.type === "image" ? project.cover : undefined;
  React.useEffect(() => {
    setSavedCoverSrc(undefined);
    if (!open || !savedImage || !host.coverSrc) return;
    let live = true;
    void host.coverSrc({ path: savedImage.path, version: savedImage.version }).then((s) => { if (live) setSavedCoverSrc(s); }, () => undefined);
    return () => { live = false; };
  }, [host, open, savedImage?.path, savedImage?.version]); // eslint-disable-line react-hooks/exhaustive-deps

  const pickCover = async (file: File | undefined) => {
    if (!file) return;
    const problem = coverFileProblem(file.name, file.size);
    if (problem) return setCoverFileError(problem);
    try {
      const data = toBase64(new Uint8Array(await file.arrayBuffer()));
      setCoverFile({ name: file.name, size: file.size, preview: `data:${file.type || "application/octet-stream"};base64,${data}` });
      touchedCover.current = true;
      setCover((c) => ({ kind: "image", position: c.kind === "image" ? c.position : savedImage?.position ?? "center", upload: { name: file.name, data } }));
      setCoverFileError("");
    } catch {
      setCoverFileError("Could not read that file.");
    }
  };

  const pick = async (file: File | undefined) => {
    if (!file) return;
    const problem = logoFileProblem(file.name, file.size);
    if (problem) return setFileError(problem);
    try {
      const bytes = new Uint8Array(await file.arrayBuffer());
      const data = toBase64(bytes);
      // The preview is an <img> data URL; the browser's own file type is not trusted, the host checks the content.
      setLogo({ kind: "new", name: file.name, data, preview: `data:${file.type || "application/octet-stream"};base64,${data}`, size: file.size });
      setFileError("");
    } catch {
      setFileError("Could not read that file.");
    }
  };

  const previewSrc = logo.kind === "new" ? logo.preview : logo.kind === "keep" ? currentLogoSrc : undefined;
  const hasLogo = logo.kind === "new" || (logo.kind === "keep" && !!project?.logo);

  // The dialog stays open until the host answers: it closes on success and keeps the draft and the error otherwise.
  // Subscribe before sending, so a reply that comes back at once is not missed.
  const unsub = React.useRef<(() => void) | undefined>(undefined);
  const timer = React.useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const runId = React.useRef(0);
  React.useEffect(() => () => { unsub.current?.(); clearTimeout(timer.current); }, []);

  /** One request to the host and its answer. Subscribes before sending, so an immediate reply is not missed; gives up after `SAVE_TIMEOUT_MS`. */
  const request = (message: Parameters<Host["send"]>[0], reply: (m: unknown) => { ok: true } | { ok: false; error: string } | undefined): Promise<{ ok: true } | { ok: false; error: string }> =>
    new Promise((resolve) => {
      const done = (r: { ok: true } | { ok: false; error: string }) => { unsub.current?.(); unsub.current = undefined; clearTimeout(timer.current); resolve(r); };
      unsub.current?.();
      clearTimeout(timer.current);
      // No answer at all (a lost message): give the user the draft back instead of waiting forever.
      timer.current = setTimeout(() => done({ ok: false, error: "The host did not answer. Check that it is still running and try again." }), SAVE_TIMEOUT_MS);
      unsub.current = host.onMessage((m) => {
        // A message the host rejects before it reaches the save (too large, invalid) comes back as a plain `error`.
        const r = reply(m) ?? (m.type === "error" ? { ok: false as const, error: m.message } : undefined);
        if (r) done(r);
      });
      host.send(message);
    });

  const save = async () => {
    const current = base.current ?? { title: project?.title, subtitle: project?.subtitle, layout: { ...PROJECT_LAYOUT_DEFAULTS, ...project?.layout }, hasLogo: !!project?.logo };
    const changes = projectChanges(current, { title, subtitle, layout, logo });
    if (cover.kind === "image" && !cover.upload && !savedImage) return setCoverFileError("Choose a picture, or pick None or Colour.");
    const plan = planCover(project?.cover, localCur, cover, useLocal && !!multi);
    if (!hasChanges(changes) && !hasCoverPlan(plan)) return onOpenChange(false); // nothing changed: send nothing, commit nothing
    setError("");
    setSaving(true);
    const run = ++runId.current;
    const stale = () => run !== runId.current || !wasOpen.current; // closed, or opened again meanwhile
    // One step at a time: header, then the cover in the repo, then the colour kept on this machine. The first failure stops and keeps the draft.
    let saved = false;
    let result: { ok: true } | { ok: false; error: string } = { ok: true };
    if (hasChanges(changes)) {
      result = await request({ type: "setProject", ...changes }, projectSavedReply);
      if (result.ok) {
        saved = true;
        // The host has the header now: a retry (after a later step fails) must not send it, or a new logo, again.
        base.current = { title: title.trim() || undefined, subtitle: subtitle.trim() || undefined, layout, hasLogo: logo.kind === "remove" ? false : logo.kind === "new" || !!project?.logo };
        setLogo({ kind: "keep" });
      }
    }
    if (result.ok && !stale() && plan.repo) { result = await request({ type: "setCover", cover: plan.repo.cover }, coverSavedReply); saved ||= result.ok; }
    if (result.ok && !stale() && plan.local && multi?.projectId) { result = await multi.setLocalCover(multi.projectId, "set" in plan.local ? { type: "color", value: plan.local.set } : null); saved ||= result.ok; }
    if (saved) onSaved(); // reload the logo and header even when a later step failed
    if (stale()) return;
    setSaving(false);
    if (result.ok) onOpenChange(false);
    else setError(result.error);
  };

  const set = <K extends keyof ProjectLayout>(k: K, v: ProjectLayout[K]) => setLayout((l) => ({ ...l, [k]: v }));

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-xl" aria-describedby="project-dialog-desc">
        <DialogHeader>
          <DialogTitle>Customize header</DialogTitle>
          <DialogDescription id="project-dialog-desc">Shown above every view. Saved in Tasks/gitask.json; a new logo or cover picture is copied into Tasks/.</DialogDescription>
        </DialogHeader>
        <div className="grid min-w-0 gap-3">
          <section aria-label="Preview" className="min-h-14 rounded-md border border-border bg-background p-3">
            <HeaderView title={title.trim() || undefined} subtitle={subtitle.trim() || undefined} layout={layout} hasLogo={hasLogo} src={previewSrc} alt="Logo preview" />
            {!title.trim() && !subtitle.trim() && !(hasLogo && previewSrc) && <span className="text-xs text-muted-foreground">Nothing to show yet.</span>}
          </section>
          <CoverPreview draft={cover} imageSrc={cover.kind === "image" ? (cover.upload ? coverFile?.preview : savedCoverSrc) : undefined} title={title.trim() || project?.title || "Project"} fallbackId={multi?.projectId ?? "0000000000"} />
          <CoverPicker draft={cover} onDraft={changeCover} useLocal={useLocal} onUseLocal={setUseLocal} canLocal={!!multi} uploadName={coverFile?.name} uploadSize={coverFile?.size} fileError={coverFileError} onFile={(f) => void pickCover(f)} hasSavedImage={!!savedImage} savedPosition={savedImage?.position} />
          <label className="grid gap-1 text-sm">Title
            <Input value={title} maxLength={MAX_TITLE} onChange={(e) => setTitle(e.target.value)} />
          </label>
          <label className="grid gap-1 text-sm">Subtitle
            <Input value={subtitle} maxLength={MAX_SUBTITLE} onChange={(e) => setSubtitle(e.target.value)} />
          </label>
          <div className="flex flex-wrap gap-x-6 gap-y-3">
            {OPTIONS.map((o) => <Choice key={o.key} label={o.label} value={layout[o.key]} values={o.values} onChange={(v) => set(o.key, v as never)} />)}
          </div>
          <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-1">
            <span className="text-sm">Logo</span>
            <LogoDrop
              preview={hasLogo ? previewSrc : undefined}
              name={logo.kind === "new" ? logo.name : hasLogo ? project?.logo?.path.split("/").pop() : undefined}
              size={logo.kind === "new" ? logo.size : undefined}
              error={fileError}
              onFile={(f) => void pick(f)}
              onRemove={() => { setLogo({ kind: "remove" }); setFileError(""); }}
            />
          </div>
          {error && <div role="alert" className="text-xs text-destructive">{error}</div>}
        </div>
        <DialogFooter>
          <Button type="button" variant="outline" onClick={() => { setLayout({ ...PROJECT_LAYOUT_DEFAULTS }); setError(""); setFileError(""); }}>Reset layout</Button>
          <Button type="button" variant="secondary" onClick={() => onOpenChange(false)}>Cancel</Button>
          <Button type="button" onClick={() => void save()} disabled={saving}>{saving ? "Saving..." : "Save"}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
