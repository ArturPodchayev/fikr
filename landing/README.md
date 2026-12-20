# landing.fikrhaq.uz

Отдельный промо-лендинг fikrhaq для презентации. Один статический `index.html`:
чистый CSS и JS, без сборки и зависимостей (шрифт Onest — Google Fonts).

- Контент виден без JS (анимации включаются классом `html.js`).
- `prefers-reduced-motion` выключает все анимации, частицы и курсор.
- Все кнопки ведут на www.fikrhaq.uz и в бота @fikrhaqbot.
- Примеры отзывов и экран кабинета — иллюстрации с условными названиями.

Деплой: отдельный проект Vercel `fikrhaq-landing`, Root Directory = `landing`,
без framework и build-команды. Основной проект `fikr` этот каталог не трогает.

Локально: `npx serve landing` или просто открыть файл в браузере.
