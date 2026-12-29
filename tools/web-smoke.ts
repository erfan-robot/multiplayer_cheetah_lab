// A trusted CI-only browser smoke test. No npm dependencies; talk to Chromium CDP.
// The unmodified export is served under a Pages-style prefix; a second navigation
// adds only the existing explicit smoke argument to the HTML response.
const payload = Deno.args[0];
const profile = Deno.args[1];
const browser = Deno.args[2] ?? "google-chrome";
const nativeRecording = Deno.args[3];
const nativeWitness = Deno.args[4];
const incompatibleRecording = Deno.args[5];
if (
  Boolean(nativeRecording) !== Boolean(nativeWitness) ||
  Boolean(nativeRecording) !== Boolean(incompatibleRecording)
) {
  throw Error(
    "Native replay requires recording, witness, and layout fixture, or none",
  );
}
if (
  !payload || !profile ||
  !["google-chrome", "chrome-headless-shell"].includes(browser)
) {
  throw Error(
    "Usage: web-smoke.ts PAYLOAD PROFILE [google-chrome|chrome-headless-shell]",
  );
}
const delay = (ms: number) =>
  new Promise<void>((resolve) => setTimeout(resolve, ms));
const html = await Deno.readTextFile(payload + "/index.html");
if (html.split('"args":[]').length !== 2) {
  throw Error("Unexpected Godot startup config");
}
const types: Record<string, string> = {
  html: "text/html; charset=utf-8",
  js: "application/javascript",
  wasm: "application/wasm",
  pck: "application/octet-stream",
  png: "image/png",
};
const files = new Set<string>();
for await (const f of Deno.readDir(payload)) {
  if (f.isFile && !f.isSymlink) files.add(f.name);
}
const served = new Set<string>();
const server = Deno.serve(
  { hostname: "127.0.0.1", port: 0, onListen() {} },
  async (request) => {
    const url = new URL(request.url);
    if (!url.pathname.startsWith("/play/")) {
      return new Response("Not found", {
        status: 404,
      });
    }
    const file = url.pathname.slice(6) || "index.html";
    if (!files.has(file)) return new Response("Not found", { status: 404 });
    served.add(file);
    const headers = {
      "Content-Type": types[file.split(".").at(-1)!] ??
        "application/octet-stream",
      "Cache-Control": "no-store",
    };
    if (file === "index.html" && url.search === "?smoke=1") {
      return new Response(
        html.replace('"args":[]', '"args":["--","--release-smoke"]'),
        { headers },
      );
    }
    return new Response(await Deno.readFile(payload + "/" + file), { headers });
  },
);
const origin = `http://127.0.0.1:${server.addr.port}`;
await Deno.mkdir(profile, { recursive: false });
// Browser process has no CI credentials or project environment. Network requests
// are also intercepted and checked by CDP, including WebSocket attempts.
const child = new Deno.Command(browser, {
  args: [
    "--headless",
    "--no-sandbox",
    "--disable-background-networking",
    "--no-first-run",
    "--no-default-browser-check",
    "--disable-component-update",
    "--disable-sync",
    "--disable-extensions",
    "--disable-dev-shm-usage",
    "--use-gl=angle",
    "--use-angle=swiftshader",
    "--enable-unsafe-swiftshader",
    "--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE localhost, EXCLUDE 127.0.0.1",
    "--remote-debugging-address=127.0.0.1",
    "--remote-debugging-port=0",
    `--user-data-dir=${profile}`,
    "about:blank",
  ],
  env: {
    HOME: profile,
    PATH: Deno.env.get("PATH") ?? "/usr/bin:/bin",
    LANG: "C.UTF-8",
  },
  clearEnv: true,
  stdout: "null",
  stderr: "null",
}).spawn();
const deadline = Date.now() + 240000;
async function until<T>(probe: () => Promise<T | undefined>): Promise<T> {
  while (Date.now() < deadline) {
    const value = await probe();
    if (value !== undefined) return value;
    await delay(100);
  }
  throw Error("Browser smoke deadline exceeded");
}
let socket: WebSocket | undefined;
try {
  const port = await until(async () => {
    try {
      return (await Deno.readTextFile(profile + "/DevToolsActivePort")).split(
        "\n",
      )[0];
    } catch (e) {
      if (e instanceof Deno.errors.NotFound) return undefined;
      throw e;
    }
  });
  const base = `http://127.0.0.1:${port}`;
  const targets = await (await fetch(base + "/json/list")).json() as {
    type: string;
    webSocketDebuggerUrl: string;
  }[];
  const page = targets.find((t) => t.type === "page");
  if (!page) throw Error("No page target");
  socket = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise<void>((resolve, reject) => {
    socket!.onopen = () => resolve();
    socket!.onerror = reject;
  });
  type Event = {
    id?: number;
    method?: string;
    params?: Record<string, any>;
    result?: any;
    error?: unknown;
  };
  let id = 0;
  const pending = new Map<number, (event: Event) => void>();
  const diagnostics: string[] = [],
    external: string[] = [],
    logs: string[] = [];
  let sawPass = false;
  const call = (method: string, params = {}): Promise<any> =>
    new Promise((resolve, reject) => {
      const key = ++id;
      const timer = setTimeout(() => {
        pending.delete(key);
        reject(Error(`CDP timeout: ${method}`));
      }, 15000);
      pending.set(key, (event) => {
        clearTimeout(timer);
        pending.delete(key);
        event.error
          ? reject(Error(JSON.stringify(event.error)))
          : resolve(event.result);
      });
      socket!.send(JSON.stringify({ id: key, method, params }));
    });
  socket.onmessage = ({ data }) => {
    const event = JSON.parse(String(data)) as Event;
    if (event.id !== undefined) {
      pending.get(event.id)?.(event);
      return;
    }
    const p = event.params ?? {};
    const allowed = (url: string) =>
      url.startsWith(origin + "/play/") || url.startsWith("data:") ||
      url.startsWith("blob:" + origin + "/") || url === "about:blank";
    if (event.method === "Fetch.requestPaused") {
      const permitted = allowed(p.request.url);
      if (!permitted) external.push(p.request.url.split("?")[0]);
      void call(permitted ? "Fetch.continueRequest" : "Fetch.failRequest", {
        requestId: p.requestId,
        ...(permitted ? {} : { errorReason: "BlockedByClient" }),
      }).catch((e) => diagnostics.push(String(e)));
    } else if (event.method === "Network.webSocketCreated") {
      external.push(p.url.split("?")[0]);
    } else if (
      event.method === "Network.responseReceived" && p.response.status >= 400
    ) diagnostics.push(`HTTP ${p.response.status}: ${p.response.url}`);
    else if (event.method === "Runtime.exceptionThrown") {
      diagnostics.push(p.exceptionDetails.text);
    } else if (event.method === "Runtime.consoleAPICalled") {
      const line = p.args.map((x: { value?: unknown; description?: string }) =>
        String(x.value ?? x.description ?? "")
      ).join(" ");
      logs.push(line);
      if (
        p.type === "error" ||
        /^(ERROR:|SCRIPT ERROR:|FAIL |WARNING:)/.test(line)
      ) diagnostics.push(line);
      if (line === "PASS exported_solo") sawPass = true;
    } else if (event.method === "Log.entryAdded" && p.entry.level === "error") {
      diagnostics.push(p.entry.text);
    }
  };
  await call("Runtime.enable");
  await call("Log.enable");
  await call("Page.enable");
  await call("Network.enable");
  await call("Fetch.enable", { patterns: [{ urlPattern: "*" }] });
  await call("Emulation.setDeviceMetricsOverride", {
    width: 1000,
    height: 700,
    deviceScaleFactor: 1,
    mobile: false,
  });
  await call("Page.navigate", { url: origin + "/play/" });
  const state = await until(async () => {
    const { result } = await call("Runtime.evaluate", {
      expression:
        `location.pathname === '/play/' && !document.getElementById('status') && document.querySelector('canvas')?.width > 0 ? ({isolated:crossOriginIsolated,secure:isSecureContext,width:document.querySelector('canvas').width,height:document.querySelector('canvas').height}) : null`,
      returnByValue: true,
    });
    return typeof result?.value === "object" && result.value !== null
      ? result.value
      : undefined;
  });
  if (state.isolated || !state.secure || !state.width || !state.height) {
    throw Error("Unexpected browser environment");
  }
  await delay(500);
  // Purr's explicit smoke asserts the owned grounded pawn and running confirmed ticks.
  await call("Page.navigate", { url: origin + "/play/?smoke=1" });
  await until(async () => sawPass ? true : undefined);
  await delay(200);
  const localRoomState = await call("Runtime.evaluate", {
    expression:
      'typeof window.__mimicoLocalRoomPort === "undefined" && typeof window.__mimicoRoomView === "undefined"',
    returnByValue: true,
  });
  if (localRoomState.result?.value !== true) {
    throw Error("Public Solo artifact unexpectedly enabled local room mode");
  }
  // Local CI only: call the exported Purr runtime's existing Web bridge.
  // The actual Godot scene and keyboard input remain unchanged. No new
  // public replay controls or command endpoints.
  const evalReplay = async (expression: string) => {
    const reply = await call("Runtime.evaluate", {
      expression,
      awaitPromise: true,
      returnByValue: true,
    });
    if (reply.exceptionDetails) {
      throw Error("Replay bridge: " + JSON.stringify(reply.exceptionDetails));
    }
    return reply.result?.value;
  };
  const travelRead = `const host = window.Purr.host;
    const travel = () => {
      const t = host.travel();
      if (!(t instanceof Uint8Array) || t.byteLength !== 336) throw Error("Web travel ABI");
      const d = new DataView(t.buffer, t.byteOffset, t.byteLength);
      const n = (at) => d.getUint32(at, true);
      const hash = n(44).toString(16).padStart(8,"0") + n(40).toString(16).padStart(8,"0");
      return {state:n(0),first:n(4),last:n(12),shown:n(16),checked:n(24),differs:n(28),unreadable:n(32),otherBuild:t[37],hash};
    };
    const settle = async () => { await new Promise(requestAnimationFrame); await new Promise(requestAnimationFrame); }; `;
  const startReplay = await evalReplay(`(async()=>{${travelRead}
    host.keep("travel_keep", 10);
    if (host.ask("pause",1)!==1) throw Error("Web pause refused");
    await settle(); return travel();
  })()`);
  if (startReplay.state !== 3) throw Error("Web match did not pause");
  const samples: Array<{ shown: number; hash: string }> = [startReplay];
  const phases = [
    {
      key: "ArrowRight",
      code: "ArrowRight",
      keyCode: 39,
      down: true,
      ticks: 26,
    },
    {
      key: "ArrowRight",
      code: "ArrowRight",
      keyCode: 39,
      down: false,
      ticks: 18,
    },
    { key: "e", code: "KeyE", keyCode: 69, down: true, ticks: 3 },
    { key: "e", code: "KeyE", keyCode: 69, down: false, ticks: 15 },
    { key: " ", code: "Space", keyCode: 32, down: true, ticks: 12 },
    { key: " ", code: "Space", keyCode: 32, down: false, ticks: 30 },
  ];
  for (const phase of phases) {
    await call("Input.dispatchKeyEvent", {
      type: phase.down ? "rawKeyDown" : "keyUp",
      key: phase.key,
      code: phase.code,
      windowsVirtualKeyCode: phase.keyCode,
      nativeVirtualKeyCode: phase.keyCode,
    });
    const batch = await evalReplay(`(async()=>{${travelRead}
      await settle(); const samples=[]; let tick=travel().shown;
      for(let i=0;i<${phase.ticks};i++){
        if(host.ask("step")!==1)throw Error("Web step refused");
        await settle(); const t=travel();
        if(t.shown!==++tick)throw Error("Web step tick mismatch");
        samples.push({shown:t.shown,hash:t.hash});
      }
      return samples;
    })()`);
    samples.push(...batch);
  }
  const webReplay = await evalReplay(`(async()=>{${travelRead}
    const final=travel(); const recording = host.recording()?.slice();
    if(!(recording instanceof Uint8Array)||!recording.length)throw Error("Missing Web recording");
    if(host.ask("replay",new Uint8Array([1,2,3,4]))===1)throw Error("Invalid Web replay accepted");
    if(travel().shown!==final.shown||travel().hash!==final.hash)throw Error("Invalid Web replay changed match");
    if(host.ask("replay",recording)!==1)throw Error("Valid Web replay refused");
    const samples=${JSON.stringify(samples)};
    for(const s of samples){
      if(host.ask("show",s.shown)!==1)throw Error("Web seek refused");
      const t=travel();
      if(t.hash!==s.hash||t.shown!==s.shown)throw Error("Web hash differs at "+s.shown);
    }
    const replay=travel();
    if(replay.state!==4||replay.differs!==0||replay.unreadable!==0||replay.checked<samples.length-1||replay.hash!==final.hash)throw Error("Web replay verification incomplete: "+JSON.stringify(replay));
    if(host.ask("show",samples[0].shown)!==1||travel().hash!==samples[0].hash)throw Error("Web backwards seek failed");
    if(host.ask("show",final.shown)!==1||travel().hash!==final.hash)throw Error("Web forward seek failed");
    host.ask("replay_end");
    await settle(); const restored=travel();
    if(restored.state!==3||restored.shown!==final.shown||restored.hash!==final.hash)throw Error("Web end replay failed");
    return {start:samples[0],final,replay,recordingBytes:recording.length,samples:samples.length,restored};
  })()`);
  if (!webReplay || webReplay.recordingBytes <= 0) {
    throw Error("Web replay missing evidence");
  }
  // The release pipeline supplies a recording from the same commit's native
  // test project. This tests the real native -> Web boundary, not a second
  // synthetic game or the public client transmitting a replay to a server.
  let nativeToWeb: unknown = null;
  let layoutProven = false;
  if (nativeRecording && nativeWitness) {
    const bytes = await Deno.readFile(nativeRecording);
    const raw = await Deno.readTextFile(nativeWitness);
    if (
      !bytes.length || bytes.length > 1024 * 1024 || raw.length > 1024 * 1024
    ) {
      throw Error("Unexpected native replay witness size");
    }
    const witness = JSON.parse(raw);
    if (
      !Array.isArray(witness.samples) || witness.samples.length !== 221 ||
      witness.bytes !== bytes.length || witness.final.tick !== 221 ||
      witness.samples.some((s: { tick: number; hash: string }, i: number) =>
        s.tick !== i + 1 || !/^[0-9a-f]{16}$/.test(s.hash)
      )
    ) throw Error("Malformed native replay witness");
    // Bounded synthetic fixture only; no raw recordings leave the local runner.
    const encoded = bytes.toBase64();
    const expected = witness.samples.map((
      s: { tick: number; hash: string },
    ) => ({
      tick: s.tick,
      hash: s.hash,
    }));
    nativeToWeb = await evalReplay(`(async()=>{${travelRead}
      const original=travel();
      const native=Uint8Array.from(atob(${
      JSON.stringify(encoded)
    }),x=>x.charCodeAt(0));
      if(host.ask("replay",native)!==1)throw Error("Native recording refused by Web");
      for(const s of ${JSON.stringify(expected)}){
        if(host.ask("show",s.tick)!==1)throw Error("Native-Web seek refused");
        const t=travel();
        if(t.shown!==s.tick||t.hash!==s.hash)throw Error("Native-Web hash mismatch at "+s.tick);
      }
      const result=travel();
      if(result.state!==4||result.checked!==221||result.differs!==0||result.unreadable!==0)throw Error("Native-Web verification incomplete");
      host.ask("replay_end"); await settle();const restored=travel();
      if(restored.state!==3||restored.shown!==original.shown||restored.hash!==original.hash)throw Error("Native-Web restore failed");
      return {recordingBytes:native.length,checked:result.checked,differs:result.differs,hash:result.hash,otherBuild:result.otherBuild,restored:true};
    })()`);
    if (!nativeToWeb) throw Error("Missing native-Web replay evidence");
    // Independently ask the Purr ABI to classify the genuine recording
    // produced by the disposable native build with a different simulated field.
    if (!incompatibleRecording) {
      throw Error("Missing incompatible native fixture");
    }
    const incompatibleBytes = await Deno.readFile(incompatibleRecording);
    if (!incompatibleBytes.length || incompatibleBytes.length > 1024 * 1024) {
      throw Error("Malformed incompatible fixture size");
    }
    const layoutClass = await evalReplay(`(async()=>{${travelRead}
      const original=travel();
      const b=Uint8Array.from(atob(${
      JSON.stringify(incompatibleBytes.toBase64())
    }),x=>x.charCodeAt(0));
      const accepted=host.ask("replay",b)===1;
      const kind=accepted?travel().otherBuild:-1;
      if(accepted){host.ask("replay_end");await settle();}
      if(travel().shown!==original.shown||travel().hash!==original.hash)throw Error("Layout diagnostic changed prior live state");
      return kind;
    })()`);
    if (layoutClass !== 2 && layoutClass !== -1) {
      throw Error("Genuine altered layout did not differ");
    }
    layoutProven = true;
  }

  // CHT-25: exercise the actual visible local file workflow, with no calls
  // to the simulation's mutation API. All recording/playback actions use the
  // Godot menu and actual browser file chooser/download path.
  const uiState = () => evalReplay("window.__mimicoReplayView ?? null");
  const uiWait = async (predicate: (v: any) => boolean, label: string) => {
    const end = Date.now() + 20000;
    let last: any;
    while (Date.now() < end) {
      last = await uiState();
      if (last && predicate(last)) return last;
      await delay(100);
    }
    throw Error(label + ": " + JSON.stringify(last));
  };
  const mouse = async (x: number, y: number) => {
    await call("Input.dispatchMouseEvent", {
      type: "mousePressed",
      x,
      y,
      button: "left",
      clickCount: 1,
    });
    await call("Input.dispatchMouseEvent", {
      type: "mouseReleased",
      x,
      y,
      button: "left",
      clickCount: 1,
    });
    await delay(150);
  };
  const clickReplay = async (name: string) => {
    const v = await uiWait(
      (v) => Boolean(v.controls?.[name]),
      "Replay control " + name,
    );
    const [x, y, w, h] = v.controls[name];
    const bounds = await evalReplay(
      "(()=>{const r=document.querySelector('canvas').getBoundingClientRect();return [r.x,r.y,r.width,r.height]})()",
    );
    await mouse(
      bounds[0] + (x + w / 2) * bounds[2] / v.viewport[0],
      bounds[1] + (y + h / 2) * bounds[3] / v.viewport[1],
    );
  };
  const key = async (
    key: string,
    code: string,
    keyCode: number,
    down: boolean,
  ) =>
    await call("Input.dispatchKeyEvent", {
      type: down ? "rawKeyDown" : "keyUp",
      key,
      code,
      windowsVirtualKeyCode: keyCode,
      nativeVirtualKeyCode: keyCode,
    });
  const freshReplayPage = async () => {
    await call("Page.navigate", { url: "about:blank" });
    await call("Page.navigate", { url: origin + "/play/?replay-proof=1" });
    await uiWait(
      (v) =>
        v.controls?.Import && !v.travel.replaying && v.position.length === 0,
      "Fresh local replay page",
    );
  };
  await freshReplayPage();
  // Existing Solo and Leave controls are native Godot buttons in the top bar.
  await mouse(34, 27);
  const initialUi = await uiWait(
    (v) => v.travel.state === 2 && v.position.length === 3,
    "UI Solo start",
  );
  let pose = initialUi.position;
  for (let i = 0; i < 20 && Math.abs(pose[0]) > 0.7; i++) {
    const code = pose[0] < 0 ? "ArrowRight" : "ArrowLeft";
    const n = code === "ArrowRight" ? 39 : 37;
    await key(code, code, n, true);
    await delay(110);
    await key(code, code, n, false);
    await delay(300);
    const p = await uiState();
    pose = p.position;
  }
  if (
    Math.abs(pose[0]) > 0.9 || Math.abs(initialUi.position[0] - pose[0]) < 1
  ) throw Error("UI movement not witnessed");
  await key("e", "KeyE", 69, true);
  await delay(90);
  await key("e", "KeyE", 69, false);
  await uiWait((v) => v.box === 1, "UI switch action");
  await key(" ", "Space", 32, true);
  await uiWait((v) => v.position[1] > 0.1, "UI jump");
  await key(" ", "Space", 32, false);
  await uiWait((v) => v.position[1] < 0.03, "UI landed");
  const longRetention = await uiWait(
    (v) => v.travel.last >= 660,
    "Recording beyond retained 10-second history",
  );
  if (
    longRetention.travel.first > 1 ||
    longRetention.travel.last - longRetention.travel.first < 660
  ) throw Error("Live recording lost its beginning");
  // Finish the local match; the last real Purr recording remains downloadable.
  await mouse(376, 27);
  const ended = await uiWait(
    (v) => v.saved?.tick > 0 && v.saved?.hash && v.position.length === 0,
    "Finished UI match recording",
  );
  const downloadDir = profile + "/downloads";
  await Deno.mkdir(downloadDir);
  await call("Page.setDownloadBehavior", {
    behavior: "allow",
    downloadPath: downloadDir,
  });
  await clickReplay("Download");
  const replayPath = downloadDir + "/cheetah-match.purrrec";
  const recorded = await until(async () => {
    try {
      const b = await Deno.readFile(replayPath);
      return b.length > 0 ? b : undefined;
    } catch (e) {
      if (e instanceof Deno.errors.NotFound) return undefined;
      throw e;
    }
  });
  // A fresh page has no previous simulation, replay or saved witness; choose
  // the actual downloaded file using the browser's real File input.
  await freshReplayPage();
  const selectFile = async (file: string) => {
    await call("Page.setInterceptFileChooserDialog", { enabled: true });
    await clickReplay("Import");
    const doc = await call("DOM.getDocument");
    const node = await call("DOM.querySelector", {
      nodeId: doc.root.nodeId,
      selector: "#mimico-replay-file",
    });
    if (!node.nodeId) throw Error("Replay file chooser missing");
    await call("DOM.setFileInputFiles", { nodeId: node.nodeId, files: [file] });
    await call("Page.setInterceptFileChooserDialog", { enabled: false });
  };
  await selectFile(replayPath);
  const imported = await uiWait(
    (v) => v.travel.replaying && v.notice.includes("geprüft"),
    "Fresh browser actual replay file import",
  );
  const firstShown = imported.travel.shown;
  if (firstShown > 1 || ended.saved.tick < 660) {
    throw Error(
      "Downloaded recording did not include its start after ten seconds",
    );
  }
  await clickReplay("PlayPause");
  await uiWait(
    (v) => v.travel.playing && v.travel.shown > firstShown,
    "Replay play",
  );
  await clickReplay("PlayPause");
  const paused = await uiWait(
    (v) => v.travel.replaying && !v.travel.playing,
    "Replay pause",
  );
  await delay(300);
  if ((await uiState()).travel.shown !== paused.travel.shown) {
    throw Error("Paused replay advanced");
  }
  await clickReplay("Last");
  const loaded = await uiWait(
    (v) =>
      v.travel.shown === ended.saved.tick && v.travel.hash === ended.saved.hash,
    "UI replay final confirmed hash",
  );
  if (
    loaded.travel.checked !== ended.saved.tick ||
    loaded.travel.other_build !== 0 || loaded.travel.differs !== 0 ||
    loaded.travel.unreadable !== 0 || loaded.box !== 1
  ) throw Error("UI recording evidence incomplete");
  const invalidPath = downloadDir + "/invalid.purrrec";
  await Deno.writeFile(invalidPath, new Uint8Array([1, 2, 3, 4]));
  await selectFile(invalidPath);
  const invalid = await uiWait(
    (v) => v.notice.includes("abgelehnt"),
    "Invalid replay file rejected",
  );
  if (
    !invalid.travel.replaying || invalid.travel.shown !== loaded.travel.shown ||
    invalid.travel.hash !== loaded.travel.hash
  ) throw Error("Invalid file replaced active replay");
  let nativeFileUi: unknown = null;
  if (
    nativeRecording && nativeWitness && incompatibleRecording && layoutProven
  ) {
    const witness = JSON.parse(await Deno.readTextFile(nativeWitness));
    await selectFile(nativeRecording);
    await uiWait(
      (v) => v.travel.replaying && v.notice.includes("geprüft"),
      "Native replay file actual browser import",
    );
    await clickReplay("Last");
    const nativeLoaded = await uiWait(
      (v) =>
        v.travel.shown === witness.final.tick &&
        v.travel.hash === witness.final.hash,
      "Native replay UI final hash",
    );
    if (
      nativeLoaded.travel.checked !== witness.final.tick ||
      nativeLoaded.travel.differs !== 0 ||
      nativeLoaded.travel.unreadable !== 0 || nativeLoaded.box !== 1
    ) throw Error("Native replay UI verification incomplete");
    await selectFile(incompatibleRecording);
    const refused = await uiWait(
      (v) => v.notice.includes("abgelehnt"),
      "Layout incompatible file rejected",
    );
    if (
      !refused.travel.replaying ||
      refused.travel.shown !== nativeLoaded.travel.shown ||
      refused.travel.hash !== nativeLoaded.travel.hash
    ) throw Error("Layout-incompatible file replaced previous native replay");
    nativeFileUi = {
      tick: nativeLoaded.travel.shown,
      hash: nativeLoaded.travel.hash,
      otherBuild: nativeLoaded.travel.other_build,
      incompatiblePreserved: true,
    };
  }
  // Use CDP's normal file-drop events on the rendered browser canvas. The
  // app receives a File object, not a byte-string or hidden command.
  const data = { items: [], files: [replayPath], dragOperationsMask: 1 };
  for (const type of ["dragEnter", "dragOver", "drop"]) {
    await call("Input.dispatchDragEvent", { type, x: 400, y: 400, data });
  }
  await uiWait(
    (v) => v.travel.replaying && v.notice.includes("geprüft"),
    "Local browser file drop",
  );
  await clickReplay("Last");
  await uiWait(
    (v) =>
      v.travel.shown === ended.saved.tick && v.travel.hash === ended.saved.hash,
    "Dropped file confirmed final hash",
  );
  const localReplayUI = {
    recordingBytes: recorded.length,
    first: firstShown,
    final: ended.saved,
    verified: loaded.travel.checked,
    invalidPreserved: true,
    playPause: true,
    box: loaded.box,
  };

  for (
    const asset of [
      "index.html",
      "index.js",
      "index.pck",
      "index.wasm",
      "purr-game.js",
    ]
  ) if (!served.has(asset)) throw Error("Asset not loaded: " + asset);
  if (diagnostics.length || external.length) {
    throw Error(JSON.stringify({ diagnostics, external }));
  }
  const version = await (await fetch(base + "/json/version")).json();
  console.log(
    JSON.stringify({
      staticPath: "/play/",
      browser: version.Browser,
      state,
      served: [...served].sort(),
      diagnostics,
      external,
      smokePassed: sawPass,
      replay: webReplay,
      nativeToWeb,
      localReplayUI,
      longRetention: {
        first: longRetention.travel.first,
        kept: longRetention.travel.kept,
        last: longRetention.travel.last,
      },
      nativeFileUi,
      dragDropPassed: true,
      logs,
    }),
  );
  console.log("PASS web_exported_solo");
} finally {
  socket?.close();
  try {
    child.kill("SIGTERM");
  } catch { /* exited */ }
  await child.status;
  await server.shutdown();
}
