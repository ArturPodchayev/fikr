import { defineRouting } from "next-intl/routing";

export const routing = defineRouting({
  locales: ["uz", "ru"],
  defaultLocale: "uz",
  // uz без префикса (/), ru — /ru/...
  localePrefix: "as-needed",
});

export type Locale = (typeof routing.locales)[number];
