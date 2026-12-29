import { localRelay, previewHtml } from "./local-room-preview.ts";
const base = '<head><script src="purr-game.js"></script></head>{"args":[]}';
Deno.test("requires a bounded explicit signaling port", () => {
  if (localRelay(23456) !== "ws://127.0.0.1:23456/signal") {
    throw Error("incorrect endpoint");
  }
  for (const port of [0, -1, 80, 65536, 1.5, NaN, Infinity]) {
    let rejected = false;
    try {
      localRelay(port);
    } catch {
      rejected = true;
    }
    if (!rejected) throw Error("accepted invalid port");
  }
});
Deno.test("only the served preview HTML opts in before the pinned runtime", () => {
  const page = previewHtml(base, 23456);
  if (
    page.indexOf("__mimicoLocalRoomPort") >=
      page.indexOf('src="purr-game.js"') ||
    !page.includes('window.Purr={relay:"ws://127.0.0.1:23456/signal"}') ||
    base.includes("__mimicoLocalRoomPort")
  ) throw Error("unexpected local bootstrap");
  for (
    const invalid of [
      "",
      base + base,
      previewHtml(base, 23456),
      base.replace('"args":[]', '"args":["--host"]'),
    ]
  ) {
    let rejected = false;
    try {
      previewHtml(invalid, 23456);
    } catch {
      rejected = true;
    }
    if (!rejected) throw Error("accepted unrecognized startup HTML");
  }
});
