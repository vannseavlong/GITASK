// The Home search shortcut: Cmd+K on a Mac, Ctrl+K elsewhere.
export const isMac = (platform: string): boolean => /mac|iphone|ipad/i.test(platform);
export const shortcutLabel = (mac: boolean): string => (mac ? "⌘K" : "Ctrl K");
export const isSearchShortcut = (e: { key: string; metaKey: boolean; ctrlKey: boolean; altKey?: boolean; shiftKey?: boolean }, mac: boolean): boolean =>
  e.key.toLowerCase() === "k" && !e.altKey && !e.shiftKey && (mac ? e.metaKey && !e.ctrlKey : e.ctrlKey && !e.metaKey);
