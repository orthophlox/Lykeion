import test from "node:test";
import assert from "node:assert/strict";
import { getDatabaseConfig } from "../src/config.js";

test("database configuration is absent in database-free mode", () => {
  assert.equal(getDatabaseConfig({}), null);
  assert.equal(getDatabaseConfig({ DATABASE_URL: "" }), null);
});

test("accepts a PostgreSQL connection URL without changing it", () => {
  const connectionString = "postgresql://exarchivo:secret@localhost:5432/exarchivo_dev";
  assert.deepEqual(getDatabaseConfig({ DATABASE_URL: connectionString }), { connectionString });
});

test("rejects non-PostgreSQL protocols", () => {
  assert.throws(
    () => getDatabaseConfig({ DATABASE_URL: "https://db.example.test/exarchivo" }),
    /postgres/
  );
});

test("rejects malformed connection URLs", () => {
  assert.throws(
    () => getDatabaseConfig({ DATABASE_URL: "postgresql://[broken" }),
    /valid PostgreSQL/
  );
});

test("rejects incomplete connection URLs", () => {
  assert.throws(
    () => getDatabaseConfig({ DATABASE_URL: "postgresql://localhost" }),
    /host, credentials, and database name/
  );
});

test("rejects surrounding whitespace", () => {
  assert.throws(
    () => getDatabaseConfig({ DATABASE_URL: " postgresql://user:pass@localhost/db" }),
    /whitespace/
  );
});

test("accepts the postgres protocol alias", () => {
  const connectionString = "postgres://exarchivo:secret@localhost:5432/exarchivo_dev";
  assert.deepEqual(getDatabaseConfig({ DATABASE_URL: connectionString }), { connectionString });
});
