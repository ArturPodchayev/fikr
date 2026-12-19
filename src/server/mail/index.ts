import "server-only";
import { serverEnv } from "@/env";

/**
 * Почта за интерфейсом: нужна одной фиче — ссылке-входу в кабинет.
 * Реализация одна (Resend, REST без SDK). Ключа нет — getMailer() возвращает
 * null, и вход по почте в интерфейсе просто не показывается: молчаливых
 * фолбэков и «как будто отправили» здесь нет.
 */

export interface Letter {
  to: string;
  subject: string;
  text: string;
}

export interface Mailer {
  /** true — письмо принято провайдером. false — не ушло, об этом надо сказать пользователю. */
  send(letter: Letter): Promise<boolean>;
}

const API = "https://api.resend.com/emails";

export function getMailer(): Mailer | null {
  const env = serverEnv();
  const key = env.RESEND_API_KEY;
  const from = env.MAIL_FROM;
  if (!key || !from) return null;
  return {
    async send(letter) {
      try {
        const res = await fetch(API, {
          method: "POST",
          headers: { authorization: `Bearer ${key}`, "content-type": "application/json" },
          body: JSON.stringify({
            from,
            to: [letter.to],
            subject: letter.subject,
            text: letter.text,
          }),
          signal: AbortSignal.timeout(10_000),
        });
        if (res.ok) return true;
        console.error(`[mail] send failed: HTTP ${res.status}`, (await res.text()).slice(0, 200));
        return false;
      } catch (error) {
        console.error("[mail] send failed", error);
        return false;
      }
    },
  };
}

/** Настроена ли почта: по этому флагу решаем, показывать ли вход по почте. */
export function mailEnabled(): boolean {
  return getMailer() !== null;
}
