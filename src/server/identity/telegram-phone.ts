import { IdentityError, type IdentityProvider } from "./types";

export interface TelegramContactInput {
  /** from.id отправителя сообщения */
  fromId: number;
  contact: { user_id?: number; phone_number: string };
}

/** Приводит номер к виду +998XXXXXXXXX (или +<цифры> для иностранных). */
export function normalizePhone(raw: string): string | null {
  const digits = raw.replace(/\D/g, "");
  if (digits.length < 9 || digits.length > 15) return null;
  if (digits.length === 9) return `+998${digits}`;
  return `+${digits}`;
}

/**
 * Телефон из Telegram-контакта. Засчитываем только собственный контакт:
 * contact.user_id должен совпадать с отправителем, иначе можно «подтвердиться» чужим номером.
 */
export const telegramPhoneProvider: IdentityProvider<TelegramContactInput> = {
  id: "telegram_phone",
  available: true,
  async verify({ fromId, contact }) {
    if (contact.user_id === undefined || contact.user_id !== fromId) {
      throw new IdentityError("contact_not_own");
    }
    const phone = normalizePhone(contact.phone_number);
    if (!phone) throw new IdentityError("invalid_phone");
    return {
      provider: "telegram_phone",
      subject: phone,
      phone,
      payload: { telegram_user_id: fromId },
    };
  },
};
