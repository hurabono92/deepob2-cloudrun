// Turso(libsql://)는 Prisma CLI의 `migrate deploy`가 직접 지원하지 않고
// (엔진이 libsql: 스킴을 인식하지 못함), Windows에는 Turso CLI도 없어서
// prisma/migrations/*/migration.sql을 순서대로 직접 적용하는 스크립트.
//
// 사용법: DATABASE_URL=... DATABASE_AUTH_TOKEN=... node scripts/migrate-turso.mjs
import { createClient } from "@libsql/client";
import { createHash } from "crypto";
import { readFileSync, readdirSync } from "fs";
import path from "path";

const url = process.env.DATABASE_URL;
const authToken = process.env.DATABASE_AUTH_TOKEN;
if (!url) throw new Error("DATABASE_URL is not set");

const client = createClient({ url, authToken });
const migrationsDir = path.join(process.cwd(), "prisma", "migrations");

await client.execute(`
  CREATE TABLE IF NOT EXISTS "_prisma_migrations" (
    "id" TEXT PRIMARY KEY NOT NULL,
    "checksum" TEXT NOT NULL,
    "finished_at" DATETIME,
    "migration_name" TEXT NOT NULL,
    "logs" TEXT,
    "rolled_back_at" DATETIME,
    "started_at" DATETIME NOT NULL DEFAULT current_timestamp,
    "applied_steps_count" INTEGER UNSIGNED NOT NULL DEFAULT 0
  )
`);

const applied = new Set(
  (await client.execute(`SELECT migration_name FROM "_prisma_migrations"`)).rows.map(
    (r) => r.migration_name
  )
);

const folders = readdirSync(migrationsDir, { withFileTypes: true })
  .filter((d) => d.isDirectory())
  .map((d) => d.name)
  .sort();

for (const folder of folders) {
  if (applied.has(folder)) {
    console.log(`skip (already applied): ${folder}`);
    continue;
  }

  const sqlPath = path.join(migrationsDir, folder, "migration.sql");
  const sql = readFileSync(sqlPath, "utf-8");
  const checksum = createHash("sha256").update(sql).digest("hex");

  const statements = sql
    .split(/;\s*(?:\r?\n|$)/)
    .map((s) => s.trim())
    .filter(Boolean);

  console.log(`applying: ${folder} (${statements.length} statements)`);
  for (const statement of statements) {
    await client.execute(statement);
  }

  const id = crypto.randomUUID();
  await client.execute({
    sql: `INSERT INTO "_prisma_migrations"
      (id, checksum, finished_at, migration_name, applied_steps_count)
      VALUES (?, ?, current_timestamp, ?, ?)`,
    args: [id, checksum, folder, statements.length],
  });
}

console.log("done.");
