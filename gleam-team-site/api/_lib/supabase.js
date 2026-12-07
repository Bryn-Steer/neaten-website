// Calls the Gleam Team Supabase project's database functions over its REST
// API (PostgREST RPC), with the server-only secret key. No SDK needed.
//
//   SUPABASE_URL         https://<project-ref>.supabase.co
//   SUPABASE_SECRET_KEY  sb_secret_... (or the legacy service_role key in
//                        SUPABASE_SERVICE_ROLE_KEY)

import { env } from "./http.js";

export class StorageError extends Error {
    constructor(message) {
        super(message);
        this.name = "StorageError";
    }
}

export function supabaseConfigured() {
    return Boolean(env("SUPABASE_URL") && (env("SUPABASE_SECRET_KEY") || env("SUPABASE_SERVICE_ROLE_KEY")));
}

export async function rpc(fn, args, { timeoutMs = 8000 } = {}) {
    const base = env("SUPABASE_URL").replace(/\/+$/, "");
    const key = env("SUPABASE_SECRET_KEY") || env("SUPABASE_SERVICE_ROLE_KEY");
    if (!base || !key) {
        throw new StorageError("SUPABASE_URL and SUPABASE_SECRET_KEY are not configured");
    }
    if (!/^https:\/\/[a-z0-9-]+\.supabase\.co$/i.test(base) && !/^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/.test(base)) {
        throw new StorageError("SUPABASE_URL is not a Supabase project URL");
    }

    const headers = { apikey: key, "Content-Type": "application/json", Accept: "application/json" };
    // Legacy service_role keys are JWTs and must also be sent as a bearer token.
    if (key.startsWith("eyJ")) headers.Authorization = `Bearer ${key}`;

    let response;
    try {
        response = await fetch(`${base}/rest/v1/rpc/${fn}`, {
            method: "POST",
            headers,
            body: JSON.stringify(args),
            signal: AbortSignal.timeout(timeoutMs),
        });
    } catch (error) {
        throw new StorageError(`Could not reach Supabase (${fn}): ${error.name}`);
    }

    const text = await response.text();
    if (!response.ok) {
        // Log PostgREST's error code (e.g. PGRST202, P0001) only, never the body.
        let code = "?";
        try { code = String(JSON.parse(text).code ?? "?").replace(/[^A-Z0-9]/gi, "").slice(0, 12) || "?"; } catch { /* unreadable */ }
        throw new StorageError(`Supabase ${fn} failed (status ${response.status}, code ${code})`);
    }
    try {
        return JSON.parse(text);
    } catch {
        throw new StorageError(`Supabase ${fn} returned an unreadable response`);
    }
}
