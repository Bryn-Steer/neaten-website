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

/** Visitor limits, then the site-wide daily cap. Returns seconds to wait (0 = allowed). */
export async function check(scope, ip, visitorLimits, dailyLimit) {
    let wait = await hit(`${scope}:visitor:${ip}`, visitorLimits);
    if (wait === 0 && dailyLimit > 0) {
        wait = await hit(`${scope}:site`, [[dailyLimit, 86400]]);
    }
    return wait;
}
