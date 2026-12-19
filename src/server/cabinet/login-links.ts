import "server-only";
import { createHash, randomBytes } from "node:crypto";
import { and, eq, isNull, sql } from "drizzle-orm";
import { track } from "@/server/analytics";
import { appUrl } from "@/lib/urls";
import { getDb, schema } from "@/server/db";
import { getMailer } from "@/server/mail";
import { memberById, type CabinetMember } from "./auth";

/**
 * Ссылка-вход на почту: одноразовая, 30 минут. В БД — только sha256 от токена.
 * Почта не настроена (нет RESEND_API_KEY / MAIL_FROM) — вход по почте вообще
 * не предлагается: см. mailEnabled().
 */

export const LINK_TTL_MINUTES = 30;

function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

export function loginLinkUrl(token: string, locale: "uz" | "ru" = "uz", next = ""): string {
  const back = next ? `&next=${encodeURIComponent(next)}` : "";
  return `${appUrl()}/api/auth/cabinet/email?t=${encodeURIComponent(token)}&locale=${locale}${back}`;
}

/**
 * Одноразовый токен входа для сотрудника: тот же механизм, что и у ссылки на
 * почту, но без письма — им пользуется бот во встроенном браузере Telegram.
 */
export async function issueLoginToken(memberId: string): Promise<string> {
  const token = randomBytes(24).toString("base64url");
  await getDb().insert(schema.cabinetLoginLinks).values({
    memberId,
    tokenHash: hashToken(token),
    expiresAt: new Date(Date.now() + LINK_TTL_MINUTES * 60 * 1000),
  });
  return token;
}

/** Ссылка-вход в кабинет из бота. */
export function botLoginUrl(token: string, locale: "uz" | "ru" = "uz"): string {
  return `${appUrl()}/auth/cabinet?t=${encodeURIComponent(token)}&locale=${locale}`;
}

export type SendResult = "sent" | "failed" | "unavailable";

const LETTER = {
  uz: (url: string, company: string) => ({
    subject: `fikrhaq: ${company} kabinetiga kirish`,
    text: `Kabinetga kirish uchun havola (${LINK_TTL_MINUTES} daqiqa ishlaydi, bir marta):\n\n${url}\n\nAgar kirishni so'ramagan bo'lsangiz, bu xatni e'tiborsiz qoldiring.`,
  }),
  ru: (url: string, company: string) => ({
    subject: `fikrhaq: вход в кабинет ${company}`,
    text: `Ссылка для входа в кабинет (работает ${LINK_TTL_MINUTES} минут, один раз):\n\n${url}\n\nЕсли вы не запрашивали вход — просто не открывайте письмо.`,
  }),
};

/**
 * Высылает ссылку-вход сотруднику с такой почтой. Сотрудника с такой почтой
 * нет — возвращаем "sent" и ничего не шлём: по ответу нельзя узнать, кто
 * заведён в кабинете.
 */
export async function sendLoginLink(email: string, locale: "uz" | "ru", next = ""): Promise<SendResult> {
  const mailer = getMailer();
  if (!mailer) return "unavailable";
  const address = email.trim().toLowerCase();
  if (!address || address.length > 200) return "sent";

  const m = schema.businessMembers;
  const [row] = await getDb()
    .select({ id: m.id, companyName: schema.companies.name })
    .from(m)
    .innerJoin(schema.companies, eq(m.companyId, schema.companies.id))
    .where(and(eq(m.email, address), isNull(m.revokedAt)))
    .limit(1);
  if (!row) return "sent";
  return sendTo(row.id, address, row.companyName, locale, next);
}

/** Выписывает ссылку конкретному сотруднику и шлёт письмо. */
export async function sendTo(
  memberId: string,
  email: string,
  companyName: string,
  locale: "uz" | "ru",
  next = "",
): Promise<SendResult> {
  const mailer = getMailer();
  if (!mailer) return "unavailable";
  const token = await issueLoginToken(memberId);
  const letter = LETTER[locale](loginLinkUrl(token, locale, next), companyName);
  const ok = await mailer.send({ to: email, ...letter });
  await track({
    name: ok ? "cabinet_login_link_sent" : "cabinet_login_link_failed",
    anonId: `member:${memberId}`,
    source: "web",
    props: {},
  });
  return ok ? "sent" : "failed";
}

/** Гасит ссылку и отдаёт сотрудника. null — ссылка не найдена, просрочена или уже использована. */
export async function consumeLoginLink(token: string): Promise<CabinetMember | null> {
  if (!token || token.length > 128) return null;
  const links = schema.cabinetLoginLinks;
  const used = await getDb()
    .update(links)
    .set({ usedAt: new Date() })
    .where(
      and(eq(links.tokenHash, hashToken(token)), isNull(links.usedAt), sql`${links.expiresAt} > now()`),
    )
    .returning({ memberId: links.memberId });
  const memberId = used[0]?.memberId;
  return memberId ? memberById(memberId) : null;
}
