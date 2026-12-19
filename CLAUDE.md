# fikr.uz — CLAUDE.md

Контекст проекта и правила для всех, кто пишет код (включая Claude).

## Хакатон

- AI-хакатон **Zero to One**, Ташкент, 18–20 декабря 2026, 48 часов.
- **Сдача: воскресенье 20.12, 14:00.** Заморозка фич: вс 12:00, после — только багфиксы и демо.
- Чекпоинт: суббота 19.12, 14:00.
- Критерии жюри: рабочий продукт с **реальными проверяемыми пользователями** (регистрации, аналитика), качество кода, новизна, презентация.

## Правила (нарушение = дисквалификация)

- Весь код пишется с нуля во время хакатона. Никакого переноса старого кода.
- Репозиторий: `github.com/ArturPodchayev/fikr` (публичный), одна ветка `main`.
- Коммиты **мелкие и частые**, с осмысленными сообщениями (conventional style: `feat:`, `fix:`, `chore:`, `docs:`, `refactor:`). После каждого логического шага: commit + push.
- **НИКОГДА не переписывать историю**: никаких `push --force`, `rebase`, `commit --amend` уже запушенного, `squash`, `reset` опубликованных коммитов. Ошибка исправляется новым коммитом (`git revert` при необходимости).
- **Секреты только в `.env.local` и env Vercel.** `.env*` в `.gitignore` (кроме `.env.example` без значений). Перед коммитом проверять `git diff --cached` на ключи.
- **Только продакшен.** Никаких демо- и dev-режимов у внешних интеграций и никаких молчаливых фолбэков: интеграция либо настроена боевыми ключами и работает, либо выключена и её кнопок нет. Нет ключа — фича не показывается, а не изображается. Единственное исключение — демо-жалобы `npm run demo:seed`: они помечены `is_demo` и плашкой «Демо» на сайте, в рейтинг и статистику не попадают.

## Команда

- **Артур**: вся техника (фронт, бэк, бот, деплой), пишет код вместе с Claude.
- **Саид, Юля**: продукт, питч, тексты, привлечение пользователей, пилотные компании.

## Продукт

fikr.uz — независимая площадка жалоб и отзывов о компаниях Узбекистана.

- Жалоба через Telegram-бота, Mini App или сайт; текстом или голосом; узбекский/русский.
- Жалоба сразу публичная (с автомаской ПДн). Под ней таймер: сколько прошло, ответила ли компания.
- Компания отвечает публично и/или в личку. **Только автор** жмёт «решено» / «ещё нет» и оценивает ответ.
- Молчание 3 дня → готовое обращение в ЦБ в один тап (AI-черновик).
- Рейтинг = доля решённых + скорость ответа (не количество жалоб), с байесовским сглаживанием при малом N.
- Главная: «Что сломалось сейчас» (всплеск за час + «у меня тоже»), поле «расскажите, что случилось», поиск, рейтинг «кто решает лучше», антирейтинг «кто молчит», тренды тем, живая лента, истории решений, «сегодня решено N». UX-ориентир: banki.ru (народный рейтинг).
- Кабинет бизнеса: очередь (новый / в работе / ответили / решено клиентом, срочность, продукт), горящие таймеры и высокий риск (сумма, мошенничество, упоминание регулятора) наверху; дашборды (темы по неделям с событиями, решаемость, время до решения, повторные причины, филиалы/регионы, сравнение с рынком — только агрегаты, причины ухода, месячный PDF); карма бизнеса; шаблоны + tone of voice; AI-черновики; алерты о всплесках в Telegram. Позже: Jira, Bitrix24.
- **Модерация**: автомаска номеров карт, телефонов, паспортов; кнопка «пожаловаться на жалобу»; журнал модерации.

### Отрасли и пилоты

Отрасли — данные (таблица `categories`), не enum: новые добавляются без миграции кода.
Стартовые: `bank`, `payments`, `telecom`, `services` (всё остальное).

Пилоты (реальные люди ответят в кабинете):
- **TBC Bank** — `bank`
- **N12** — ивент-агентство, `services`
- **Insight** — SaaS для маркетинговых исследований, `services`

