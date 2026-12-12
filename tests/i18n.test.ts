import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { AREAS, en } from "@/lib/i18n/en";
import { bare, isMsg, parseLocale, translator, type Msg } from "@/lib/i18n";

const placeholders = (text: string) => [...text.matchAll(/\{(\w+)\}/g)].map((match) => match[1]).sort();

function sourceFiles(dir: string): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) return entry.name === "i18n" ? [] : sourceFiles(full);
    return /\.tsx?$/.test(entry.name) ? [full] : [];
  });
}

describe("Engels woordenboek", () => {
  it("geeft een sleutel in elk gebied dezelfde vertaling", () => {
    const seen = new Map<string, { area: string; text: string }>();
    const conflicts: string[] = [];
    for (const [area, entries] of Object.entries(AREAS)) {
      for (const [key, text] of Object.entries(entries)) {
        const earlier = seen.get(key);
        if (earlier && earlier.text !== text) conflicts.push(`${key}: ${earlier.area} "${earlier.text}" ≠ ${area} "${text}"`);
        if (!earlier) seen.set(key, { area, text });
      }
    }
    expect(conflicts).toEqual([]);
  });

  it("houdt in elke vertaling dezelfde invulplekken", () => {
    const wrong = Object.entries(en).filter(([key, text]) => placeholders(bare(key)).join() !== placeholders(text).join()).map(([key]) => key);
    expect(wrong).toEqual([]);
  });

  it("heeft geen lege vertalingen of losse spaties aan de rand die in het Nederlands ontbreken", () => {
    const wrong = Object.entries(en).filter(([key, text]) => {
      const source = bare(key);
      return !text.trim() || source.startsWith(" ") !== text.startsWith(" ") || source.endsWith(" ") !== text.endsWith(" ");
    }).map(([key]) => key);
    expect(wrong).toEqual([]);
  });

  it("gebruikt het §-teken alleen als context achteraan", () => {
    const wrong = Object.keys(en).filter((key) => key.includes("§") && !/^[^§]+§[a-z]+$/.test(key));
    expect(wrong).toEqual([]);
  });
});

describe("vertalen", () => {
  const nl = translator("nl");
  const english = translator("en");

  it("kiest alleen nl of en", () => {
    expect(parseLocale("en")).toBe("en");
    expect(parseLocale("nl")).toBe("nl");
    for (const value of ["EN", "en-GB", "de", "", undefined, null, 1]) expect(parseLocale(value)).toBe("nl");
  });

  it("toont in het Nederlands de sleutel zelf en in het Engels de vertaling", () => {
    expect(nl("Opslaan")).toBe("Opslaan");
    expect(english("Opslaan")).toBe("Save");
    expect(english.locale).toBe("en");
    expect(english.intl).toBe("en-GB");
    expect(nl.intl).toBe("nl-NL");
  });

  it("vult variabelen in en laat onbekende plekken staan", () => {
    expect(nl("{n} apparaten", { n: 3 })).toBe("3 apparaten");
    expect(english("{n} apparaten", { n: 3 })).toBe("3 devices");
    expect(english("{n} apparaten")).toBe("{n} devices");
  });

  it("vertaalt los: een bekende tekst wel, een onbekende niet", () => {
    expect(english.loose("Opslaan")).toBe("Save");
    expect(english.loose("duplicate key value violates unique constraint")).toBe("duplicate key value violates unique constraint");
    expect(nl.loose("Opslaan")).toBe("Opslaan");
  });

  it("kiest enkelvoud of meervoud en schrijft het getal in de taal", () => {
    expect(english.plural(1, "1 alert", "{n} alerts")).toBe("1 alert");
    expect(english.plural(1200, "1 alert", "{n} alerts")).toBe("1,200 alerts");
    expect(nl.plural(1200, "1 alert", "{n} alerts")).toBe("1.200 alerts");
  });

  it("toont een contextsleutel in het Nederlands zonder context", () => {
    expect(nl("Bevestigen§alert")).toBe("Bevestigen");
    expect(english("Bevestigen§alert")).toBe("Acknowledge");
    expect(english("Bevestigen")).toBe("Confirm");
  });

  it("herkent sleutels", () => {
    expect(isMsg("Opslaan")).toBe(true);
    expect(isMsg("Bestaat niet als sleutel")).toBe(false);
  });
});

describe("gebruik in de broncode", () => {
  const files = sourceFiles(path.resolve(__dirname, "../src"));

  it("geeft variabelen mee aan elke tekst met een invulplek", () => {
    const missing: string[] = [];
    for (const file of files) {
      const source = fs.readFileSync(file, "utf8");
      for (const match of source.matchAll(/\bt(?:\.loose)?\(\s*("(?:[^"\\]|\\.)*\{\w+\}(?:[^"\\]|\\.)*")\s*\)/g)) {
        missing.push(`${path.relative(process.cwd(), file)}: ${match[1]}`);
      }
    }
    expect(missing).toEqual([]);
  });

  it("vertaalt alleen teksten die in het woordenboek staan", () => {
    const unknown: string[] = [];
    for (const file of files) {
      const source = fs.readFileSync(file, "utf8");
      for (const match of source.matchAll(/\b(?:t|m)\(\s*("(?:[^"\\]|\\.)*")\s*[,)]/g)) {
        const key = JSON.parse(match[1]) as string;
        if (!isMsg(key)) unknown.push(`${path.relative(process.cwd(), file)}: ${key}`);
      }
    }
    expect(unknown).toEqual([]);
  });

  it("formatteert datums en getallen niet meer vast in het Nederlands", () => {
    const fixed: string[] = [];
    for (const file of files) {
      const source = fs.readFileSync(file, "utf8");
      source.split("\n").forEach((line, index) => {
        // history.ts gebruikt nl-NL alleen om middernacht te herkennen, niet om iets te tonen.
        if (/toLocale\w*\(\s*"nl-NL"/.test(line) && !file.endsWith("history.ts") && !file.endsWith("monitoring.ts")) fixed.push(`${path.relative(process.cwd(), file)}:${index + 1}`);
      });
    }
    expect(fixed).toEqual([]);
  });
});

// Typecontrole: een onbekende sleutel mag niet compileren.
// @ts-expect-error  — "Bestaat niet" staat niet in het woordenboek.
const _unknown: Msg = "Bestaat niet";
void _unknown;
