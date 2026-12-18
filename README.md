# fikr.uz

Независимая площадка жалоб и отзывов о компаниях Узбекистана. Жалоба публична, у неё есть таймер ответа компании, а рейтинг считается по доле **решённых** жалоб и скорости ответа. Отметить «решено» может только автор.

Проект делается на AI-хакатоне **Zero to One** (Ташкент, 18–20 декабря 2026).

## Стек

Next.js 16 (App Router, TypeScript) · Supabase Postgres + Drizzle · grammY (Telegram-бот, webhook) · PostHog · Vercel

## Локальный запуск

```bash
npm install
cp .env.example .env.local   # заполнить ключи
npm run db:migrate
npm run dev
```

Регистрация webhook бота на деплой:

```bash
npm run bot:webhook -- https://<deployment>.vercel.app
```

Проверка состояния: `GET /api/health`.
