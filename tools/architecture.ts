import {
  renderFilePuml,
  renderModulePuml,
  renderModuleSvg,
} from "./architecture_diagrams.ts";
// Source-first, deterministic, read-only view of the public lab. No raw source,
// planning documents, environment variables (other than SHA), or vendor contents
// are included in the exported HTML.
export type Source = { path: string; text: string };
export type FileNode = {
  path: string;
  module: string;
  className: string | null;
  base: string | null;
};
export type Edge = {
  from: string;
  to: string;
  kind: "extends" | "symbol" | "resource";
};
export type Graph = {
  files: FileNode[];
  edges: Edge[];
  missingScopedReferences?: { from: string; to: string }[];
};
const order = (a: string, b: string) => a < b ? -1 : a > b ? 1 : 0;
const allowed =
  /^(?:(?:scripts|modules)\/(?:[A-Za-z0-9_-]+\/)+[A-Za-z0-9_-]+\.(?:gd|tscn|tres)|(?:lab|scenes|resources)\/(?:[A-Za-z0-9_-]+\/)*[A-Za-z0-9_-]+\.(?:gd|tscn|tres))$/;
const scope = (p: string) =>
  p.startsWith("scripts/") || p.startsWith("modules/")
    ? p.split("/")[1]
    : p.split("/")[0];
const responsibilities: Record<string, string> = {
  lab: "Komposition, Hauptszene, lokale UI und Weltansicht",
  app: "Einstieg, lokale UI und Konfiguration",
  networking: "Session-Adapter, Status, Netzwerk-Konfiguration und Störpfad",
  player: "Pawn und Konfiguration; separat lesende lokale Avatarprojektion",
  interaction: "Interaktionen und Cooldowns im Match",
  simulation: "Spawn, Ownership und Match-Objekte",
  presentation: "Lokale Darstellung; Projektion des Match-Zustands",
  scenes: "Komposition von Szenen und Objekten",
  resources: "Bearbeitbare Projekt- und Balancing-Werte",
};
const groupName: Record<string, string> = {
  lab: "Lab-Komposition",
  app: "App",
  networking: "Netzwerk",
  player: "Player",
  interaction: "Interaktion",
  simulation: "Simulation",
  presentation: "Darstellung",
  scenes: "Szenen",
  resources: "Resources",
};

// Lexical GDScript scan: skip comments and entire string literals (including
// triple strings). Only direct class tokens and exact res:// literals count.
// This is an evidence map, not a parser or an inferred dynamic call graph.
function tokens(text: string): { value: string; string: boolean }[] {
  const pattern =
    /#[^\n]*|"""[\s\S]*?"""|'''[\s\S]*?'''|"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|[A-Za-z_][A-Za-z0-9_]*/g;
  return Array.from(text.matchAll(pattern)).flatMap<
    { value: string; string: boolean }
  >(([value]) => {
    if (value.startsWith("#")) return [];
    if (value.startsWith('"""') || value.startsWith("'''")) return [];
    if (value.startsWith('"') || value.startsWith("'")) {
      return [{ value: value.slice(1, -1), string: true }];
    }
    return [{ value, string: false }];
  });
}

