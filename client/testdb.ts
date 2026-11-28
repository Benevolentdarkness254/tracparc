// client/testdb.ts — Node-only test factories. Kept OUT of the engine files
// so Metro never has to resolve node:sqlite when bundling the app. The
// engines themselves are platform-agnostic (SqliteDatabase interface); in the
// app the same schemas are applied by src/lib/db/adapter.ts (expo-sqlite).
//
// The wrapper normalizes undefined→null exactly like the expo adapter: the
// engines may bind an optional error string, node:sqlite's runtime accepts
// undefined (as NULL) but its type defs do not — normalizing keeps both
// backends contract-identical without touching engine code.
import {DatabaseSync} from "node:sqlite";
import {SCHEMA} from "./outbox.ts";
import {GPS_SCHEMA} from "./gps_outbox.ts";
import type {SqliteDatabase, SqliteParam, SqliteStatement} from "./src/lib/db/types.ts";

function wrap(db: DatabaseSync): SqliteDatabase {
    const bind = (params: SqliteParam[]) => params.map((p) => (p === undefined ? null : p));
    const prepare = (sql: string): SqliteStatement => {
        const stmt = db.prepare(sql);
        return {
            get: (...params: SqliteParam[]) => stmt.get(...bind(params)),
            all: (...params: SqliteParam[]) => stmt.all(...bind(params)),
            run: (...params: SqliteParam[]) => stmt.run(...bind(params)),
        };
    };
    return {exec: (sql: string) => db.exec(sql), prepare};
}

export function openDatabase(path = ":memory:"): SqliteDatabase {
    const db = new DatabaseSync(path);
    db.exec(SCHEMA);
    return wrap(db);
}

export function openGpsDatabase(path = ":memory:"): SqliteDatabase {
    const db = new DatabaseSync(path);
    db.exec(GPS_SCHEMA);
    return wrap(db);
}
