import {
  renderFilePuml,
  renderModulePuml,
  renderModuleSvg,
} from "./architecture_diagrams.ts";
import {
  buildGraph,
  moduleTopology,
  render,
  validateFeatureLayout,
} from "./architecture.ts";
function equal(a: unknown, b: unknown) {
  if (JSON.stringify(a) !== JSON.stringify(b)) {
    throw new Error(JSON.stringify({ actual: a, expected: b }));
  }
}
Deno.test("code references, literal scene dependencies and stable ordering, no comments or quoted class mentions", () => {
  const files = [
    {
      path: "scripts/app/view.gd",
      text:
        'class_name View\nextends Body\n# Ignored\nvar text = "Ignored"\nvar other: Other\nvar scene = preload("res://scenes/main.tscn")',
    },
    { path: "scripts/player/body.gd", text: "class_name Body\nextends Node3D" },
    { path: "scripts/player/other.gd", text: "class_name Other\nextends Node" },
    {
      path: "scripts/player/ignored.gd",
      text: "class_name Ignored\nextends Node",
    },
    {
      path: "scenes/main.tscn",
      text:
        '[ext_resource type="Script" path="res://scripts/app/view.gd" id="1"]',
    },
    { path: ".plan/config.json", text: "private-secret" },
    { path: "addons/vendored.gd", text: "class_name Unknown" },
  ];
  const g = buildGraph(files);
  equal(g, buildGraph([...files].reverse()));
  equal(g.files.length, 5);
  equal(g.edges.map((e) => [e.from, e.to, e.kind]), [
    ["scenes/main.tscn", "scripts/app/view.gd", "resource"],
    ["scripts/app/view.gd", "scenes/main.tscn", "resource"],
    ["scripts/app/view.gd", "scripts/player/body.gd", "extends"],
    ["scripts/app/view.gd", "scripts/player/other.gd", "symbol"],
  ]);
  const html = render(g, "a".repeat(40));
  equal(html.includes("private-secret"), false);
  equal(html.includes('href="./"'), true);
  equal(html.includes("a".repeat(40) + "/scripts/player/body.gd"), true);
});
Deno.test("HTML escapes metadata; rejects non-SHA revisions", () => {
  const graph = {
    files: [{
      path: "scripts/app/view.gd",
      module: "app",
      className: "<script>alert(1)</script>",
      base: "<unsafe>",
    }],
    edges: [],
  };
  const html = render(graph, "b".repeat(40));
  equal(html.includes("<script>alert"), false);
  equal(html.includes("&lt;script&gt;"), true);
  let threw = false;
  try {
    render(graph, '"><script>');
  } catch {
    threw = true;
  }
  equal(threw, true);
});

Deno.test("feature DAG, leaf closure, forbidden reverse edge and missing scoped resource", () => {
  const files = [
    {
      path: "modules/interaction/switch.gd",
      text: "class_name Switch\nextends Node",
    },
    {
      path: "modules/networking/session.gd",
      text: "class_name Session\nextends Node",
    },
    {
      path: "modules/player/pawn.gd",
      text: "class_name Pawn\nextends Node\nvar action: Switch",
    },
    {
      path: "modules/simulation/arena.gd",
      text: "class_name Arena\nextends Node\nvar pawn: Pawn",
    },
    {
      path: "lab/main.gd",
      text: "extends Node\nvar arena: Arena\nvar session: Session",
    },
  ];
  const graph = buildGraph(files);
  equal(validateFeatureLayout(graph), []);
  const t = moduleTopology(graph);
  equal(t.cycles, []);
  equal(t.closure.interaction, []);
  equal(t.closure.lab, ["interaction", "networking", "player", "simulation"]);
  equal(t.closure.simulation, ["interaction", "player"]);
  const bad = buildGraph(
    files.map((f) =>
      f.path.endsWith("switch.gd")
        ? {
          ...f,
          text: f.text +
            '\nvar arena: Arena\nvar old = preload("res://scripts/app/old.gd")',
        }
        : f
    ),
  );
  const failures = validateFeatureLayout(bad);
  equal(
    failures.some((e) =>
      e.includes("Prohibited module dependency: interaction -> simulation")
    ),
    true,
  );
  equal(failures.some((e) => e.includes("Cyclic feature groups")), true);
  equal(failures.some((e) => e.includes("Unresolved project resource")), true);
  const html = render(graph, "c".repeat(40));
  equal(html.includes("keine weiteren (Leaf)"), true);
  equal(html.includes("Mitkopieren"), true);
});

Deno.test("SVG and PlantUML are deterministic, complete and local graph projections", () => {
  const graph = buildGraph([
    {
      path: "modules/interaction/switch.gd",
      text: "class_name Switch\nextends Node",
    },
    {
      path: "modules/networking/session.gd",
      text: "class_name Session\nextends Node",
    },
    {
      path: "modules/player/pawn.gd",
      text: "class_name Pawn\nextends Node\nvar action: Switch",
    },
    {
      path: "modules/simulation/arena.gd",
      text: "class_name Arena\nextends Node\nvar pawn: Pawn",
    },
    {
      path: "lab/main.gd",
      text: "extends Node\nvar arena: Arena\nvar session: Session",
    },
  ]);
  const t = moduleTopology(graph), rev = "e".repeat(40);
  const svg = renderModuleSvg(graph, t);
  equal(svg, renderModuleSvg(graph, t));
  equal([...svg.matchAll(/data-module="/g)].length, t.groups.length);
  equal([...svg.matchAll(/data-edge="/g)].length, t.uniqueModuleEdges);
  equal(svg.includes('href="#module-player"'), true);
  equal(svg.includes("<script"), false);
  equal(renderModuleSvg(graph, t, false).includes("<a href="), false);
  const modules = renderModulePuml(graph, t, rev),
    files = renderFilePuml(graph, rev);
  equal([...modules.matchAll(/^component /gm)].length, t.groups.length);
  equal([...modules.matchAll(/^M\d+ --> M\d+/gm)].length, t.uniqueModuleEdges);
  equal([...files.matchAll(/^  class /gm)].length, graph.files.length);
  equal(
    [...files.matchAll(/^F\d+ (?:--\|>|\.\.>|-->) F\d+/gm)].length,
    graph.edges.length,
  );
  equal(modules, renderModulePuml(graph, t, rev));
  equal(files, renderFilePuml(graph, rev));
  equal(files.includes("!include"), false);
  let failed = false;
  try {
    renderFilePuml(graph, "!include");
  } catch {
    failed = true;
  }
  equal(failed, true);
});
