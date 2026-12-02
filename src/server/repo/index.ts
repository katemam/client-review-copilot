import "server-only";
import { env } from "../env";
import { createMemoryRepository } from "./memory";
import { createPostgresRepository } from "./postgres";
import type { Repository } from "./types";

const globalRef = globalThis as unknown as { __crcRepo?: Repository };

/** One repository per server process (survives hot reload in development). */
export function repository(): Repository {
  if (!globalRef.__crcRepo) {
    if (env.dataBackend === "postgres") {
      if (!env.databaseUrl) throw new Error("DATABASE_URL is required when DATA_BACKEND=postgres.");
      globalRef.__crcRepo = createPostgresRepository(env.databaseUrl);
    } else {
      globalRef.__crcRepo = createMemoryRepository();
    }
  }
  return globalRef.__crcRepo;
}
