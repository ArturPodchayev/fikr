import "server-only";
import { and, eq, isNotNull, isNull, ne, or, sql } from "drizzle-orm";
import { isAudience, type Audience } from "@/server/ai/audience";
import { DEFAULT_BOT_LANG, isBotLang, type BotLang } from "@/server/bot/i18n";
import { getDb, schema } from "@/server/db";

/**
 * Сотрудник компании в Telegram. Один вход — один сотрудник: бот узнаёт его по
 * telegram_user_id (личный вход в кабинет) или по telegram_chat_id (чат алертов,
 * привязанный ссылкой). В личке это одно и то же число, поэтому оба годятся и
 * как адрес для уведомления, и как доказательство, что пишет именно он.
 */

export interface StaffMember {
  id: string;
  companyId: string;
  companyName: string;
  /** Личный чат сотрудника: туда шлём уведомления. */
  chatId: number;
  lang: BotLang;
  notifyOff: boolean;
  /** Блок сотрудника: физлица, юрлица или (null) все отзывы компании. */
  defaultAudience: Audience | null;
}

const m = schema.businessMembers;

/** Личный чат сотрудника: id Telegram-входа, иначе привязанный чат (только личный, id > 0). */
const chatIdExpr = sql<number>`coalesce(${m.telegramUserId}, ${m.telegramChatId})`;

/**
 * Язык сотрудника — тот, который он выбрал в боте (users.lang по его Telegram).
 * Не заходил в бота — узбекский по умолчанию, как везде.
 */
const langExpr = sql<string | null>`(
  select ${schema.users.lang} from ${schema.users}
  where ${schema.users.telegramId} = coalesce(${m.telegramUserId}, ${m.telegramChatId})
  limit 1
)`;

function toMember(row: {
  id: string;
  companyId: string;
  companyName: string;
  chatId: number | string | null;
  lang: string | null;
  notifyOff: boolean;
  defaultAudience: string | null;
}): StaffMember {
  return {
    id: row.id,
    companyId: row.companyId,
    companyName: row.companyName,
    chatId: Number(row.chatId),
    lang: isBotLang(row.lang) ? row.lang : DEFAULT_BOT_LANG,
    notifyOff: row.notifyOff,
    defaultAudience: isAudience(row.defaultAudience) ? row.defaultAudience : null,
  };
}

const SELECT = {
  id: m.id,
  companyId: m.companyId,
  companyName: schema.companies.name,
  chatId: chatIdExpr,
  lang: langExpr,
  notifyOff: m.notifyOff,
  defaultAudience: m.defaultAudience,
};

/** Доступ не отозван и есть личный чат — только такому сотруднику бот отвечает. */
const ACTIVE = and(isNull(m.revokedAt), isNotNull(chatIdExpr), ne(chatIdExpr, 0));

/** Сотрудник, который пишет боту. null — этот Telegram в кабинете не заведён. */
export async function staffMemberByTelegram(telegramId: number): Promise<StaffMember | null> {
  const [row] = await getDb()
    .select(SELECT)
    .from(m)
    .innerJoin(schema.companies, eq(m.companyId, schema.companies.id))
    .where(and(ACTIVE, or(eq(m.telegramUserId, telegramId), eq(m.telegramChatId, telegramId))))
    .limit(1);
  return row ? toMember(row) : null;
}

/**
 * Кому слать уведомление о новом отзыве: уведомления включены по умолчанию.
 * У сотрудника с блоком (default_audience) — только отзывы его сегмента;
 * без блока он получает всё, в том числе ещё не размеченные отзывы.
 */
export async function staffRecipients(
  companyId: string,
  audience: Audience | null = null,
): Promise<StaffMember[]> {
  const rows = await getDb()
    .select(SELECT)
    .from(m)
    .innerJoin(schema.companies, eq(m.companyId, schema.companies.id))
    .where(
      and(
        ACTIVE,
        eq(m.companyId, companyId),
        eq(m.notifyOff, false),
        audience
          ? or(isNull(m.defaultAudience), eq(m.defaultAudience, audience))
          : isNull(m.defaultAudience),
      ),
    );
  return rows.map(toMember);
}

/** Блок сотрудника в кабинете: его сегмент отзывов или все. */
export async function setStaffAudience(memberId: string, audience: Audience | null): Promise<void> {
  await getDb().update(m).set({ defaultAudience: audience }).where(eq(m.id, memberId));
}

/** «/notify off» и «/notify on». */
export async function setStaffNotify(memberId: string, on: boolean): Promise<void> {
  await getDb().update(m).set({ notifyOff: !on }).where(eq(m.id, memberId));
}
