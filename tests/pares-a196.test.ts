import { describe, expect, it } from "vitest";
import { loadConfig } from "../src/config.js";

// A196 ESP-14: pares entre ambiente, limites de tamanho e limites
// de taxa da configuração, que interagem na subida do serviço.
describe("pares de configuração (A196)", () => {
  it("cobre os pares e mantém padrões seguros em toda combinação", () => {
    const ambientes = ["development", "test", "production"];
    const pdfs = ["1048576", "10485760", "104857600"];
    const p12s = ["65536", "1048576"];
    const taxas = ["20", "300"];
    const pares = new Set<string>();
    for (const NODE_ENV of ambientes)
      for (const MAX_PDF_BYTES of pdfs)
        for (const MAX_P12_BYTES of p12s)
          for (const RATE_LIMIT_SIGN_PER_MIN of taxas) {
            const valores = [NODE_ENV, MAX_PDF_BYTES, MAX_P12_BYTES, RATE_LIMIT_SIGN_PER_MIN];
            for (let i = 0; i < 4; i++)
              for (let j = i + 1; j < 4; j++)
                pares.add(`${i}:${valores[i]}|${j}:${valores[j]}`);
            const c = loadConfig({ NODE_ENV, MAX_PDF_BYTES, MAX_P12_BYTES, RATE_LIMIT_SIGN_PER_MIN });
            expect(c.MAX_PDF_BYTES).toBe(Number(MAX_PDF_BYTES));
            expect(c.MAX_P12_BYTES).toBeLessThanOrEqual(c.MAX_PDF_BYTES);
            expect(c.HOST).toBe("127.0.0.1");
          }
    expect(pares.size).toBe(3 * 3 + 3 * 2 + 3 * 2 + 3 * 2 + 3 * 2 + 2 * 2);
  });
  it("combinação inválida derruba a subida em vez de afrouxar", () => {
    expect(() => loadConfig({ MAX_PDF_BYTES: "999999999999" })).toThrow();
    expect(() => loadConfig({ NODE_ENV: "producao" })).toThrow();
  });
});
