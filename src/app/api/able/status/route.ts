import { connection } from "next/server";
import { ableAttemptView, latestAbleAttempt } from "@/server/identity/able-id";
import { getCurrentUser } from "@/server/users/auth";

/** Статус последней попытки Able ID текущего пользователя (для опроса со страниц результата). */
export async function GET() {
  await connection();
  const user = await getCurrentUser();
  if (!user) return Response.json({ status: "anonymous" }, { status: 401 });

  const attempt = await latestAbleAttempt(user.id);
  if (!attempt) return Response.json({ status: "none" });

  const view = ableAttemptView(attempt, new Date());
  return Response.json({ status: view.status, error: view.error });
}