Остальные компании — из открытых данных (seed).

## Стек

| Слой | Решение |
|---|---|
| App | Next.js (App Router) + TypeScript (strict), Tailwind, shadcn/ui |
| БД | Supabase Postgres; Storage (голосовые); Realtime (живая лента) |
| ORM | Drizzle (node-postgres) + миграции в репо (`drizzle/`) |
| Бот | grammY, webhook `POST /api/telegram` внутри Next.js |
| Mini App | маршрут `/tma`, вход по проверенному `initData` |
| i18n | next-intl; **uz (латиница) по умолчанию**, переключатель на ru |
| AI | Kotib AI — STT (без фолбэков: не вышло — просим текстом); LLM за интерфейсом `src/server/llm` (`LLM_PROVIDER=deepseek\|anthropic\|speko\|none`, по умолчанию DeepSeek) — классификация, черновики ответов, обращение в ЦБ |
| Аналитика | PostHog + своя таблица `analytics_events` + публичная `/stats` |
| Хостинг | Vercel (прод из `main`), сначала `*.vercel.app` |

### Архитектурные правила

- Внешние сервисы — **за интерфейсами** в `src/server/providers/*`, реализация выбирается конфигом:
  - `IdentityProvider` — `telegram_phone` (контакт в боте), `telegram_oidc` (номер из «Войти через Telegram»), `able_id` (биометрия Able ID, `ABLEID_MODE=off|live` + `ABLEID_BASE_URL`, `ABLEID_PROJECT_ID`, `ABLEID_SECRET`; храним только HMAC от ПИНФЛ и факт проверки). Уровень доверия `users.trust_level`: telegram → phone (+998) → able, пересчёт `refreshTrustLevel`.
  - Единый аккаунт по `telegram_id`: бот, сайт (OIDC, cookie `fikr_user`, `/me`) и Mini App (`/tma`, initData) — один пользователь.
  - Кабинет компании: у каждого сотрудника свой вход. Доступ выдаётся одноразовым приглашением на 72 часа (`npm run invite`, вкладка «Команда»), по ссылке сотрудник заводит вход через Telegram (тот же OIDC и тот же redirect_uri, вид входа — в state-cookie) или через ссылку на почту (`src/server/mail`, Resend; без `RESEND_API_KEY`/`MAIL_FROM` вход по почте не показывается). Общий пароль компании — запасной. Отзыв доступа — `business_members.revoked_at`.
  - `SpeechToText` — Kotib AI (`KOTIB_API_KEY`, `kotib-stt`, keyterms: имя + 1–2 варианта произношения, банки первыми по числу отзывов, до 50; до 5 мин и 25 МБ), без фолбэков.
    Транскрипт проходит пост-обработку `src/server/stt/transcript.ts` (звуковой ключ: кириллица = латиница, Левенштейн, «хамкор банк» → `Hamkorbank` + подстановка компании).
    Словарь произношений — `src/server/companies/spoken.ts`: strong (однозначные, лежат и в `company_aliases`) и weak (обычные слова — «Капитал», «Турон» — засчитываются только рядом со словом «банк»). Веб и Mini App шлют WAV (PCM 16 кГц моно) через `/api/stt`; webm не отправляем. Аудио не храним на стороне провайдера.
  - `VisionProvider` (`getVision()`, `src/server/vision`) — только чтение скриншотов/фото: Gemini (`GEMINI_API_KEY`, модель `gemini-3.5-flash-lite`: 2.5-flash закрыт для новых ключей). Упал — фото просто прикладывается.
  - `LlmProvider` (`getLlm()` → `completeText` / `completeJson(zodSchema)`, null = фолбэк) — DeepSeek (OpenAI-совместимый, JSON mode), Anthropic, Speko (`/v1/complete`, SSE, JSON промптом). Без ключа — эвристики и шаблоны.
