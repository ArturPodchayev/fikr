/**
 * Скриншоты всех экранов: ДО/ПОСЛЕ редизайна.
 *   npx tsx --conditions=react-server scripts/_tmp-shots.ts <before|after> [base]
 * Публичные страницы, /me (кука автора #21), кабинет avo-bank (логин формой).
 */
import { readFileSync, mkdirSync } from "node:fs";
import { config } from "dotenv";

config({ path: ".env.local" });

const stage = process.argv[2] ?? "before";
const BASE = process.argv[3] ?? "http://localhost:3000";
const OUT = `screenshots/${stage}`;

const VIEWPORTS = {
  desktop: { width: 1440, height: 900 },
  mobile: { width: 390, height: 844 },
} as const;

async function main() {
  const { chromium } = await import("playwright");
  const { getDb, schema } = await import("@/server/db");
  const { eq } = await import("drizzle-orm");
  const { signUserSession } = await import("@/server/auth/tokens");
  const { sessionSecret } = await import("@/server/auth/secret");

  // Кука пользователя сайта — автор жалобы #21.
  const [c21] = await getDb()
    .select({ authorId: schema.complaints.authorId })
    .from(schema.complaints)
    .where(eq(schema.complaints.number, 21));
  const userCookie = c21
    ? signUserSession(c21.authorId, Math.floor(Date.now() / 1000) + 3600, sessionSecret())
    : null;

  // Пароль кабинета avo-bank из локального CSV (в логи не выводим).
  const csv = readFileSync("data/cabinet-credentials.local.csv", "utf8").split(/\r?\n/);
  const avo = csv.find((l) => l.startsWith("avo-bank,"))?.split(",");
  const cabinetPassword = avo?.[avo.length - 1]?.trim();

  mkdirSync(OUT, { recursive: true });
  const browser = await chromium.launch();

  const publicPages: [string, string][] = [
    ["home", "/"],
    ["banks", "/banks"],
    ["company-avo", "/company/avo-bank"],
    ["complaint-21", "/c/21"],
    ["stats", "/stats"],
    ["tma", "/tma"],
  ];
  const cabinetPages: [string, string][] = [
    ["cabinet-queue", "/cabinet"],
    ["cabinet-c21", "/cabinet/c/21"],
    ["cabinet-analytics", "/cabinet/analytics"],
  ];

  for (const [vpName, viewport] of Object.entries(VIEWPORTS)) {
   for (const ctxLocale of ["uz", "ru"] as const) {
    // Accept-Language должен совпадать с локалью пути, иначе proxy уводит на /ru.
    const ctx = await browser.newContext({ viewport, locale: ctxLocale === "ru" ? "ru-RU" : "uz-UZ" });
    if (userCookie)
      await ctx.addCookies([{ name: "fikr_user", value: userCookie, url: BASE }]);

    // Кабинет: входим один раз на контекст.
    let cabinetOk = false;
    if (cabinetPassword) {
      const page = await ctx.newPage();
      try {
        await page.goto(`${BASE}${ctxLocale === "ru" ? "/ru" : ""}/cabinet/login`, { waitUntil: "load", timeout: 45000 });
        await page.fill('input[name="email"]', "avo-bank@cabinet.fikr.uz");
        await page.fill('input[name="password"]', cabinetPassword);
        await Promise.all([
          page.waitForURL(/\/cabinet(?!\/login)/, { timeout: 30000 }),
          page.click('button[type="submit"]'),
        ]);
        cabinetOk = true;
      } catch (e) {
        console.error(`cabinet login failed (${vpName}):`, (e as Error).message);
      }
      await page.close();
    }

    const page = await ctx.newPage();
    const shoot = async (name: string, path: string, locale: "uz" | "ru") => {
      if (locale !== ctxLocale) return;
      const url = `${BASE}${locale === "ru" ? `/ru${path === "/" ? "" : path}` : path}`;
      try {
        await page.goto(url, { waitUntil: "networkidle", timeout: 60000 });
        await page.waitForTimeout(400);
        await page.screenshot({ path: `${OUT}/${name}-${locale}-${vpName}.png`, fullPage: true });
        console.log(`ok ${name}-${locale}-${vpName}`);
      } catch (e) {
        console.error(`FAIL ${name}-${locale}-${vpName}: ${(e as Error).message.split("\n")[0]}`);
      }
    };

    for (const [name, path] of publicPages) {
      await shoot(name, path, "uz");
      await shoot(name, path, "ru");
    }
    if (userCookie) {
      await shoot("me", "/me", "uz");
      await shoot("me", "/me", "ru");
    }
    if (cabinetOk)
      for (const [name, path] of cabinetPages) {
        await shoot(name, path, "uz");
        await shoot(name, path, "ru");
      }
    await ctx.close();
   }
  }

  await browser.close();
  console.log(`done → ${OUT}`);
  process.exit(0);
}

main();
