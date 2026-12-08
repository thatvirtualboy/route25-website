const assert = require("node:assert/strict");
const { once } = require("node:events");
const { Writable } = require("node:stream");
const { finished } = require("node:stream/promises");
const test = require("node:test");
const { rewrites } = require("../vercel.json");
const proxy = require("../api/backend-proxy");
const { createLocalServer } = require("../scripts/local-server");
const { route25BackendOrigin } = require("../lib/route25-backend");

// URLs emitted by shared posts and the collection/folder preview fallback.
const sharedAssets = [
  "/etbs/me2-etb.png",
  "/minitins/sv3pt5-minitin-machamp.png",
  "/minitins/thumbs/sv3pt5-minitin-machamp.jpg?v=2",
  "/booster-pack-art/trick-or-trade-2024-pack-0.png",
  "/pokemon-sprites/pokemon-0318-carvanha.png",
  "/set-symbols/me6.png",
  "/trainer-share-card.svg",
];
const imageBytes = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a6S8AAAAASUVORK5CYII=", "base64");

function rewriteUrl(asset) {
  const request = new URL(asset, "https://route25.app");
  for (const { source, destination } of rewrites) {
    const prefix = source.endsWith(":path*") ? source.slice(0, -6) : null;
    if (prefix ? !request.pathname.startsWith(prefix) : request.pathname !== source) continue;
    const target = new URL(prefix
      ? destination.replace(":path*", request.pathname.slice(prefix.length))
      : destination, request.origin);
    for (const [key, value] of request.searchParams) target.searchParams.append(key, value);
    return target;
  }
  assert.fail(`Shared image has no website route: ${asset}`);
}

function assetResponse(url) {
  const svg = new URL(url).pathname.endsWith(".svg");
  return new Response(svg ? '<svg xmlns="http://www.w3.org/2000/svg" width="1" height="1"/>' : imageBytes, {
    headers: { "content-type": svg ? "image/svg+xml" : "image/png", "cache-control": "public, max-age=3600" },
  });
}

test("shared-image URLs reach backend artwork through production rewrites", async (t) => {
  const requested = [];
  t.mock.method(global, "fetch", async (url) => {
    requested.push(String(url));
    return assetResponse(url);
  });

  for (const asset of sharedAssets) {
    const target = rewriteUrl(asset);
    assert.equal(target.pathname, "/api/backend-proxy.js");
    const chunks = [];
    const headers = {};
    const res = new Writable({ write(chunk, encoding, callback) { chunks.push(Buffer.from(chunk)); callback(); } });
    res.setHeader = (key, value) => { headers[key.toLowerCase()] = value; };
    await proxy({ method: "GET", headers: { host: "route25.app" }, query: Object.fromEntries(target.searchParams) }, res);
    await finished(res);
    assert.equal(requested.at(-1), new URL(asset, route25BackendOrigin()).href);
    assert.equal(res.statusCode, 200);
    assert.match(headers["content-type"], /^image\//);
    assert.equal(headers["cache-control"], "public, max-age=3600");
    assert.deepEqual(Buffer.concat(chunks), Buffer.from(await assetResponse(requested.at(-1)).arrayBuffer()));
  }
});

test("local preview serves the same shared-image URLs and preserves nested paths and queries", async (t) => {
  const originalFetch = global.fetch;
  const requested = [];
  t.mock.method(global, "fetch", async (url) => {
    requested.push(String(url));
    return assetResponse(url);
  });
  const server = createLocalServer();
  t.after(() => new Promise(resolve => server.close(resolve)));
  server.listen(0, "127.0.0.1");
  await once(server, "listening");

  for (const asset of sharedAssets) {
    const response = await originalFetch(`http://127.0.0.1:${server.address().port}${asset}`);
    assert.equal(requested.at(-1), `https://palettetown-backend.vercel.app${asset}`);
    assert.equal(response.status, 200);
    assert.match(response.headers.get("content-type"), /^image\//);
    assert.deepEqual(Buffer.from(await response.arrayBuffer()), Buffer.from(await assetResponse(requested.at(-1)).arrayBuffer()));
  }
});
