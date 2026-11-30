import * as React from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { LogoDrop } from "@/components/logo-drop.tsx";
import { ID_COLORS, idColor, readableOn } from "@/lib/cover.ts";
import { COVER_POSITIONS, HEX6, normalizeHex, type CoverDraft, type CoverPosition } from "@/lib/cover-diff.ts";

const COVER_ACCEPT = ".png,.jpg,.jpeg,.webp,image/png,image/jpeg,image/webp";

/** Live preview of the banner: the colour with a name in the text colour that passes 4.5:1, or the picture. Never inline markup: only a CSS colour or a background image URL. */
export function CoverPreview({ draft, imageSrc, title, fallbackId }: { draft: CoverDraft; imageSrc?: string; title: string; fallbackId: string }) {
  const bg = draft.kind === "color" && HEX6.test(draft.value) ? draft.value : idColor(fallbackId);
  const image = draft.kind === "image" && imageSrc;
  const style: React.CSSProperties = image
    ? { backgroundColor: bg, backgroundImage: `url("${imageSrc}")`, backgroundSize: "cover", backgroundPosition: (draft as { position: CoverPosition }).position }
    : { backgroundColor: bg, color: readableOn(bg) };
  return (
    <div role="img" aria-label={`Cover preview: ${draft.kind === "none" ? "the project's own colour" : draft.kind === "color" ? `colour ${draft.value}` : "your picture"}`} className="flex h-20 items-end overflow-hidden rounded-md border border-border p-2" style={style}>
      <span className={image ? "rounded bg-background/90 px-2 py-0.5 text-sm font-semibold text-foreground" : "text-sm font-semibold"}>{title}</span>
    </div>
  );
}

/**
 * The "Cover" section of Customize header: none, a colour (ten swatches or a typed #rrggbb) or a picture (png, jpg, webp) with a
 * position. In multi-project mode a colour can be kept on this machine only. It only edits the draft; the dialog saves it.
 */
export function CoverPicker({ draft, onDraft, useLocal, onUseLocal, canLocal, uploadName, uploadSize, fileError, onFile, hasSavedImage, savedPosition }: {
  draft: CoverDraft; onDraft: (d: CoverDraft) => void;
  useLocal: boolean; onUseLocal: (v: boolean) => void; canLocal: boolean;
  uploadName?: string; uploadSize?: number; fileError: string; onFile: (f: File) => void;
  /** The repo already has an image cover (so "Picture" can keep it). */
  hasSavedImage: boolean;
  /** Where the saved image sits; choosing Picture again starts from it. */
  savedPosition?: CoverPosition;
}) {
  const [hex, setHex] = React.useState(draft.kind === "color" ? draft.value : "");
  React.useEffect(() => { if (draft.kind === "color") setHex(draft.value); }, [draft.kind === "color" ? draft.value : ""]); // eslint-disable-line react-hooks/exhaustive-deps -- follow swatch picks
  const hexBad = hex.trim() !== "" && !normalizeHex(hex);
  const kind = draft.kind;
  const choose = (k: "none" | "color" | "image") => {
    if (k === kind) return;
    if (k === "none") onDraft({ kind: "none" });
    else if (k === "color") onDraft({ kind: "color", value: normalizeHex(hex) ?? ID_COLORS[0] });
    else onDraft({ kind: "image", position: savedPosition ?? "center" });
  };
  return (
    <fieldset className="grid min-w-0 gap-2">
      <legend className="mb-1 text-sm">Cover</legend>
      <div role="radiogroup" aria-label="Cover type" className="flex gap-1">
        {([["none", "None"], ["color", "Colour"], ["image", "Picture"]] as const).map(([k, label]) => (
          <Button key={k} type="button" size="sm" role="radio" aria-checked={kind === k} variant={kind === k ? "default" : "outline"} className="h-7 px-2 text-xs" onClick={() => choose(k)}>{label}</Button>
        ))}
      </div>

      {draft.kind === "color" && (
        <div className="grid gap-2">
          <div role="group" aria-label="Preset colours" className="flex flex-wrap gap-1.5">
            {ID_COLORS.map((c) => (
              <button key={c} type="button" aria-label={`Colour ${c}`} aria-pressed={draft.value.toLowerCase() === c} onClick={() => onDraft({ kind: "color", value: c })}
                className="size-7 rounded-md border border-black/15 outline-none focus-visible:ring-2 focus-visible:ring-ring aria-pressed:ring-2 aria-pressed:ring-foreground aria-pressed:ring-offset-2 aria-pressed:ring-offset-background" style={{ background: c }} />
            ))}
          </div>
          <label className="grid max-w-48 gap-1 text-xs text-muted-foreground">Custom colour
            <Input value={hex} placeholder="#rrggbb" maxLength={7} aria-invalid={hexBad} aria-describedby={hexBad ? "cover-hex-error" : undefined} onChange={(e) => { setHex(e.target.value); const n = normalizeHex(e.target.value); if (n) onDraft({ kind: "color", value: n }); }} />
          </label>
          {hexBad && <p id="cover-hex-error" role="alert" className="text-xs text-destructive">Use six hex digits, like #f59e0b.</p>}
          {canLocal && (
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={useLocal} onChange={(e) => onUseLocal(e.target.checked)} className="size-4 accent-[var(--primary)]" />
              Use my colour on this machine only (not saved in the repo)
            </label>
          )}
        </div>
      )}

      {draft.kind === "image" && (
        <div className="grid min-w-0 gap-2">
          <LogoDrop
            accept={COVER_ACCEPT} hint="png, jpg or webp, at most 1 MiB" noun="cover"
            preview={undefined}
            name={draft.upload ? uploadName : hasSavedImage ? "Current cover" : undefined}
            size={draft.upload ? uploadSize : undefined}
            error={fileError}
            onFile={onFile}
            onRemove={() => onDraft({ kind: "none" })}
          />
          <div role="radiogroup" aria-label="Picture position" className="flex items-center gap-1">
            <span className="mr-1 text-xs text-muted-foreground">Position</span>
            {COVER_POSITIONS.map((p) => (
              <Button key={p} type="button" size="sm" role="radio" aria-checked={draft.position === p} variant={draft.position === p ? "default" : "outline"} className="h-7 px-2 text-xs" onClick={() => onDraft({ ...draft, position: p })}>{p}</Button>
            ))}
          </div>
        </div>
      )}
    </fieldset>
  );
}
