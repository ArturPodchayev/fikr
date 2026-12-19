/**
 * Верификация личности за интерфейсом провайдера.
 * Сейчас — telegram_phone, telegram_oidc и able_id (биометрия).
 * Новый провайдер подключается реализацией IdentityProvider, без правок в боте и сайте.
 */

/** telegram_oidc — номер из «Войти через Telegram» (scope phone) на сайте. */
export type IdentityProviderId = "telegram_phone" | "telegram_oidc" | "able_id";

/** Результат успешной проверки: кто подтвердил и что именно. */
export interface VerifiedIdentity {
  provider: IdentityProviderId;
  /** Подтверждённый идентификатор: телефон, ПИНФЛ, внешний id. */
  subject: string;
  phone?: string;
  payload?: Record<string, unknown>;
}

export interface IdentityProvider<Input> {
  readonly id: IdentityProviderId;
  /** false — провайдер ещё не подключён (кнопка «скоро»). */
  readonly available: boolean;
  verify(input: Input): Promise<VerifiedIdentity>;
}

export type IdentityErrorCode =
  | "contact_not_own"
  | "invalid_phone"
  | "provider_unavailable";

export class IdentityError extends Error {
  constructor(readonly code: IdentityErrorCode) {
    super(`identity verification failed: ${code}`);
    this.name = "IdentityError";
  }
}

/** Профиль Telegram, из которого создаётся / обновляется пользователь. */
export interface TelegramProfile {
  telegramId: number;
  username?: string;
  firstName?: string;
  lastName?: string;
  lang: string;
}
