import { connection } from "next/server";
import { cookies } from "next/headers";
import { getTranslations } from "next-intl/server";
import { ableAttemptView, latestAbleAttempt } from "@/server/identity/able-id";
import { getCurrentUser } from "@/server/users/auth";
import { AblePoll } from "./poll";

/**
 * Able ID редиректит на два статических URL (успех/ошибка) — attempt в URL не передаётся.
 * Берём последнюю попытку текущего пользователя; без cookie показываем нейтральный текст.
 */
export async function AbleResult({ kind }: { kind: "done" | "error" }) {
  await connection();
  const locale = (await cookies()).get("NEXT_LOCALE")?.value === "ru" ? "ru" : "uz";
  const t = await getTranslations({ locale, namespace: "web.able" });
  const user = await getCurrentUser();

  const me = locale === "ru" ? "/ru/me" : "/me";
  const retry = locale === "ru" ? "/ru/me/able" : "/me/able";

  let body: React.ReactNode;
  if (!user) {
    body = <p className="text-pretty text-ink-soft">{t("result.anonymous")}</p>;
  } else {
    const attempt = await latestAbleAttempt(user.id);
    const view = attempt ? ableAttemptView(attempt, new Date()) : null;
    if (view?.status === "passed") {
      body = (
        <>
          <h1 className="text-2xl font-bold tracking-tight text-brand-strong">
            {t("result.doneTitle")}
          </h1>
          <p className="text-pretty text-ink-soft">{t("result.doneText")}</p>
          <a href={me} className="font-medium text-brand hover:underline">
            {t("result.toProfile")} →
          </a>
        </>
      );
    } else if (view?.status === "pending" && kind === "done") {
      // Вебхук мог ещё не дойти: коротко опрашиваем статус.
      body = <AblePoll waiting={t("result.waiting")} waitingLong={t("result.waitingLong")} done={t("result.doneTitle")} fail={t("result.failTitle")} profileHref={me} retryHref={retry} toProfile={t("result.toProfile")} retryLabel={t("result.retry")} />;
    } else {
      const error = view?.error ?? (kind === "error" ? "unavailable" : "expired");
      body = (
        <>
          <h1 className="text-2xl font-bold tracking-tight">{t("result.failTitle")}</h1>
          <p className="text-pretty text-ink-soft">{t(`errors.${error}`)}</p>
          <a href={retry} className="font-medium text-brand hover:underline">
            {t("result.retry")} →
          </a>
        </>
      );
    }
  }

  return (
    <main className="mx-auto flex w-full max-w-md flex-1 flex-col items-start justify-center gap-4 p-6">
      <p className="text-lg font-bold tracking-tight">
        fikr<span className="text-brand">.uz</span>
      </p>
      {body}
    </main>
  );
}
