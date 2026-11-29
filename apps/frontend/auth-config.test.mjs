import { describe, expect, test } from "bun:test";
import { validateProductionAuthConfig } from "./auth-config.mjs";

function env(values) {
  return { ...values };
}

describe("validateProductionAuthConfig", () => {
  test("does nothing outside production", () => {
    expect(() => validateProductionAuthConfig(env({ NODE_ENV: "development" }))).not.toThrow();
  });

  test("rejects a missing production auth mode", () => {
    expect(() => validateProductionAuthConfig(env({ NODE_ENV: "production" }))).toThrow(
      "Production frontend builds require NEXT_PUBLIC_AUTH_MODE=supabase",
    );
  });

  test("rejects development auth in production", () => {
    expect(() =>
      validateProductionAuthConfig(env({ NODE_ENV: "production", NEXT_PUBLIC_AUTH_MODE: "dev" })),
    ).toThrow("Production frontend builds require NEXT_PUBLIC_AUTH_MODE=supabase");
  });

  test("rejects a configured development token in production", () => {
    expect(() =>
      validateProductionAuthConfig(
        env({
          NODE_ENV: "production",
          NEXT_PUBLIC_AUTH_MODE: "supabase",
          NEXT_PUBLIC_DEV_TOKEN: "legacy-shared-token",
          NEXT_PUBLIC_SUPABASE_URL: "https://example.supabase.co",
          NEXT_PUBLIC_SUPABASE_ANON_KEY: "public-anon-key",
        }),
      ),
    ).toThrow("NEXT_PUBLIC_DEV_TOKEN must not be configured");
  });

  test("requires Supabase public configuration in production", () => {
    expect(() =>
      validateProductionAuthConfig(
        env({
          NODE_ENV: "production",
          NEXT_PUBLIC_AUTH_MODE: "supabase",
        }),
      ),
    ).toThrow("Production frontend builds require NEXT_PUBLIC_SUPABASE_URL");
  });

  test("accepts a safe production Supabase configuration", () => {
    expect(() =>
      validateProductionAuthConfig(
        env({
          NODE_ENV: "production",
          NEXT_PUBLIC_AUTH_MODE: "supabase",
          NEXT_PUBLIC_SUPABASE_URL: "https://example.supabase.co",
          NEXT_PUBLIC_SUPABASE_ANON_KEY: "public-anon-key",
        }),
      ),
    ).not.toThrow();
  });
});

import { EXAM_PREVIEW, isExamPreview } from "./exam-preview-profile.mjs";
describe("dedicated examination preview", () => {
  const exam = { NODE_ENV: "production", VERCEL_ENV: "preview",
    VERCEL_GIT_COMMIT_REF: EXAM_PREVIEW.branch, NEXT_PUBLIC_EXAM_UAT_MODE: "true",
    NEXT_PUBLIC_STAGING_MODE: "true", NEXT_PUBLIC_AUTH_MODE: "neon-staging",
    NEXT_PUBLIC_API_URL: EXAM_PREVIEW.api, NEXT_PUBLIC_NEON_AUTH_BASE_URL: EXAM_PREVIEW.issuer };
  test("accepts only the dedicated preview build", () => {
    expect(isExamPreview(exam)).toBe(true);
    expect(() => validateProductionAuthConfig(exam)).not.toThrow();
    for (const override of [
      { VERCEL_ENV: "production" }, { VERCEL_ENV: undefined },
      { VERCEL_GIT_COMMIT_REF: "main" },
      { NEXT_PUBLIC_EXAM_UAT_MODE: undefined },
      { NEXT_PUBLIC_STAGING_MODE: "false" },
      { NEXT_PUBLIC_AUTH_MODE: "supabase" },
      { NEXT_PUBLIC_API_URL: "https://dse-pms-native-prod-candidate.onrender.com" },
      { NEXT_PUBLIC_NEON_AUTH_BASE_URL: "https://attacker.invalid/auth" },
      { NEXT_PUBLIC_SUPABASE_URL: "https://example.supabase.co" },
      { NEXT_PUBLIC_SUPABASE_ANON_KEY: "not-for-staging" },
      { NEXT_PUBLIC_DEV_TOKEN: "not-for-staging" },
    ]) {
      const candidate = { ...exam, ...override };
      expect(isExamPreview(candidate)).toBe(false);
      expect(() => validateProductionAuthConfig(candidate)).toThrow();
    }
  });
});
