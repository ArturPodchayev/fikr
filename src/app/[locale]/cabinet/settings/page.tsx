import { Suspense } from "react";
import { connection } from "next/server";
import { getFormatter, getTranslations, setRequestLocale } from "next-intl/server";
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
  changePasswordAction,
  createTemplateAction,
  deleteTemplateAction,
  saveSettingsAction,
  setMemberAudienceAction,
  updateTemplateAction,
} from "../actions";
import { PASSWORD_MAX, PASSWORD_MIN } from "@/server/cabinet/auth";
import { Link } from "@/i18n/navigation";
import { routing } from "@/i18n/routing";
import { cabinetOfferAcceptance } from "@/server/offer/consent";
import { offerPdfPath, OFFER_VERSION, type OfferLang } from "@/server/offer/document";
import { RestartTour } from "@/components/cabinet/restart-tour";
import { requireMember, toLocale } from "../guard";

type Props = PageProps<"/[locale]/cabinet/settings">;

export default function SettingsPage(props: Props) {
  return (
    <Suspense fallback={<CabinetSkeleton />}>
      <Settings {...props} />
    </Suspense>
  );
}

const card = "rv flex flex-col gap-4 rounded-[12px] border border-line bg-surface p-5";
const input =
  "w-full rounded-[10px] border border-line-strong px-3 py-2 text-sm outline-none focus:border-foreground";
const primary = "h-11 rounded-[10px] bg-primary px-4 text-sm font-semibold text-primary-ink hover:opacity-90";

