import SqliteDatabase from "better-sqlite3";
import { drizzle } from "drizzle-orm/better-sqlite3";
import { migrate } from "drizzle-orm/better-sqlite3/migrator";
import { fileURLToPath } from "node:url";

export type Database = ReturnType<typeof openDatabase>;
export type Transaction = Parameters<Parameters<Database["transaction"]>[0]>[0];

// A separate file lets Better Auth use its own transactions during startup.
// Closing the connection also releases the lock if bootstrap fails.
export async function initializeDatabase<T>(
  path: string,
  initialize: (db: Database) => Promise<T>,
): Promise<T> {
  const guard = new SqliteDatabase(
    path === ":memory:" ? path : path + ".startup",
  );
  try {
    guard.exec("BEGIN IMMEDIATE");
    const db = openDatabase(path);
    try {
      return await initialize(db);
    } catch (error) {
      db.$client.close();
      throw error;
    }
  } finally {
    guard.close();
  }
}

export function openDatabase(
  path: string,
): ReturnType<typeof drizzle<Record<string, never>>> {
  const sqlite = new SqliteDatabase(path);
  try {
    sqlite.pragma("foreign_keys = ON");
    const db = drizzle(sqlite);
    migrate(db, {
      migrationsFolder: fileURLToPath(
        new URL("../../../../migrations/", import.meta.url),
      ),
    });
    return db;
  } catch (error) {
    sqlite.close();
    throw error;
  }
}
