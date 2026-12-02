import pkg from "../package.json" with { type: "json" };

/** The CLI's own version (bundled by esbuild). The shared server records it so a newer CLI never reuses an older server. */
export const VERSION: string = pkg.version;
