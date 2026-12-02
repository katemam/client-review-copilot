/**
 * Applies SQL migrations in order, once each. Usage: DATABASE_URL=... npm run db:setup
 * Prefers a direct (unpooled) connection when the hosting integration provides one.
 * With --if-configured it does nothing when no database is configured (used before every build).
 */
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import postgres from "postgres";

const url = process.env.DATABASE_URL_UNPOOLED || process.env.POSTGRES_URL_NON_POOLING
  || process.env.DATABASE_URL || process.env.POSTGRES_URL;
if (!url) {
  if (process.argv.includes("--if-configured")) {
    console.log("No database configured; skipping migrations.");
    process.exit(0);
  }
  console.error("DATABASE_URL is not set.");
  process.exit(1);
}

const sql = postgres(url, { prepare: false, max: 1, onnotice: () => {} });
const dir = join(process.cwd(), "db", "migrations");

try {
  await sql`create table if not exists schema_migrations (name text primary key, applied_at timestamptz not null default now())`;
  await sql`alter table schema_migrations enable row level security`;
  const applied = new Set((await sql`select name from schema_migrations`).map((r) => r.name as string));

  for (const file of readdirSync(dir).filter((f) => f.endsWith(".sql")).sort()) {
    if (applied.has(file)) {
      console.log(`  skip   ${file}`);
      continue;
    }
    await sql.begin(async (tx) => {
      await tx.unsafe(readFileSync(join(dir, file), "utf8"));
      await tx`insert into schema_migrations (name) values (${file})`;
    });
    console.log(`  apply  ${file}`);
  }
  console.log("Database is up to date.");
} finally {
  await sql.end();
}
