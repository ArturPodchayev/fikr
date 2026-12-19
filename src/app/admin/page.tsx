import { Suspense } from "react";
import { connection } from "next/server";
import { redirect } from "next/navigation";
import Link from "next/link";
import { adminAccess, mediaCompanySlugs, superadminIds } from "@/server/admin/access";
import {
  b2bRows,
  botFunnel,
  DAYS,
  moderationSummary,
  optionalBlocks,
  reviewsSummary,
  usersSummary,
  type FunnelDay,
} from "@/server/admin/overview";
import { Bar, Block, Empty, Gate, Name, Num, Row, Table, Tile, ToolShell } from "@/components/tools";

/**
 * /admin — внутренний разбор: пользователи и воронка бота, отзывы, B2B по
 * пилотам, модерация. Доступ по SUPERADMIN_TG_IDS, новых ролей в БД нет.
 * Только агрегаты: телефонов, текстов черновиков и личных сообщений здесь нет.
 */

export default function AdminPage() {
  return (
    <Suspense fallback={<Skeleton />}>
      <Admin />
    </Suspense>
  );
}

function Skeleton() {
  return (
    <div className="light flex min-h-full flex-1 flex-col gap-5 bg-background p-6" aria-hidden>
      <div className="sk h-10 w-64 rounded-2xl" />
      <div className="sk h-32 rounded-3xl" />
      <div className="sk h-72 rounded-3xl" />
    </div>
  );
}

const DASH = "—";

/** Дата и время в Ташкенте: сутки у нас заканчиваются там. */
function when(value: Date | null): string {
  if (!value) return DASH;
  return new Intl.DateTimeFormat("ru", {
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "Asia/Tashkent",
  }).format(value);
}

function day(value: string): string {
  const [y, m, d] = value.split("-");
  return `${d}.${m}.${y.slice(2)}`;
}

const REASONS: Record<string, string> = {
  insult: "оскорбление",
  personal_data: "персональные данные",
  spam: "спам",
  false_info: "неправда",
  other: "другое",
};

