import * as React from "react";

/** The page hash, kept live (`#my-tasks` is the My tasks page of multi mode). */
export function useHash(): string {
  return React.useSyncExternalStore(
    (cb) => { addEventListener("hashchange", cb); return () => removeEventListener("hashchange", cb); },
    () => location.hash,
    () => "",
  );
}
export const MY_TASKS_HASH = "#my-tasks";
