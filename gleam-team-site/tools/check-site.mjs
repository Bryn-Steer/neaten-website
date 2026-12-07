#!/usr/bin/env node
// Checks a running copy of the website (local preview or a deployment):
//   - crawls every page linked from the home page and the sitemap
//   - every internal link and asset answers 200 (after redirects), and
//     every #anchor exists on its page
//   - each page has a canonical URL on the production domain matching its
//     path; sitemap pages are indexable and their canonical matches
//   - basic accessibility: lang, title, one h1, alt text, labelled form
//     fields, named links and buttons, unique ids
//   - private files (source, config, docs, data) are not served
//
//   node tools/check-site.mjs http://localhost:3000
//   node tools/check-site.mjs https://neaten-website.vercel.app
//
// No dependencies; HTML is inspected with regular expressions, which is
// enough for this site's hand-written markup.

const BASE = (process.argv[2] || "http://localhost:3000").replace(/\/$/, "");
const SITE = "https://neaten-website.vercel.app";

const PRIVATE = [
    "/package.json", "/package-lock.json", "/vercel.json", "/.vercelignore", "/.gitignore", "/.env.example",
    "/.env", "/.env.local", "/WAITLIST.md", "/README.md", "/tools/build.mjs", "/tools/dev-server.mjs",
    "/tools/public-files.mjs", "/tools/check-site.mjs", "/data/service-areas.json", "/assistant/knowledge.md",
    "/assistant/README.md", "/supabase/README.md", "/supabase/migrations/20261204000000_rate_limits.sql",
    "/api/_lib/assistant.js", "/api/_lib/knowledge.js", "/api/_lib/http.js", "/api/assistant.js",
    "/images/logo/Glossy%20GLEAM%20TEAM%20Logo.png", "/dist/index.html", "/.git/config", "/node_modules/",
    "/archive/booking-enquiries/booking.php", "/homepage-2.html", "/css/style.css", "/js/plugins.js",
];

const problems = [];
const fail = (msg) => problems.push(msg);
const cache = new Map();

async function get(path) {
    if (!cache.has(path)) {
        cache.set(path, (async () => {
            const res = await fetch(BASE + path, { redirect: "follow" });
            const type = res.headers.get("content-type") || "";
            const body = /html|xml|css|javascript|text/.test(type) ? await res.text() : (await res.arrayBuffer(), "");
            // /index.html and / are the same page (its canonical URL is /).
            const url = new URL(res.url).pathname.replace(/(^|\/)index\.html$/, "$1");
            return { status: res.status, type, body, url, headers: res.headers };
        })());
    }
    return cache.get(path);
}

const attr = (tag, name) => (tag.match(new RegExp(`\\s${name}\\s*=\\s*("([^"]*)"|'([^']*)')`, "i")) || [])[2] ?? null;
const decode = (s) => s.replace(/&amp;/g, "&").replace(/&#39;|&rsquo;/g, "'").replace(/&quot;/g, '"');
const text = (html) => decode(html.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/gi, "").replace(/<[^>]+>/g, " ")).replace(/\s+/g, " ").trim();

function resolve(href, pagePath) {
    href = decode(href.trim());
    if (!href || /^(mailto:|tel:|javascript:|data:)/i.test(href)) return null;
    const url = new URL(href, BASE + pagePath);
    if (url.origin !== new URL(BASE).origin && url.origin !== SITE) return { external: url.href };
    return { path: url.pathname, hash: decodeURIComponent(url.hash.slice(1)) };
}

function a11y(page, html) {
    if (!/<html[^>]*\slang="en(-GB)?"/i.test(html)) fail(`${page}: <html> has no lang="en-GB"`);
    if (!/<title>[^<]{5,}<\/title>/i.test(html)) fail(`${page}: missing <title>`);
    const h1 = (html.match(/<h1[\s>]/gi) || []).length;
    if (h1 !== 1) fail(`${page}: ${h1} <h1> elements`);
    if (!/<meta name="viewport"[^>]*width=device-width/i.test(html)) fail(`${page}: missing responsive viewport meta`);
    for (const img of html.match(/<img\b[^>]*>/gi) || []) if (attr(img, "alt") === null) fail(`${page}: <img> without alt: ${img.slice(0, 80)}`);
    const ids = [...html.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1]);
    for (const id of new Set(ids.filter((id, i) => ids.indexOf(id) !== i))) fail(`${page}: duplicate id "${id}"`);
    const labelled = new Set([...html.matchAll(/<label[^>]*\sfor="([^"]+)"/gi)].map((m) => m[1]));
    for (const field of html.match(/<(input|select|textarea)\b[^>]*>/gi) || []) {
        const type = (attr(field, "type") || "").toLowerCase();
        if (["hidden", "submit", "button", "checkbox", "radio"].includes(type) && type !== "checkbox" && type !== "radio") continue;
        if (attr(field, "tabindex") === "-1" && /botcheck|honeypot/i.test(field)) continue;
        const id = attr(field, "id");
        if (!(id && labelled.has(id)) && !attr(field, "aria-label") && !attr(field, "aria-labelledby")) {
            // Fields wrapped in a <label> are fine too.
            const name = attr(field, "name");
            const wrapped = name && new RegExp(`<label[^>]*>(?:(?!</label>)[\\s\\S])*name="${name}"`, "i").test(html);
            if (!wrapped) fail(`${page}: form field without a label: ${field.slice(0, 80)}`);
        }
    }
    for (const m of html.matchAll(/<(a|button)\b([^>]*)>([\s\S]*?)<\/\1>/gi)) {
        const name = text(m[3]) || attr(m[0], "aria-label") || attr(m[0], "title") ||
            (m[3].match(/<img[^>]*alt="([^"]+)"/i) || [])[1];
        if (!name && !/aria-labelledby/i.test(m[2])) fail(`${page}: <${m[1]}> with no accessible name: ${m[0].slice(0, 90)}`);
    }
}