async function Admin() {
  await connection();
  const access = await adminAccess();
  // Не вошёл — сразу на вход и обратно сюда, а не в тупик с отказом.
  if (access.status === "anon") redirect(`/ru/me?next=${encodeURIComponent("/admin")}`);
  if (access.status !== "ok") {
    return (
      <Gate
        title="Раздел для команды"
        hint={
          access.status === "denied"
            ? "Вы вошли другим аккаунтом Telegram. Раздел открыт только тем, кто указан в SUPERADMIN_TG_IDS."
            : "Переменная SUPERADMIN_TG_IDS не задана, поэтому раздел закрыт для всех."
        }
        links={[{ href: "/ru/me", label: "Сменить аккаунт" }]}
      />
    );
  }
  const viewer = access.viewer;

  const [users, funnel, reviews, b2b, moderation, extra] = await Promise.all([
    usersSummary(),
    botFunnel(),
    reviewsSummary(),
    b2bRows(),
    moderationSummary(),
    optionalBlocks(),
  ]);

  const num = (value: number) => new Intl.NumberFormat("ru").format(value);
  const share = (part: number, whole: number) =>
    whole ? `${Math.round((part / whole) * 100)}%` : DASH;

  // Пустые дни до первого живого не показываем: четырнадцать прочерков подряд
  // ничего не говорят, а таблицу растягивают на экран.
  const alive = (d: FunnelDay) => Boolean(d.started || d.newUsers || d.published || d.wrote);
  const firstAlive = funnel.findIndex(alive);
  const days = firstAlive < 0 ? funnel : funnel.slice(firstAlive);
  const active = funnel.filter(alive);
  const skipped = funnel.length - days.length;
  const totals = funnel.reduce<FunnelDay>(
    (acc, d) => ({
      day: "",
      started: acc.started + d.started,
      signedUp: acc.signedUp + d.signedUp,
      wrote: acc.wrote + d.wrote,
      published: acc.published + d.published,
      newUsers: acc.newUsers + d.newUsers,
    }),
    { day: "", started: 0, signedUp: 0, wrote: 0, published: 0, newUsers: 0 },
  );
  const peak = Math.max(1, ...funnel.map((d) => d.started));
  const reviewPeak = Math.max(1, ...reviews.byDay.map((d) => d.live + d.imported));
  const firstReviewDay = reviews.byDay.findIndex((d) => d.live || d.imported);
  const reviewDays = firstReviewDay < 0 ? reviews.byDay : reviews.byDay.slice(firstReviewDay);

  return (
    <ToolShell
      title="admin"
      subtitle={`Пользователи, воронка бота, отзывы и пилоты. Время — Ташкент.`}
      viewer={viewer}
      tabs={[
        { href: "/admin", label: "Разбор", active: true },
        // Разбор русский, поэтому и срез рынка открываем по-русски: /media — узбекский.
        { href: "/ru/media", label: "Рынок" },
        { href: "/ru", label: "Сайт" },
      ]}
    >
      <Block n={1} title="Пользователи" hint="Без демо-данных" first>
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <Tile index={0} label="Всего" value={num(users.total)} count={users.total} hint={`+${users.newWeek} за 7 дней`} />
          <Tile
            index={1}
            label="Номер +998"
            value={num(users.phoneUz)}
            count={users.phoneUz}
            hint={`${share(users.phoneUz, users.total)} от всех`}
          />
          <Tile index={2} label="Able ID" value={num(users.able)} count={users.able} hint="биометрия пройдена" />
          <Tile
            index={3}
            label="Написали отзыв"
            value={num(users.withComplaint)}
            count={users.withComplaint}
            tone="brand"
            hint={`${share(users.withComplaint, users.total)} от всех`}
          />
        </div>
        <p className="text-xs leading-relaxed text-ink-faint">
          Из бота пришли {num(users.fromBot)}; оферту приняли {num(users.offerAccepted)}; сегодня
          зарегистрировались {num(users.newToday)}.
        </p>
      </Block>

      <Block
        n={2}
        title={`Воронка бота, ${DAYS} дней`}
        hint="Каждый следующий шаг — подмножество предыдущего"
      >
        {active.length ? (
          <>
            <Table head={["День", "/start", "Номер", "Написал", "Опубликовал", "Новых", "Объём"]} minWidth={620}>
              {days.map((d, i) => (
                <Row key={d.day} index={i}>
                  <Name>{day(d.day)}</Name>
                  <Num dim={!d.started}>{d.started || DASH}</Num>
                  <Num dim={!d.signedUp}>{d.signedUp || DASH}</Num>
                  <Num dim={!d.wrote}>{d.wrote || DASH}</Num>
                  <Num dim={!d.published}>{d.published || DASH}</Num>
                  <Num dim={!d.newUsers}>{d.newUsers || DASH}</Num>
                  <td className="w-[22%] px-2 py-2.5">
                    <Bar share={d.started / peak} title={`${d.started} /start`} track />
                  </td>
                </Row>
              ))}
            </Table>
            <p className="text-xs leading-relaxed text-ink-faint">
              {skipped ? `Первые ${skipped} из ${DAYS} дней пустые — не показываем. ` : ""}
              Итого: /start {num(totals.started)} → номер {num(totals.signedUp)} (
              {share(totals.signedUp, totals.started)}) → написал {num(totals.wrote)} (
              {share(totals.wrote, totals.started)}) → опубликовал {num(totals.published)} (
              {share(totals.published, totals.started)}). Считаем по событиям аналитики: в
              bot_sessions лежит только последний шаг, за прошлые дни по ней ничего не видно.
            </p>
          </>
        ) : (
          <Empty>За {DAYS} дней бот никто не открывал.</Empty>
        )}
      </Block>

      <Block n={3} title="Отзывы" hint="Живые — автор пришёл к нам сам">
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <Tile index={0} label="Живые" value={num(reviews.live)} count={reviews.live} tone="brand" />
          <Tile
            index={1}
            label="Из открытых источников"
            value={num(reviews.imported)}
            count={reviews.imported}
            hint="в рейтинг не идут"
          />
          <Tile
            index={2}
            label="С ответом компании"
            value={num(reviews.answered)}
            count={reviews.answered}
            hint={`${share(reviews.answered, reviews.live + reviews.imported)} от всех`}
          />
          <Tile
            index={3}
            label="Решено автором"
            value={num(reviews.resolved)}
            count={reviews.resolved}
            hint={`голос: ${reviews.voice}, фото: ${reviews.photo}`}
          />
        </div>
        <Table head={["День", "Живые", "Из источников", "Объём"]} minWidth={420}>
          {reviewDays.map((d, i) => (
            <Row key={d.day} index={i}>
              <Name>{day(d.day)}</Name>
              <Num dim={!d.live}>{d.live || DASH}</Num>
              <Num dim={!d.imported}>{d.imported || DASH}</Num>
              <td className="w-[40%] px-2 py-2.5">
                <span className="flex w-full gap-1">
                  <Bar share={d.live / reviewPeak} title={`${d.live} живых`} track />
                  <Bar
                    share={d.imported / reviewPeak}
                    tone="soft"
                    title={`${d.imported} из открытых источников`}
                    track
                  />
                </span>
              </td>
            </Row>
          ))}
        </Table>
        <p className="text-xs leading-relaxed text-ink-faint">
          Дела: {num(reviews.cases)}, сигналы: {num(reviews.signals)}, благодарности:{" "}
          {num(reviews.thanks)}. Скрыто модерацией: {num(reviews.hidden)}. Демо-отзывов в базе:{" "}
          {num(reviews.demo)} — перед реальными пользователями их снимает{" "}
          <code className="rounded bg-surface-soft px-1">npm run demo:clear</code>.
        </p>
      </Block>

      <Block n={4} title="B2B: пилоты и кабинеты" hint="Последний вход — из событий member_logged_in">
        <Table
          head={["Компания", "Сотрудников", "Входили", "Последний вход", "Ответов", "Отзывов", "С ответом"]}
          minWidth={720}
        >
          {b2b.map((row, i) => (
            <Row key={row.slug} index={i}>
              <Name>
                {row.name ? (
                  <Link href={`/company/${row.slug}`} className="pr hover:text-brand">
                    {row.name}
                  </Link>
                ) : (
                  <span className="text-ink-faint">
                    {row.slug} <span className="text-[11px]">· нет в справочнике</span>
                  </span>
                )}
              </Name>
              <Num dim={!row.members}>{row.members || DASH}</Num>
              <Num dim={!row.claimed}>{row.claimed || DASH}</Num>
              <td className="px-2 py-2.5 text-right text-[13px] text-ink-soft">{when(row.lastLogin)}</td>
              <Num dim={!row.responses}>{row.responses || DASH}</Num>
              <Num dim={!row.complaints}>{row.complaints || DASH}</Num>
              <Num dim={!row.answered}>{row.answered || DASH}</Num>
            </Row>
          ))}
        </Table>
      </Block>

      <div className="grid gap-4 lg:grid-cols-2">
        <Block n={5} title="Споры" hint="Жалобы на отзывы, статус «открыт»">
          {moderation.reports.length ? (
            <ul className="flex flex-col divide-y divide-line">
              {moderation.reports.map((r, i) => (
                <li
                  key={`${r.complaintNumber}-${i}`}
                  style={{ "--i": Math.min(i, 8) } as React.CSSProperties}
                  className="rv st flex flex-col gap-1 py-3 first:pt-0 last:pb-0"
                >
                  <p className="flex flex-wrap items-center gap-x-2 text-sm font-bold">
                    <Link href={`/c/${r.complaintNumber}`} className="pr text-brand hover:underline">
                      №{r.complaintNumber}
                    </Link>
                    <span>{r.companyName}</span>
                    <span className="rounded-full bg-danger-soft px-2 py-0.5 text-[11px] font-bold text-danger">
                      {REASONS[r.reason] ?? r.reason}
                    </span>
                    {r.hidden ? (
                      <span className="text-[11px] font-semibold text-ink-faint">уже скрыт</span>
                    ) : null}
                  </p>
                  {r.comment ? <p className="text-xs leading-snug text-ink-soft">{r.comment}</p> : null}
                  <p className="text-[11px] text-ink-faint">{when(r.createdAt)}</p>
                </li>
              ))}
            </ul>
          ) : (
            <Empty>Открытых жалоб на отзывы нет.</Empty>
          )}
        </Block>

        <Block n={6} title="Скрытые отзывы" hint="Последнее действие журнала модерации">
          {moderation.hidden.length ? (
            <ul className="flex flex-col divide-y divide-line">
              {moderation.hidden.map((r, i) => (
                <li
                  key={r.complaintNumber}
                  style={{ "--i": Math.min(i, 8) } as React.CSSProperties}
                  className="rv st flex flex-col gap-1 py-3 first:pt-0 last:pb-0"
                >
                  <p className="flex flex-wrap items-center gap-x-2 text-sm font-bold">
                    <Link href={`/c/${r.complaintNumber}`} className="pr text-brand hover:underline">
                      №{r.complaintNumber}
                    </Link>
                    <span>{r.companyName}</span>
                  </p>
                  <p className="text-[11px] text-ink-faint">
                    {when(r.hiddenAt)}
                    {r.actor ? ` · ${r.actor}` : ""}
                    {r.action ? ` · ${r.action}` : ""}
                  </p>
                </li>
              ))}
            </ul>
          ) : (
            <Empty>Скрытых отзывов нет.</Empty>
          )}
        </Block>
      </div>

      {extra.length ? (
        <Block n={7} title="Кабинет: обратная связь и приглашения" hint="Таблицы соседней ветки">
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            {extra.map((block, i) =>
              block.rows.map((row, j) => (
                <Tile
                  key={`${block.table}-${row.label}`}
                  index={i * 2 + j}
                  label={`${block.table} · ${row.label}`}
                  value={row.value}
                />
              )),
            )}
          </div>
        </Block>
      ) : null}

      <section className="rv rounded-3xl bg-surface-soft p-5 text-xs leading-relaxed text-ink-soft">
        Доступ — по переменной SUPERADMIN_TG_IDS ({superadminIds().length} id), срез рынка открыт
        ещё и компаниям из MEDIA_COMPANY_SLUGS ({mediaCompanySlugs().join(", ") || "пусто"}). Разделы
        только читают базу: ничего нельзя изменить отсюда. Телефоны, тексты черновиков и личные
        сообщения на эту страницу не попадают.
      </section>
    </ToolShell>
  );
}
