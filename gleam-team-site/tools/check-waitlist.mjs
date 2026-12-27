#!/usr/bin/env node
// Checks the waiting list setup:
//   - the service options in js/gleam-waitlist.js (the modal) match
//     waiting-list.html (the page form)
//   - both forms use the same Web3Forms access key
//   - the no-JavaScript redirect goes back to the production domain
//     (Web3Forms only accepts submissions from the domains allowed in its
//     form settings, so a domain change must be made there too: WAITLIST.md)
//
//   node tools/check-waitlist.mjs

import { readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const read = (f) => readFileSync(join(root, f), "utf8");

const js = read("js/gleam-waitlist.js");
const html = read("waiting-list.html");

const modal = [...((js.match(/var SERVICES = \[(.*?)\];/s) || [])[1] || "").matchAll(/"([^"]+)"/g)].map((m) => m[1]);
const select = (html.match(/<select name="service".*?<\/select>/s) || [""])[0];
const page = [...select.matchAll(/<option value="([^"]+)">/g)].map((m) => m[1].replace(/&amp;/g, "&"));

const jsKey = (js.match(/var ACCESS_KEY = "([^"]+)"/) || [])[1];
const htmlKey = (html.match(/name="access_key" value="([^"]+)"/) || [])[1];

const problems = [];
if (modal.length < 2 || JSON.stringify(modal) !== JSON.stringify(page)) {
    problems.push(`Service lists differ:\n  modal: ${modal.join(" | ")}\n  page:  ${page.join(" | ")}`);
}
if (!jsKey || jsKey !== htmlKey) problems.push(`Web3Forms access keys differ or are missing (modal: ${jsKey}, page: ${htmlKey})`);
if (!/action="https:\/\/api\.web3forms\.com\/submit"/.test(html)) problems.push("waiting-list.html form does not post to Web3Forms");
const PRODUCTION = "https://www.gleamteamz.com";
const redirect = (html.match(/name="redirect" value="([^"]+)"/) || [])[1] || "";
if (!redirect.startsWith(PRODUCTION + "/")) problems.push(`waiting-list.html redirect should go to ${PRODUCTION}, not ${redirect || "(missing)"}`);
if (!/data-coverage-hint/.test(js) || !/data-coverage-hint/.test(html)) problems.push("postcode coverage hint missing from the modal or the page form");

if (problems.length) {
    console.error(problems.join("\n"));
    process.exit(1);
}
console.log(`Waiting list OK: ${modal.length} services match, one Web3Forms key, page form posts to Web3Forms.`);
