/* =========================================================
   GLEAM TEAM — WAITING LIST
   Every "Join the waiting list" link points to waiting-list.html.
   With JavaScript, those links open the same form in a modal so
   visitors can join without leaving the page. Registrations are
   sent to Web3Forms (https://web3forms.com), which emails them to
   the Gleam Team inbox; success is shown only once Web3Forms
   confirms it has accepted the registration.
   No dependencies.
   ========================================================= */

(function () {
    "use strict";

    // Resolve paths from this script's own URL so nested pages
    // (e.g. /locations/manchester/) post to the right place.
    var script = document.currentScript;
    var SITE_ROOT = script && script.src ? script.src.replace(/js\/neaten-waitlist\.js(?:\?.*)?$/, "") : "";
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
        error: "Sorry, we couldn’t add you to the waiting list just now. Please check your connection and try again in a moment.",
        rateLimited: "You’ve tried a few times in a short while. Please wait a few minutes, then try again.",
        rejected: "Sorry, we couldn’t accept that submission. Please refresh the page and try again."
    };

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

            var postcode = compactPostcode(form.elements.postcode.value);
            var full = FULL.exec(postcode);
            var marketing = form.elements.marketing.checked;
            var now = new Date();
            var payload = {
                access_key: ACCESS_KEY,
                subject: SUBJECT,
                from_name: "Gleam Team Website",
                botcheck: false,
                name: form.elements.first_name.value.trim().replace(/\s+/g, " "),
                email: form.elements.email.value.trim().toLowerCase(),
                "Postcode": full ? full[1] + " " + full[2] : postcode,
                "Cleaning service": form.elements.service.value,
                "Marketing consent": marketing ? "Yes — " + CONSENT.marketing : "No",
                "Registration timestamp": now.toISOString() + " (" + now.toLocaleString("en-GB", { timeZone: "Europe/London", dateStyle: "long", timeStyle: "short" }) + " UK time)",
                "Waiting list consent": CONSENT.waitlist,
                "Consent version": CONSENT.version,
                "Joined from": window.location.pathname.slice(0, 160)
            };

            form.setAttribute("aria-busy", "true");
            submit.disabled = true;
            label.textContent = "Joining…";

            fetch(ENDPOINT, {
                method: "POST",
                headers: { "Content-Type": "application/json", "Accept": "application/json" },
                body: JSON.stringify(payload),
                credentials: "omit",
                referrerPolicy: "strict-origin"
            })
                .then(function (response) {
                    return response.json().catch(function () { return {}; }).then(function (body) {
                        return { http: response.status, body: body || {} };
                    });
                })
                .then(function (result) {
                    // Only a confirmed acceptance counts as joined.
                    if (result.http === 200 && result.body.success === true) {
                        success.querySelector("[data-waitlist-title]").textContent = COPY.joined.title;
                        success.querySelector("[data-waitlist-text]").textContent = COPY.joined.text;
                        form.hidden = true;
                        success.hidden = false;
                        success.focus();
                        form.dispatchEvent(new CustomEvent("waitlist:done", { bubbles: true, detail: { status: "joined" } }));
                        return;
                    }
                    fail(result.http === 429 ? COPY.rateLimited : COPY.error);
                })
                .catch(function () {
                    fail(COPY.error);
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
        container.querySelector("[data-waitlist-success]").hidden = true;
        form.waitlistStarted = Date.now();
    }

    /* Modal ----------------------------------------------- */
    var ARROW = '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M1.5 8h13M9.5 3l5 5-5 5"/></svg>';
    var CLOSE = '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" aria-hidden="true" focusable="false"><path d="M3.5 3.5l9 9M12.5 3.5l-9 9"/></svg>';
    var SPARK = '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path fill="currentColor" d="M12 0l2.6 9.4L24 12l-9.4 2.6L12 24l-2.6-9.4L0 12l9.4-2.6z"/></svg>';

    function field(id, name, labelText, input, extra) {
        return '<div class="field' + (extra || "") + '">' +
            '<label for="' + id + '">' + labelText + "</label>" + input +
            '<p class="field__error" id="' + id + '-error" aria-live="polite"></p></div>';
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
                            '<input type="text" name="postcode" id="' + p + 'postcode" placeholder="e.g. M20 2AB or M20" autocomplete="postal-code" autocapitalize="characters" spellcheck="false" maxlength="8" required aria-describedby="' + p + 'postcode-error">') +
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