async function Settings({ params, searchParams }: Props) {
  const locale = toLocale((await params).locale);
  setRequestLocale(locale);
  await connection();
  const member = await requireMember(locale);
  const query = await searchParams;
  const saved = query.saved === "1";
  const PW = ["ok", "wrong", "short", "none", "mismatch"] as const;
  const pwRaw = Array.isArray(query.pw) ? query.pw[0] : query.pw;
  const pw = (PW as readonly string[]).includes(pwRaw ?? "") ? (pwRaw as (typeof PW)[number]) : null;
  const ta = await getTranslations("cabinet.audience");
  const to = await getTranslations("cabinet.offer");
  const tt = await getTranslations("cabinet.tour");
  const format = await getFormatter();
  const acceptance = await cabinetOfferAcceptance(member.id, member.companyId);

  const settings = await getCompanySettings(member.companyId);
  const templates = await listTemplates(member.companyId);
  const bindLink = telegramBindLink(member.id);
  const t = await getTranslations("cabinet.settings");

  const templateFields = (tpl?: { title: string; body: string }) => (
    <>
      <label className="flex flex-col gap-1 text-xs font-semibold text-ink-soft">
        {t("templateTitle")}
        <input
          name="title"
          required
          maxLength={TEMPLATE_TITLE_MAX}
          defaultValue={tpl?.title}
          className={input}
        />
      </label>
      <label className="flex flex-col gap-1 text-xs font-semibold text-ink-soft">
        {t("templateBody")}
        <textarea
          name="body"
          required
          maxLength={TEMPLATE_BODY_MAX}
          rows={4}
          defaultValue={tpl?.body}
          className={input}
        />
      </label>
    </>
  );

  return (
    <CabinetShell member={member} active="settings" title={t("title")}>
      <div className="grid gap-6 lg:grid-cols-2">
        <div className="flex flex-col gap-6">
          <form action={saveSettingsAction} className={card}>
            <h2 className="text-lg font-semibold tracking-[-0.02em]">{t("voiceTitle")}</h2>
            <input type="hidden" name="locale" value={locale} />
            <label className="flex flex-col gap-1.5 text-sm font-medium">
              {t("tone")}
              <textarea name="toneOfVoice" rows={5} maxLength={TONE_MAX} defaultValue={settings.toneOfVoice} className={input} />
              <span className="text-xs font-normal text-ink-soft">{t("toneHint")}</span>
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
              <span className="text-xs font-normal text-ink-soft">{t("thresholdHint")}</span>
            </label>
            <div className="flex items-center gap-3">
              <button type="submit" className={primary}>
                {t("save")}
              </button>
              {saved ? <span className="text-sm font-medium text-ok">{t("saved")}</span> : null}
            </div>
          </form>

          <form action={setMemberAudienceAction} className={card}>
            <h2 className="text-lg font-semibold tracking-[-0.02em]">{t("audienceTitle")}</h2>
            <p className="text-sm text-ink-soft">{t("audienceHint")}</p>
            <input type="hidden" name="id" value={member.id} />
            <div className="flex flex-wrap items-center gap-1">
              {(["retail", "business", "all"] as const).map((value) => {
                const on = (member.defaultAudience ?? "all") === value;
                return (
                  <button
                    key={value}
                    type="submit"
                    name="audience"
                    value={value}
                    aria-pressed={on}
                    className={`pr rounded-[10px] px-3 py-1.5 text-sm font-semibold transition-colors ${
                      on ? "bg-surface-soft text-foreground" : "text-ink-soft hover:bg-surface-soft"
                    }`}
                  >
                    {ta(value)}
                  </button>
                );
              })}
            </div>
          </form>

          <form action={changePasswordAction} className={card}>
            <h2 className="text-lg font-semibold tracking-[-0.02em]">{t("passwordTitle")}</h2>
            <p className="text-sm text-ink-soft">{t("passwordHint", { login: member.email ?? "" })}</p>
            <input type="hidden" name="locale" value={locale} />
            {(
              [
                ["current", "passwordCurrent", "current-password"],
                ["next", "passwordNew", "new-password"],
                ["repeat", "passwordRepeat", "new-password"],
              ] as const
            ).map(([name, label, autoComplete]) => (
              <label key={name} className="flex flex-col gap-1.5 text-sm font-medium">
                {t(label)}
                <input
                  name={name}
                  type="password"
                  required
                  minLength={name === "current" ? undefined : PASSWORD_MIN}
                  maxLength={PASSWORD_MAX}
                  autoComplete={autoComplete}
                  className={input}
                />
              </label>
            ))}
            <div className="flex flex-wrap items-center gap-3">
              <button type="submit" className={primary}>
                {t("passwordSave")}
              </button>
              {pw ? (
                <span
                  role={pw === "ok" ? "status" : "alert"}
                  className={`text-sm font-medium ${pw === "ok" ? "text-ok" : "text-danger"}`}
                >
                  {t(`pw.${pw}`, { min: PASSWORD_MIN })}
                </span>
              ) : null}
            </div>
          </form>

          <section className={card}>
            <h2 className="text-lg font-semibold tracking-[-0.02em]">{t("telegramTitle")}</h2>
            {bindLink ? (
              <>
                <p className="text-sm text-ink-soft">
                  {member.telegramChatId ? t("telegramBound") : t("telegramNotBound")}
                </p>
                <a href={bindLink} target="_blank" rel="noreferrer" className={`${primary} self-start`}>
                  {t("telegramLink")}
                </a>
              </>
            ) : (
              <p className="text-sm text-ink-soft">{t("botMissing")}</p>
            )}
          </section>
        </div>

        <section className={card}>
          <h2 className="text-lg font-semibold tracking-[-0.02em]">{t("templatesTitle")}</h2>
          <p className="text-xs text-ink-soft">
            {t("templateHint", { number: "{number}", company: "{company}" })}
          </p>
          {templates.length ? (
            <ul className="flex flex-col gap-4">
              {templates.map((tpl) => (
                <li key={tpl.id} className="flex flex-col gap-2 border-b border-line pb-4">
                  <form action={updateTemplateAction} className="flex flex-col gap-2">
                    <input type="hidden" name="id" value={tpl.id} />
                    {templateFields(tpl)}
                    <div className="flex gap-3">
                      <button type="submit" className="text-sm font-semibold text-accent hover:underline">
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
            <p className="text-sm text-ink-soft">{t("noTemplates")}</p>
          )}
          <form action={createTemplateAction} className="flex flex-col gap-2">
            {templateFields()}
            <button type="submit" className={`${primary} self-start`}>
              {t("add")}
            </button>
          </form>
        </section>

        <section className={card}>
          <h2 className="text-lg font-semibold tracking-[-0.02em]">{tt("again")}</h2>
          <p className="text-sm text-ink-soft">{tt("againHint")}</p>
          <RestartTour
            label={tt("again")}
            href={locale === routing.defaultLocale ? "/cabinet" : `/${locale}/cabinet`}
          />
        </section>

        <section className={card}>
          <h2 className="text-lg font-semibold tracking-[-0.02em]">{to("settings")}</h2>
          <p className="text-sm text-ink-soft">
            {acceptance
              ? to(acceptance.mine ? "settingsAccepted" : "settingsAcceptedBy", {
                  date: format.dateTime(acceptance.at, { day: "numeric", month: "long", year: "numeric" }),
                  version: OFFER_VERSION.split("-").reverse().join("."),
                  who: acceptance.by,
                })
              : to("version", { version: OFFER_VERSION.split("-").reverse().join(".") })}
          </p>
          <div className="flex flex-wrap items-center gap-4 text-sm">
            <Link href="/offer?for=companies" target="_blank" className="pr font-semibold text-accent hover:underline">
              {to("read")}
            </Link>
            <a
              href={offerPdfPath("companies", locale as OfferLang)}
              target="_blank"
              rel="noopener noreferrer"
              className="pr font-semibold text-ink-soft hover:text-foreground"
            >
              {to("pdf")}
            </a>
          </div>
        </section>
      </div>
    </CabinetShell>
  );
}
