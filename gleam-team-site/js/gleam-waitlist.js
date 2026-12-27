/* =========================================================
   GLEAM TEAM — WAITING LIST
   Every "Join the waiting list" link points to waiting-list.html.
   With JavaScript, those links open the same form in a modal so
   visitors can join without leaving the page. Registrations are
   sent to Web3Forms (https://web3forms.com), which emails them to
   the Gleam Team inbox; success is shown only once Web3Forms
   confirms it has accepted the registration. Any other answer
   shows a specific message and keeps what the visitor typed.
   No dependencies.
   ========================================================= */

(function () {
    "use strict";

    // Resolve paths from this script's own URL so nested pages
    // (e.g. /locations/manchester/) post to the right place.
    var script = document.currentScript;
    var SITE_ROOT = script && script.src ? script.src.replace(/js\/gleam-waitlist\.js(?:\?.*)?$/, "") : "";
    var PAGE = /\/waiting-list\.html$/;

    // Web3Forms "Gleam Team Waiting List" form. The access key is public by
    // design (it only allows sending to the inbox set in Web3Forms), and the
    // form only accepts submissions from the Gleam Team domain.
    var ENDPOINT = "https://api.web3forms.com/submit";
    var ACCESS_KEY = "c1d5b2a0-3ad4-483c-bf08-0e789a14273f";
    var SUBJECT = "Gleam Team — New Waiting List Registration";
    var MIN_FILL_MS = 2500;

    // The consent record included with every registration. If the wording
    // on the site changes, change it here and bump the version.
    var CONSENT = {
        version: "2026-12-04",
        waitlist: "Joined the Gleam Team waiting list to be emailed about our launch and when bookings open.",
        marketing: "I’d also like to receive occasional news and offers from Gleam Team by email. I can unsubscribe at any time."
    };

    // Keep in step with waiting-list.html (tools/check-waitlist.mjs checks this).
    var SERVICES = [
        "Regular Domestic Cleaning",
        "Deep Cleaning",
        "Move-In & Move-Out Cleaning",
        "Office Cleaning",
        "Communal Area Cleaning",
        "Scheduled Commercial Cleaning",
        "Airbnb & Short-Term Rental Cleaning",
        "Not sure yet"
    ];

    var COPY = {
        joined: {
            title: "You’re on the list!",
            text: "We’ll be in touch when Gleam Team is ready to welcome you."
        },
        already: {
            title: "You’re already on the list!",
            text: "This email address is already on our waiting list, so there’s no need to join again. We’ll be in touch when bookings open."
        },
        // Every failure message says the details are kept, because they are:
        // the form is never cleared after a failed attempt.
        connection: "We couldn’t reach our sign-up service. Please check your internet connection and try again. Your details are still filled in.",
        unavailable: "Our waiting list sign-up is temporarily unavailable. Your details are still filled in, so please try again in a few minutes.",
        configuration: "Sorry, our waiting list isn’t accepting sign-ups right now because of a problem on our side. We’ve kept your details here, so please try again a little later.",
        rateLimited: "You’ve tried a few times in a short while. Please wait a few minutes, then try again. Your details are still filled in.",
        rejected: "Sorry, we couldn’t accept that submission. Please refresh the page and try again."
    };
    var TIMEOUT_MS = 20000;
    var JOINED_KEY = "gleam-waitlist-joined";

    // Postcode areas that fall (at least partly) within Greater Manchester.
    // A valid postcode outside these is outside the area we're launching in.
    var GM_AREAS = /^(M|BL|OL|SK|WN|WA)$/;

    var FULL = /^([A-Z]{1,2}[0-9][A-Z0-9]?)([0-9][A-Z]{2})$/;
    var OUTWARD = /^[A-Z]{1,2}[0-9][A-Z0-9]?$/;
    var NAME = /^[\p{L}\p{M}][\p{L}\p{M}' .\-’]{0,49}$/u;
    var EMAIL = /^[^\s@"<>(),;:]+@[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)*\.[a-z]{2,63}$/i;

    var reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)");

    function esc(s) {
        return String(s).replace(/[&<>"]/g, function (c) {
            return { "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;" }[c];
        });
    }

    /* Validation ------------------------------------------ */
    function compactPostcode(value) {
        return String(value || "").toUpperCase().replace(/\s+/g, "");
    }

    // "sy162ds" -> "SY16 2DS"; a district on its own ("m20") -> "M20".
    function normalisePostcode(value) {
        var v = compactPostcode(value);
        var full = FULL.exec(v);
        return full ? full[1] + " " + full[2] : v;
    }

    /* Service area ---------------------------------------- */
    // Coverage comes from js/gleam-areas-data.js (generated from
    // data/service-areas.json). Pages that don't include it load it on demand.
    var districts = null;
    var areasRequested = false;

    function indexAreas() {
        var areas = window.GLEAM_AREAS;
        if (districts || !areas || !areas.boroughs) return;
        districts = {};
        areas.boroughs.forEach(function (borough) {
            borough.postcodes.forEach(function (code) {
                districts[code] = { where: borough.name, status: borough.status };
            });
            borough.places.forEach(function (place) {
                place.postcodes.forEach(function (code) {
                    districts[code] = {
                        where: place.name !== borough.name ? place.name + ", " + borough.name : borough.name,
                        status: place.status || borough.status
                    };
                });
            });
        });
    }

    function loadAreas() {
        indexAreas();
        if (districts || areasRequested || !SITE_ROOT) return;
        areasRequested = true;
        var s = document.createElement("script");
        s.src = SITE_ROOT + "js/gleam-areas-data.js";
        s.async = true;
        s.onload = function () {
            indexAreas();
            document.querySelectorAll("form[data-waitlist-form] input[name=postcode]").forEach(updateHint);
        };
        document.head.appendChild(s);
    }

    // { valid, code, kind: covered | pending | gm-unlisted | outside | unknown, where }
    function coverage(value) {
        var v = compactPostcode(value);
        var full = FULL.exec(v);
        var code = full ? full[1] : (OUTWARD.test(v) ? v : null);
        if (!code) return { valid: false };
        indexAreas();
        var area = code.replace(/[0-9].*$/, "");
        var match = districts && districts[code];
        if (match) return { valid: true, code: code, where: match.where, kind: match.status === "confirmed" ? "covered" : "pending" };
        if (!GM_AREAS.test(area)) return { valid: true, code: code, kind: "outside" };
        return { valid: true, code: code, kind: districts ? "gm-unlisted" : "unknown" };
    }

    function hintText(r) {
        if (!r.valid) return "";
        switch (r.kind) {
            case "covered": return r.where + ": part of our service area. We’ll confirm your exact address when bookings open.";
            case "pending": return r.where + ": we’ll let you know whether we can cover this area when bookings open.";
            case "outside": return r.code + " is outside Greater Manchester, where we’re launching. You’re welcome to join, and we’ll let you know if we start covering your area.";
            case "gm-unlisted": return "We’ll let you know whether we can cover " + r.code + " when bookings open.";
            default: return "";
        }
    }

    // The value recorded with the registration, so the team can sort sign-ups.
    function coverageRecord(r) {
        switch (r.kind) {
            case "covered": return "In service area (" + r.where + ")";
            case "pending": return "Area to be confirmed (" + r.where + ")";
            case "outside": return "Outside Greater Manchester (" + r.code + ")";
            case "gm-unlisted": return "Greater Manchester postcode area, district not listed (" + r.code + ")";
            default: return "Not checked (" + r.code + ")";
        }
    }

    function updateHint(input) {
        var form = input.form;
        var hint = form && form.querySelector("[data-coverage-hint]");
        if (!hint) return;
        hint.textContent = errorFor(input) ? "" : hintText(coverage(input.value));
    }

    /* Duplicate registrations ----------------------------- */
    // Web3Forms keeps no list we can check against, so this device remembers
    // (as a SHA-256 hash, not the address itself) which emails have joined,
    // and a repeat sign-up from it is answered without sending a duplicate.
    function emailHash(email) {
        if (!window.crypto || !crypto.subtle || !window.TextEncoder) return Promise.resolve(null);
        return crypto.subtle.digest("SHA-256", new TextEncoder().encode("gleam-waitlist:" + email)).then(function (buf) {
            return Array.prototype.map.call(new Uint8Array(buf), function (b) { return ("0" + b.toString(16)).slice(-2); }).join("");
        }).catch(function () { return null; });
    }

    function joinedHashes() {
        try {
            var list = JSON.parse(localStorage.getItem(JOINED_KEY) || "[]");
            return Array.isArray(list) ? list : [];
        } catch (e) {
            return [];
        }
    }

    function rememberJoined(hash) {
        if (!hash) return;
        try {
            var list = joinedHashes();
            if (list.indexOf(hash) === -1) list.push(hash);
            localStorage.setItem(JOINED_KEY, JSON.stringify(list.slice(-20)));
        } catch (e) { /* private browsing or storage disabled: nothing to remember */ }
    }

    // Maps a Web3Forms reply (or a network failure) to the message to show.
    function failureMessage(result) {
        if (!result) return COPY.connection;
        var message = String((result.body && result.body.message) || "").toLowerCase();
        if (result.http === 429) return COPY.rateLimited;
        if (result.http >= 500 || result.http === 0) return COPY.unavailable;
        if (/spam|bot/.test(message)) return COPY.rejected;
        // 400/401/403 etc.: domain restriction, access key or form settings.
        return COPY.configuration;
    }

    function errorFor(field) {
        var value = field.type === "checkbox" ? "" : field.value.trim();
        switch (field.name) {
            case "first_name":
                if (!value) return "Please enter your first name.";
                return NAME.test(value) ? "" : "Please enter your first name using letters only.";
            case "email":
                if (!value) return "Please enter your email address.";
                return EMAIL.test(value) && value.length <= 254 ? "" : "Please enter a valid email address, e.g. name@example.com.";
            case "postcode":
                var v = compactPostcode(value);
                if (!v) return "Please enter your postcode.";
                return FULL.test(v) || OUTWARD.test(v) ? "" : "Please enter a UK postcode, e.g. M20 2AB, or the first part, e.g. M20.";
            case "service":
                return value ? "" : "Please choose a service.";
            default:
                return "";
        }
    }

    function showError(form, field, text) {
        var error = form.querySelector("#" + field.id + "-error");
        field.setAttribute("aria-invalid", text ? "true" : "false");
        if (!error) return;
        error.textContent = text;
        error.classList.toggle("is-visible", Boolean(text));
    }

    /* Prefill --------------------------------------------- */
    function prefill(form, values) {
        if (!values) return;
        var service = values.service === "General Enquiry" ? "Not sure yet" : values.service;
        if (service && SERVICES.indexOf(service) !== -1) form.elements.service.value = service;
        var postcode = values.postcode && compactPostcode(values.postcode).slice(0, 8);
        if (postcode && !form.elements.postcode.value) {
            var full = FULL.exec(postcode);
            form.elements.postcode.value = full ? full[1] + " " + full[2] : postcode;
            form.elements.postcode.dispatchEvent(new Event("change"));
        }
    }

    function valuesFromUrl(url) {
        return {
            service: url.searchParams.get("service"),
            postcode: url.searchParams.get("postcode")
        };
    }

    /* Form behaviour (page form and modal form) ------------ */
    function enhance(form) {
        if (form.dataset.waitlistReady) return;
        form.dataset.waitlistReady = "true";

        var fields = form.querySelectorAll("input[name=first_name], input[name=email], input[name=postcode], select[name=service]");
        var submit = form.querySelector("[type=submit]");
        var label = submit.querySelector("span");
        var labelText = label.textContent;
        var alertBox = form.querySelector(".form-alert");
        var container = form.closest("[data-waitlist]");
        var success = container.querySelector("[data-waitlist-success]");

        form.noValidate = true;
        form.waitlistStarted = Date.now();

        var postcodeField = form.elements.postcode;
        loadAreas();
        postcodeField.addEventListener("blur", function () {
            // Tidy a valid postcode into the standard format: SY162DS -> SY16 2DS.
            if (!errorFor(postcodeField)) postcodeField.value = normalisePostcode(postcodeField.value);
            updateHint(postcodeField);
        });
        postcodeField.addEventListener("change", function () { updateHint(postcodeField); });

        fields.forEach(function (field) {
            field.addEventListener("blur", function () {
                if (field.value !== "" || field.getAttribute("aria-invalid") === "true") showError(form, field, errorFor(field));
            });
            field.addEventListener("input", function () {
                if (field.getAttribute("aria-invalid") === "true") showError(form, field, errorFor(field));
            });
        });

        function fail(message) {
            alertBox.textContent = message;
            alertBox.hidden = false;
            alertBox.focus();
        }

        form.addEventListener("submit", function (event) {
            event.preventDefault();
            if (form.getAttribute("aria-busy") === "true") return;
            alertBox.hidden = true;

            var firstInvalid = null;
            fields.forEach(function (field) {
                var text = errorFor(field);
                showError(form, field, text);
                if (text && !firstInvalid) firstInvalid = field;
            });
            if (firstInvalid) {
                firstInvalid.focus();
                return;
            }

            // Spam traps: the hidden box people never tick, and forms completed
            // faster than a person could (Web3Forms also filters spam).
            if (form.elements.botcheck.checked || Date.now() - form.waitlistStarted < MIN_FILL_MS) {
                fail(COPY.rejected);
                return;
            }

            var postcode = normalisePostcode(form.elements.postcode.value);
            form.elements.postcode.value = postcode;
            var marketing = form.elements.marketing.checked;
            var email = form.elements.email.value.trim().toLowerCase();
            var now = new Date();
            var payload = {
                access_key: ACCESS_KEY,
                subject: SUBJECT,
                from_name: "Gleam Team Website",
                botcheck: false,
                name: form.elements.first_name.value.trim().replace(/\s+/g, " "),
                email: email,
                "Postcode": postcode,
                "Service area": coverageRecord(coverage(postcode)),
                "Cleaning service": form.elements.service.value,
                "Marketing consent": marketing ? "Yes — " + CONSENT.marketing : "No",
                "Registration timestamp": now.toISOString() + " (" + now.toLocaleString("en-GB", { timeZone: "Europe/London", dateStyle: "long", timeStyle: "short" }) + " UK time)",
                "Waiting list consent": CONSENT.waitlist,
                "Consent version": CONSENT.version,
                "Joined from": window.location.pathname.slice(0, 160)
            };

            function showDone(copy, status) {
                success.querySelector("[data-waitlist-title]").textContent = copy.title;
                success.querySelector("[data-waitlist-text]").textContent = copy.text;
                form.hidden = true;
                success.hidden = false;
                success.focus();
                form.dispatchEvent(new CustomEvent("waitlist:done", { bubbles: true, detail: { status: status } }));
            }

            form.setAttribute("aria-busy", "true");
            submit.disabled = true;
            label.textContent = "Joining…";

            var hash = null;
            emailHash(email)
                .then(function (h) {
                    hash = h;
                    if (hash && joinedHashes().indexOf(hash) !== -1) return { duplicate: true };

                    var controller = typeof AbortController === "function" ? new AbortController() : null;
                    var timer = controller && setTimeout(function () { controller.abort(); }, TIMEOUT_MS);
                    return fetch(ENDPOINT, {
                        method: "POST",
                        headers: { "Content-Type": "application/json", "Accept": "application/json" },
                        body: JSON.stringify(payload),
                        credentials: "omit",
                        referrerPolicy: "strict-origin",
                        signal: controller ? controller.signal : undefined
                    })
                        .then(function (response) {
                            return response.json().catch(function () { return {}; }).then(function (body) {
                                return { http: response.status, body: body || {} };
                            });
                        })
                        .finally(function () { if (timer) clearTimeout(timer); });
                })
                .then(function (result) {
                    if (result.duplicate) {
                        showDone(COPY.already, "already");
                        return;
                    }
                    // Only a confirmed acceptance counts as joined.
                    if (result.http === 200 && result.body.success === true) {
                        rememberJoined(hash);
                        showDone(COPY.joined, "joined");
                        return;
                    }
                    // The provider's own reason, for whoever is debugging (no personal data).
                    if (window.console) console.warn("Waiting list: sign-up not accepted (HTTP " + result.http + "): " + String(result.body.message || "no message"));
                    fail(failureMessage(result));
                })
                .catch(function (err) {
                    if (window.console) console.warn("Waiting list: could not reach the sign-up service: " + (err && err.name));
                    fail(COPY.connection);
                })
                .finally(function () {
                    form.removeAttribute("aria-busy");
                    submit.disabled = false;
                    label.textContent = labelText;
                });
        });
    }

    function reset(form) {
        var container = form.closest("[data-waitlist]");
        form.reset();
        form.hidden = false;
        form.querySelector(".form-alert").hidden = true;
        form.querySelectorAll("[aria-invalid]").forEach(function (field) { showError(form, field, ""); });
        var hint = form.querySelector("[data-coverage-hint]");
        if (hint) hint.textContent = "";
        container.querySelector("[data-waitlist-success]").hidden = true;
        form.waitlistStarted = Date.now();
    }

    /* Modal ----------------------------------------------- */
    var ARROW = '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M1.5 8h13M9.5 3l5 5-5 5"/></svg>';
    var CLOSE = '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" aria-hidden="true" focusable="false"><path d="M3.5 3.5l9 9M12.5 3.5l-9 9"/></svg>';
    var SPARK = '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path fill="currentColor" d="M12 0l2.6 9.4L24 12l-9.4 2.6L12 24l-2.6-9.4L0 12l9.4-2.6z"/></svg>';

    function field(id, name, labelText, input, extra, after) {
        return '<div class="field' + (extra || "") + '">' +
            '<label for="' + id + '">' + labelText + "</label>" + input +
            '<p class="field__error" id="' + id + '-error" aria-live="polite"></p>' + (after || "") + "</div>";
    }

    function modalHTML() {
        var p = "wl-m-";
        var options = '<option value="" disabled selected>Select a service</option>' +
            SERVICES.map(function (s) { return '<option value="' + esc(s) + '">' + esc(s) + "</option>"; }).join("");
        return '' +
            '<div class="wl-modal__panel" data-waitlist>' +
                '<button class="wl-modal__close" type="button" data-waitlist-close>' + CLOSE + '<span class="sr-only">Close</span></button>' +
                '<div class="wl-modal__head">' +
                    '<p class="eyebrow">The waiting list</p>' +
                    '<h2 class="wl-modal__title" id="' + p + 'title">A better feeling <em>is coming.</em></h2>' +
                    '<p class="wl-modal__lead" id="' + p + 'desc">We’re preparing to bring a fresh approach to professional cleaning across Greater Manchester. Join our waiting list to be among the first to hear when bookings become available.</p>' +
                '</div>' +
                '<form class="form waitlist-form" action="' + esc(ENDPOINT) + '" method="post" novalidate data-waitlist-form>' +
                    '<input type="hidden" name="access_key" value="' + esc(ACCESS_KEY) + '">' +
                    '<fieldset><legend class="sr-only">Your details</legend>' +
                        field(p + "first_name", "first_name", "First name",
                            '<input type="text" name="first_name" id="' + p + 'first_name" autocomplete="given-name" maxlength="50" required aria-describedby="' + p + 'first_name-error">') +
                        field(p + "email", "email", "Email address",
                            '<input type="email" name="email" id="' + p + 'email" autocomplete="email" inputmode="email" maxlength="254" required aria-describedby="' + p + 'email-error">') +
                        field(p + "postcode", "postcode", "Postcode",
                            '<input type="text" name="postcode" id="' + p + 'postcode" placeholder="e.g. M20 2AB or M20" autocomplete="postal-code" autocapitalize="characters" spellcheck="false" maxlength="8" required aria-describedby="' + p + 'postcode-error ' + p + 'postcode-hint">', "",
                            '<p class="field__hint" id="' + p + 'postcode-hint" aria-live="polite" data-coverage-hint></p>') +
                        field(p + "service", "service", "Cleaning service of interest",
                            '<select name="service" id="' + p + 'service" required aria-describedby="' + p + 'service-error">' + options + "</select>") +
                        '<div class="field field--full waitlist-consent">' +
                            '<label class="checkbox" for="' + p + 'marketing"><input type="checkbox" name="marketing" id="' + p + 'marketing" value="yes">' +
                            '<span>I’d also like to receive occasional news and offers from Gleam Team by email. <span class="optional">(Optional &mdash; unsubscribe at any time.)</span></span></label>' +
                        "</div>" +
                    "</fieldset>" +
                    '<div class="hp-field" aria-hidden="true"><label for="' + p + 'botcheck">Leave this box unticked</label><input type="checkbox" name="botcheck" id="' + p + 'botcheck" tabindex="-1" autocomplete="off"></div>' +
                    '<div class="form__foot">' +
                        '<div class="form-alert" role="alert" tabindex="-1" hidden></div>' +
                        '<button class="btn btn--primary btn--block" type="submit"><span>Join the waiting list</span> ' + ARROW + "</button>" +
                        '<p class="waitlist-support">Be the first to know when bookings open.</p>' +
                        '<p class="form__note">By joining, you agree that we can email you about our launch and when bookings open. You can unsubscribe at any time. See our <a class="text-link" href="' + esc(SITE_ROOT) + 'privacy-policy.html">privacy policy</a>.</p>' +
                    "</div>" +
                "</form>" +
                '<div class="waitlist-success" tabindex="-1" role="status" data-waitlist-success hidden>' +
                    '<span class="waitlist-success__mark">' + SPARK + "</span>" +
                    '<h2 class="waitlist-success__title" data-waitlist-title>' + COPY.joined.title + "</h2>" +
                    '<p data-waitlist-text>' + COPY.joined.text + "</p>" +
                    '<div class="btn-row"><button class="btn btn--primary" type="button" data-waitlist-close>Close</button>' +
                    '<a class="link-arrow" href="' + esc(SITE_ROOT) + 'services.html">Explore our services ' + ARROW + "</a></div>" +
                "</div>" +
            "</div>";
    }

    var dialog = null;
    var opener = null;

    function getDialog() {
        if (dialog) return dialog;
        dialog = document.createElement("dialog");
        dialog.className = "wl-modal";
        dialog.setAttribute("aria-labelledby", "wl-m-title");
        dialog.setAttribute("aria-describedby", "wl-m-desc");
        dialog.innerHTML = modalHTML();
        document.body.appendChild(dialog);

        var form = dialog.querySelector("form");
        enhance(form);

        dialog.addEventListener("click", function (event) {
            // Close buttons, or a click on the backdrop (outside the panel).
            if (event.target.closest("[data-waitlist-close]") || event.target === dialog) closeModal();
        });
        dialog.addEventListener("cancel", function (event) {
            event.preventDefault();
            closeModal();
        });
        dialog.addEventListener("close", function () {
            document.documentElement.classList.remove("wl-open");
            if (opener && document.contains(opener)) opener.focus({ preventScroll: true });
            opener = null;
        });
        return dialog;
    }

    function openModal(values, trigger) {
        var d = getDialog();
        var form = d.querySelector("form");
        if (form.hidden) reset(form);              // a fresh form after a completed sign-up
        form.waitlistStarted = Date.now();
        prefill(form, values);
        opener = trigger || document.activeElement;
        d.classList.remove("is-closing");
        document.documentElement.classList.add("wl-open");
        d.showModal();
        var first = form.querySelector("input:not([type=hidden]):not([tabindex='-1'])");
        if (first) first.focus();
    }

    function closeModal() {
        if (!dialog || !dialog.open || dialog.classList.contains("is-closing")) return;
        if (reduceMotion.matches) {
            dialog.close();
            return;
        }
        dialog.classList.add("is-closing");
        setTimeout(function () {
            dialog.classList.remove("is-closing");
            dialog.close();
        }, 220);
    }

    /* Waiting list links ---------------------------------- */
    var pageForm = document.querySelector("main form[data-waitlist-form]");

    document.addEventListener("click", function (event) {
        if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
        var link = event.target.closest("a[href]");
        if (!link || (link.target && link.target !== "_self") || link.hasAttribute("download")) return;

        var url;
        try {
            url = new URL(link.href, window.location.href);
        } catch (e) {
            return;
        }
        if (url.origin !== window.location.origin || !PAGE.test(url.pathname)) return;

        // On the waiting list page itself, bring the form into view instead.
        if (pageForm) {
            event.preventDefault();
            if (pageForm.hidden) return;
            prefill(pageForm, valuesFromUrl(url));
            pageForm.scrollIntoView({ behavior: reduceMotion.matches ? "auto" : "smooth", block: "center" });
            pageForm.elements.first_name.focus({ preventScroll: true });
            return;
        }

        if (typeof HTMLDialogElement !== "function") return;   // very old browsers: follow the link
        event.preventDefault();
        openModal(valuesFromUrl(url), link);
    });

    /* Waiting list page ----------------------------------- */
    if (pageForm) {
        enhance(pageForm);
        prefill(pageForm, valuesFromUrl(new URL(window.location.href)));
    }
})();
