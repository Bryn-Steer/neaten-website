/* =========================================================
   GLEAM TEAM — AREAS WE COVER
   Postcode checker, service area map and the coverage hint
   on the waiting list form. Data comes from js/neaten-areas-data.js,
   which tools/build.mjs generates from data/service-areas.json.
   No dependencies.
   ========================================================= */

(function () {
    "use strict";

    var AREAS = window.NEATEN_AREAS;
    if (!AREAS) return;

    // Outward code (district) -> { place, borough }
    var districts = {};
    AREAS.boroughs.forEach(function (borough) {
        borough.postcodes.forEach(function (code) {
            districts[code] = { place: null, borough: borough };
        });
        borough.places.forEach(function (place) {
            place.postcodes.forEach(function (code) {
                districts[code] = { place: place, borough: borough };
            });
        });
    });

    var FULL = /^([A-Z]{1,2}[0-9][A-Z0-9]?)([0-9][A-Z]{2})$/;
    var OUTWARD = /^[A-Z]{1,2}[0-9][A-Z0-9]?$/;

    function compact(value) {
        return String(value || "").toUpperCase().replace(/\s+/g, "");
    }

    // "M20 2AB", "m202ab" or "M20" -> "M20"
    function outwardCode(value) {
        var v = compact(value);
        var full = FULL.exec(v);
        if (full) return full[1];
        return OUTWARD.test(v) ? v : null;
    }

    function lookup(value) {
        var code = outwardCode(value);
        if (!code) return { valid: false };
        var match = districts[code];
        if (!match) return { valid: true, code: code };
        var status = match.place ? match.place.status : match.borough.status;
        var where = match.place && match.place.name !== match.borough.name
            ? match.place.name + ", " + match.borough.name
            : match.borough.name;
        return { valid: true, code: code, match: match, status: status, where: where };
    }

    function link(href, label, className) {
        var a = document.createElement("a");
        a.href = href;
        a.className = className || "link-arrow";
        a.textContent = label;
        return a;
    }

    /* Map ------------------------------------------------- */
    document.querySelectorAll("[data-area-map]").forEach(function (map) {
        var caption = map.querySelector("[data-map-caption]");
        if (!caption) return;
        var fallback = caption.dataset["default"];

        function show(el) {
            caption.textContent = el
                ? el.getAttribute("data-label") + " — " + el.getAttribute("data-status")
                : fallback;
            map.querySelectorAll(".area-map__place.is-active").forEach(function (p) {
                if (p !== el) p.classList.remove("is-active");
            });
            if (el) el.classList.add("is-active");
        }

        map.querySelectorAll(".area-map__place").forEach(function (place) {
            place.addEventListener("mouseenter", function () { show(place); });
            place.addEventListener("focus", function () { show(place); });
            place.addEventListener("mouseleave", function () { show(null); });
            place.addEventListener("blur", function () { show(null); });
        });
    });

    function highlight(key) {
        document.querySelectorAll(".area-map__place").forEach(function (place) {
            place.classList.toggle("is-match", place.getAttribute("data-place") === key);
        });
    }

    /* Postcode checker ------------------------------------- */
    document.querySelectorAll("[data-postcode-checker]").forEach(function (form) {
        var input = form.querySelector("input");
        var result = form.querySelector("[data-checker-result]");
        var root = form.getAttribute("data-root") || "";

        form.addEventListener("submit", function (event) {
            event.preventDefault();
            var r = lookup(input.value);
            result.textContent = "";
            result.className = "checker__result";

            if (!r.valid) {
                result.classList.add("is-error");
                result.textContent = "Please enter a postcode district such as M20, or a full postcode such as M20 2AB.";
                highlight(null);
                input.focus();
                return;
            }

            var joinHref = root + "waiting-list.html?postcode=" + encodeURIComponent(input.value.trim().toUpperCase());
            var p = document.createElement("p");

            if (!r.match) {
                result.classList.add("is-unknown");
                p.textContent = r.code + " isn’t on our list yet. Join the waiting list with your postcode and we’ll let you know whether we can help.";
                result.appendChild(p);
                result.appendChild(link(joinHref, "Join the waiting list"));
                highlight(null);
                return;
            }

            highlight(r.match.place ? r.match.place.key : null);
            result.classList.add(r.status === "confirmed" ? "is-covered" : "is-pending");

            var strong = document.createElement("strong");
            strong.textContent = r.status === "confirmed" ? "Good news — " + r.where + " is part of our service area." : r.code + " is in " + r.where + ".";
            p.appendChild(strong);
            p.appendChild(document.createTextNode(r.status === "confirmed"
                ? " We’re preparing to launch, so join the waiting list to hear first when bookings open. Postcode districts can cross boundaries, so we’ll confirm your exact address then."
                : " We’re not yet listing this area as covered. Join the waiting list with your postcode and we’ll let you know whether we can help."));
            result.appendChild(p);

            var actions = document.createElement("div");
            actions.className = "checker__actions";
            actions.appendChild(link(joinHref, "Join the waiting list"));
            if (r.match.borough.url && r.status === "confirmed") {
                actions.appendChild(link(root + r.match.borough.url, "Cleaning in " + r.match.borough.name));
            }
            result.appendChild(actions);
        });
    });

    /* Waiting list form hint ------------------------------ */
    var hint = document.querySelector("[data-coverage-hint]");
    var postcode = document.getElementById("postcode");
    if (hint && postcode) {
        var update = function () {
            var r = lookup(postcode.value);
            if (!r.valid) {
                hint.textContent = "";
                return;
            }
            if (!r.match) hint.textContent = "We’ll let you know whether we can cover " + r.code + " when bookings open.";
            else if (r.status === "confirmed") hint.textContent = r.where + ": part of our service area. We’ll confirm your exact address when bookings open.";
            else hint.textContent = r.where + ": we’ll let you know whether we can cover this area when bookings open.";
        };
        postcode.addEventListener("blur", update);
        postcode.addEventListener("change", update);
        update();
    }
})();