export function buildGraph(inputs: Source[]): Graph {
  const source = inputs.filter(({ path }) => allowed.test(path)).sort((a, b) =>
    order(a.path, b.path)
  );
  const byPath = new Map<string, FileNode>();
  const byClass = new Map<string, string>();
  const byTokens = new Map<string, ReturnType<typeof tokens>>();
  for (const { path, text } of source) {
    if (byPath.has(path)) throw new Error("Duplicate source path");
    const ts = path.endsWith(".gd") ? tokens(text) : [];
    byTokens.set(path, ts);
    const next = (key: string) => {
      const index = ts.findIndex((t) => !t.string && t.value === key);
      const token = ts[index + 1];
      return index >= 0 && token && !token.string ? token.value : null;
    };
    const f = {
      path,
      module: scope(path),
      className: next("class_name"),
      base: next("extends"),
    };
    byPath.set(path, f);
    if (f.className) {
      if (byClass.has(f.className)) {
        throw new Error("Duplicate class_name: " + f.className);
      }
      byClass.set(f.className, path);
    }
  }
  const edges = new Map<string, Edge>();
  const missing = new Map<string, { from: string; to: string }>();
  const resource = (from: string, to: string) => {
    if (allowed.test(to) && !byPath.has(to)) {
      missing.set(from + "\0" + to, { from, to });
    }
    add(from, to, "resource");
  };
  const add = (from: string, to: string | undefined, kind: Edge["kind"]) => {
    if (!to || from === to || !byPath.has(to)) return;
    edges.set([from, to, kind].join("\0"), { from, to, kind });
  };
  for (const { path, text } of source) {
    const file = byPath.get(path)!;
    if (file.base) add(path, byClass.get(file.base), "extends");
    const ts = byTokens.get(path)!;
    if (path.endsWith(".gd")) {
      for (const t of ts) {
        if (t.string) {
          if (t.value.startsWith("res://")) {
            resource(path, t.value.slice(6));
          }
        } else if (t.value !== file.base) {
          add(path, byClass.get(t.value), "symbol");
        }
      }
    } else {
      for (
        const m of text.matchAll(
          /^\[ext_resource[^\n]*\bpath="res:\/\/([^"]+)"[^\n]*\]$/gm,
        )
      ) {
        resource(path, m[1]);
      }
    }
  }
  return {
    files: [...byPath.values()],
    missingScopedReferences: [...missing.values()].sort((a, b) =>
      order(a.from, b.from) || order(a.to, b.to)
    ),
    edges: [...edges.values()].sort((a, b) =>
      order(a.from, b.from) || order(a.to, b.to) || order(a.kind, b.kind)
    ),
  };
}
// Directed links mean a feature references another feature, not the reverse.
// Update this explicit policy when a legitimate new module is introduced.
export const featurePolicy: Readonly<Record<string, readonly string[]>> = {
  interaction: [],
  networking: [],
  player: ["interaction"],
  simulation: ["player"],
  lab: ["interaction", "networking", "player", "simulation"],
};

export function moduleTopology(graph: Graph) {
  const groups = [...new Set(graph.files.map((f) => f.module))].sort(order);
  const owner = new Map(graph.files.map((f) => [f.path, f.module]));
  const direct: Record<string, string[]> = Object.fromEntries(
    groups.map((g) => [g, []]),
  );
  let crossFileEdges = 0;
  for (const e of graph.edges) {
    const from = owner.get(e.from), to = owner.get(e.to);
    if (!from || !to || from === to) continue;
    crossFileEdges++;
    if (!direct[from].includes(to)) direct[from].push(to);
  }
  for (const g of groups) direct[g].sort(order);
  const closure: Record<string, string[]> = {};
  const cycles: string[] = [];
  for (const g of groups) {
    const found = new Set<string>();
    const pending = [...direct[g]];
    while (pending.length) {
      const n = pending.pop()!;
      if (found.has(n)) continue;
      found.add(n);
      pending.push(...direct[n]);
    }
    if (found.has(g)) cycles.push(g);
    found.delete(g);
    closure[g] = [...found].sort(order);
  }
  return {
    groups,
    direct,
    closure,
    cycles,
    crossFileEdges,
    uniqueModuleEdges: groups.reduce((sum, g) => sum + direct[g].length, 0),
  };
}

