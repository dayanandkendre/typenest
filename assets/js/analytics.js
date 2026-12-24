
const ID = "G-ZC84S6JF5T";
const KEY = "tn_cookie_consent_v2";
const production = location.hostname === "typenest.in";

const excluded =
    /^\/(?:daily-challenge|daily-vocabulary|weekly-exam)(?:\/|$)/i.test(location.pathname)
    || /^\/(?:profile|certificate|contact)\.html$/i.test(location.pathname);

let loaded = false;
let banner;

function getChoice() {
    try {
        const record = JSON.parse(localStorage.getItem(KEY));
        if (!record || !Number.isFinite(record.at)) return null;
        if (Date.now() - record.at > 180 * 86400000) return null;
        return ["accept", "reject"].includes(record.choice)
            ? record.choice : null;
    } catch {
        return null;
    }
}

function saveChoice(choice) {
    try {
        localStorage.setItem(KEY, JSON.stringify({
            choice,
            at: Date.now()
        }));
        return true;
    } catch {
        return false;
    }
}

function startAnalytics() {
    if (excluded || loaded || getChoice() !== "accept") return;

    if (!production) {
        console.info("Analytics: consent accepted. Local test only.");
        return;
    }

    loaded = true;
    window["ga-disable-" + ID] = false;
    window.dataLayer = window.dataLayer || [];

    window.gtag = function () {
        window.dataLayer.push(arguments);
    };

    window.gtag("consent", "default", {
        analytics_storage: "denied",
        ad_storage: "denied",
        ad_user_data: "denied",
        ad_personalization: "denied"
    });

    window.gtag("consent", "update", {
        analytics_storage: "granted"
    });

    window.gtag("js", new Date());

    let referrer = "";

    try {
        if (document.referrer) {
            referrer = new URL(document.referrer).origin;
        }
    } catch {}

    const page = {
        page_location: location.origin + location.pathname,
        page_referrer: referrer
    };

    window.gtag("config", ID, {
        ...page,
        send_page_view: false,
        allow_google_signals: false,
        allow_ad_personalization_signals: false
    });

    window.gtag("event", "page_view", page);

    const script = document.createElement("script");
    script.async = true;
    script.referrerPolicy = "origin";
    script.src = "https://www.googletagmanager.com/gtag/js?id=" + ID;

    document.head.appendChild(script);
}

function stopAnalytics() {
    window["ga-disable-" + ID] = true;

    if (loaded && typeof window.gtag === "function") {
        window.gtag("consent", "update", {
            analytics_storage: "denied",
            ad_storage: "denied",
            ad_user_data: "denied",
            ad_personalization: "denied"
        });
    }

    for (const cookie of document.cookie.split(";")) {
        const name = cookie.split("=")[0].trim();

        if (name === "_ga" || name.startsWith("_ga_")) {
            document.cookie = name + "=; Max-Age=0; path=/";
            document.cookie = name + "=; Max-Age=0; path=/; domain=typenest.in";
        }
    }
}

function showBanner() {
    if (banner) {
        banner.hidden = false;
        return;
    }

    banner = document.createElement("section");
    banner.id = "tn-cookie-banner";
    banner.setAttribute("aria-labelledby", "tn-cookie-title");

    banner.innerHTML = `
        <h2 id="tn-cookie-title">We value your privacy</h2>
        <p>We use optional analytics cookies to understand website
        traffic and improve your learning experience.</p>
        <small>Acceptance is optional and intended for adults.
        Visitors under 18 should reject optional cookies.
        All learning tools remain available.</small>
        <div class="tn-cookie-actions">
            <button type="button" data-choice="reject">Reject Optional</button>
            <button type="button" data-choice="accept">Accept Cookies</button>
        </div>
        <p id="tn-cookie-status" role="status"></p>
        <a href="/privacy.html">Privacy Policy</a>
    `;

    document.body.appendChild(banner);

    banner.addEventListener("click", event => {
        const choice = event.target.closest("[data-choice]")?.dataset.choice;

        if (!choice) return;

        if (!saveChoice(choice)) {
            stopAnalytics();
            banner.querySelector("#tn-cookie-status").textContent =
                "Cookie preferences could not be saved. Analytics remains off.";
            return;
        }

        if (choice === "reject") {
            stopAnalytics();
        } else if (!loaded) {
            startAnalytics();
        }

        banner.hidden = true;
    });
}

function syncChoice() {
    if (getChoice() !== "accept") stopAnalytics();
}

function init() {
    window["ga-disable-" + ID] = true;

    const link = document.createElement("link");
    link.rel = "stylesheet";
    link.href = "/assets/css/analytics.css";
    document.head.appendChild(link);

    document.addEventListener("click", event => {
        if (event.target.closest("[data-tn-cookie-settings]")) {
            showBanner();
        }
    });

    window.addEventListener("storage", event => {
        if (event.key === KEY || event.key === null) syncChoice();
    });

    window.addEventListener("pageshow", syncChoice);
    window.addEventListener("focus", syncChoice);

    const choice = getChoice();

    if (choice === "accept") {
        startAnalytics();
    } else {
        stopAnalytics();
        if (!choice && !excluded) showBanner();
    }
}

if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init, {once: true});
} else {
    init();
}
