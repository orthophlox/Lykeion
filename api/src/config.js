const POSTGRES_PROTOCOLS = new Set(["postgres:", "postgresql:"]);

/**
 * Read and validate the database connection string without connecting.
 *
 * The returned value is a secret and must never be logged or included in
 * health-check responses. A missing value is allowed while the API is
 * running in its database-free foundation mode.
 */
export function getDatabaseConfig(env = {}) {
  const connectionString = env.DATABASE_URL;

  if (connectionString === undefined || connectionString === null || connectionString === "") {
    return null;
  }

  if (typeof connectionString !== "string" || connectionString.trim() !== connectionString) {
    throw new Error("DATABASE_URL must be a PostgreSQL connection URL without surrounding whitespace");
  }

  let parsed;
  try {
    parsed = new URL(connectionString);
  } catch {
    throw new Error("DATABASE_URL must be a valid PostgreSQL connection URL");
  }

  if (!POSTGRES_PROTOCOLS.has(parsed.protocol)) {
    throw new Error("DATABASE_URL must use the postgres:// or postgresql:// protocol");
  }

  if (!parsed.hostname || !parsed.username || !parsed.password || parsed.pathname.length < 2) {
    throw new Error("DATABASE_URL must include a host, credentials, and database name");
  }

  return Object.freeze({ connectionString });
}
