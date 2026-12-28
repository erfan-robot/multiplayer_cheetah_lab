// SVG and PlantUML are alternate projections of the same graph.
// No Java, remote service, package or model is used to generate them.
import type { Graph, moduleTopology } from "./architecture.ts";
type Topology = ReturnType<typeof moduleTopology>;

const order = (a: string, b: string) => a < b ? -1 : a > b ? 1 : 0;
const xml = (s: string | number) =>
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
// Restrict labels to a literal subset. No directives or line injection.
const umlLabel = (s: string) => s.replace(/[^A-Za-z0-9_./ -]/g, " ");
const aliases = (names: string[], prefix: string) =>
  new Map([...names].sort(order).map((name, i) => [name, prefix + i]));
const edgeCounts = (graph: Graph) => {
  const owner = new Map(graph.files.map((f) => [f.path, f.module]));
  const count = new Map<string, number>();
  for (const e of graph.edges) {
    const from = owner.get(e.from), to = owner.get(e.to);
    if (!from || !to || from === to) continue;
    const k = from + "\0" + to;
    count.set(k, (count.get(k) ?? 0) + 1);
  }
  return count;
};

export function renderModuleSvg(
  graph: Graph,
  topology: Topology,
  clickable = true,
): string {
  const title =
    '<title id="moduleGraphTitle">Statische Modulabhängigkeiten</title>';
  if (topology.cycles.length) {
    return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 760 95" role="img" aria-labelledby="moduleGraphTitle">' +
      title +
      '<rect width="760" height="95" rx="14" fill="#172439"/><text x="25" y="52" fill="#e5edf8" font-size="18">Zyklische Module – siehe Abhängigkeitsliste.</text></svg>\n';
  }
  const depth = new Map<string, number>();
  function visit(m: string): number {
    if (depth.has(m)) return depth.get(m)!;
    const d = Math.max(0, ...topology.direct[m].map((n) => visit(n) + 1));
    depth.set(m, d);
    return d;
  }
  for (const m of topology.groups) visit(m);
  const maxDepth = Math.max(0, ...depth.values());
  const ranks = Array.from(
    { length: maxDepth + 1 },
    (_, r) =>
      topology.groups.filter((m) => maxDepth - (depth.get(m) ?? 0) === r),
  );
  const boxW = 182, boxH = 72, rowGap = 100, top = 40;
  const width = Math.max(
    760,
    Math.max(1, ...ranks.map((r) => r.length)) * 230 + 130,
  );
  const height = top + ranks.length * (boxH + rowGap) - rowGap + 44;
  const points = new Map<string, { x: number; y: number; rank: number }>();
  ranks.forEach((row, rank) =>
    row.forEach((m, i) => {
      const x = (width / (row.length + 1)) * (i + 1) - boxW / 2;
      points.set(m, { x, y: top + rank * (boxH + rowGap), rank });
    })
  );
  const counts = edgeCounts(graph);
  const edges = topology.groups.flatMap((from) =>
    topology.direct[from].map((to) => ({ from, to }))
  );
  const incoming = new Map(
    topology.groups.map((g) => [
      g,
      edges.filter((e) => e.to === g).map((e) => e.from).sort(order),
    ]),
  );
  const port = (p: { x: number; y: number }, idx: number, n: number) =>
    p.x + boxW * (idx + 1) / (n + 1);
  let longLane = 0;
  const paths = edges.map(({ from, to }) => {
    const f = points.get(from)!, t = points.get(to)!;
    const sx = port(
        f,
        topology.direct[from].indexOf(to),
        topology.direct[from].length,
      ),
      sy = f.y + boxH;
    const inc = incoming.get(to)!;
    const tx = port(t, inc.indexOf(from), inc.length), ty = t.y;
    let d: string;
    if (t.rank === f.rank + 1) {
      const mid = (sy + ty) / 2;
      d = "M " + sx + " " + sy + " C " + sx + " " + mid + " " + tx + " " + mid +
        " " + tx + " " + (ty - 4);
    } else {
      const lane = longLane++ % 2 === 0
        ? width - 24 - Math.floor((longLane - 1) / 2) * 10
        : 24 + Math.floor((longLane - 1) / 2) * 10;
      const startY = sy + 20 + ((longLane - 1) % 3) * 8;
      const endY = ty - 22 - ((longLane - 1) % 3) * 8;
      d = "M " + sx + " " + sy + " V " + startY + " H " + lane + " V " + endY +
        " H " + tx + " V " + (ty - 4);
    }
    const n = counts.get(from + "\0" + to) ?? 0;
    return '<path data-edge="' + xml(from + "->" + to) + '" d="' + d +
      '" stroke="#83a9cb" stroke-width="2.1" fill="none" stroke-linejoin="round" marker-end="url(#moduleArrow)"><title>' +
      xml(from + " → " + to + " · " + n + " Referenzen") + "</title></path>";
  }).join("");
  const nodes = topology.groups.map((m) => {
    const p = points.get(m)!;
    const count = graph.files.filter((f) => f.module === m).length;
    const leaf = topology.direct[m].length === 0;
    const contents = '<g data-module="' + xml(m) + '" transform="translate(' +
      p.x + " " + p.y + ')"><rect width="' + boxW + '" height="' + boxH +
      '" rx="12" fill="' + (leaf ? "#153e40" : "#263e58") + '" stroke="' +
      (leaf ? "#50d9cf" : "#7998b9") + '" stroke-width="1.5"/><text x="' +
      boxW / 2 +
      '" y="29" text-anchor="middle" fill="#f3f8ff" font-size="18" font-weight="650">' +
      xml(m) + '</text><text x="' + boxW / 2 +
      '" y="50" text-anchor="middle" font-size="13" fill="#b9d1df">' + count +
      " Dateien" + (leaf ? " · Leaf" : "") + "</text></g>";
    return clickable
      ? '<a href="#module-' + xml(m) + '" aria-label="' +
        xml(m + " Details anzeigen") + '">' + contents + "</a>"
      : contents;
  }).join("");
  return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' + width + " " +
    height +
    '" role="img" aria-labelledby="moduleGraphTitle" font-family="system-ui,sans-serif">' +
    title +
    '<defs><marker id="moduleArrow" markerWidth="8" markerHeight="8" refX="7" refY="4" orient="auto" markerUnits="strokeWidth"><path d="M0 0 L8 4 L0 8 Z" fill="#83a9cb"/></marker></defs><rect width="' +
    width + '" height="' + height + '" rx="14" fill="#111e30"/>' + paths +
    nodes + "</svg>\n";
}

