/**
 * Карма компании: растёт за решённые жалобы и хорошие оценки,
 * падает за плохие. Чистые функции — правила видны и тестируемы.
 */

export const KARMA = {
  resolved: 10,
  fastFirstResponse: 3, // первый ответ быстрее 24 часов
} as const;

export function karmaForRating(rating: number): number {
  // 5 → +4, 4 → +2, 3 → 0, 2 → -2, 1 → -4
  return (rating - 3) * 2;
}

export function karmaForFirstResponse(createdAt: Date, respondedAt: Date): number {
  return respondedAt.getTime() - createdAt.getTime() <= 24 * 60 * 60_000
    ? KARMA.fastFirstResponse
    : 0;
}
