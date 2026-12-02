import * as React from "react";
import { ChevronRight } from "lucide-react";
import { tidyBody, type BodySection } from "@/lib/task-body.ts";
import { Markdown, type SubtaskBinding } from "./markdown.tsx";

const TITLE = "text-[11px] font-semibold uppercase tracking-wider opacity-70";

function Chunk({ lines, subtasks }: { lines: { text: string; src: number }[]; subtasks: SubtaskBinding }) {
  const srcLines = React.useMemo(() => lines.map((l) => l.src), [lines]);
  return <Markdown text={lines.map((l) => l.text).join("\n")} srcLines={srcLines} subtasks={subtasks} />;
}

/** A section that can fold: native <details>, so it works with the keyboard and screen readers without state. */
function Fold({ title, count, open, children }: { title: string; count?: string; open: boolean; children: React.ReactNode }) {
  return (
    <details open={open} className="group rounded-md border border-border">
      <summary className="flex cursor-pointer list-none items-center gap-2 rounded-md px-3 py-2 outline-none hover:bg-accent focus-visible:ring-1 focus-visible:ring-ring [&::-webkit-details-marker]:hidden">
        <ChevronRight className="size-3.5 shrink-0 opacity-70 transition-transform group-open:rotate-90" aria-hidden />
        <span className={TITLE}>{title}</span>
        {count && <span className="ml-auto rounded-full bg-secondary px-2 text-xs tabular-nums">{count}</span>}
      </summary>
      <div className="border-t border-border px-3 py-2">{children}</div>
    </details>
  );
}

function Section({ s, subtasks }: { s: BodySection; subtasks: SubtaskBinding }) {
  if (s.kind === "gates" || s.kind === "done") {
    return (
      <Fold title={s.title} count={s.total ? `${s.done}/${s.total}` : undefined} open={s.kind === "done"}>
        <Chunk lines={s.lines} subtasks={subtasks} />
      </Fold>
    );
  }
  return (
    <section aria-label={s.title || undefined}>
      {s.title && <h3 className={`${TITLE} mb-1`}>{s.title}</h3>}
      <Chunk lines={s.lines} subtasks={subtasks} />
    </section>
  );
}

/** The body of a task file as sections: in file order: Goal and other text open, Done when open, Gates and Details folded. */
export function BodySections({ text, subtasks, shown }: { text: string; subtasks: SubtaskBinding; shown: readonly string[] }) {
  const key = shown.join("|");
  const body = React.useMemo(() => tidyBody(text, key ? key.split("|") : []), [text, key]);
  return (
    <div className="grid max-w-[62ch] gap-4 text-[13px] leading-relaxed">
      {body.sections.map((s, i) => <Section key={`${i}-${s.title}`} s={s} subtasks={subtasks} />)}
      {body.details.length > 0 && (
        <Fold title="Details" open={false}>
          <Chunk lines={body.details} subtasks={subtasks} />
        </Fold>
      )}
    </div>
  );
}
