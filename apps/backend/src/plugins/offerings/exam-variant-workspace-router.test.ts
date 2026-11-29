import { describe, expect, test } from "bun:test";
import express from "express";
import { EXAM_UAT_STAGING_IDENTITY } from "../../core/config/auth.ts";
import { createExamVariantWorkspaceRouter, examWorkspacePilotKey } from "./exam-variant-workspace-router.ts";

const valid = { NODE_ENV: "test", DATABASE_URL: "postgresql://ci:ci@127.0.0.1/dse_ci", EXAM_VARIANT_WORKSPACE_ENABLED: "true", EXAM_VARIANT_PROPOSAL_KEY: "ab".repeat(32) };

describe("exam variant workspace activation", () => {
  test("fails closed without all isolated pilot requirements", () => {
    expect(examWorkspacePilotKey(valid)?.length).toBe(32);
    for (const env of [
      {}, { ...valid, NODE_ENV: "production" }, { ...valid, EXAM_VARIANT_WORKSPACE_ENABLED: "false" },
      { ...valid, EXAM_VARIANT_PROPOSAL_KEY: "" }, { ...valid, DATABASE_URL: "postgresql://ci:ci@db.example.com/dse_ci" },
      { ...valid, DATABASE_URL: "postgresql://ci:ci@localhost/dse_prod" },
      { ...valid, DATABASE_URL: "not a URL" },
    ]) expect(examWorkspacePilotKey(env)).toBeNull();
  });
  test("disabled route has no payload and enabled route requires authentication", async () => {
    const app = express();
    app.use(express.json());
    app.use("/disabled",createExamVariantWorkspaceRouter({}));
    app.use("/enabled",createExamVariantWorkspaceRouter(valid));
    const server=app.listen(0,"127.0.0.1");
    try {
      if(!server.listening) await new Promise<void>(resolve=>server.once("listening",resolve));
      const address=server.address();
      if(!address||typeof address==="string")throw new Error("Missing test server address");
      const url="http://127.0.0.1:"+address.port;
      for(const endpoint of ["workspace","preview","submit","decide","permit","assign","history","resolve","grade","grade/save","academic","academic/submit","academic/decide","grade/moderate","clo/preview"]){
        const disabled=await fetch(url+"/disabled/exam-variants/"+endpoint,{method:"POST"});
        expect(disabled.status).toBe(404);
        expect(disabled.headers.get("cache-control")).toBe("private, no-store");
        expect(await disabled.json()).toEqual({error:"Examination workspace disabled"});
        const enabled=await fetch(url+"/enabled/exam-variants/"+endpoint,{method:"POST"});
        expect(enabled.status).toBe(401);
        expect(enabled.headers.get("cache-control")).toBe("private, no-store");
        await enabled.text();
      }
    } finally {await new Promise<void>((resolve,reject)=>server.close(e=>e?reject(e):resolve()));}
  });
});

describe("dedicated hosted examination pilot activation", () => {
  const identity = EXAM_UAT_STAGING_IDENTITY;
  const hosted = { ...valid, NODE_ENV: "production", AUTH_MODE: "neon-staging",
    DSE_STAGING_ENVIRONMENT: "true", DSE_EXAM_UAT_ENVIRONMENT: "true",
    DSE_STAGING_DB_HOST: identity.host, DSE_STAGING_DB_NAME: identity.database,
    DSE_STAGING_DB_MARKER: identity.marker, NEON_AUTH_BASE_URL: identity.issuer,
    DSE_STAGING_FORBIDDEN_DB_HOSTS: "db.synthetic-production.supabase.co",
    CORS_ORIGIN: "https://synthetic-preview.example.com",
    DATABASE_URL: "postgresql://synthetic:synthetic@" + identity.host + "/" + identity.database + "?sslmode=require" };
  test("only the exact isolated database and issuer qualify, with both opt-in flags", () => {
    expect(examWorkspacePilotKey(hosted)?.length).toBe(32);
    for (const override of [
      { DSE_EXAM_UAT_ENVIRONMENT: undefined },
      { DSE_STAGING_ENVIRONMENT: undefined },
      { EXAM_VARIANT_WORKSPACE_ENABLED: "false" },
      { AUTH_MODE: "supabase" }, { AUTH_MODE: "dev" },
      { NODE_ENV: "test" },
      { DSE_STAGING_FORBIDDEN_DB_HOSTS: undefined },
      { DSE_STAGING_FORBIDDEN_DB_HOSTS: identity.host },
      { DSE_STAGING_DB_MARKER: "DSE-PMS-STAGING:incorrect-identity" },
      { NEON_AUTH_BASE_URL: "https://attacker.invalid/auth" },
      { DATABASE_URL: valid.DATABASE_URL },
      { CORS_ORIGIN: "*" }, { SUPABASE_URL: "https://synthetic.supabase.co" },
    ]) expect(examWorkspacePilotKey({ ...hosted, ...override })).toBeNull();
  });
  test("hosted gate still requires authentication before a domain operation", async () => {
    const app = express();
    app.use(createExamVariantWorkspaceRouter(hosted));
    const server = app.listen(0, "127.0.0.1");
    try {
      if (!server.listening) await new Promise<void>(resolve => server.once("listening", resolve));
      const address = server.address();
      if (!address || typeof address === "string") throw new Error("Missing test server address");
      const result = await fetch("http://127.0.0.1:" + address.port + "/exam-variants/workspace", {method:"POST"});
      expect(result.status).toBe(401);
      expect(result.headers.get("cache-control")).toBe("private, no-store");
      await result.text();
    } finally { await new Promise<void>((resolve,reject) => server.close(e => e ? reject(e) : resolve())); }
  });
});
