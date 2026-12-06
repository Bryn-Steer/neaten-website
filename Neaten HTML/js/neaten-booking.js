/* =========================================================
   GLEAM TEAM | CLEANING PLAN BUILDER
   Suggests a starting plan, then hands the visitor to the
   waiting list with the matching service pre-selected
   (js/neaten-waitlist.js opens it in a modal).
========================================================= */

document.addEventListener("DOMContentLoaded", function () {
    "use strict";

    const builder = document.getElementById("neaten-plan-builder");
    if (!builder) return;

    const propertyInputs = builder.querySelectorAll('input[name="neaten-property"]');
    const frequencyInputs = builder.querySelectorAll('input[name="neaten-frequency"]');
    const sizeSelect = document.getElementById("neaten-property-size");

    const planTitle = document.getElementById("neaten-plan-title");
    const planDescription = document.getElementById("neaten-plan-description");
    const planProperty = document.getElementById("neaten-plan-property");
    const planFrequency = document.getElementById("neaten-plan-frequency");
    const bookingButton = document.getElementById("neaten-booking-button");


    const plans = {
        Weekly: {
            title: "The Always-Fresh Clean",
            description:
                "Regular weekly care to help keep your space consistently fresh, comfortable and ready for everyday life.",
            label: "Every week"
        },

        Fortnightly: {
            title: "The Balanced Clean",
            description:
                "A practical fortnightly routine to help maintain a lovely space while balancing your schedule and budget.",
            label: "Every 2 weeks"
        },

        "One-off": {
            title: "The Fresh Start Clean",
            description:
                "A one-time cleaning visit when your space needs some extra attention, without an ongoing commitment.",
            label: "One-time visit"
        }
    };

    // Short-term lets: the same three choices, framed around guest stays.
    const stayPlans = {
        Weekly: {
            title: "The Guest-Ready Clean",
            description:
                "Changeover cleaning between guest stays, so your property is welcoming and well presented for every arrival.",
            label: "Between guest stays",
            frequency: "Between guest stays"
        },

        Fortnightly: {
            title: "The Host's Routine",
            description:
                "A regular cleaning arrangement agreed around how your bookings usually run.",
            label: "Regular schedule",
            frequency: "Regular schedule"
        },

        "One-off": {
            title: "The Listing Reset",
            description:
                "A one-off clean to bring a short-term let back to its best, without an ongoing commitment.",
            label: "One-time visit",
            frequency: "One-off"
        }
    };

    const STAY = "Short-term let";
    const frequencyLegend = document.getElementById("neaten-frequency-legend");

    function getSelectedValue(name) {
        const selected = builder.querySelector(`input[name="${name}"]:checked`);
        return selected ? selected.value : "";
    }

    function getPreferences() {
        return {
            property: getSelectedValue("neaten-property"),
            size: sizeSelect.value,
            frequency: getSelectedValue("neaten-frequency")
        };
    }

    function planFor(preferences) {
        return (preferences.property === STAY ? stayPlans : plans)[preferences.frequency];
    }

    // Only suggest a service where the choice makes it unambiguous.
    function suggestedService(preferences) {
        if (preferences.property === STAY) return "Airbnb & Short-Term Rental Cleaning";
        if (preferences.frequency === "One-off") return "";
        return preferences.property === "Home"
            ? "Regular Domestic Cleaning"
            : "Scheduled Commercial Cleaning";
    }

    function waitlistUrl(preferences) {
        // Only pre-select a service when the choices make it unambiguous.
        const service = suggestedService(preferences);
        return "waiting-list.html" + (service ? "?service=" + encodeURIComponent(service) : "");
    }

    function updatePlan() {
        const preferences = getPreferences();
        const plan = planFor(preferences);
        const stay = preferences.property === STAY;

        if (!plan) return;

        builder.querySelectorAll("[data-label-default]").forEach(function (label) {
            label.textContent = stay ? label.dataset.labelStay : label.dataset.labelDefault;
        });
        if (frequencyLegend) {
            frequencyLegend.textContent = stay ? "What kind of cleaning?" : "How often would you like us?";
        }

        planTitle.textContent = plan.title;
        planDescription.textContent = plan.description;
        planProperty.textContent = preferences.property;
        planFrequency.textContent = plan.label;

        bookingButton.href = waitlistUrl(preferences);
    }

    propertyInputs.forEach(function (input) {
        input.addEventListener("change", updatePlan);
    });

    frequencyInputs.forEach(function (input) {
        input.addEventListener("change", updatePlan);
    });

    sizeSelect.addEventListener("change", updatePlan);


    updatePlan();
});
