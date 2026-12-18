import posthog from "posthog-js";

const key = process.env.NEXT_PUBLIC_POSTHOG_KEY;

if (key) {
  try {
    posthog.init(key, {
      // Через собственный прокси /ingest (см. next.config.ts), чтобы не резали блокировщики.
      api_host: "/ingest",
      ui_host: "https://eu.posthog.com",
      capture_pageview: "history_change",
      capture_pageleave: true,
      person_profiles: "identified_only",
    });
  } catch (error) {
    console.error("[analytics] posthog init failed", error);
  }
}
