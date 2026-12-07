// The only files the website serves. Everything else in the repository
// (source, data, tooling, docs, configuration, the API code) stays private.
//
// tools/vercel-output.mjs copies this list into dist/ for Vercel, and
// tools/dev-server.mjs serves the same list locally. The API functions in
// api/ are deployed separately by Vercel and are not part of this list.

import { existsSync, readdirSync, statSync } from "node:fs";
import { join, relative, resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";

export const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");

/** Single files at the site root. */
const FILES = [
    "index.html", "services.html", "about.html", "testimonials.html", "faq.html",
    "waiting-list.html", "blog.html", "privacy-policy.html", "terms-and-conditions.html",
    "favicon.ico", "robots.txt", "sitemap.xml",
];

/** Folders served with their contents. */
const FOLDERS = ["css", "js", "images", "locations", "services"];

/** Never served, even inside a public folder. */
const EXCLUDED = [
    /^images\/logo\//,      // logo master artwork (source for tools/logo-variants.py)
    /(^|\/)\./,             // dotfiles
    /\.(md|mjs|py|php|map|sqlite.*)$/i,
];

const PUBLIC_EXT = /\.(html|css|js|png|jpe?g|webp|avif|svg|gif|ico|woff2?|txt|xml)$/i;

function walk(dir, out) {
    for (const name of readdirSync(join(ROOT, dir))) {
        const rel = `${dir}/${name}`;
        if (statSync(join(ROOT, rel)).isDirectory()) walk(rel, out);
        else out.push(rel);
    }
    return out;
}

/** Repository-relative paths of every public file, sorted. */
export function publicFiles() {
    const files = FILES.filter((f) => existsSync(join(ROOT, f)));
    for (const folder of FOLDERS) if (existsSync(join(ROOT, folder))) walk(folder, files);
    return files
        .filter((f) => PUBLIC_EXT.test(f) && !EXCLUDED.some((re) => re.test(f)))
        .sort();
}

export const relativeToRoot = (abs) => relative(ROOT, abs).split("\\").join("/");
