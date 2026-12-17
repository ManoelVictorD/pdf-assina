// Regressão auditoria especializada 17/12/2026: axe
// label-content-name-mismatch (serious) nas zonas de soltar arquivo —
// o nome acessível não continha o texto visível "Solte o PDF aqui".
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

describe("auditoria especializada 17/12 — nome acessível das zonas", () => {
  it("aria-labelledby inclui o texto visível da zona", () => {
    const html = readFileSync(
      new URL("../src/panel/index.html", import.meta.url),
      "utf8",
    );
    expect(html).toContain('aria-labelledby="rotulo-pdf texto-pdf detalhe-pdf"');
    expect(html).toContain('aria-labelledby="rotulo-p12 texto-p12 detalhe-p12"');
    expect(html).toContain('aria-labelledby="rotulo-verificar texto-verificar detalhe-verificar"');
  });
});