export function validateFeatureLayout(graph: Graph): string[] {
  const topology = moduleTopology(graph);
  const expected = Object.keys(featurePolicy).sort(order);
  const errors: string[] = [];
  if (JSON.stringify(topology.groups) !== JSON.stringify(expected)) {
    errors.push(
      "Unexpected module set (review featurePolicy before introducing a new module)",
    );
  }
  for (const file of graph.files) {
    if (!(file.path.startsWith("lab/") || file.path.startsWith("modules/"))) {
      errors.push("Legacy source location: " + file.path);
    }
    if (file.path.startsWith("modules/") && !(file.module in featurePolicy)) {
      errors.push("Undeclared feature: " + file.path);
    }
  }
  for (const ref of graph.missingScopedReferences ?? []) {
    errors.push("Unresolved project resource: " + ref.from + " -> " + ref.to);
  }
  for (const [from, targets] of Object.entries(topology.direct)) {
    for (const to of targets) {
      if (!featurePolicy[from]?.includes(to)) {
        errors.push("Prohibited module dependency: " + from + " -> " + to);
      }
    }
  }
  if (topology.cycles.length) {
    errors.push("Cyclic feature groups: " + topology.cycles.join(", "));
  }
  return errors;
}

const esc = (s: string | number) =>
  String(s).replace(
    /[&<>"']/g,
    (c) => ({
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#39;",
    }[c]!),
  );
const repo = "https://github.com/erfan-robot/multiplayer_cheetah_lab";
const label = (m: string) => groupName[m] ?? m;
const kindLabel: Record<Edge["kind"], string> = {
  extends: "Vererbung",
  symbol: "Klassenreferenz",
  resource: "Ressourcenreferenz",
};

export function render(graph: Graph, revision: string): string {
  if (!/^[a-f0-9]{40}$/.test(revision)) {
    throw new Error("Expected full Git commit SHA");
  }
  const topology = moduleTopology(graph);
  const groups = topology.groups;
  const moduleFor = new Map(graph.files.map((f) => [f.path, f.module]));
  const cross = new Map<string, Edge[]>();
  for (const e of graph.edges) {
    const a = moduleFor.get(e.from), b = moduleFor.get(e.to);
    if (!a || !b || a === b) continue;
    const k = a + "/" + b;
    cross.set(k, [...(cross.get(k) ?? []), e]);
  }
  const sourceLink = (path: string, caption = path) =>
    `<a href="${repo}/blob/${revision}/${
      path.split("/").map(encodeURIComponent).join("/")
    }">${esc(caption)}</a>`;
  const networkRows = [...cross.entries()].sort(([a], [b]) => order(a, b)).map(
    ([key, edges]) => {
      const [a, b] = key.split("/");
      return `<details class="edge"><summary><span>${
        esc(label(a))
      }</span><b aria-label="verweist auf">→</b><span>${
        esc(label(b))
      }</span><small>${edges.length} Belege</small></summary><ul>${
        edges.map((e) =>
          `<li>${sourceLink(e.from)} → ${sourceLink(e.to)} <small>${
            kindLabel[e.kind]
          }</small></li>`
        ).join("")
      }</ul></details>`;
    },
  ).join("");
  const cards = groups.map((m) => {
    const nodes = graph.files.filter((f) => f.module === m);
    const out = topology.direct[m];
    const closure = topology.closure[m];
    return `<section class="card" id="module-${esc(m)}"><h3>${
      esc(label(m))
    } <small>${nodes.length} Dateien</small></h3><p>${
      esc(responsibilities[m] ?? "Weitere Projektdateien")
    }</p><p class="muted">Verweist auf: ${
      out.map((x) => esc(label(x))).join(", ") ||
      "keine anderen erfassten Module"
    }</p><p class="muted"><strong>Mitkopieren (Projektmodule):</strong> ${
      closure.map((x) => esc(label(x))).join(", ") || "keine weiteren (Leaf)"
    }</p><details><summary>Dateien und Klassen</summary><ul>${
      nodes.map((n) =>
        `<li>${sourceLink(n.path, n.className ?? n.path.split("/").at(-1)!)}${
          n.base ? ` <small>extends ${esc(n.base)}</small>` : ""
        }<br><small>${esc(n.path)}</small></li>`
      ).join("")
    }</ul></details></section>`;
  }).join("");
  return `<!doctype html><html lang="de"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Cheetah Lab · Architektur</title><style>
:root{color-scheme:dark;--bg:#0e1726;--panel:#172439;--line:#354762;--text:#e5edf8;--muted:#a9bad0;--accent:#50d9cf}
*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--text);font:16px/1.5 system-ui,sans-serif}main{max-width:1100px;margin:auto;padding:28px 20px 56px}a{color:var(--accent);overflow-wrap:anywhere}nav{display:flex;flex-wrap:wrap;gap:14px}h1{font-size:clamp(2rem,4vw,3rem);margin:.6em 0 .2em}h2{margin-top:1.6em}h3{margin:0}.muted,small{color:var(--muted)}.metrics{display:flex;gap:12px;flex-wrap:wrap;margin:20px 0}.metric{flex:1 1 125px;background:var(--panel);border:1px solid var(--line);border-radius:16px;padding:14px}.metric strong{display:block;font-size:1.7rem;color:var(--accent)}.grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,260px),1fr));gap:12px}.card,.edge{background:var(--panel);border:1px solid var(--line);border-radius:14px;padding:15px}.card p{margin:.5em 0}.card:target{outline:2px solid var(--accent);scroll-margin-top:12px}.diagram{max-width:760px;overflow-x:auto;border-radius:14px}.diagram svg{width:100%;height:auto;min-width:500px;display:block}.diagram svg a:hover rect{stroke:#fff;stroke-width:3}.edge{margin:8px 0}summary{cursor:pointer;color:var(--text)}summary:hover{color:var(--accent)}.edge summary{display:flex;gap:12px;flex-wrap:wrap;align-items:center}.edge summary b{color:var(--accent)}.edge summary small{margin-left:auto}li{margin:6px 0;overflow-wrap:anywhere}footer{margin-top:30px;font-size:.9rem;color:var(--muted)}@media(max-width:500px){main{padding:18px 14px}.edge summary small{margin-left:0}}
</style></head><body><main><nav><a href="./">← Roadmap</a><a href="${repo}/tree/${revision}">Git-Stand öffnen ↗</a></nav><h1>Architektur · Cheetah Lab</h1><p class="muted">Stand <code>${
    revision.slice(0, 7)
  }</code> · automatisch aus den Projektdateien dieses Commits erzeugt.</p>
<div class="metrics"><div class="metric"><strong>${groups.length}</strong>Module</div><div class="metric"><strong>${graph.files.length}</strong>Projektdateien</div><div class="metric"><strong>${graph.edges.length}</strong>statische Referenzen</div><div class="metric"><strong>${topology.cycles.length}</strong>Module in Zyklen</div></div>
<h2>Moduldiagramm</h2><p>Die Pfeile zeigen die statischen Referenzen von abhängigen zu benötigten Modulen. Türkise Knoten sind Leaves. Tippe auf einen Knoten, um zu den Dateien zu springen.</p><div class="diagram">${
    renderModuleSvg(graph, topology)
  }</div><p><a href="./architecture.svg" download>SVG herunterladen</a> · <a href="./modules.puml" download>PlantUML Module</a> · <a href="./files.puml" download>PlantUML Dateien/Klassen</a></p>
<h2>Module und Zuständigkeiten</h2><p>Die Kacheln entsprechen den fachlichen Ordnern. Mitkopieren zeigt die transitive Abhängigkeitsmenge innerhalb dieses Projekts. Godot, Purr und weitere Laufzeitvoraussetzungen bleiben zusätzlich nötig.</p><div class="grid">${cards}</div>
<h2>Abhängigkeiten zwischen Modulen</h2><p>Ein Pfeil A → B bedeutet: Dateien in A verweisen statisch auf Dateien in B. Jeder Eintrag enthält die beobachteten Quell- und Zieldateien.</p>${
    networkRows || "<p>Keine auflösbaren modulübergreifenden Referenzen.</p>"
  }
<footer>Scope: getrackte GDScript-, Szenen- und Resource-Dateien unter modules/ und lab/. Die erlaubten statischen Modulrichtungen sind in featurePolicy definiert. Ein Leaf hat keine erfasste Projektmodul-Abhängigkeit, ist aber keine Garantie für eigenständigen Betrieb. Klassennamen werden lexikalisch abgeglichen; Vererbung und literale res://-Verweise werden aufgelöst. Dies ist kein vollständiger Callgraph: dynamische Lookups, Signale, externe Godot/Purr-APIs und Laufzeitpfade fehlen. Keine .plan-Konfiguration, Testlogs, Vendor-Inhalte oder Rohquelltexte werden exportiert. Zuständigkeitsbeschreibungen sind redaktionelle Orientierung.</footer></main></body></html>\n`;
}

async function git(args: string[]): Promise<string> {
  const r = await new Deno.Command("git", {
    args,
    stdout: "piped",
    stderr: "piped",
  }).output();
  if (!r.success) throw new Error("Git command failed");
  return new TextDecoder().decode(r.stdout);
}
if (import.meta.main) {
  const paths = (await git([
    "ls-files",
    "-z",
    "--",
    "modules",
    "lab",
    "scripts",
    "scenes",
    "resources",
  ]))
    .split("\0").filter((p) => allowed.test(p));
  const inputs = await Promise.all(
    paths.map(async (path) => ({ path, text: await Deno.readTextFile(path) })),
  );
  const graph = buildGraph(inputs);
  const errors = validateFeatureLayout(graph);
  if (errors.length) throw new Error(errors.join("\n"));
  if (Deno.args.includes("--check")) {
    console.log(
      JSON.stringify(
        {
          files: graph.files.length,
          staticReferences: graph.edges.length,
          ...moduleTopology(graph),
        },
        null,
        2,
      ),
    );
    Deno.exit(0);
  }
  const revision = Deno.env.get("GITHUB_SHA") ??
    (await git(["rev-parse", "HEAD"])).trim();
  const sourceDir = "dist/plantool-pages";
  const dir = "dist/cheetah-pages";
  await Deno.mkdir(dir, { recursive: true });
  const stat = await Deno.lstat(dir);
  if (!stat.isDirectory || stat.isSymlink) {
    throw new Error("Unsafe export directory");
  }
  for await (const entry of Deno.readDir(dir)) {
    if (
      !entry.isFile || entry.isSymlink ||
      ![
        "index.html",
        "architecture.html",
        "architecture.json",
        "quality.html",
        "quality.json",
        "architecture.svg",
        "modules.puml",
        "files.puml",
        ".nojekyll",
      ].includes(entry.name)
    ) {
      throw new Error("Unexpected public output file: " + entry.name);
    }
  }
  const html = await Deno.readTextFile(sourceDir + "/index.html");
  const link =
    '<nav aria-label="Projektübersicht" style="position:sticky;top:0;z-index:10;background:#172439;padding:12px 20px"><a style="color:#50d9cf" href="./architecture.html">Architektur ↗</a> · <a style="color:#50d9cf" href="./quality.html">Codequalität ↗</a> · <a style="color:#50d9cf" href="./play/">Spielen (Solo) ↗</a></nav>';
  if (!html.includes("</body>") || !html.includes("<body")) {
    throw new Error("Unexpected roadmap markup");
  }
  const linked = html.replace(/<body(?:\s[^>]*)?>/, (m) => m + link);
  if (!linked.includes('href="./architecture.html"')) {
    throw new Error("Architecture link missing");
  }
  await Deno.writeTextFile(dir + "/index.html", linked);
  await Deno.writeTextFile(
    dir + "/architecture.html",
    render(graph, revision),
  );
  const topology = moduleTopology(graph);
  await Deno.writeTextFile(
    dir + "/architecture.svg",
    renderModuleSvg(graph, topology, false),
  );
  await Deno.writeTextFile(
    dir + "/modules.puml",
    renderModulePuml(graph, topology, revision),
  );
  await Deno.writeTextFile(
    dir + "/files.puml",
    renderFilePuml(graph, revision),
  );
  await Deno.writeTextFile(dir + "/.nojekyll", "");
}
