// Structural SQLite surface shared by the custody/GPS outbox engines: written against Node's
// node:sqlite so they run under `node --test`, with src/lib/db/adapter.ts wrapping expo-sqlite
// to satisfy the same interface. Keep it minimal — run() returns unknown (the engines discard
// it) so both backends stay compatible, and params exclude boolean (node:sqlite rejects them).

// Both backends accept these; expo rejects undefined, so the adapter maps it to null.
export type SqliteParam = null | undefined | number | string | Uint8Array;

export interface SqliteStatement {
    get(...params: SqliteParam[]): unknown;
    all(...params: SqliteParam[]): unknown[];
    run(...params: SqliteParam[]): unknown;
}

export interface SqliteDatabase {
    exec(sql: string): void;
    prepare(sql: string): SqliteStatement;
}
