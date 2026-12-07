#!/usr/bin/env node
// Vercel build step (see vercel.json "buildCommand"): copies the public
// files listed in tools/public-files.mjs into dist/, which Vercel serves.
// Nothing outside that list can be requested from the website.
//
//   node tools/vercel-output.mjs

import { copyFileSync, mkdirSync, rmSync } from "node:fs";
import { dirname, join } from "node:path";
import { ROOT, publicFiles } from "./public-files.mjs";

const OUT = join(ROOT, "dist");
rmSync(OUT, { recursive: true, force: true });

const files = publicFiles();
for (const file of files) {
    mkdirSync(dirname(join(OUT, file)), { recursive: true });
    copyFileSync(join(ROOT, file), join(OUT, file));
}
console.log(`dist/: ${files.length} public files`);
