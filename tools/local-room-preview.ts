// Explicit, local-only wrapper for a verified Web release payload. Never used by Pages.
// No signaling or gameplay server is implemented here; the caller provides a
// previously authorized compatible local signaling service.
const runtimeTag = '<script src="purr-game.js"></script>';

export function localRelay(port: number): string {
  if (!Number.isInteger(port) || port < 1024 || port > 65535) {
    throw Error("Expected an explicit local signaling port (1024–65535)");
  }
  return `ws://127.0.0.1:${port}/signal`;
}

export function previewHtml(html: string, port: number): string {
  const endpoint = localRelay(port);
  if (
    html.split(runtimeTag).length !== 2 ||
    html.includes("__mimicoLocalRoomPort") ||
    html.split('"args":[]').length !== 2
  ) {
    throw Error("Expected the original, unconfigured Solo export");
  }
  const setup =
    '<script>Object.defineProperty(window,"__mimicoLocalRoomPort",{' +
    "value:" + port + ",writable:false,configurable:false});" +
    "window.Purr={relay:" + JSON.stringify(endpoint) + "};</script>";
  return html.replace(runtimeTag, setup + runtimeTag);
}

const types: Record<string, string> = {
  html: "text/html; charset=utf-8",
  js: "application/javascript",
  wasm: "application/wasm",
  pck: "application/octet-stream",
  png: "image/png",
};

type ReleaseFile = { path: string; bytes: number; sha256: string };
async function checkedFiles(
  payload: string,
): Promise<Map<string, ReleaseFile>> {
  const root = await Deno.lstat(payload);
  if (!root.isDirectory || root.isSymlink) {
    throw Error("Expected a regular payload directory");
  }
  const manifestPath = payload + "/manifest.json";
  const stat = await Deno.lstat(manifestPath);
  if (!stat.isFile || stat.isSymlink) {
    throw Error("Expected a regular manifest");
  }
  const m = JSON.parse(await Deno.readTextFile(manifestPath));
  if (
    m.schemaVersion !== 1 || m.project !== "multiplayer_cheetah_lab" ||
    !/^[a-f0-9]{40}$/.test(m.revision) ||
    m.target !== "web-wasm32-single-thread" ||
    m.profile !== "Player Hosted; local test only" ||
    m.godot !== "4.7.2.stable" || m.purr !== "0.56.0" ||
    m.verification?.nativeSuite !== "PASS" ||
    m.verification?.exportedSolo !== "PASS" ||
    !Array.isArray(m.files)
  ) {
    throw Error("Expected a verified pinned Cheetah Web payload");
  }
  const files = new Map<string, ReleaseFile>();
  for (const f of m.files as ReleaseFile[]) {
    // Serve only the explicit top-level Web assets, never licenses, archives,
    // paths elsewhere on the machine, or files absent from the manifest.
    if (!/^[\w.-]+\.(?:html|js|wasm|pck|png)$/.test(f.path)) continue;
    if (
      files.has(f.path) || !Number.isSafeInteger(f.bytes) || f.bytes <= 0 ||
      !/^[0-9a-f]{64}$/.test(f.sha256)
    ) {
      throw Error("Invalid manifest entry");
    }
    const info = await Deno.lstat(payload + "/" + f.path);
    if (!info.isFile || info.isSymlink || info.size !== f.bytes) {
      throw Error("Unsafe payload file: " + f.path);
    }
    const bytes = await Deno.readFile(payload + "/" + f.path);
    const hash = [
      ...new Uint8Array(await crypto.subtle.digest("SHA-256", bytes)),
    ]
      .map((b) => b.toString(16).padStart(2, "0")).join("");
    if (hash !== f.sha256) throw Error("Payload hash mismatch: " + f.path);
    files.set(f.path, f);
  }
  for (
    const required of [
      "index.html",
      "index.js",
      "index.wasm",
      "index.pck",
      "purr-game.js",
    ]
  ) {
    if (!files.has(required)) throw Error("Missing " + required);
  }
  console.log("Verified Web revision " + m.revision);
  return files;
}

if (import.meta.main) {
  const [payload, rawSignalPort, rawPort = "0"] = Deno.args;
  if (!payload || !rawSignalPort || Deno.args.length > 3) {
    throw Error(
      "Usage: local-room-preview.ts VERIFIED_PLAY_DIRECTORY SIGNAL_PORT [HTTP_PORT]",
    );
  }
  const signalPort = Number(rawSignalPort);
  const endpoint = localRelay(signalPort);
  const port = Number(rawPort);
  if (
    !Number.isInteger(port) || port < 0 || port > 65535 ||
    (port !== 0 && port < 1024)
  ) {
    throw Error("Invalid local HTTP port");
  }
  if (port === signalPort) {
    throw Error("Use different HTTP and signaling ports");
  }
  const files = await checkedFiles(payload);
  const html = previewHtml(
    await Deno.readTextFile(payload + "/index.html"),
    signalPort,
  );
  const server = Deno.serve({
    hostname: "127.0.0.1",
    port,
    onListen({ port }) {
      console.log(`LOCAL_ROOM_PREVIEW http://127.0.0.1:${port}/play/`);
    },
  }, async (request) => {
    const url = new URL(request.url);
    if (
      request.method !== "GET" || url.protocol !== "http:" ||
      url.hostname !== "127.0.0.1" ||
      request.headers.get("host") !== "127.0.0.1:" + server.addr.port ||
      !url.pathname.startsWith("/play/") || url.search
    ) {
      return new Response("Not found", { status: 404 });
    }
    const file = url.pathname.slice("/play/".length) || "index.html";
    if (!files.has(file)) return new Response("Not found", { status: 404 });
    return new Response(
      file === "index.html" ? html : await Deno.readFile(payload + "/" + file),
      {
        headers: {
          "Content-Type": types[file.split(".").at(-1)!],
          "Cache-Control": "no-store",
          "X-Content-Type-Options": "nosniff",
          "Content-Security-Policy":
            `connect-src 'self' ${endpoint}; frame-ancestors 'none'; object-src 'none'; base-uri 'none'`,
        },
      },
    );
  });
  await server.finished;
}
