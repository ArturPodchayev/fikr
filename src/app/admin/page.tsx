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
  reviewsSummary,
  usersSummary,
  type FunnelDay,
} from "@/server/admin/overview";
import { adminPulse, recentEvents, recentReviews } from "@/server/admin/pulse";
import { clientEnv } from "@/env";
import { Bar, Block, Empty, Name, Num, Row, Table, Tile } from "@/components/tools";
import { Card, Metric, SectionTitle } from "@/components/cabinet/ui";
import { Action, AdminGate, AdminShell, AdminSkeleton, HourBars, Pill } from "@/components/admin/ui";

/**
 * /admin — внутренний разбор: пользователи и воронка бота, отзывы, B2B по
 * пилотам, модерация. Доступ по SUPERADMIN_TG_IDS, новых ролей в БД нет.
 * Только агрегаты: телефонов, текстов черновиков и личных сообщений здесь нет.
 */

export default function AdminPage() {
  return (
    <Suspense fallback={<AdminSkeleton />}>
      <Admin />
    </Suspense>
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

/** «на 3 больше, чем сутками раньше» — коротко и без процентов от нуля. */
function trend(now: number, before: number): string {
  if (now === before) return before ? "как сутками раньше" : "и сутками раньше не было";
  const diff = Math.abs(now - before);
  return `на ${diff} ${now > before ? "больше" : "меньше"}, чем сутками раньше`;
}

/** Сколько прошло: «5 мин», «3 ч», дальше — дата. */
function ago(value: Date): string {
  const minutes = Math.max(0, Math.round((Date.now() - value.getTime()) / 60_000));
  if (minutes < 1) return "сейчас";
  if (minutes < 60) return `${minutes} мин`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours} ч`;
  return when(value);
}

/** Цвет точки в ленте: зелёное — хорошее, красное — сбой, орхидея — новый отзыв. */
const EVENT_TONE: Record<string, string> = {
  complaint_created: "bg-brand",
  complaint_signal_created: "bg-warn",
  thanks_created: "bg-ok",
  response_posted: "bg-ok",
  complaint_resolved: "bg-ok",
  able_id_verified: "bg-ok",
  member_logged_in: "bg-accent",
  voice_transcription_failed: "bg-danger",
  able_id_failed: "bg-danger",
  complaint_not_resolved: "bg-danger",
  appeal_generated: "bg-warn",
  appeal_sent: "bg-warn",
};

async function Admin() {
  await connection();
  const access = await adminAccess();
  // Не вошёл — сразу на вход и обратно сюда, а не в тупик с отказом.
  if (access.status === "anon") redirect(`/ru/me?next=${encodeURIComponent("/admin")}`);
  if (access.status !== "ok") {
    return (
      <AdminGate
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
  const bot = clientEnv.NEXT_PUBLIC_TELEGRAM_BOT_USERNAME;

  const [pulse, events, latest, users, funnel, reviews, b2b, moderation] = await Promise.all([
    adminPulse(),
    recentEvents(),
    recentReviews(),
    usersSummary(),
    botFunnel(),
    reviewsSummary(),
    b2bRows(),
    moderationSummary(),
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
    <AdminShell
      viewer={viewer}
      sections={[
        { href: "#now", label: "Сейчас" },
        { href: "#companies", label: "Компании" },
        { href: "#funnel", label: "Воронка" },
        { href: "#reviews", label: "Отзывы" },
        { href: "#moderation", label: "Модерация" },
      ]}
      links={[
        { href: "/ru/pulse", label: "Пульс рынка" },
        // Разбор русский, поэтому и срез рынка открываем по-русски.
        { href: "/ru/media", label: "Рынок" },
        { href: "/ru", label: "Сайт" },
        { href: "/ru/cabinet/login", label: "Вход в кабинет" },
      ]}
    >
      <span id="now" className="-mb-4 block h-0 scroll-mt-4 lg:-mb-5" aria-hidden />
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Metric
          accent
          label="Отзывов за сутки"
          value={num(pulse.day)}
          hint="Живые отзывы за последние 24 часа: без демо и без переносов из открытых источников."
          note={trend(pulse.day, pulse.prevDay)}
          noteTone={pulse.day > pulse.prevDay ? "ok" : pulse.day < pulse.prevDay ? "danger" : "neutral"}
          bar={<HourBars values={pulse.hourly} label="Живые отзывы по часам за сутки" />}
        />
        <Metric
          label="Ждут ответа"
          value={num(pulse.waiting)}
          danger={pulse.waitingLong > 0}
          hint="Дела без ответа компании, не скрытые и не закрытые автором."
          note={pulse.waitingLong ? `${num(pulse.waitingLong)} ждут дольше суток` : "никто не ждёт дольше суток"}
          noteTone={pulse.waitingLong ? "danger" : "ok"}
        />
        <Metric
          label="Живые авторы"
          value={num(pulse.authors)}
          hint="Разные люди, которые сами написали отзыв (без демо и переносов)."
          note={`+${num(pulse.authorsDay)} за сутки · всего пользователей ${num(users.total)}`}
        />
        <Metric
          label="Компании со входом"
          value={`${num(pulse.companiesIn)} из ${num(pulse.companiesTotal)}`}
          hint="Кабинеты, в которые хоть раз вошли, из всех заведённых."
          note={`за сутки входили ${num(pulse.companiesInDay)} · ответов ${num(pulse.responsesDay)}`}
          noteTone={pulse.companiesInDay ? "ok" : "neutral"}
        />
      </div>

      <div className="rz grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
        <Action primary href="/ru/pulse" title="Пульс рынка" hint="Экран для сцены: живые плитки" external />
        <Action href="/ru/media" title="Рынок" hint="Срез по всем компаниям" />
        <Action href="/ru/cabinet/login" title="Вход в кабинет" hint="Логин slug@cabinet.fikr.uz" external />
        <Action href="/ru/new" title="Оставить отзыв" hint="Веб-форма, как у клиента" external />
        {bot ? (
          <Action href={`https://t.me/${bot}`} title="Бот" hint={`@${bot}`} external />
        ) : (
          <Action href="/ru" title="Сайт" hint="Главная по-русски" external />
        )}
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card reveal="rz" className="flex flex-col gap-3">
          <SectionTitle hint="Из таблицы analytics_events, без демо. Только имя события, канал и компания.">
            Последние события
          </SectionTitle>
          {events.length ? (
            <ul className="flex flex-col divide-y divide-line">
              {events.map((e) => (
                <li key={e.id} className="flex items-center gap-3 py-2.5 text-sm first:pt-0 last:pb-0">
                  <span
                    aria-hidden
                    className={`size-2 shrink-0 rounded-full ${EVENT_TONE[e.name] ?? "bg-ink-faint"}`}
                  />
                  <span className="min-w-0 flex-1 truncate">
                    <span className="font-semibold">{e.label}</span>
                    {e.company ? <span className="text-ink-soft"> · {e.company}</span> : null}
                    {e.complaintNumber ? (
                      <Link href={`/ru/c/${e.complaintNumber}`} className="text-accent hover:underline">
                        {" "}
                        №{e.complaintNumber}
                      </Link>
                    ) : null}
                  </span>
                  {e.source ? <Pill tone="plain">{e.source}</Pill> : null}
                  <span className="shrink-0 text-xs tabular-nums text-ink-faint">{ago(e.createdAt)}</span>
                </li>
              ))}
            </ul>
          ) : (
            <Empty>Событий пока нет.</Empty>
          )}
        </Card>

        <Card reveal="rz" className="flex flex-col gap-3">
          <SectionTitle hint="Живые отзывы, новые сверху. Текст не показываем — только тему.">
            Последние отзывы
          </SectionTitle>
          {latest.length ? (
            <ul className="flex flex-col divide-y divide-line">
              {latest.map((r) => (
                <li key={r.number} className="flex items-center gap-3 py-2.5 text-sm first:pt-0 last:pb-0">
                  <Link
                    href={`/ru/c/${r.number}`}
                    className="pr shrink-0 font-semibold tabular-nums text-accent hover:underline"
                  >
                    №{r.number}
                  </Link>
                  <span className="min-w-0 flex-1 truncate">
                    <span className="font-semibold">{r.company}</span>
                    {r.title ? <span className="text-ink-soft"> · {r.title}</span> : null}
                  </span>
                  {r.hidden ? (
                    <Pill tone="plain">скрыт</Pill>
                  ) : r.resolved ? (
                    <Pill tone="ok">решено</Pill>
                  ) : r.answered ? (
                    <Pill tone="warn">ответили</Pill>
                  ) : (
                    <Pill tone="danger">ждёт</Pill>
                  )}
                  <span className="shrink-0 text-xs tabular-nums text-ink-faint">{ago(r.createdAt)}</span>
                </li>
              ))}
            </ul>
          ) : (
            <Empty>Живых отзывов пока нет.</Empty>
          )}
        </Card>
      </div>

      <span id="companies" className="-mb-4 block h-0 scroll-mt-4 lg:-mb-5" aria-hidden />
      <Block title="B2B: пилоты и кабинеты" hint="Последний вход — из событий member_logged_in">
        <Table
          head={["Компания", "Сотрудников", "Входили", "Последний вход", "Ответов", "Отзывов", "С ответом"]}
          minWidth={720}
        >
          {b2b.map((row, i) => (
            <Row key={row.slug} index={i}>
              <Name>
                {row.name ? (
                  <Link href={`/company/${row.slug}`} className="pr hover:text-accent">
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

      <span id="funnel" className="-mb-4 block h-0 scroll-mt-4 lg:-mb-5" aria-hidden />
      <Block title="Пользователи" hint="Без демо-данных">
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <Tile index={0} label="Всего" value={num(users.total)} hint={`+${users.newWeek} за 7 дней`} />
          <Tile
            index={1}
            label="Номер +998"
            value={num(users.phoneUz)}
            hint={`${share(users.phoneUz, users.total)} от всех`}
          />
          <Tile index={2} label="Able ID" value={num(users.able)} hint="биометрия пройдена" />
          <Tile
            index={3}
            label="Написали отзыв"
            value={num(users.withComplaint)}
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

      <span id="reviews" className="-mb-4 block h-0 scroll-mt-4 lg:-mb-5" aria-hidden />
      <Block title="Отзывы" hint="Живые — автор пришёл к нам сам">
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <Tile index={0} label="Живые" value={num(reviews.live)} tone="brand" />
          <Tile
            index={1}
            label="Из открытых источников"
            value={num(reviews.imported)}
            hint="в рейтинг не идут"
          />
          <Tile
            index={2}
            label="С ответом компании"
            value={num(reviews.answered)}
            hint={`${share(reviews.answered, reviews.live + reviews.imported)} от всех`}
          />
          <Tile
            index={3}
            label="Решено автором"
            value={num(reviews.resolved)}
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

      <span id="moderation" className="-mb-4 block h-0 scroll-mt-4 lg:-mb-5" aria-hidden />
      <div className="grid gap-4 lg:grid-cols-2">
        <Block title="Споры" hint="Жалобы на отзывы, статус «открыт»">
          {moderation.reports.length ? (
            <ul className="flex flex-col divide-y divide-line">
              {moderation.reports.map((r, i) => (
                <li
                  key={`${r.complaintNumber}-${i}`}
                  className="rv flex flex-col gap-1 py-3 first:pt-0 last:pb-0"
                >
                  <p className="flex flex-wrap items-center gap-x-2 text-sm font-bold">
                    <Link href={`/c/${r.complaintNumber}`} className="pr text-accent hover:underline">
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

        <Block title="Скрытые отзывы" hint="Последнее действие журнала модерации">
          {moderation.hidden.length ? (
            <ul className="flex flex-col divide-y divide-line">
              {moderation.hidden.map((r) => (
                <li
                  key={r.complaintNumber}
                  className="rv flex flex-col gap-1 py-3 first:pt-0 last:pb-0"
                >
                  <p className="flex flex-wrap items-center gap-x-2 text-sm font-bold">
                    <Link href={`/c/${r.complaintNumber}`} className="pr text-accent hover:underline">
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

      <p className="rv px-1 text-xs leading-relaxed text-ink-faint">
        Доступ — по переменной SUPERADMIN_TG_IDS ({superadminIds().length} id), срез рынка открыт
        ещё и компаниям из MEDIA_COMPANY_SLUGS ({mediaCompanySlugs().join(", ") || "пусто"}). Разделы
        только читают базу: ничего нельзя изменить отсюда. Телефоны, тексты черновиков и личные
        сообщения на эту страницу не попадают.
      </p>
    </AdminShell>
  );
}
