import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, it } from "node:test";
import {
  buildObservation,
  decideCheck,
  locate,
  pageTextFor,
  type PreviousSnapshot,
  type WatchTarget,
} from "./observation.js";
import { probeHtml } from "./probe.js";

const __dirname = dirname(fileURLToPath(import.meta.url));
const fixture = readFileSync(join(__dirname, "../../fixtures/sample.html"), "utf8");

/** Runs a sequence of page versions through decideCheck, carrying the snapshot like check.ts does. */
function simulate(watch: WatchTarget, pages: string[]) {
  let latest: PreviousSnapshot | null = null;
  return pages.map((html) => {
    const decision = decideCheck(watch, pageTextFor(watch, html, latest), latest);
    if (!decision.unchanged) {
      latest = { contentHash: decision.observation.key, contentText: decision.snapshotPayload };
    }
    return { ...decision, notify: decision.change !== null };
  });
}

const withJobs = (...jobs: string[]) =>
  fixture.replace(
    /<ul>[\s\S]*<\/ul>/,
    `<ul>${jobs.map((j) => `<li>${j}</li>`).join("")}</ul>`
  );

describe("text_changed", () => {
  const watch: WatchTarget = {
    monitorMode: "text_changed",
    targetText: "Backend Engineer",
    cssSelector: "#job-list",
  };

  it("first check is a baseline, not an alert", () => {
    const [first] = simulate(watch, [fixture]);
    assert.equal(first.unchanged, false);
    assert.equal(first.notify, false);
  });

  it("same content twice is unchanged", () => {
    const [, second] = simulate(watch, [fixture, fixture]);
    assert.equal(second.unchanged, true);
    assert.equal(second.notify, false);
  });

  it("alerts with a diff when the selected element changes", () => {
    const [, second] = simulate(watch, [fixture, withJobs("Backend Engineer", "ML Engineer")]);
    assert.equal(second.notify, true);
    assert.match(second.change?.diff ?? "", /-.*Data Analyst/);
    assert.match(second.change?.diff ?? "", /\+.*ML Engineer/);
    assert.equal(second.change?.summary, "“Data Analyst” virou “ML Engineer”");
  });

  it("ignores changes outside the selector", () => {
    const noisy = fixture.replace("Open roles", "Open roles (updated daily)");
    const [, second] = simulate(watch, [fixture, noisy]);
    assert.equal(second.unchanged, true);
  });

  it("is case and whitespace insensitive", () => {
    const shouty = fixture.replace("Backend Engineer", "BACKEND    ENGINEER");
    const [, second] = simulate(watch, [fixture, shouty]);
    assert.equal(second.unchanged, true);
  });

  it("fails loudly when the selector disappears", () => {
    const gone = fixture.replace('id="job-list"', 'id="other"');
    assert.throws(() => pageTextFor(watch, gone), /não encontrou nada/);
  });
});

describe("text_changed without selector", () => {
  const watch: WatchTarget = {
    monitorMode: "text_changed",
    targetText: "Data Analyst",
    cssSelector: null,
  };

  it("watches a window of text around the target", () => {
    const obs = buildObservation(watch, "aaa Data Analyst bbb");
    assert.equal(obs.excerpt, "aaa Data Analyst bbb");
    assert.equal(obs.present, true);
  });

  it("alerts once when the target text itself is gone", () => {
    const gone = withJobs("Backend Engineer");
    const [, second, third] = simulate(watch, [fixture, gone, gone]);
    assert.equal(second.notify, true);
    assert.equal(second.observation.present, false);
    assert.equal(second.change?.summary, "Saiu: “Data Analyst”");
    assert.equal(third.unchanged, true);
  });

  it("finds the target even when line breaks fall elsewhere", () => {
    const obs = buildObservation(watch, "Vagas: Data\nAnalyst (remoto)");
    assert.equal(obs.present, true);
  });
});

describe("text_appears", () => {
  const watch: WatchTarget = {
    monitorMode: "text_appears",
    targetText: "ML Engineer",
    cssSelector: null,
  };

  it("alerts only on the absent → present transition", () => {
    const results = simulate(watch, [
      fixture, // baseline: absent
      fixture.replace("Open roles", "Open roles today"), // unrelated edit
      withJobs("Backend Engineer", "ML Engineer"), // appears
      withJobs("Backend Engineer", "ML Engineer", "Designer"), // still present
    ]);
    assert.deepEqual(
      results.map((r) => r.notify),
      [false, false, true, false]
    );
    assert.equal(results[1].unchanged, true);
    assert.equal(results[3].unchanged, true);
    assert.equal(results[2].change?.kind, "appeared");
    assert.equal(results[2].change?.summary, "Apareceu: “ML Engineer”");
  });

  it("does not alert when it disappears", () => {
    const results = simulate(watch, [withJobs("ML Engineer"), withJobs("Backend Engineer")]);
    assert.equal(results[1].notify, false);
    assert.equal(results[1].unchanged, false);
  });
});

