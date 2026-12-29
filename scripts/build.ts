import { cp, rm } from "node:fs/promises";
import { join } from "node:path";

const root = join(import.meta.dir, "..");
const outdir = join(root, "dist");

await rm(outdir, { recursive: true, force: true });
await Bun.build({ entrypoints: [join(root, "src/web/main.ts")], outdir, minify: true });
await cp(join(root, "src/web/public"), outdir, { recursive: true });
