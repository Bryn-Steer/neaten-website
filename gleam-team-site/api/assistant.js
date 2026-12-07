// POST /api/assistant — Gleam Team Assistant.
// Receives a short conversation from the on-site assistant and returns a
// reply. The Cloudflare credentials stay on the server (Vercel environment).

import { AssistantError, LIMITS, parseRequest, reply } from "./_lib/assistant.js";
import { clientIp, json, log, originAllowed, readBody } from "./_lib/http.js";
import { check } from "./_lib/rate-limit.js";

export const maxDuration = 30;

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

        // Per-visitor limits first, then the site-wide daily cap on AI replies.
        // If the limits can't be checked, answer without the AI (fail closed on cost).
        let useAI = true;
        try {
            const { wait, siteWide } = await check("assistant", clientIp(request), LIMITS.visitor, LIMITS.daily);
            if (wait > 0 && !siteWide) {
                return json(429, { error: "rate_limited", retryAfter: wait }, { "Retry-After": String(wait) });
            }
            if (siteWide) {
                log("assistant", "site-wide daily limit reached; answering from verified replies");
                useAI = false;
            }
        } catch (error) {
            log("assistant", "rate limits unavailable; answering from verified replies", error);
            useAI = false;
        }

        const result = await reply(conversation, { useAI, log: (message) => log("assistant", message) });
        return json(200, { reply: result.reply });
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
