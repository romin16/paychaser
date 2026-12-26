import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import pg from "pg";

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) {
  console.error("Missing DATABASE_URL. Set DATABASE_URL in your environment and re-run.");
  process.exit(1);
}

function isLocalDatabaseUrl(connectionString) {
  try {
    const { hostname } = new URL(connectionString);
    return (
      hostname === "localhost" ||
      hostname === "127.0.0.1" ||
      hostname === "::1" ||
      hostname === "[::1]"
    );
  } catch {
    return false;
  }
}

function getSslConfig(connectionString) {
  if (isLocalDatabaseUrl(connectionString)) {
    return undefined;
  }
  const rawCa = process.env.DATABASE_CA_CERT?.trim();
  if (rawCa) {
    return {
      rejectUnauthorized: true,
      ca: rawCa.replace(/\\n/g, "\n"),
    };
  }
  return { rejectUnauthorized: true };
}

const schemaPath = resolve(process.cwd(), "sql/001_schema.sql");
const seedPath = resolve(process.cwd(), "sql/002_seed.sql");

const client = new pg.Client({
  connectionString: databaseUrl,
  ssl: getSslConfig(databaseUrl),
});

try {
  await client.connect();
  console.log("Applying sql/001_schema.sql...");
  await client.query(await readFile(schemaPath, "utf8"));
  console.log("Applying sql/002_seed.sql...");
  await client.query(await readFile(seedPath, "utf8"));
  const { rows } = await client.query(
    "SELECT status, COUNT(*)::int AS count FROM invoices GROUP BY status ORDER BY status"
  );
  console.log("Seed complete. Invoices by status:");
  console.table(rows);
} finally {
  await client.end();
}