- Нет cron: таймеры и «молчит 3 дня» считаются при чтении; детектор всплесков запускается после каждой новой жалобы.
- Бизнес-логика в `src/server/*` (чистые функции, тестируемы), роуты/страницы тонкие.
- Все env читаются через `src/env.ts` (zod-валидация). Код не должен падать без опциональных ключей (PostHog, Speko, LLM) — деградирует в no-op.
- Каждое значимое действие пользователя → событие аналитики (`track()` пишет и в PostHog, и в `analytics_events`). Имена событий: `snake_case`, `объект_действие` (`user_registered`, `complaint_created`, `complaint_resolved`, `response_posted`, `me_too_clicked`, `appeal_generated`).
- Тексты UI — только через словари i18n (`messages/uz.json`, `messages/ru.json`), без хардкода.

## Схема БД (кратко)

- `users`, `identity_verifications` (provider, verified_at, payload)
- `categories`, `companies`, `company_aliases`, `branches`, `products`, `topics`
- `business_members` (личный вход: `telegram_user_id`, `email`; общий пароль — запасной), `cabinet_invites` (одноразовые приглашения, 72 ч), `cabinet_login_links` (ссылка-вход на почту, 30 мин), `cabinet_feedback`
- `company_settings` (tone of voice, порог алертов), `response_templates`, `company_events`, `karma_log`
- `complaints` (статус, срочность, risk_flags, source, voice/transcript, first_response_at, resolved_at)
- `messages` (public/private, user/company, from_ai_draft)
- `resolutions` (только автор: resolved, rating, comment)
- `incidents`, `me_too`, `regulator_appeals`
- `moderation_reports`, `moderation_log`
- `analytics_events`
- Представление `company_stats` — рейтинг.

## Этапы

0. **Сейчас**: репо, каркас, деплой на Vercel, Supabase, PostHog, бот «привет» → живая ссылка.
1. **MVP к утру субботы**: seed, вход через Telegram + телефон, жалоба (сайт + бот, текст), страница жалобы с таймером, «решено»/оценка, рейтинг, кабинет (очередь + ответ), аналитика, автомаска.
2. **Чекпоинт сб 14:00**: голос, AI-классификация, полная главная, AI-черновики, обращение в ЦБ, Mini App, алерты, модерация.
3. **Полировка к вс 14:00**: дашборды, карма, PDF, `/stats`, uz/ru, мобильная версия, демо.

Резать первыми: Jira/Bitrix, филиалы/регионы, PDF (→ print-страница), сравнение с рынком.

## Грабли окружения (проверено)

- **Next.js 16.5**: API отличаются от привычных — сверяться с `node_modules/next/dist/docs/`. `middleware` переименован в `src/proxy.ts`. Включён `cacheComponents`: GET route handlers пререндерятся, если не вызвать `await connection()`; `params` — Promise; для `[locale]` нужен `generateStaticParams` + `setRequestLocale`.
- **Драйвер БД — `pg` (node-postgres), не postgres.js**: postgres.js дописывает запрос в сокет через `setImmediate`, Next 16 подменяет его во время рендера → запросы висели в `ClientRead`. Пул `max: 10`, один на процесс (globalThis); DATABASE_URL — pooler 6543, DIRECT_URL — только миграции.
- **vitest на Windows**: запускать из пути с заглавной `C:` (`cd "C:/Projects/fekr"`). Из `c:\...` модули раннера грузятся дважды → `Cannot read properties of undefined (reading 'config')`.
- **i18n**: next-intl, `localePrefix: "as-needed"` — uz на `/`, ru на `/ru`. Ключи типизированы по `messages/uz.json`: новый ключ добавлять в оба файла. **Апостроф в узбекском — только обычный `'`** (o'z, to'lov); модификатор ʻ (U+02BB) не ставить нигде: ни в словарях, ни в текстах бота, ни в seed.

## Speko (STT), по докам docs.speko.ai

- Шлюз к провайдерам (ElevenLabs, OpenAI и др.), `Authorization: Bearer <key>`.
- (A) `POST https://api.speko.dev/v1/transcribe` — сырые байты аудио, заголовок `x-speko-intent: {"language":"uz"}`; SDK `@spekoai/sdk`. Поддержка OGG не подтверждена — проверить первым делом.
- (B) `POST https://router.speko.dev/v1/stt/transcriptions/jobs` — multipart (`request` JSON, затем `audio`), OGG/Opus принимается, нужен `Idempotency-Key`, далее polling.
- Узбекский маршрутизируется на ElevenLabs Scribe / OpenAI transcribe, замеров качества у Speko нет. Фолбэк — тот же ключ с закреплённым другим провайдером (`x-speko-constraints`), затем отдельный STT за интерфейсом `SpeechToText`.

