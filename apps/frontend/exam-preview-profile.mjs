// A single, explicit synthetic examination preview profile, not a general
// environment-provided upstream or host allowlist. This branch alias must be
// verified against Vercel's deployment before permitting any staging traffic.
export const EXAM_PREVIEW = Object.freeze({
  branch: "uat-exam1389",
  host: "dse-pms-exam1389-uat-git-uat-exam1389-seyhachims-projects.vercel.app",
  origin: "https://dse-pms-exam1389-uat-git-uat-exam1389-seyhachims-projects.vercel.app",
  api: "https://dse-pms-exam1389-uat.onrender.com",
  issuer: "https://ep-gentle-cherry-bihb36dv.neonauth.c-5.ap-southeast-1.aws.neon.tech/dse_exam_uat/auth",
});
export function isExamPreview(env = process.env) {
  return env.NEXT_PUBLIC_EXAM_UAT_MODE === "true" &&
    env.VERCEL_ENV === "preview" &&
    env.VERCEL_GIT_COMMIT_REF === EXAM_PREVIEW.branch &&
    env.NEXT_PUBLIC_STAGING_MODE === "true" &&
    env.NEXT_PUBLIC_AUTH_MODE === "neon-staging" &&
    env.NEXT_PUBLIC_API_URL === EXAM_PREVIEW.api &&
    env.NEXT_PUBLIC_NEON_AUTH_BASE_URL === EXAM_PREVIEW.issuer &&
    !env.NEXT_PUBLIC_DEV_TOKEN &&
    !env.NEXT_PUBLIC_SUPABASE_URL &&
    !env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
}
