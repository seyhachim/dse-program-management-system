export type AuthMode = "dev" | "supabase" | "neon-staging";

type AuthEnv = NodeJS.ProcessEnv;

// Explicitly registered, independent synthetic-only pilot. This is not a
// generic environment-controlled allowlist and cannot authorize live Supabase.
export const EXAM_UAT_STAGING_IDENTITY = Object.freeze({
  host: "ep-gentle-cherry-bihb36dv.c-5.ap-southeast-1.aws.neon.tech",
  database: "dse_exam_uat",
  marker: "DSE-PMS-STAGING:20261129-exam1389-uat-01",
  issuer: "https://ep-gentle-cherry-bihb36dv.neonauth.c-5.ap-southeast-1.aws.neon.tech/dse_exam_uat/auth",
});
const ORIGINAL_STAGING_IDENTITY = Object.freeze({
  host: "ep-purple-scene-a1py5uzt.ap-southeast-1.aws.neon.tech",
  database: "neondb",
  marker: "DSE-PMS-STAGING:20261107-neon-verified-01",
  issuer: "https://ep-purple-scene-a1py5uzt.neonauth.ap-southeast-1.aws.neon.tech/neondb/auth",
});

function requireHttpsUrl(name: string, value: string | undefined): string {
  if (!value) throw new Error(`${name} is required`);
  let url: URL;
  try { url = new URL(value); } catch { throw new Error(`${name} must be a valid URL`); }
  if (url.protocol !== "https:") throw new Error(`${name} must use https in production`);
  return value;
}

export interface AuthConfig {
  mode: AuthMode;
  supabaseJwksUrl?: string;
  neonAuthBaseUrl?: string;
}

/**
 * Fail-closed staging-only auth. Never activate this mode against any Supabase
 * database or in any real student service. A matching database-level marker is
 * also checked before startup in server.ts (and before migrate in Render).
 */
export function validateNeonStagingAuthEnvironment(env: AuthEnv): string {
  const exam = env.DSE_EXAM_UAT_ENVIRONMENT === "true";
  const identity = exam ? EXAM_UAT_STAGING_IDENTITY : ORIGINAL_STAGING_IDENTITY;
  if (env.DSE_STAGING_ENVIRONMENT !== "true" ||
      env.DSE_STAGING_DB_MARKER !== identity.marker ||
      env.DSE_STAGING_DB_NAME !== identity.database) {
    throw new Error("Neon staging auth requires the approved isolated staging database");
  }
  const host = identity.host;
  if (env.DSE_STAGING_DB_HOST !== host) {
    throw new Error("Neon staging auth requires the approved isolated database host");
  }
  const actualDatabase = env.DATABASE_URL ?? "";
  let dbUrl: URL;
  try { dbUrl = new URL(actualDatabase); } catch { throw new Error("Neon staging database URL is invalid"); }
  if ((dbUrl.protocol !== "postgres:" && dbUrl.protocol !== "postgresql:") ||
      dbUrl.hostname !== host || dbUrl.pathname !== "/" + identity.database ||
      (exam && (dbUrl.searchParams.has("schema") && dbUrl.searchParams.get("schema") !== "public")) ||
      !["require", "verify-full"].includes(dbUrl.searchParams.get("sslmode") ?? "")) {
    throw new Error("Neon staging auth cannot connect to a non-staging database");
  }
  if (env.SUPABASE_URL || env.SUPABASE_SERVICE_ROLE_KEY) {
    throw new Error("Neon staging auth must never use Supabase Admin credentials");
  }
  if (!env.CORS_ORIGIN || env.CORS_ORIGIN === "*") {
    throw new Error("Neon staging auth requires an explicit CORS allowlist");
  }
  if (exam) {
    // One exact HTTPS preview origin, no wildcard, path or mixed origins.
    let origin: URL;
    try { origin = new URL(env.CORS_ORIGIN); }
    catch { throw new Error("Exam staging auth requires one HTTPS preview origin"); }
    if (origin.protocol !== "https:" || origin.origin !== env.CORS_ORIGIN ||
        origin.username || origin.password || env.CORS_ORIGIN.includes("*")) {
      throw new Error("Exam staging auth requires one HTTPS preview origin");
    }
  }
  const base = requireHttpsUrl("NEON_AUTH_BASE_URL", env.NEON_AUTH_BASE_URL);
  if (base !== identity.issuer) {
    throw new Error("Neon staging auth requires the approved branch issuer");
  }
  return base;
}

/** Production always uses Supabase except for a separately verified staging DB. */
export function resolveAuthConfig(env: AuthEnv = process.env): AuthConfig {
  const rawMode = env.AUTH_MODE;
  if (rawMode !== "dev" && rawMode !== "supabase" && rawMode !== "neon-staging") {
    throw new Error("AUTH_MODE must be explicitly set to 'dev', 'supabase' or 'neon-staging'");
  }
  if (rawMode === "neon-staging") {
    return { mode: rawMode, neonAuthBaseUrl: validateNeonStagingAuthEnvironment(env) };
  }
  if (env.NODE_ENV === "production" && rawMode !== "supabase") {
    throw new Error("Production requires AUTH_MODE=supabase");
  }
  if (rawMode === "supabase") {
    const jwksUrl = env.NODE_ENV === "production"
      ? requireHttpsUrl("SUPABASE_JWKS_URL", env.SUPABASE_JWKS_URL)
      : env.SUPABASE_JWKS_URL;
    if (!jwksUrl) throw new Error("SUPABASE_JWKS_URL is required when AUTH_MODE=supabase");
    return { mode: rawMode, supabaseJwksUrl: jwksUrl };
  }
  return { mode: rawMode };
}

export function validateAuthConfig(env: AuthEnv = process.env): void {
  resolveAuthConfig(env);
}
