import { afterEach, describe, expect, it } from "vitest";
import { http, startTestApp, type TestContext } from "./helpers.js";

// A196 ESP-11: adulteração de método HTTP nas rotas da API.
// Escrita não é aceita em rota de leitura, método inventado é
// recusado sem executar a ação e sobrescrita não muda o método.
let ctx: TestContext | null = null;
afterEach(async () => { await ctx?.cleanup(); ctx = null; });

describe("adulteração de método HTTP (A196)", () => {
  it("GET e PUT em rota só de POST não assinam nem vazam", async () => {
    ctx = await startTestApp();
    for (const metodo of ["GET", "PUT", "DELETE", "FOO"]) {
      const r = await http(ctx, metodo, "/api/v1/sign");
      // 400 é o parser recusando método inventado antes da rota.
      expect([400, 404, 405]).toContain(r.status);
      expect(r.headers.get("content-type") ?? "").not.toContain("application/pdf");
    }
  });
  it("sobrescrita de método não transforma GET em POST", async () => {
    ctx = await startTestApp();
    const r = await http(ctx, "GET", "/api/v1/certificates/demo", {
      headers: { "x-http-method-override": "POST" },
    });
    expect([404, 405]).toContain(r.status);
  });
  it("POST em rota só de leitura não lista auditoria", async () => {
    ctx = await startTestApp();
    const r = await http(ctx, "POST", "/api/v1/signatures");
    expect([404, 405]).toContain(r.status);
  });
});
