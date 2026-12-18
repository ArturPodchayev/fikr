/**
 * Создаёт приватный бакет для голосовых и фото чеков.
 *   npm run storage:setup
 */
import { config } from "dotenv";

config({ path: ".env.local" });

async function main() {
  const { ensureBucket } = await import("../src/server/storage/index");
  console.log("bucket:", await ensureBucket());
  process.exit(0);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