describe("text_disappears", () => {
  const watch: WatchTarget = {
    monitorMode: "text_disappears",
    targetText: "Data Analyst",
    // what the extension sends: a path to the exact element
    cssSelector: "#job-list > ul > li:nth-child(2)",
  };

  it("alerts when the element (and its text) is removed", () => {
    const results = simulate(watch, [fixture, withJobs("Backend Engineer")]);
    assert.deepEqual(
      results.map((r) => r.notify),
      [false, true]
    );
    assert.equal(results[1].change?.kind, "disappeared");
  });

  it("does not alert if the text only moved on the page", () => {
    const moved = withJobs("Data Analyst"); // now first child, selector misses
    const results = simulate(watch, [fixture, moved]);
    assert.equal(results[1].notify, false);
    assert.equal(results[1].observation.present, true);
  });
});

describe("locate", () => {
  const cut = (page: string, target: string) => {
    const spot = locate(page, target);
    return spot && page.slice(spot.index, spot.end);
  };

  it("is null for a missing target", () => {
    assert.equal(cut("hello world", "bye"), null);
  });

  it("ignores case and spacing of the target", () => {
    assert.equal(cut("preço: R$ 10,00 à vista", "r$10,00"), "R$ 10,00");
  });
});

describe("text_changed without selector, the watched value itself changes", () => {
  const watch: WatchTarget = { monitorMode: "text_changed", targetText: "19h", cssSelector: null };
  const page = (time: string, extra = "") =>
    `<body><h1>Mostra de Cinema de Bairro</h1><p>Sessão de abertura</p><p>${time}</p><p>Entrada pela rua lateral do cinema</p>${extra}</body>`;

  it("keeps following the same spot after the first change", () => {
    const r = simulate(watch, [page("19h"), page("20h30"), page("20h30"), page("21h, sala 2")]);
    assert.deepEqual(r.map((x) => x.change?.summary ?? null), [null, "“19h” virou “20h30”", null, "“20h30” virou “21h, sala 2”"]);
  });

  it("is not fooled by the old value showing up elsewhere", () => {
    const other = "<p>Sessão infantil no domingo, com oficina</p><p>19h</p>";
    const r = simulate(watch, [page("19h", other), page("20h", other)]);
    assert.equal(r[1].change?.summary, "“19h” virou “20h”");
  });

  it("says when the page no longer has the spot at all", () => {
    const r = simulate(watch, [page("19h"), "<body><p>Página em manutenção</p></body>"]);
    assert.equal(r[1].change?.summary, "O trecho não está mais na página");
  });

  it("reads snapshots saved by older versions, which had no context", () => {
    const first = decideCheck(watch, pageTextFor(watch, page("19h")), null);
    const { present, excerpt } = first.observation;
    const old = { contentHash: first.observation.key, contentText: JSON.stringify({ mode: "text_changed", present, excerpt }) };
    assert.equal(decideCheck(watch, pageTextFor(watch, page("19h"), old), old).unchanged, true);
    assert.equal(decideCheck(watch, pageTextFor(watch, page("20h"), old), old).change?.summary, "“19h” virou “20h”");
  });
});

describe("what the preview finds, the check finds too", () => {
  it("text that only exists inside <header>", () => {
    const html = "<body><article><header><h1>Oficina de dados</h1><p>Turma de março</p></header><p>texto</p></article></body>";
    const watch: WatchTarget = { monitorMode: "text_changed", targetText: "Turma de março", cssSelector: null };
    assert.equal(probeHtml(html, [], watch.targetText).textFound, true);
    const [first] = simulate(watch, [html]);
    assert.equal(first.observation.present, true);
  });
});

describe("no false \"it is gone\"", () => {
  const watch: WatchTarget = { monitorMode: "text_disappears", targetText: "Inscrição aberta", cssSelector: null };
  const kinds = (w: WatchTarget, pages: string[]) => simulate(w, pages).map((r) => r.change?.kind ?? null);

  it("when the accents are encoded in another way", () => {
    assert.deepEqual(kinds(watch, ["<p>Inscrição aberta</p>", `<p>${"Inscrição aberta".normalize("NFD")}</p>`]), [null, null]);
  });

  it("when the page grows past the amount of text we store", () => {
    assert.deepEqual(kinds(watch, ["<p>Inscrição aberta</p>", `<p>${"a ".repeat(60_000)}</p><p>Inscrição aberta</p>`]), [null, null]);
  });

  it("but an element left empty is gone", () => {
    const w = { ...watch, cssSelector: ".s" };
    assert.deepEqual(kinds(w, ["<p>x</p><b class=s>Inscrição aberta</b>", "<p>x</p><b class=s></b>"]), [null, "disappeared"]);
  });
});

describe("text_changed without selector, long target", () => {
  const target = "Inscrições para o processo seletivo de 2027 abertas até 30 de novembro";
  const watch: WatchTarget = { monitorMode: "text_changed", targetText: target, cssSelector: null };
  const page = (t: string) => `<body><h1>Edital</h1><p>${t}</p><p>Contato: rh@exemplo.com</p></body>`;

  it("finds the target by how it begins and diffs the edit", () => {
    const edited = target.replace("30 de novembro", "15 de dezembro");
    const [, second] = simulate(watch, [page(target), page(edited)]);
    assert.equal(second.notify, true);
    assert.match(second.observation.excerpt, /15 de dezembro/);
    assert.match(second.change?.summary ?? "", /15 de dezembro/);
  });
});
