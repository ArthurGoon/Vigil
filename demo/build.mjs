// Gera docs/ (GitHub Pages) a partir do código do produto. `build()` devolve os
// arquivos em memória; o teste compara com o que está em docs/.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import * as esbuild from "esbuild";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = (path) => readFileSync(join(root, path));
const text = (path) => read(path).toString("utf8");

/** A demonstração tem fundo branco sempre: desliga o modo escuro do painel e da caneta. */
const lightOnly = (source) => source.replaceAll("(prefers-color-scheme: dark)", "not all");

export async function build() {
  const common = { absWorkingDir: root, bundle: true, write: false, metafile: true, format: "esm", target: "es2022", minify: true, legalComments: "none" };
  const core = await esbuild.build({
    ...common,
    entryPoints: ["demo/core.ts"],
    platform: "browser",
    alias: { "node:crypto": "./demo/crypto.ts" },
    define: { "process.env": '{"VIGIL_CHECK_COOLDOWN":"0"}' },
  });
  const background = await esbuild.build({
    ...common,
    entryPoints: ["extension/background.js"],
    define: { chrome: "window.demoChrome", fetch: "window.demoFetch" },
  });
  const pen = await esbuild.transform(lightOnly(text("extension/content.js")), {
    define: { chrome: "window.demoChrome" },
    target: "es2022",
    minify: true,
  });

  const packages = [...new Set(Object.keys(core.metafile.inputs).map((p) => /^node_modules\/((?:@[^/]+\/)?[^/]+)/.exec(p)?.[1]).filter(Boolean))].sort();
  const licenses = packages.map((name) => {
    const { version, license } = JSON.parse(text(`node_modules/${name}/package.json`));
    return `${name} ${version} (${license})\n\n${text(`node_modules/${name}/LICENSE`).trim()}\n`;
  });

  return {
    ".nojekyll": Buffer.from(""),
    "index.html": read("demo/site/index.html"),
    "demo.css": read("demo/site/demo.css"),
    "demo.js": read("demo/site/demo.js"),
    "evento.html": read("fixtures/demo/evento.html"),
    "vigil.js": Buffer.from(core.outputFiles[0].contents),
    "extensao.js": Buffer.from(background.outputFiles[0].contents),
    "caneta.js": Buffer.from(pen.code),
    "licencas.txt": Buffer.from(`Bibliotecas incluídas em vigil.js\n\n${licenses.join("\n---\n\n")}`),
    "painel/index.html": Buffer.from(
      text("web/index.html").replace('<script type="module" src="app.js">', '<script src="ponte.js"></script>\n    <script type="module" src="app.js">')
    ),
    "painel/ponte.js": read("demo/site/ponte.js"),
    "painel/app.js": read("web/app.js"),
    "painel/style.css": Buffer.from(lightOnly(text("web/style.css"))),
    "painel/favicon.svg": read("web/favicon.svg"),
    "painel/fonts/inter.woff2": read("web/fonts/inter.woff2"),
    "painel/fonts/OFL.txt": read("web/fonts/OFL.txt"),
  };
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const files = await build();
  for (const [path, content] of Object.entries(files)) {
    const target = join(root, "docs", path);
    mkdirSync(dirname(target), { recursive: true });
    writeFileSync(target, content);
  }
  console.log(`docs/: ${Object.keys(files).length} arquivos, ${Math.round(files["vigil.js"].length / 1024)} KB de lógica do produto`);
}
