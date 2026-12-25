/**
 * The only place that talks to a database driver.
 *
 * With DATABASE_URL set we use Postgres (Neon in production). Without it we use
 * PGlite, a real Postgres compiled to WASM that stores its files in ./.data, so
 * the project runs on a laptop with nothing else installed. Both speak the same SQL.
 */
import { readFile } from "node:fs/promises";
import path from "node:path";

export type Row = Record<string, any>;
/** Runs one parameterised statement. Values are never concatenated into SQL. */
export type Query = <T = Row>(sql: string, params?: unknown[]) => Promise<T[]>;

interface Database {
  query: Query;
  transaction<T>(work: (query: Query) => Promise<T>): Promise<T>;
  runScript(sql: string): Promise<void>;
}

async function connectPostgres(url: string): Promise<Database> {
  const { Pool } = await import("pg");
  const pool = new Pool({ connectionString: url, max: 5, idleTimeoutMillis: 10_000 });
  // An idle connection can drop when Neon scales to zero. The pool replaces it.
  pool.on("error", (error) => console.warn("Idle database connection closed:", error.message));

  return {
    query: async (sql, params) => (await pool.query(sql, params as any[])).rows as any,
    runScript: async (sql) => void (await pool.query(sql)),
    async transaction(work) {
      const client = await pool.connect();
      try {
        await client.query("BEGIN");
        const result = await work(async (sql, params) => (await client.query(sql, params as any[])).rows as any);
        await client.query("COMMIT");
        return result;
      } catch (error) {
        await client.query("ROLLBACK");
        throw error;
      } finally {
        client.release();
      }
    },
  };
}

async function connectPglite(): Promise<Database> {
  if (process.env.VERCEL) throw new Error("DATABASE_URL is missing. Add it in the Vercel project settings.");
  const { PGlite } = await import("@electric-sql/pglite");
  const { mkdir } = await import("node:fs/promises");
  const folder = process.env.PGLITE_DIR ?? "./.data/pglite";
  if (!folder.startsWith("memory://")) await mkdir(folder, { recursive: true });
  const lite = await PGlite.create(folder);

  return {
    query: async (sql, params) => (await lite.query(sql, params as any[])).rows as any,
    runScript: async (sql) => void (await lite.exec(sql)),
    transaction: (work) =>
      lite.transaction((tx) => work(async (sql, params) => (await tx.query(sql, params as any[])).rows as any)) as any,
  };
}

/** Creates the tables and loads the dataset. Safe to run again: it changes nothing the second time. */
export async function setupDatabase(db: Database) {
  const read = (file: string) => readFile(path.join(/*turbopackIgnore: true*/ process.cwd(), file), "utf8");
  await db.runScript(await read("src/db/schema.sql"));

  const [{ count }] = await db.query<{ count: number }>("SELECT count(*)::int AS count FROM dishes");
  if (count > 0) return;

  await db.transaction(async (query) => {
    await query(
      `INSERT INTO restaurants
       SELECT * FROM jsonb_to_recordset($1::jsonb) AS r(id text, name text, city text, cuisine text,
         description text, lat float8, lng float8, rating float8, open_hours text, is_open boolean, price_band int)
       ON CONFLICT DO NOTHING`,
      [await read("data/restaurants.json")],
    );
    await query(
      `INSERT INTO dishes
       SELECT * FROM jsonb_to_recordset($1::jsonb) AS d(id text, restaurant_id text, name text, veg_type text,
         jain_friendly boolean, spice_level int, allergens text[], price int, prep_minutes int, rating float8)
       ON CONFLICT DO NOTHING`,
      [await read("data/dishes.json")],
    );
  });
}

export async function connect(): Promise<Database> {
  const url = process.env.DATABASE_URL;
  if (url) return connectPostgres(url); // set up once per deploy by scripts/setup-db.ts
  const db = await connectPglite();
  await setupDatabase(db);
  return db;
}

// Next.js reloads modules in development, so the connection lives on globalThis.
const cache = globalThis as unknown as { twiggyDb?: Promise<Database> };
function database() {
  cache.twiggyDb ??= connect().catch((error) => {
    cache.twiggyDb = undefined; // let the next request retry
    throw error;
  });
  return cache.twiggyDb;
}

export const query: Query = async (sql, params) => (await database()).query(sql, params);
export async function transaction<T>(work: (query: Query) => Promise<T>): Promise<T> {
  return (await database()).transaction(work);
}
