import { IdentityError, type IdentityProvider } from "./types";

/**
 * MyID (биометрия + паспорт через официальное приложение MyID).
 * off — кнопки нет; demo — проверка не выполняется, результат помечается «демо» везде;
 * live — боевой режим, появится после договора с MyID (пока provider_unavailable).
 */
export type MyIdMode = "off" | "demo" | "live";

export interface MyIdInput {
  userId: string;
  /** Код из редиректа MyID (боевой режим). */
  code?: string;
}

export function myIdProvider(mode: MyIdMode): IdentityProvider<MyIdInput> & { mode: MyIdMode } {
  return {
    id: "myid",
    mode,
    available: mode !== "off",
    async verify({ userId }) {
      if (mode === "demo") {
        return {
          provider: "myid",
          // Демо не знает человека: субъект — сам пользователь, ПИНФЛ не запрашиваем и не храним.
          subject: `demo:${userId}`,
          payload: { mode: "demo" },
        };
      }
      // Боевой режим: обмен code на профиль MyID — после договора.
      throw new IdentityError("provider_unavailable");
    },
  };
}