export function renderModulePuml(
  graph: Graph,
  topology: Topology,
  revision: string,
): string {
  if (!/^[a-f0-9]{40}$/.test(revision)) throw Error("Invalid revision");
  const names = [...topology.groups].sort(order),
    a = aliases(names, "M"),
    counts = edgeCounts(graph);
  const lines = [
    "@startuml",
    "' Generated static module references from " + revision,
    "skinparam componentStyle rectangle",
    "top to bottom direction",
  ];
  for (const name of names) {
    lines.push('component "' + umlLabel(name) + '" as ' + a.get(name));
  }
  for (const from of names) {
    for (const to of [...topology.direct[from]].sort(order)) {
      lines.push(
        a.get(from) + " --> " + a.get(to) + " : " +
          counts.get(from + "\0" + to) + " refs",
      );
    }
  }
  lines.push("@enduml", "");
  return lines.join("\n");
}

export function renderFilePuml(graph: Graph, revision: string): string {
  if (!/^[a-f0-9]{40}$/.test(revision)) throw Error("Invalid revision");
  const files = [...graph.files].sort((a, b) => order(a.path, b.path)),
    a = aliases(files.map((f) => f.path), "F");
  const groups = [...new Set(files.map((f) => f.module))].sort(order);
  const lines = [
    "@startuml",
    "' Generated static file/class references from " + revision,
    "hide empty members",
    "skinparam packageStyle rectangle",
  ];
  for (const m of groups) {
    lines.push('package "' + umlLabel(m) + '" {');
    for (const f of files.filter((f) => f.module === m)) {
      const kind = f.path.endsWith(".gd")
        ? "GDScript"
        : f.path.endsWith(".tscn")
        ? "Scene"
        : "Resource";
      const label = umlLabel(f.className ?? f.path.split("/").at(-1)!);
      lines.push(
        '  class "' + label + "\\n" + umlLabel(f.path) + '" as ' +
          a.get(f.path) + " <<" + kind + ">>",
      );
    }
    lines.push("}");
  }
  for (
    const e of [...graph.edges].sort((a, b) =>
      order(a.from, b.from) || order(a.to, b.to) || order(a.kind, b.kind)
    )
  ) {
    if (!a.has(e.from) || !a.has(e.to)) continue;
    const arrow = e.kind === "extends"
      ? " --|> "
      : e.kind === "symbol"
      ? " ..> "
      : " --> ";
    lines.push(a.get(e.from) + arrow + a.get(e.to) + " : " + e.kind);
  }
  lines.push("@enduml", "");
  return lines.join("\n");
}
