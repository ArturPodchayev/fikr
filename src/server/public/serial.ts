import "server-only";

let tail: Promise<unknown> = Promise.resolve();

/**
 * Выполняет чтения из БД по одному на процесс.
 *
 * Почему: postgres.js (max: 1) конвейеризует параллельные запросы на одном соединении
 * и дописывает их в сокет через setImmediate, а Next.js 16 во время рендера
 * перехватывает setImmediate (fast-set-immediate). Несколько параллельных запросов
 * из соседних <Suspense> иногда навсегда «вешали» соединение (pg: ClientRead),
 * после чего зависали все запросы процесса. Последовательно — стабильно.
 * Не вкладывать: serial внутри serial = взаимная блокировка.
 */
export function serial<T>(fn: () => PromiseLike<T>): Promise<T> {
  const run = tail.then(fn, fn);
  tail = run.catch(() => undefined);
  return run;
}
