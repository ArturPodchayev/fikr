import "server-only";
import { serverEnv } from "@/env";
import { track } from "@/server/analytics";
import { addVerification, IdentityError, myIdProvider } from "@/server/identity";

export function currentMyId() {
  return myIdProvider(serverEnv().MYID_MODE ?? "demo");
}

/** MyID для вошедшего пользователя. false — провайдер недоступен (live до договора, off). */
export async function verifyWithMyId(userId: string, code?: string): Promise<boolean> {
  const provider = currentMyId();
  if (!provider.available) return false;
  try {
    const identity = await provider.verify({ userId, code });
    await addVerification(userId, identity);
    await track({ name: "myid_verified", userId, source: "web", props: { mode: provider.mode } });
    return true;
  } catch (error) {
    if (error instanceof IdentityError) return false;
    throw error;
  }
}
