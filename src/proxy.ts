import createMiddleware from "next-intl/middleware";
import { routing } from "./i18n/routing";

export default createMiddleware(routing);

export const config = {
  // Всё, кроме API, прокси PostHog, страниц Able, входа по ссылке из бота,
  // разбора /admin (он вне [locale], язык один), служебных путей Next
  // и файлов с расширением. /media — внутри [locale], его матчер ловит.
  matcher: "/((?!api|ingest|able|auth|admin|_next|_vercel|.*\\..*).*)",
};
