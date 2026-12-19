/**
 * Демо-данные через сервисный слой (не сырыми вставками жалоб).
 *   npm run demo:seed   — создать (если демо уже есть — отказ)
 *   npm run demo:clear  — удалить всё с is_demo + их события аналитики и карму
 *
 * Жалобы идут через createComplaint (маска ПДн, без алертов и всплесков),
 * ответы — postCompanyResponse, вердикт и оценка — recordResolution / recordRating.
 * После этого время сдвигается в прошлое (как dev:age), чтобы таймеры были живыми.
 */
import { config } from "dotenv";
config({ path: ".env.local" });

const HOUR = 3_600_000;

async function seed() {
  const { and, eq, inArray, sql } = await import("drizzle-orm");
  const { getDb, schema } = await import("@/server/db");
  const { createComplaint } = await import("@/server/complaints/create");
  const { postCompanyResponse } = await import("@/server/complaints/respond");
  const { recordResolution, recordRating } = await import("@/server/complaints/resolution");
  const { hashPassword, generatePassword } = await import("@/server/auth/password");
  const { DEMO_COMPLAINTS } = await import("./demo-data");
  const db = getDb();

  const [existing] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(schema.complaints)
    .where(eq(schema.complaints.isDemo, true));
  if (existing!.n > 0) {
    console.error(`Демо уже есть (${existing!.n} жалоб). Сначала: npm run demo:clear`);
    process.exit(1);
  }

  const slugs = [...new Set(DEMO_COMPLAINTS.map((d) => d.company))];
  const companies = await db
    .select({ id: schema.companies.id, slug: schema.companies.slug })
    .from(schema.companies)
    .where(inArray(schema.companies.slug, slugs));
  const companyId = new Map(companies.map((c) => [c.slug, c.id]));
  const topics = await db.select({ id: schema.topics.id, slug: schema.topics.slug }).from(schema.topics);
  const topicId = new Map(topics.map((t) => [t.slug, t.id]));

  const memberFor = new Map<string, string>();
  async function demoMember(slug: string): Promise<string> {
    if (!memberFor.has(slug)) {
      const [m] = await db
        .insert(schema.businessMembers)
        .values({
          companyId: companyId.get(slug)!,
          email: `demo+${slug}@demo.fikr.uz`,
          passwordHash: await hashPassword(generatePassword()),
          name: "Demo",
          role: "agent",
          isDemo: true,
        })
        .returning({ id: schema.businessMembers.id });
      memberFor.set(slug, m!.id);
    }
    return memberFor.get(slug)!;
  }

  const now = Date.now();
  const numbers: { number: number; company: string; kind: string }[] = [];

  for (const [i, d] of DEMO_COMPLAINTS.entries()) {
    const cid = companyId.get(d.company);
    if (!cid) throw new Error(`нет компании ${d.company}`);

    const [author] = await db
      .insert(schema.users)
      .values({ firstName: `Demo ${i + 1}`, lang: d.lang, verifiedAt: new Date(), isDemo: true })
      .returning({ id: schema.users.id });

    const created = await createComplaint({
      authorId: author!.id,
      companyId: cid,
      topicId: topicId.get(d.topic) ?? topicId.get("other") ?? null,
      lang: d.lang,
      source: i % 3 === 0 ? "web" : "bot",
      rawText: d.body,
      isDemo: true,
      classification: {
        companySlug: d.company,
        companyConfidence: 0.95,
        candidateSlugs: [d.company],
        topicSlug: d.topic,
        amountUzs: d.amountUzs ?? null,
        urgency: d.urgency,
        riskFlags: { fraud: Boolean(d.fraud), regulator: Boolean(d.regulator), churn: Boolean(d.churn) },
        title: d.title,
        audience: "retail" as const,
        source: "heuristic",
      },
    });

    const createdAt = new Date(now - d.ageHours * HOUR);
    let respondedAt: Date | null = null;
    let verdictAt: Date | null = null;

    if (d.reply) {
      const { messageId } = await postCompanyResponse({
        complaintId: created.id,
        memberId: await demoMember(d.company),
        body: d.reply.body,
        visibility: "public",
      });
      respondedAt = new Date(createdAt.getTime() + d.reply.afterHours * HOUR);
      await db.update(schema.messages).set({ createdAt: respondedAt }).where(eq(schema.messages.id, messageId));
    }
    if (d.verdict && respondedAt) {
      await recordResolution({ complaintId: created.id, userId: author!.id, resolved: d.verdict.resolved, source: "bot" });
      if (d.verdict.rating) {
        await recordRating({ complaintId: created.id, userId: author!.id, rating: d.verdict.rating, source: "bot" });
      }
      verdictAt = new Date(Math.min(now - 60_000, respondedAt.getTime() + d.verdict.afterHours * HOUR));
      await db
        .update(schema.resolutions)
        .set({ updatedAt: verdictAt })
        .where(eq(schema.resolutions.complaintId, created.id));
    }

    // Сдвиг во времени: жалоба «опубликована» ageHours назад.
    await db
      .update(schema.complaints)
      .set({
        createdAt,
        updatedAt: verdictAt ?? respondedAt ?? createdAt,
        firstResponseAt: respondedAt,
        ...(d.verdict?.resolved ? { resolvedAt: verdictAt } : {}),
      })
      .where(eq(schema.complaints.id, created.id));
    await db
      .update(schema.karmaLog)
      .set({ createdAt: verdictAt ?? respondedAt ?? createdAt })
      .where(and(eq(schema.karmaLog.complaintId, created.id)));

    const kind = d.verdict ? (d.verdict.resolved ? "resolved" : "not_resolved") : d.reply ? "answered" : "silent";
    numbers.push({ number: created.number, company: d.company, kind });
  }

  console.table(numbers);
  const base = process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000";
  const pick = (k: string) => numbers.find((n) => n.kind === k);
  for (const k of ["resolved", "not_resolved", "silent"]) {
    const n = pick(k);
    if (n) console.log(`${k}: ${base}/ru/c/${n.number}`);
  }
}

