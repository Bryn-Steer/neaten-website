#!/usr/bin/env node
// Checks that the waiting list's service options match everywhere they are
// written: api/_lib/waitlist.js (what the server accepts), the database
// check constraint (supabase/migrations), js/neaten-waitlist.js (the modal)
// and waiting-list.html (the page form).
//
//   node tools/check-waitlist.mjs

import { readFileSync, readdirSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const read = (f) => readFileSync(join(root, f), "utf8");
const quoted = (s, q = '"') => [...s.matchAll(q === "'" ? /'([^']+)'/g : /"([^"]+)"/g)].map((m) => m[1]);

const { SERVICES: server } = await import(join(root, "api/_lib/waitlist.js"));

const modal = quoted((read("js/neaten-waitlist.js").match(/var SERVICES = \[(.*?)\];/s) || [])[1] || "");

const select = (read("waiting-list.html").match(/<select name="service".*?<\/select>/s) || [""])[0];
const page = [...select.matchAll(/<option value="([^"]+)">/g)].map((m) =>
    m[1].replace(/&amp;/g, "&").replace(/&rsquo;/g, "’").replace(/&#39;/g, "'"));

const migrations = readdirSync(join(root, "supabase/migrations")).filter((f) => f.endsWith(".sql")).sort();
const sql = migrations.map((f) => read("supabase/migrations/" + f)).join("\n");
const database = quoted((sql.match(/service\s+text not null check \(service in \((.*?)\)\)/s) || [])[1] || "", "'");

let ok = true;
for (const [name, list] of Object.entries({ "js/neaten-waitlist.js": modal, "waiting-list.html": page, "supabase/migrations": database })) {
    if (JSON.stringify(list) !== JSON.stringify(server)) {
        ok = false;
        console.error(`MISMATCH in ${name}\n  server: ${server.join(" | ")}\n  ${name}: ${list.join(" | ")}`);
    }
}
if (ok) console.log(`Waiting list services match in all four places (${server.length} options).`);
process.exit(ok ? 0 : 1);
