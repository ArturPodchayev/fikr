import { Suspense } from "react";
import { connection } from "next/server";
import { getFormatter, getTranslations, setRequestLocale } from "next-intl/server";
import { CabinetShell, CabinetSkeleton } from "@/components/cabinet/shell";
import { InvitePanel } from "@/components/cabinet/team-panel";
import { revokeInviteAction, revokeMemberAction, setMemberAudienceAction } from "../actions";
import { INVITE_TTL_HOURS, INVITES_ENABLED, listInvites, listTeam } from "@/server/cabinet/invites";
import { redirect } from "@/i18n/navigation";
import { audienceFromQuery } from "@/server/ai/audience";
import { requireMember, toLocale } from "../guard";

type Props = PageProps<"/[locale]/cabinet/team">;

export default function TeamPage(props: Props) {
  return (
    <Suspense fallback={<CabinetSkeleton />}>
      <Team {...props} />
    </Suspense>
  );
}

/**
 * Команда компании: у каждого сотрудника свой вход (Telegram или почта),
 * выданный одноразовым приглашением. Приглашать и отзывать может администратор.
 */
async function Team({ params, searchParams }: Props) {
  const locale = toLocale((await params).locale);
  setRequestLocale(locale);
  await connection();
  const member = await requireMember(locale);
  // Один аккаунт на компанию: команды нет, блок отзывов — в настройках.
  if (!INVITES_ENABLED) redirect({ href: "/cabinet/settings", locale });
  const audience = audienceFromQuery((await searchParams).aud, member.defaultAudience);

  const [team, invites] = await Promise.all([
    listTeam(member),
    member.role === "owner" ? listInvites(member.companyId) : Promise.resolve([]),
  ]);

  const t = await getTranslations("cabinet.team");
  const tr = await getTranslations("cabinet.role");
  const ta = await getTranslations("cabinet.audience");
  const format = await getFormatter();
  const when = (date: Date) => format.dateTime(date, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

  return (
    <CabinetShell member={member} active="team" title={t("title")} subtitle={t("subtitle")} audience={audience}>
      <div data-tour="team">
        {member.role === "owner" ? (
          <InvitePanel hours={INVITE_TTL_HOURS} />
        ) : (
          <p className="rounded-[12px] bg-surface-soft p-5 text-sm text-ink-soft">{t("ownerOnly")}</p>
        )}
      </div>

      <section className="rv flex flex-col gap-3 rounded-[12px] border border-line bg-surface p-5">
        <h2 className="text-lg font-semibold tracking-[-0.02em]">{t("membersTitle")}</h2>
        <ul className="flex flex-col divide-y divide-line">
          {team.map((row) => (
            <li key={row.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 py-3 first:pt-0 last:pb-0">
              <span className="flex min-w-0 flex-1 flex-col leading-tight">
                <span className="text-sm font-semibold">
                  {row.displayName}
                  {row.isSelf ? <span className="ml-2 text-xs font-semibold text-ink-faint">({t("you")})</span> : null}
                </span>
                <span className="flex flex-wrap items-center gap-x-2 text-xs text-ink-faint">
                  <span className="font-semibold text-ink-soft">{tr(row.role)}</span>
                  {row.hasTelegram ? <span>{t("viaTelegram")}</span> : null}
                  {row.hasPassword ? <span>{t("viaPassword")}</span> : null}
                  <span>{row.lastLoginAt ? t("lastLogin", { date: when(row.lastLoginAt) }) : t("never")}</span>
                </span>
              </span>
              {member.role === "owner" || row.isSelf ? (
                <form action={setMemberAudienceAction} className="flex items-center gap-1">
                  <input type="hidden" name="id" value={row.id} />
                  <span className="mr-1 text-xs font-semibold text-ink-faint">{t("audience")}</span>
                  {(["retail", "business", "all"] as const).map((value) => {
                    const on = (row.defaultAudience ?? "all") === value;
                    return (
                      <button
                        key={value}
                        type="submit"
                        name="audience"
                        value={value}
                        aria-pressed={on}
                        className={`pr rounded-[10px] px-2.5 py-1 text-xs font-semibold transition-colors ${
                          on ? "bg-surface-soft font-semibold text-foreground" : "text-ink-soft hover:bg-surface-soft"
                        }`}
                      >
                        {ta(value)}
                      </button>
                    );
                  })}
                </form>
              ) : null}
              {member.role === "owner" && !row.isSelf ? (
                <form action={revokeMemberAction}>
                  <input type="hidden" name="id" value={row.id} />
                  <button type="submit" className="pr text-sm font-semibold text-ink-faint hover:text-danger">
                    {t("revoke")}
                  </button>
                </form>
              ) : null}
            </li>
          ))}
        </ul>
      </section>

      {member.role === "owner" ? (
        <section className="rv flex flex-col gap-3 rounded-[12px] border border-line bg-surface p-5">
          <h2 className="text-lg font-semibold tracking-[-0.02em]">{t("pendingTitle")}</h2>
          {invites.length ? (
            <ul className="flex flex-col divide-y divide-line">
              {invites.map((invite) => (
                <li key={invite.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 py-3 first:pt-0 last:pb-0">
                  <span className="flex min-w-0 flex-1 flex-col leading-tight">
                    <span className="text-sm font-semibold">{t("pendingOne", { role: tr(invite.role) })}</span>
                    <span className="text-xs text-ink-faint">{t("until", { date: when(invite.expiresAt) })}</span>
                  </span>
                  <form action={revokeInviteAction}>
                    <input type="hidden" name="id" value={invite.id} />
                    <button type="submit" className="pr text-sm font-semibold text-ink-faint hover:text-danger">
                      {t("revokeInvite")}
                    </button>
                  </form>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-ink-faint">{t("pendingEmpty")}</p>
          )}
        </section>
      ) : null}
    </CabinetShell>
  );
}
