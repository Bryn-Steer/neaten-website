// POST /api/waitlist — Gleam Team waiting list.
// Validates a registration, stores it in Supabase, and only then reports
// success. JavaScript requests get JSON; a plain form post (no JavaScript) is
// redirected back to waiting-list.html with the result in the URL fragment.

import { clientIp, json, log, NO_STORE, originAllowed, readBody } from "./_lib/http.js";
import { check } from "./_lib/rate-limit.js";
import { rpc } from "./_lib/supabase.js";
import { joinArgs, LIMITS, validate } from "./_lib/waitlist.js";

function responder(request) {
    const wantsJson = request.headers.get("x-requested-with") === "XMLHttpRequest" ||
        (request.headers.get("accept") || "").includes("application/json");

    return (status, result, { errors, retryAfter } = {}) => {
        const extra = retryAfter ? { "Retry-After": String(retryAfter) } : {};
        if (!wantsJson) {
            const page = ["joined", "already", "invalid"].includes(result) ? result : "error";
            // Someone simply opening this URL is sent to the page, without an error.
            const fragment = status === 405 ? "" : `#waitlist-${page}`;
            return new Response(null, {
                status: 303,
                headers: { ...NO_STORE, ...extra, Location: `/waiting-list.html${fragment}` },
            });
        }
        return json(status, errors ? { status: result, errors } : { status: result }, extra);
    };
}

export async function GET(request) {
    return responder(request)(405, "error");
}

export async function POST(request) {
    const respond = responder(request);

    if (!originAllowed(request)) return respond(403, "rejected");

    const body = await readBody(request, LIMITS.maxBodyBytes);
    if (body === null) return respond(413, "rejected");

    let form;
    try {
        const type = request.headers.get("content-type") || "";
        if (!/^(multipart\/form-data|application\/x-www-form-urlencoded)/i.test(type)) {
            return respond(415, "rejected");
        }
        form = await new Response(body, { headers: { "Content-Type": type } }).formData();
    } catch {
        return respond(400, "rejected");
    }
    const get = (key) => {
        const value = form.get(key);
        return typeof value === "string" ? value.trim() : "";
    };

    // Spam traps: a hidden field people never fill, and a minimum time to
    // complete the form (measured by the page; absent when JavaScript is off).
    if (get("website") !== "") return respond(400, "rejected");
    const elapsed = get("elapsed");
    if (/^\d{1,12}$/.test(elapsed) && Number(elapsed) < LIMITS.minFillMs) return respond(400, "rejected");

    try {
        const wait = await check("waitlist", clientIp(request), LIMITS.visitor, LIMITS.daily);
        if (wait > 0) return respond(429, "rate_limited", { retryAfter: wait });

        const { clean, errors } = validate(get);
        if (Object.keys(errors).length) return respond(422, "invalid", { errors });

        const result = await rpc("waitlist_join", joinArgs(clean));
        if (result !== "joined" && result !== "already") {
            throw new Error(`Unexpected result from waitlist_join: ${String(result).slice(0, 40)}`);
        }
        return respond(200, result);
    } catch (error) {
        log("waitlist", "registration could not be stored", error);
        return respond(503, "error");
    }
}
