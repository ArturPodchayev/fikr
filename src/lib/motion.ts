/**
 * Классы появления. Первые элементы списка анимируются сразу средствами CSS:
 * ждать гидратации нельзя, иначе первый экран рисуется позже и LCP хуже.
 * Остальные ждут появления в экране (RevealWatcher ставит data-in).
 */

/** Сколько первых элементов анимируются без JS. */
export const EAGER_ITEMS = 3;

/** Каскад дольше восьмого элемента не растягиваем. */
export const MAX_STEP = 8;

export function enterClass(index: number, eager = EAGER_ITEMS): string {
  return index < eager ? "rz st" : "rv st";
}

export function stepIndex(index: number): number {
  return Math.min(index, MAX_STEP);
}
