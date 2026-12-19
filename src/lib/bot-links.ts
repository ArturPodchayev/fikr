/**
 * Полезная нагрузка диплинков бота: `t.me/<bot>?start=<payload>`.
 * Лежит отдельно от обработчиков, чтобы страницы могли собирать ссылку,
 * не затаскивая в себя grammY и БД.
 */

/** Приглашение в кабинет: `cab_<токен приглашения>`. */
export const CABINET_JOIN_PREFIX = "cab_";

/** Вход сотрудника, которого уже пригласили. */
export const CABINET_START_PAYLOAD = "cabinet";

export function botStartLink(bot: string, payload: string): string {
  return `https://t.me/${bot}?start=${payload}`;
}
