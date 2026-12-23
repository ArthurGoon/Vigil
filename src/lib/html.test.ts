import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, it } from "node:test";
import { elementText, foldText, hashText, normalizeText, pageText, parsePage } from "./html.js";

const extract = (html: string, selector?: string) =>
  selector ? elementText(parsePage(html), selector) : pageText(parsePage(html));

const __dirname = dirname(fileURLToPath(import.meta.url));
const fixture = readFileSync(join(__dirname, "../../fixtures/sample.html"), "utf8");

describe("normalizeText", () => {
  it("collapses whitespace", () => {
    assert.equal(normalizeText("  hello   world  "), "hello world");
  });
});

describe("reading the page", () => {
  it("extracts full body text without scripts", () => {
    const text = extract(fixture);
    assert.match(text, /Open roles/i);
    assert.doesNotMatch(text, /should not appear/i);
  });

  it("extracts by CSS selector", () => {
    const text = extract(fixture, "#job-list");
    assert.match(text, /Backend Engineer/);
    assert.doesNotMatch(text, /Ignore this nav/i);
  });

  it("throws when selector matches nothing", () => {
    assert.throws(() => extract(fixture, "#missing"), /não encontrou nada/);
  });
});

describe("foldText", () => {
  it("does not care where the line breaks are", () => {
    assert.equal(foldText("Data\n  Analyst"), foldText("data analyst"));
  });
});

describe("reading the page: with a selector", () => {
  it("can select inside header and nav, like the live page", () => {
    const html = "<body><header><span id='badge'>3 novas</span></header><main>x</main></body>";
    assert.equal(extract(html, "#badge"), "3 novas");
  });

  it("uses the alt text of a selected image", () => {
    const html = "<body><a id='banner'><img alt='Promoção de inverno' src='/b.png'></a></body>";
    assert.equal(extract(html, "#banner"), "Promoção de inverno");
  });
});

describe("hashText", () => {
  it("is stable for same content", () => {
    const a = hashText("hello");
    const b = hashText("hello");
    assert.equal(a, b);
    assert.notEqual(hashText("hello"), hashText("hello!"));
  });
});

describe("reading the page: block separation", () => {
  it("keeps adjacent blocks apart in minified HTML", () => {
    const text = extract("<body><ul><li>ML Engineer</li><li>Designer</li></ul><p>a<br>b</p></body>");
    assert.equal(text, "ML Engineer\nDesigner\na\nb");
  });

  it("ignores indentation-only differences", () => {
    const a = extract("<body><div>\n      Price: 10\n</div></body>");
    const b = extract("<body><div>Price:   10</div></body>");
    assert.equal(a, b);
  });
});

describe("reading the page: inline neighbours", () => {
  it("keeps words in sibling elements apart, but not price pieces", () => {
    const html = "<body><li><span>Engenharia de Dados Pleno</span><span>Remoto</span></li><p><span>1.899</span><span>,90</span></p></body>";
    assert.equal(extract(html), "Engenharia de Dados Pleno Remoto\n1.899,90");
  });
});

describe("accents", () => {
  it("compares composed and decomposed accents as the same text", () => {
    assert.equal(foldText("Inscrição"), foldText("Inscrição".normalize("NFD")));
  });
});

describe("hostile pages", () => {
  it("refuses a structure far deeper than any browser builds", () => {
    assert.throws(() => parsePage("<div>".repeat(50_000)), /funda demais/);
  });

  it("reads a very wide page without stalling", () => {
    const started = Date.now();
    assert.equal(extract("<b>ab</b>".repeat(100_000)).length, 299_999);
    assert.ok(Date.now() - started < 5000);
  });
});
