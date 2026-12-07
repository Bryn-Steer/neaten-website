// Small helpers shared by the /api functions. Files in api/_lib are not
// deployed as endpoints (Vercel skips paths that start with an underscore).

import { createHash, createHmac } from "node:crypto";

export const NO_STORE = {
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff",
    "Referrer-Policy": "same-origin",
};

export function json(status, body, headers = {}) {
    return new Response(JSON.stringify(body), {
        status,
        headers: { ...NO_STORE, "Content-Type": "application/json; charset=utf-8", ...headers },
    });
}

export function env(name, fallback = "") {
    const value = process.env[name];
    return value === undefined || value === "" ? fallback : value;
}

/**
 * Requests are accepted only from the site's own pages: the Origin header
 * (or, failing that, the Referer) must match this deployment's host, or one
 * of the extra origins in GLEAM_ALLOWED_ORIGINS (comma-separated, e.g. https://www.example.co.uk).
 */
export function originAllowed(request) {
    const host = (request.headers.get("x-forwarded-host") || request.headers.get("host") || "").toLowerCase();
    const configured = env("GLEAM_ALLOWED_ORIGINS")
        .split(",")
        .map((o) => o.trim().toLowerCase().replace(/\/$/, ""))
        .filter(Boolean);
    const allowed = [`https://${host}`, `http://${host}`, ...configured];

    let origin = request.headers.get("origin") || "";
    if (!origin || origin === "null") {
        const referer = request.headers.get("referer");
        if (!referer) return false;
        try {
            origin = new URL(referer).origin;
        } catch {
            return false;
        }
    }
    return host !== "" && allowed.includes(origin.toLowerCase());
}

/** The visitor's IP as Vercel reports it. Used only, hashed, for rate limiting. */
export function clientIp(request) {
    const real = request.headers.get("x-real-ip");
    if (real) return real.trim();
    const forwarded = request.headers.get("x-forwarded-for");
    return forwarded ? forwarded.split(",")[0].trim() : "unknown";
}

/** Keyed hash, so stored rate-limit keys can't be reversed into IP addresses. */
export function hashKey(key) {
    const salt = env("GLEAM_HASH_SALT") ||
        createHash("sha256").update("gleam-team:" + env("SUPABASE_SECRET_KEY", env("SUPABASE_SERVICE_ROLE_KEY"))).digest("hex");
    return createHmac("sha256", salt).update(key).digest("hex");
}

/** Reads the body, refusing anything larger than maxBytes. Returns null if too large. */
export async function readBody(request, maxBytes) {
    const declared = Number(request.headers.get("content-length") || 0);
    if (declared > maxBytes) return null;
    const buffer = await request.arrayBuffer();
    return buffer.byteLength > maxBytes ? null : buffer;
}

// Errors whose messages this code writes itself (statuses and codes only).
const OWN_ERRORS = new Set(["StorageError", "AssistantError"]);

export function log(scope, message, error) {
    // Never log request bodies or third-party error text: they may contain
    // personal data. Other errors are logged by type only.
    const detail = !error ? "" : OWN_ERRORS.has(error.name) ? `: ${error.name}: ${error.message}` : `: ${error.name || "Error"}`;
    console.error(`[${scope}] ${message}${detail}`);
}
