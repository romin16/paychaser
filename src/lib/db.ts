import "server-only";
import { Pool } from "pg";

declare global {
  var __paychaserPool: Pool | undefined;
}

function isLocalDatabaseUrl(connectionString: string): boolean {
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

function getSslConfig(
  connectionString: string
): { rejectUnauthorized: true; ca?: string } | undefined {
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

/**
 * Lazy server-only Postgres pool singleton for Supabase Postgres.
 * Throws only when a query runs without DATABASE_URL so static builds succeed cleanly.
 */
export function getPool(): Pool {
  if (globalThis.__paychaserPool) {
    return globalThis.__paychaserPool;
  }

  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) {
    throw new Error(
      "DATABASE_URL is not configured. Copy .env.example to .env.local and add your Supabase Postgres connection string."
    );
  }

  const pool = new Pool({
    connectionString,
    max: 5,
    idleTimeoutMillis: 30_000,
    connectionTimeoutMillis: 5_000,
    ssl: getSslConfig(connectionString),
  });

  globalThis.__paychaserPool = pool;
  return pool;
}

export function isDatabaseConfigured(): boolean {
  return Boolean(process.env.DATABASE_URL);
}
