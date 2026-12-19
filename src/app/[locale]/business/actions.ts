"use server";

import { normalizeTelegram, sendAccessRequest, MAX_FIELD } from "@/server/business/requests";

/** Заявка компании на доступ в кабинет. Тонкий слой: проверка полей, отправка — в сервисе. */

export interface RequestState {
  status?: "sent";
  error?: "company" | "name" | "telegram" | "limited" | "failed" | "closed";
  company?: string;
  name?: string;
  telegram?: string;
}

function field(form: FormData, key: string): string {
  return String(form.get(key) ?? "").trim().slice(0, MAX_FIELD);
}

export async function requestAccessAction(_prev: RequestState, form: FormData): Promise<RequestState> {
  const company = field(form, "company");
  const name = field(form, "name");
  const telegramRaw = field(form, "telegram");
  const kept: RequestState = { company, name, telegram: telegramRaw };

  // Ловушка для ботов: поле скрыто от людей, заполнено — тихо подтверждаем.
  if (field(form, "website")) return { status: "sent", telegram: telegramRaw };

  if (company.length < 2) return { ...kept, error: "company" };
  if (name.length < 2) return { ...kept, error: "name" };
  const telegram = normalizeTelegram(telegramRaw);
  if (!telegram) return { ...kept, error: "telegram" };

  const result = await sendAccessRequest({ company, name, telegram });
  if (result === "sent") return { status: "sent", telegram };
  return { ...kept, error: result === "unavailable" ? "closed" : result };
}
