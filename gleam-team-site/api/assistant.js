// POST /api/assistant — Gleam Team Assistant.
// Receives a short conversation from the on-site assistant and returns a
// reply. The Anthropic API key stays on the server (Vercel environment).

import { AssistantError, LIMITS, parseRequest, reply } from "./_lib/assistant.js";
import { clientIp, json, log, originAllowed, readBody } from "./_lib/http.js";
import { check } from "./_lib/rate-limit.js";

export const maxDuration = 60;

export async function GET() {
    return json(405, { error: "method_not_allowed" }, { Allow: "POST" });
}

export async function POST(request) {
    // Only requests from this website's own pages, made by the assistant script.
    if (!originAllowed(request) || request.headers.get("x-gleam-assistant") !== "1") {
        return json(403, { error: "forbidden" });
    }
    if (!/^application\/json/i.test(request.headers.get("content-type") || "")) {
        return json(415, { error: "invalid_request" });
    }

    const body = await readBody(request, LIMITS.maxBodyBytes);
    if (body === null) return json(413, { error: "too_long" });

    let payload = null;
    try {
        payload = JSON.parse(new TextDecoder().decode(body));
    } catch {
        // parseRequest() rejects a missing payload as invalid_request.
    }

    try {
        // Validate before counting, so malformed requests never use up the limits.
        const conversation = parseRequest(payload);

        // Per-visitor limits first, then a site-wide daily cap to bound cost.
        const { wait, siteWide } = await check("assistant", clientIp(request), LIMITS.visitor, LIMITS.daily);
        if (siteWide) {
            log("assistant", "site-wide daily limit reached");
            return json(503, { error: "busy", retryAfter: wait }, { "Retry-After": String(wait) });
        }
        if (wait > 0) return json(429, { error: "rate_limited", retryAfter: wait }, { "Retry-After": String(wait) });

        return json(200, { reply: await reply(conversation) });
    } catch (error) {
        if (error instanceof AssistantError) {
            if (error.status >= 500) log("assistant", error.message);
            return json(error.status, { error: error.publicCode },
                error.retryAfter ? { "Retry-After": String(error.retryAfter) } : {});
        }
        log("assistant", "unexpected failure", error);
        return json(503, { error: "unavailable" });
    }
}
