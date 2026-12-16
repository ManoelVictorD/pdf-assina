// elevacao.test.ts — onda 2 (16/12/2026): painel sem innerHTML
// (DOM/textContent), snapshot da estrutura do painel, performance do
// gate. Frescor N/A: sem dataset versionado (documentos do usuário).
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

describe("elevação onda 2", () => {
  it("painel sem innerHTML e sem escapar() manual", () => {
    const app = readFileSync("src/panel/app.js", "utf8");
    expect(app).not.toContain("innerHTML");
    expect(app).toContain("textContent");
    expect(app).toContain("replaceChildren");
  });
  it("snapshot da estrutura do painel (ids)", () => {
    const html = readFileSync("src/panel/index.html", "utf8");
    const ids = [...html.matchAll(/ id="([^"]+)"/g)].map((m) => m[1]).sort();
    expect(ids).toMatchSnapshot();
  });
  it("performance: leitura+varredura do painel x1000 bem abaixo de 2s", () => {
    const t0 = performance.now();
    for (let i = 0; i < 1000; i++) readFileSync("src/panel/app.js", "utf8").includes("innerHTML");
    expect(performance.now() - t0).toBeLessThan(2000);
  });
});
