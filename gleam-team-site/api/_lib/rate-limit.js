// Sliding-window rate limits, stored in Supabase as salted hashes and
// timestamps only (see supabase/migrations). Each hit is checked per visitor
// first, then against a site-wide daily cap.

import { hashKey } from "./http.js";
import { rpc } from "./supabase.js";

/**
 * @param {string} key e.g. "waitlist:visitor:<ip>"
 * @param {Array<[number, number]>} windows [limit, seconds] pairs
 * @returns {Promise<number>} 0 when allowed, otherwise seconds to wait
 */
export async function hit(key, windows) {
    const wait = await rpc("rate_limit_hit", { p_key_hash: hashKey(key), p_windows: windows });
    return Number.isInteger(wait) ? wait : 0;
}

/**
 * Visitor limits, then the site-wide daily cap.
 * Returns { wait, siteWide }: wait is seconds to wait (0 = allowed); siteWide
 * is true when the site-wide cap, not the visitor's own limit, was reached.
 */
export async function check(scope, ip, visitorLimits, dailyLimit) {
    const wait = await hit(`${scope}:visitor:${ip}`, visitorLimits);
    if (wait > 0) return { wait, siteWide: false };
    const siteWait = dailyLimit > 0 ? await hit(`${scope}:site`, [[dailyLimit, 86400]]) : 0;
    return { wait: siteWait, siteWide: siteWait > 0 };
}
