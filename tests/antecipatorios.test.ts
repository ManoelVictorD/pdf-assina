// Testes antecipatórios (A109): golden + combinatorial de magic bytes.
import { describe, expect, it } from "vitest";
import { assertPdf, PDF_MAGIC, verifyPdf } from "../src/crypto/pades";

describe("antecipatorios: golden de verificação", () => {
  it("buffer não-PDF reprova de forma estável (golden)", () => {
    const r = verifyPdf(Buffer.from("nao e pdf"));
    expect(r.ok ?? r.valid ?? false).toBe(false);
    expect(verifyPdf(Buffer.from("nao e pdf"))).toEqual(r);
  });
});

describe("antecipatorios: combinatorial de magic", () => {
  it("assertPdf aceita só o magic exato", () => {
    expect(() => assertPdf(Buffer.concat([PDF_MAGIC, Buffer.from("1.7")]))).not.toThrow();
    for (const ruim of ["%PDF", "%PDf-", "PDF-", ""]) {
      expect(() => assertPdf(Buffer.from(ruim))).toThrow();
    }
  });
});
