// Waiting list rules: what the server accepts and the consent record stored
// with every registration.

// Keep in step with the service lists in waiting-list.html and
// js/neaten-waitlist.js (tools/check-waitlist.mjs verifies this), and with
// the check constraint in supabase/migrations.
export const SERVICES = [
    "Regular Domestic Cleaning",
    "Deep Cleaning",
    "Move-In & Move-Out Cleaning",
    "Office Cleaning",
    "Communal Area Cleaning",
    "Scheduled Commercial Cleaning",
    "Airbnb & Short-Term Rental Cleaning",
    "Not sure yet",
];

// Consent wording, stored with every registration as the record of what the
// visitor agreed to. If you change the wording on the site, change it here
// and bump the version.
export const CONSENT = {
    version: "2026-12-04",
    waitlist: "Joined the Gleam Team waiting list to be emailed about our launch and when bookings open.",
    marketing: "I’d also like to receive occasional news and offers from Gleam Team by email. I can unsubscribe at any time.",
};

export const LIMITS = {
    visitor: [[5, 600], [20, 86400]],
    daily: 1000,
    minFillMs: 2500,
    maxBodyBytes: 8000,
};

const NAME = /^[\p{L}\p{M}][\p{L}\p{M}' .\-’]{0,49}$/u;
const FULL_POSTCODE = /^([A-Z]{1,2}[0-9][A-Z0-9]?)([0-9][A-Z]{2})$/;
const OUTWARD_CODE = /^[A-Z]{1,2}[0-9][A-Z0-9]?$/;
const EMAIL_LOCAL = /^[a-z0-9!#$%&'*+/=?^_`{|}~-]+(?:\.[a-z0-9!#$%&'*+/=?^_`{|}~-]+)*$/;
const EMAIL_LABEL = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/;
const SOURCE = /^\/[A-Za-z0-9/._-]{0,160}$/;

function validEmail(email) {
    if (email.length > 254) return false;
    const at = email.lastIndexOf("@");
    if (at < 1) return false;
    const local = email.slice(0, at);
    const labels = email.slice(at + 1).split(".");
    return local.length <= 64 &&
        EMAIL_LOCAL.test(local) &&
        labels.length >= 2 &&
        labels.every((label) => EMAIL_LABEL.test(label)) &&
        /^[a-z]{2,63}$|^xn--[a-z0-9-]+$/.test(labels[labels.length - 1]);
}

/**
 * @param {(key: string) => string} get returns the trimmed field value, or ""
 * @returns {{ clean: object, errors: Record<string,string> }}
 */
export function validate(get) {
    const errors = {};

    const firstName = get("first_name").replace(/\s+/gu, " ");
    if (firstName === "") {
        errors.first_name = "Please enter your first name.";
    } else if (!NAME.test(firstName)) {
        errors.first_name = "Please enter your first name using letters only.";
    }

    const email = get("email").toLowerCase();
    if (email === "") {
        errors.email = "Please enter your email address.";
    } else if (!validEmail(email)) {
        errors.email = "Please enter a valid email address, e.g. name@example.com.";
    }

    let postcode = get("postcode").replace(/\s+/g, "").toUpperCase();
    let district = "";
    const full = FULL_POSTCODE.exec(postcode);
    if (postcode === "") {
        errors.postcode = "Please enter your postcode.";
    } else if (full) {
        district = full[1];
        postcode = `${full[1]} ${full[2]}`;
    } else if (OUTWARD_CODE.test(postcode)) {
        district = postcode;
    } else {
        errors.postcode = "Please enter a UK postcode, e.g. M20 2AB, or the first part, e.g. M20.";
    }

    const service = get("service");
    if (service === "") {
        errors.service = "Please choose a service.";
    } else if (!SERVICES.includes(service)) {
        errors.service = "Please choose a service from the list.";
    }

    const marketing = ["yes", "on", "1"].includes(get("marketing"));
    const source = SOURCE.test(get("source")) ? get("source") : "";

    return {
        clean: { firstName, email, postcode, district, service, marketing, source },
        errors,
    };
}

/** Arguments for the waitlist_join database function. */
export function joinArgs(clean) {
    return {
        p_first_name: clean.firstName,
        p_email: clean.email,
        p_postcode: clean.postcode,
        p_postcode_district: clean.district,
        p_service: clean.service,
        p_waitlist_consent_text: CONSENT.waitlist,
        p_marketing_consent: clean.marketing,
        p_marketing_consent_text: clean.marketing ? CONSENT.marketing : null,
        p_consent_version: CONSENT.version,
        p_source_page: clean.source || null,
    };
}
