import createMiddleware from "next-intl/middleware";
import { routing } from "./i18n/routing";

export default createMiddleware(routing);

export const config = {
  // Всё, кроме API, прокси PostHog, страниц Able, входа по ссылке из бота,
  // служебных путей Next и файлов с расширением.
  matcher: "/((?!api|ingest|able|auth|_next|_vercel|.*\\..*).*)",
};
