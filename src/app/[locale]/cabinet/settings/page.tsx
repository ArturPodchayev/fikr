import { Suspense } from "react";
import { connection } from "next/server";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { CabinetShell, CabinetSkeleton } from "@/components/cabinet/shell";
import {
  getCompanySettings,
  listTemplates,
  telegramBindLink,
  TEMPLATE_BODY_MAX,
  TEMPLATE_TITLE_MAX,
  THRESHOLD_MAX,
  THRESHOLD_MIN,
  TONE_MAX,
} from "@/server/cabinet/settings";
import {
  createTemplateAction,
  deleteTemplateAction,
  saveSettingsAction,
  updateTemplateAction,
} from "../actions";
import { requireMember, toLocale } from "../guard";

type Props = PageProps<"/[locale]/cabinet/settings">;

export default function SettingsPage(props: Props) {
  return (
    <Suspense fallback={<CabinetSkeleton />}>
      <Settings {...props} />
    </Suspense>
  );
}

const card = "flex flex-col gap-4 rounded-xl border border-stone-200 bg-white p-4";
const input =
  "w-full rounded-lg border border-stone-300 px-3 py-2 text-sm outline-none focus:border-brand focus:ring-2 focus:ring-brand/20";
const primary = "rounded-lg bg-brand px-4 py-2 text-sm font-semibold text-white hover:opacity-90";

async function Settings({ params, searchParams }: Props) {
  const locale = toLocale((await params).locale);
  setRequestLocale(locale);
  await connection();
  const member = await requireMember(locale);
  const saved = (await searchParams).saved === "1";

  const settings = await getCompanySettings(member.companyId);
  const templates = await listTemplates(member.companyId);
  const bindLink = telegramBindLink(member.id);
  const t = await getTranslations("cabinet.settings");

  const templateFields = (tpl?: { title: string; body: string }) => (
    <>
      <input name="title" required maxLength={TEMPLATE_TITLE_MAX} defaultValue={tpl?.title} placeholder={t("templateTitle")} className={input} />
      <textarea name="body" required maxLength={TEMPLATE_BODY_MAX} rows={4} defaultValue={tpl?.body} placeholder={t("templateBody")} className={input} />
    </>
  );

  return (
    <CabinetShell member={member} active="settings">
      <h1 className="text-xl font-bold">{t("title")}</h1>
      <div className="grid gap-6 lg:grid-cols-2">
        <div className="flex flex-col gap-6">
          <form action={saveSettingsAction} className={card}>
            <h2 className="text-sm font-bold">{t("voiceTitle")}</h2>
            <input type="hidden" name="locale" value={locale} />
            <label className="flex flex-col gap-1.5 text-sm font-medium">
              {t("tone")}
              <textarea name="toneOfVoice" rows={5} maxLength={TONE_MAX} defaultValue={settings.toneOfVoice} className={input} />
              <span className="text-xs font-normal text-stone-500">{t("toneHint")}</span>
            </label>
            <label className="flex flex-col gap-1.5 text-sm font-medium">
              {t("threshold")}
              <input
                name="alertThreshold"
                type="number"
                min={THRESHOLD_MIN}
                max={THRESHOLD_MAX}
                required
                defaultValue={settings.alertThreshold}
                className={`${input} max-w-32`}
              />
              <span className="text-xs font-normal text-stone-500">{t("thresholdHint")}</span>
            </label>
            <div className="flex items-center gap-3">
              <button type="submit" className={primary}>
                {t("save")}
              </button>
              {saved ? <span className="text-sm font-medium text-emerald-700">{t("saved")}</span> : null}
            </div>
          </form>

          <section className={card}>
            <h2 className="text-sm font-bold">{t("telegramTitle")}</h2>
            {bindLink ? (
              <>
                <p className="text-sm text-stone-600">
                  {member.telegramChatId ? t("telegramBound") : t("telegramNotBound")}
                </p>
                <a href={bindLink} target="_blank" rel="noreferrer" className={`${primary} self-start`}>
                  {t("telegramLink")}
                </a>
              </>
            ) : (
              <p className="text-sm text-stone-500">{t("botMissing")}</p>
            )}
          </section>
        </div>

        <section className={card}>
          <h2 className="text-sm font-bold">{t("templatesTitle")}</h2>
          <p className="text-xs text-stone-500">
            {t("templateHint", { number: "{number}", company: "{company}" })}
          </p>
          {templates.length ? (
            <ul className="flex flex-col gap-4">
              {templates.map((tpl) => (
                <li key={tpl.id} className="flex flex-col gap-2 border-b border-stone-100 pb-4">
                  <form action={updateTemplateAction} className="flex flex-col gap-2">
                    <input type="hidden" name="id" value={tpl.id} />
                    {templateFields(tpl)}
                    <div className="flex gap-3">
                      <button type="submit" className="text-sm font-semibold text-brand hover:underline">
                        {t("update")}
                      </button>
                      <button
                        type="submit"
                        formAction={deleteTemplateAction}
                        formNoValidate
                        className="text-sm font-medium text-red-600 hover:underline"
                      >
                        {t("delete")}
                      </button>
                    </div>
                  </form>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-stone-500">{t("noTemplates")}</p>
          )}
          <form action={createTemplateAction} className="flex flex-col gap-2">
            {templateFields()}
            <button type="submit" className={`${primary} self-start`}>
              {t("add")}
            </button>
          </form>
        </section>
      </div>
    </CabinetShell>
  );
}