const pages = new Set(["/"]);
const sitemapRes = await get("/sitemap.xml");
const sitemap = [...sitemapRes.body.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => new URL(m[1]).pathname);
if (sitemapRes.status !== 200 || sitemap.length === 0) fail("sitemap.xml missing or empty");
sitemap.forEach((p) => pages.add(p));

const external = new Set();
const anchorsNeeded = [];
let assets = 0;
const queue = [...pages];
while (queue.length) {
    const page = queue.shift();
    const res = await get(page);
    if (res.status !== 200) { fail(`${page}: status ${res.status}`); continue; }
    if (!res.type.includes("html")) continue;
    const html = res.body;
    a11y(page, html);

    const canonical = (html.match(/<link rel="canonical" href="([^"]+)"/i) || [])[1];
    const noindex = /<meta name="robots" content="[^"]*noindex/i.test(html);
    if (!canonical) fail(`${page}: no canonical URL`);
    else if (canonical !== SITE + res.url) fail(`${page}: canonical ${canonical} does not match ${SITE + res.url}`);
    if (sitemap.includes(page) && noindex) fail(`${page}: in the sitemap but noindex`);
    if (!sitemap.includes(res.url) && !noindex && page !== "/" && !/privacy-policy|terms-and-conditions/.test(page)) {
        fail(`${page}: indexable but not in the sitemap`);
    }

    const refs = [...html.matchAll(/<(a|link|script|img|source|form)\b[^>]*>/gi)].flatMap((m) =>
        ["href", "src", "action"].map((a) => attr(m[0], a)).filter(Boolean)
            .concat((attr(m[0], "srcset") || "").split(",").map((s) => s.trim().split(/\s+/)[0]).filter(Boolean)));
    for (const ref of refs) {
        const r = resolve(ref, res.url);
        if (!r) continue;
        if (r.external) { external.add(r.external); continue; }
        if (r.hash) anchorsNeeded.push([page, r.path, r.hash]);
        const target = await get(r.path);
        assets++;
        if (target.status !== 200) fail(`${page}: broken link ${ref} -> ${target.status}`);
        else if (target.type.includes("html") && !pages.has(target.url)) { pages.add(target.url); queue.push(target.url); }
    }
    for (const m of html.matchAll(/url\((['"]?)([^'")]+)\1\)/g)) {
        const r = resolve(m[2], res.url);
        if (r?.path && (await get(r.path)).status !== 200) fail(`${page}: broken background image ${m[2]}`);
    }
}
for (const [page, path, hash] of anchorsNeeded) {
    const t = await get(path);
    if (t.type.includes("html") && !new RegExp(`\\sid="${hash.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}"`).test(t.body) &&
        !["waitlist-joined"].includes(hash)) fail(`${page}: link to missing anchor ${path}#${hash}`);
}
for (const css of [...cache.keys()].filter((k) => k.endsWith(".css"))) {
    const res = await get(css);
    for (const m of res.body.matchAll(/url\((['"]?)([^'")]+)\1\)/g)) {
        const r = resolve(m[2], css);
        if (r?.path && (await get(r.path)).status !== 200) fail(`${css}: broken url(${m[2]})`);
    }
}

for (const path of PRIVATE) {
    const res = await fetch(BASE + path, { redirect: "manual" });
    // 404 normally; Vercel answers 405 for /api/<function>.js and 403 for .php. Content or a redirect is a failure.
    if (res.status < 400) fail(`private path ${path} answered ${res.status} (expected 404)`);
}
const robots = await get("/robots.txt");
if (robots.status !== 200 || !robots.body.includes(`Sitemap: ${SITE}/sitemap.xml`)) fail("robots.txt missing or has no sitemap line");

console.log(`checked ${pages.size} pages, ${assets} internal links/assets, ${anchorsNeeded.length} anchors, ${PRIVATE.length} private paths`);
console.log(`external links (not fetched): ${[...external].map((u) => new URL(u).host).filter((h, i, a) => a.indexOf(h) === i).join(", ") || "none"}`);
if (problems.length) {
    console.log(`\n${problems.length} problem(s):\n- ` + problems.join("\n- "));
    process.exit(1);
}
console.log("Site OK");