async function clear() {
  const { eq, inArray, or, sql } = await import("drizzle-orm");
  const { getDb, schema } = await import("@/server/db");
  const db = getDb();

  await db.transaction(async (tx) => {
    const complaints = await tx
      .select({ id: schema.complaints.id })
      .from(schema.complaints)
      .where(eq(schema.complaints.isDemo, true));
    const users = await tx.select({ id: schema.users.id }).from(schema.users).where(eq(schema.users.isDemo, true));
    const members = await tx
      .select({ id: schema.businessMembers.id })
      .from(schema.businessMembers)
      .where(eq(schema.businessMembers.isDemo, true));
    const complaintIds = complaints.map((c) => c.id);
    const userIds = users.map((u) => u.id);
    const memberIds = members.map((m) => m.id);

    const conds = [
      userIds.length ? inArray(schema.analyticsEvents.userId, userIds) : undefined,
      complaintIds.length
        ? inArray(sql`${schema.analyticsEvents.props}->>'complaint_id'`, complaintIds)
        : undefined,
      memberIds.length ? inArray(sql`${schema.analyticsEvents.props}->>'member_id'`, memberIds) : undefined,
    ].filter((c) => c !== undefined);
    const events = conds.length
      ? await tx.delete(schema.analyticsEvents).where(or(...conds)).returning({ id: schema.analyticsEvents.id })
      : [];
    // Карма компании — сумма в companies.karma: сначала вычитаем демо-вклад, потом удаляем записи.
    if (complaintIds.length) {
      await tx.execute(sql`
        update ${schema.companies} co set karma = co.karma - k.total
        from (
          select company_id, sum(delta)::int as total from ${schema.karmaLog}
          where complaint_id in (${sql.join(complaintIds.map((id) => sql`${id}::uuid`), sql`, `)})
          group by company_id
        ) k
        where co.id = k.company_id`);
    }
    const karma = complaintIds.length
      ? await tx
          .delete(schema.karmaLog)
          .where(inArray(schema.karmaLog.complaintId, complaintIds))
          .returning({ id: schema.karmaLog.id })
      : [];
    // Сообщения, резолюции, вложения, «у меня тоже», обращения — каскадом.
    if (complaintIds.length) await tx.delete(schema.complaints).where(inArray(schema.complaints.id, complaintIds));
    if (memberIds.length) await tx.delete(schema.businessMembers).where(inArray(schema.businessMembers.id, memberIds));
    if (userIds.length) await tx.delete(schema.users).where(inArray(schema.users.id, userIds));

    console.log(
      `Удалено: жалоб ${complaintIds.length}, авторов ${userIds.length}, сотрудников ${memberIds.length}, событий ${events.length}, записей кармы ${karma.length}`,
    );
  });
}

const command = process.argv[2];
(command === "clear" ? clear() : command === "seed" ? seed() : Promise.reject(new Error("seed | clear")))
  .then(() => process.exit(0))
  .catch((e) => {
    console.error(e);
    process.exit(1);
  });
