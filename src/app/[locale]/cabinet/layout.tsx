import { Suspense } from "react";
import { connection } from "next/server";
import { setRequestLocale } from "next-intl/server";
import { CabinetTour, type TourStepSource } from "@/components/cabinet/tour";
import { routing } from "@/i18n/routing";
import { getCurrentMember } from "@/server/cabinet/auth";
import { toLocale } from "./guard";

type Props = LayoutProps<"/[locale]/cabinet">;

/**
 * Тур живёт в макете, а не в оболочке страницы: шаги ведут с «Обзора» в
 * «Отзывы» и дальше, и при переходе между страницами подсказка не должна
 * пересоздаваться.
 */
export default function CabinetLayout({ children, params }: Props) {
  return (
    <>
      <Suspense fallback={null}>
        <Tour params={params} />
      </Suspense>
      {children}
    </>
  );
}

async function Tour({ params }: { params: Props["params"] }) {
  const locale = toLocale((await params).locale);
  setRequestLocale(locale);
  await connection();
  const member = await getCurrentMember();
  // На входе и на экране акцепта оферты сотрудника ещё нет — тура тоже.
  if (!member || member.tourSeenAt) return null;

  // Маршруты тура пишем с префиксом локали: localePrefix «as-needed».
  const at = locale === routing.defaultLocale ? "" : `/${locale}`;
  const steps: TourStepSource[] = [
    {
      key: "overview",
      selector: '[data-tour="kpi"]',
      nextRoute: `${at}/cabinet/queue`,
    },
    {
      key: "queue",
      selector: '[data-tour="queue"]',
      prevRoute: `${at}/cabinet`,
    },
    {
      // «Конкуренты» грузятся долго: показываем пункт меню на той же странице,
      // без перехода — иначе подсветка улетает в угол, пока идёт скелетон.
      key: "market",
      selector: '[data-tour="nav-market"]',
      nextRoute: `${at}/cabinet/team`,
    },
    {
      key: "team",
      selector: '[data-tour="team"]',
      prevRoute: `${at}/cabinet/queue`,
    },
    {
      key: "feedback",
      selector: '[data-tour="feedback"]',
      // На телефоне кнопка спрятана в меню шапки — показываем само меню.
      selectorNarrow: '[data-tour="menu"]',
      side: "bottom-right",
    },
  ];

  return <CabinetTour run steps={steps} />;
}
