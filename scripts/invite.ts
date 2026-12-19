/**
 * Одноразовые приглашения в кабинет компании. Ничего не отправляет —
 * печатает ссылки, их передают сотруднику лично.
 *   npm run invite -- --company=<slug> --n=2 [--role=agent|owner]
 * Ссылка живёт 72 часа и срабатывает один раз; в БД лежит только её sha256,
 * поэтому второй раз напечатать её нельзя.
 */
import { config } from "dotenv";

config({ path: ".env.local" });

function arg(name: string): string | null {
  const prefix = `--${name}=`;
  const found = process.argv.slice(2).find((value) => value.startsWith(prefix));
  return found ? found.slice(prefix.length) : null;
}

async function main() {
  const slug = arg("company");
  const count = Number(arg("n") ?? "1");
  const role = arg("role") === "owner" ? "owner" : "agent";
  if (!slug) throw new Error("Использование: --company=<slug> [--n=2] [--role=agent|owner]");
  if (!Number.isInteger(count) || count < 1 || count > 20) throw new Error("--n: целое от 1 до 20");

  const { eq } = await import("drizzle-orm");
  const { getDb, schema } = await import("../src/server/db/index");
  const { createInvites, INVITE_TTL_HOURS } = await import("../src/server/cabinet/invites");

  const [company] = await getDb()
    .select({ id: schema.companies.id, name: schema.companies.name })
    .from(schema.companies)
    .where(eq(schema.companies.slug, slug));
  if (!company) throw new Error(`Компания ${slug} не найдена`);

  const invites = await createInvites(company.id, { count, role });
  console.log(`${company.name} (${slug}) — ${role}, ссылки живут ${INVITE_TTL_HOURS} ч:`);
  for (const invite of invites) console.log(invite.url);
  process.exit(0);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