## Бот (src/server/bot)

- Состояние диалога — только в Postgres (`bot_sessions`, адаптер grammY). Webhook (`/api/telegram`) и long polling (`npm run bot:dev`) — один код.
- AI-арбитр: `ai/complaint-kind.ts` (`decideKind`: case / signal / чего не хватает — бот переспрашивает один раз; сигналы только в инцидентах, не в ленте, очереди и рейтинге), `ai/reply-check.ts` (`replyVerdict`: substantive / clarification / formal, `messages.check`), `ai/promise.ts` (`promiseState` при чтении: pending / overdue / kept / broken). Перед любым вызовом LLM текст проходит `maskPii`.
- Бизнес-логика в сервисах (`src/server/complaints`, `incidents`, `identity`, `ai`, `stt`), бот — тонкий слой. Права «только автор» проверяются в сервисах, не в боте.
- callback_data — только через `bot/callbacks.ts` (кодек + валидация, ≤ 64 байт).
- Скрипты вне Next запускать с `tsx --conditions=react-server` (иначе падает `server-only`); в vitest `server-only` подменён заглушкой.
- События аналитики: `bot_started`, `signup`, `user_reverified`, `complaint_classified`, `complaint_company_corrected`, `complaint_topic_corrected`, `complaint_screenshot_read`, `voice_transcribed`, `voice_transcription_failed`, `complaint_photo_attached`, `complaint_created`, `complaint_signal_created`, `thanks_created`, `complaint_draft_cancelled`, `my_complaints_opened`, `now_opened`, `me_too_clicked`, `incident_opened`, `response_posted`, `reply_checked`, `reply_label_disputed`, `promise_set`, `promise_kept`, `promise_broken`, `complaint_resolved`, `complaint_not_resolved`, `complaint_rated`, `complaint_clarified`, `complaint_shared`, `appeal_offered`, `appeal_generated`, `appeal_sent`, `user_logged_in`, `able_id_started`, `able_id_verified`, `able_id_failed`.

## Команды

```bash
npm run dev          # локально
npm run build        # проверка перед push
npm run lint
npm run typecheck    # next typegen + tsc
npm test             # vitest (из пути C:/...)
npm run db:generate  # drizzle-kit generate
npm run db:migrate   # применить миграции (DIRECT_URL)
npm run db:seed      # справочники и компании, идемпотентно
npm run bot:webhook -- https://<deploy>.vercel.app
npm run bot:dev      # бот локально (long polling, снимает webhook!)
npm run storage:setup                     # приватный бакет Supabase
npm run stt:check -- sample.ogg uz        # сравнить STT-провайдеров на голосовом
npm run llm:check -- "текст жалобы"       # классификация + обращение текущим LLM_PROVIDER
npm run able:check -- <pinfl> <DD.MM.YYYY>  # Able ID: создать dev-сессию, напечатать fullUrl (ПИНФЛ не логируем)
npm run vision:check -- a.jpg b.png       # скриншот → текст (Gemini) → жалоба (DeepSeek)
npm run member:create -- <slug> <email> [chat-id]   # сотрудник компании + чат алертов
npm run invite -- --company=<slug> --n=2            # одноразовые ссылки-приглашения в кабинет (печатает, не отправляет)
npm run dev:respond -- <номер> "ответ" [--private]  # ответ компании (тест уведомлений)
npm run dev:age -- <номер> 3                        # «состарить» жалобу (тест обращения в ЦБ)
npm run demo:seed                                   # 18 демо-жалоб (is_demo, плашка «Демо» на сайте)
npm run demo:clear                                  # удалить ВСЁ демо перед запуском реальных пользователей
npm run companies:aliases [-- --dry]                # варианты произношения компаний в справочник (идемпотентно)
npm run companies:import                            # банки из data/fikr_companies_uz.json + кабинеты (логины → data/cabinet-credentials.local.csv, не в git)
```
