// Structural SQLite surface shared by the custody/GPS outbox engines.
//
// WHY: the engines (client/outbox.ts, client/gps_outbox.ts) were written
// against Node's node:sqlite DatabaseSync so they can be tested with
// `node --test`. In the app the same algorithms run on expo-sqlite. Instead of
// branching per platform, the engines accept THIS interface; Node's
// DatabaseSync satisfies it structurally (tests unchanged), and
// src/lib/db/adapter.ts wraps expo-sqlite's sync API to satisfy it too.
//
// Rules:
// - Keep this surface minimal: exactly what the engines use (exec/prepare,
//   get/all/run). The engines discard run() results, so run returns unknown —
//   that keeps BOTH Node (lastInsertRowid) and expo (lastInsertRowId)
//   structurally compatible without a naming shim.
// - Params exclude boolean: node:sqlite does not accept booleans, and the
//   engines never pass one. Adding it would break Node assignability.
// - No algorithm may depend on anything outside this interface.

// Bind values both backends accept. node:sqlite also allows bigint and
// undefined (bound as NULL); expo-sqlite allows neither, so the adapter
// normalizes undefined→null. The engines never bind bigint.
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
