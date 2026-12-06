#!/usr/bin/env node
// Local preview that behaves like the Vercel deployment, for testing:
//   - serves static files, minus anything matched by .vercelignore
//   - runs api/<name>.js functions (Web Request -> Response handlers)
//   - applies vercel.json redirects and headers
//
//   node tools/dev-server.mjs            (http://localhost:3000)
//   PORT=4000 node tools/dev-server.mjs
//
// Environment variables are read from the shell (or from .env.local if it
// exists, which git ignores). Not used in production.

import { createServer } from "node:http";
import { existsSync, readFileSync, statSync } from "node:fs";
import { extname, join, normalize, resolve, dirname } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const PORT = Number(process.env.PORT || 3000);
const config = JSON.parse(readFileSync(join(ROOT, "vercel.json"), "utf8"));

if (existsSync(join(ROOT, ".env.local"))) {
    for (const line of readFileSync(join(ROOT, ".env.local"), "utf8").split("\n")) {
        const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/);
        if (m && process.env[m[1]] === undefined) process.env[m[1]] = m[2].replace(/^(["'])(.*)\1$/, "$2");
    }
}

const TYPES = {
    ".html": "text/html; charset=utf-8", ".css": "text/css; charset=utf-8", ".js": "text/javascript; charset=utf-8",
    ".json": "application/json", ".xml": "application/xml", ".txt": "text/plain; charset=utf-8",
    ".svg": "image/svg+xml", ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".webp": "image/webp",
    ".avif": "image/avif", ".gif": "image/gif", ".ico": "image/x-icon", ".woff": "font/woff", ".woff2": "font/woff2",
    ".ttf": "font/ttf", ".mp4": "video/mp4", ".webm": "video/webm",
};

// .vercelignore patterns -> regular expressions (enough for the patterns used here).
const ignored = readFileSync(join(ROOT, ".vercelignore"), "utf8")
    .split("\n").map((l) => l.trim()).filter((l) => l && !l.startsWith("#"))
    .map((p) => {
        const anchored = p.startsWith("/");
        const body = p.replace(/^\//, "").split("**/").map((part) =>
            part.replace(/[.+^${}()|[\]\\]/g, "\\$&").replace(/\*/g, "[^/]*").replace(/\?/g, "[^/]")).join("(?:.*/)?");
        return new RegExp((anchored ? "^" : "(?:^|/)") + body + "(?:/|$)");
    });
const isIgnored = (rel) => ignored.some((re) => re.test(rel));

// vercel.json "source" patterns: /path, /(group)/(.*), :param
const toRegex = (source) => new RegExp("^" + source.replace(/:(\w+)\*?/g, "([^/]+)") + "$");

function headersFor(pathname) {
    const out = {};
    for (const rule of config.headers || []) {
        if (toRegex(rule.source).test(pathname)) for (const h of rule.headers) out[h.key] = h.value;
    }
    return out;
}

async function handleApi(req, res, pathname, body) {
    const name = pathname.slice("/api/".length).replace(/\/$/, "");
    const file = join(ROOT, "api", name + ".js");
    if (!/^[a-z0-9-]+$/.test(name) || !existsSync(file)) return false;

    const mod = await import(pathToFileURL(file).href);
    const handler = mod[req.method];
    const headers = new Headers();
    for (const [k, v] of Object.entries(req.headers)) if (typeof v === "string") headers.set(k, v);
    headers.set("x-forwarded-for", req.socket.remoteAddress || "127.0.0.1");
    const request = new Request(`http://${req.headers.host}${req.url}`, {
        method: req.method,
        headers,
        body: ["GET", "HEAD"].includes(req.method) ? undefined : body,
    });
    const response = handler ? await handler(request) : new Response("Method Not Allowed", { status: 405 });
    const out = { ...headersFor(pathname) };
    response.headers.forEach((v, k) => { out[k] = v; });
    res.writeHead(response.status, out);
    res.end(Buffer.from(await response.arrayBuffer()));
    return true;
}

function serveStatic(req, res, pathname) {
    let rel = normalize(decodeURIComponent(pathname)).replace(/^\/+/, "");
    if (rel.startsWith("..") || isIgnored(rel) || rel.startsWith("api/")) return false;
    let file = join(ROOT, rel);
    if (existsSync(file) && statSync(file).isDirectory()) {
        if (!pathname.endsWith("/")) {
            res.writeHead(308, { Location: pathname + "/" });
            res.end();
            return true;
        }
        file = join(file, "index.html");
        rel = join(rel, "index.html");
    }
    if (!existsSync(file) || !statSync(file).isFile() || isIgnored(rel)) return false;
    res.writeHead(200, { "Content-Type": TYPES[extname(file).toLowerCase()] || "application/octet-stream", ...headersFor(pathname) });
    res.end(req.method === "HEAD" ? undefined : readFileSync(file));
    return true;
}

createServer((req, res) => {
    const chunks = [];
    req.on("data", (c) => chunks.push(c));
    req.on("end", async () => {
        try {
            const url = new URL(req.url, `http://${req.headers.host}`);
            const pathname = url.pathname;

            for (const r of config.redirects || []) {
                if (toRegex(r.source).test(pathname)) {
                    res.writeHead(r.permanent ? 308 : 307, { Location: r.destination + url.search, ...headersFor(pathname) });
                    return res.end();
                }
            }
            if (pathname.startsWith("/api/") && await handleApi(req, res, pathname, Buffer.concat(chunks))) return;
            if (serveStatic(req, res, pathname)) return;

            res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8", ...headersFor(pathname) });
            res.end("404: Not found");
        } catch (error) {
            console.error(error);
            res.writeHead(500);
            res.end("500");
        }
    });
}).listen(PORT, () => console.log(`Gleam Team preview on http://localhost:${PORT}`));
