// A46 — fuzzing (fast-check) da verificação/assinatura de PDF (baseline v2.9).
//
// Alvo real: src/crypto/pades.ts (verifyPdf/assertPdf) e
// src/crypto/cert.ts (readP12Info) processam PDF e .p12 enviados pelo
// usuário (dado não confiável, multipart com limite de tamanho).
// O property falha em exceção inesperada e só aceita os erros de
// validação documentados: assertPdf lança AppError ARQUIVO_NAO_E_PDF
// ou PDF_JA_ASSINADO; readP12Info lança AppError CERTIFICADO_INVALIDO;
// verifyPdf nunca lança — devolve o relatório (valid=false) quando o
// arquivo não é um PDF válido ou não tem assinatura PAdES.
//
// Roda só no job `fuzz` (fuzz/vitest.fuzz.config.ts); o `npm test`
// padrão não pega este arquivo (sem sufixo .test).
import { describe, expect, it } from "vitest";
import * as fc from "fast-check";
import { assertPdf, verifyPdf } from "../src/crypto/pades.js";
import { generateDemoCertificate, readP12Info } from "../src/crypto/cert.js";
import { AppError } from "../src/errors.js";
import { generateSamplePdf } from "../src/services/signatures.js";

const NUM_RUNS = Number(process.env.FUZZ_RUNS ?? "1000");

describe("fuzz: PDF/P12 (verifyPdf/assertPdf/readP12Info)", () => {
  it("verifyPdf: nunca lança; devolve relatório bem formado", () => {
    fc.assert(
      fc.property(fc.uint8Array({ maxLength: 8192 }), (bytes) => {
        const report = verifyPdf(Buffer.from(bytes));
        expect(typeof report.valid).toBe("boolean");
        expect(typeof report.hasSignature).toBe("boolean");
        expect(Array.isArray(report.checks)).toBe(true);
        for (const check of report.checks) {
          expect(typeof check.name).toBe("string");
          expect(typeof check.passed).toBe("boolean");
          expect(typeof check.detail).toBe("string");
        }
        expect(Array.isArray(report.warnings)).toBe(true);
        for (const warning of report.warnings) {
          expect(typeof warning).toBe("string");
        }
        expect(report.byteRange === null || Array.isArray(report.byteRange)).toBe(true);
        if (report.valid) {
          expect(report.hasSignature).toBe(true);
          expect(report.checks.every((c) => c.passed)).toBe(true);
        }
      }),
      { numRuns: NUM_RUNS },
    );
  });

  it("verifyPdf: PDF válido sem assinatura -> sem assinatura, inválido", async () => {
    const sample = await generateSamplePdf();
    const report = verifyPdf(sample);
    expect(report.valid).toBe(false);
    expect(report.hasSignature).toBe(false);
    expect(report.checks.some((c) => c.name === "assinatura_presente" && c.passed === false)).toBe(true);
  });

  it("assertPdf: tabela de decisão documentada (magic + /ByteRange)", () => {
    fc.assert(
      fc.property(fc.uint8Array({ maxLength: 2048 }), (bytes) => {
        const buf = Buffer.from(bytes);
        const isPdf = buf.length >= 5 && buf.subarray(0, 5).equals(Buffer.from("%PDF-"));
        const hasByteRange = buf.includes(Buffer.from("/ByteRange"));
        try {
          assertPdf(buf);
          expect(isPdf).toBe(true);
          expect(hasByteRange).toBe(false);
        } catch (err) {
          expect(err).toBeInstanceOf(AppError);
          const code = (err as AppError).code;
          if (!isPdf) expect(code).toBe("ARQUIVO_NAO_E_PDF");
          else expect(code).toBe("PDF_JA_ASSINADO");
        }
      }),
      { numRuns: NUM_RUNS },
    );
  });

  it("readP12Info: devolve CertInfo ou lança CERTIFICADO_INVALIDO", () => {
    fc.assert(
      fc.property(fc.uint8Array({ maxLength: 4096 }), fc.string(), (bytes, passphrase) => {
        try {
          const info = readP12Info(Buffer.from(bytes), passphrase);
          expect(typeof info.subject).toBe("string");
          expect(typeof info.issuer).toBe("string");
          expect(typeof info.serialNumber).toBe("string");
          expect(typeof info.selfSigned).toBe("boolean");
        } catch (err) {
          expect(err).toBeInstanceOf(AppError);
          expect((err as AppError).code).toBe("CERTIFICADO_INVALIDO");
          expect((err as AppError).statusCode).toBe(400);
        }
      }),
      { numRuns: NUM_RUNS },
    );
  });

  it("readP12Info: certificado de demonstração abre com a senha certa", () => {
    const demo = generateDemoCertificate();
    const info = readP12Info(demo.p12, demo.passphrase);
    expect(info.subject).toContain("pdf-assina - DEMONSTRACAO");
    expect(() => readP12Info(demo.p12, "senha-errada")).toThrowError(AppError);
    try {
      readP12Info(demo.p12, "senha-errada");
      expect.unreachable();
    } catch (err) {
      expect((err as AppError).code).toBe("CERTIFICADO_INVALIDO");
    }
  });
});
