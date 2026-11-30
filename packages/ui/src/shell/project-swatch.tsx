import { idColor } from "@/lib/cover.ts";

/** The small colour tile of a project: its colour cover, else the colour its id picks. Decorative (the name is next to it). */
export function ProjectSwatch({ id, color, size = 18 }: { id: string; color?: string; size?: number }) {
  return <span aria-hidden className="inline-block shrink-0 rounded-[4px] border border-black/10" style={{ width: size, height: size, background: color ?? idColor(id) }} />;
}
