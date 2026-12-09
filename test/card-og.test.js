const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const sharp = require("sharp");
const cardPage = require("../api/cards");
const cardOg = require("../api/cards/og");

function responseRecorder() {
  return {
    statusCode: 0,
    headers: {},
    body: null,
    setHeader(name, value) { this.headers[name.toLowerCase()] = value; },
    end(body) { this.body = body; }
  };
}

function meta(html, name) {
  const match = html.match(new RegExp(`<meta (?:property|name)="${name}" content="([^"]*)"`));
  assert.ok(match, `Missing ${name}`);
  return match[1].replaceAll("&amp;", "&");
}

async function mockCatalog(t) {
  const artwork = await sharp({ create: { width: 336, height: 468, channels: 3, background: "#ffe052" } }).png().toBuffer();
  const card = {
    id: "base1-4", name: "Charizard", number: "4", rarity: "Rare Holo", types: ["Fire"],
    images: { large: "https://fixtures.test/card.png" },
    set: { id: "base1", name: "Base", printedTotal: 102, images: {} }
  };
  t.mock.method(global, "fetch", async (url) => {
    if (String(url).includes("/api/tcg/") || String(url).includes("/api/seed/")) {
      return new Response(JSON.stringify({ data: [card], items: [card] }), { headers: { "content-type": "application/json" } });
    }
    assert.ok([card.images.large, "https://route25.app/assets/Icon.png"].includes(String(url)), `Unexpected fetch: ${url}`);
    return new Response(artwork, { headers: { "content-type": "image/png" } });
  });
}

test("card metadata resolves to a full-size JPEG with matching MIME and CDN policy", async (t) => {
  await mockCatalog(t);
  const page = responseRecorder();
  await cardPage({ headers: { host: "localhost" }, query: { id: "base1-4" } }, page);
  assert.equal(page.statusCode, 200);
  const url = new URL(meta(page.body, "og:image"));
  assert.equal(url.pathname, "/api/cards/og");
  assert.equal(url.searchParams.get("v"), "3");
  assert.equal(meta(page.body, "og:image:secure_url"), url.href);
  assert.equal(meta(page.body, "twitter:image"), url.href);
  assert.equal(meta(page.body, "twitter:card"), "summary_large_image");
  const image = responseRecorder();
  await cardOg({ headers: { host: "localhost" }, query: Object.fromEntries(url.searchParams) }, image);
  assert.equal(image.statusCode, 200);
  assert.equal(image.headers["content-type"], "image/jpeg");
  assert.equal(meta(page.body, "og:image:type"), image.headers["content-type"]);
  assert.deepEqual([...image.body.subarray(0, 3)], [0xff, 0xd8, 0xff]);
  const metadata = await sharp(image.body).metadata();
  assert.equal(metadata.format, "jpeg");
  assert.equal(metadata.width, Number(meta(page.body, "og:image:width")));
  assert.equal(metadata.height, Number(meta(page.body, "og:image:height")));
  assert.equal(metadata.width, 1200);
  assert.equal(metadata.height, 630);
  assert.equal(metadata.chromaSubsampling, "4:4:4");
  assert.equal(metadata.hasAlpha, false);
  assert.equal(image.headers["cache-control"], "public, max-age=0, must-revalidate");
  for (const header of ["cdn-cache-control", "vercel-cdn-cache-control"]) {
    assert.equal(image.headers[header], "public, s-maxage=86400, stale-while-revalidate=604800");
  }
  // Decode the entire JPEG, not just its header.
  assert.equal((await sharp(image.body).raw().toBuffer()).length, 1200 * 630 * 3);
});

test("legacy share tokens keep fresh versioned keys and working canonical/app links", async (t) => {
  await mockCatalog(t);
  const urls = new Set();
  for (const query of [
    {}, { share: "old-share" }, { preview: "old-preview" }, { v: "2" },
    { share: "2", preview: "ignored", v: "ignored" },
    { share: "a&b / 日本語", variant: "base1-4:holo" }
  ]) {
    const res = responseRecorder();
    await cardPage({ headers: { host: "internal.test", "x-forwarded-host": "route25.app", "x-forwarded-proto": "https" }, query: { id: "base1-4", ...query } }, res);
    assert.equal(res.statusCode, 200);
    const url = new URL(meta(res.body, "og:image"));
    assert.equal(url.origin, "https://route25.app");
    assert.equal(url.searchParams.get("id"), "base1-4");
    assert.equal(url.searchParams.get("v"), "3");
    assert.equal(url.searchParams.get("share"), query.share || query.preview || query.v || null);
    assert.equal(url.searchParams.get("variant"), query.variant || null);
    assert.equal(meta(res.body, "twitter:image"), url.href);
    assert.match(res.body, /route25:\/\/cards\/base1-4/);
    assert.doesNotMatch(res.body.match(/<link rel="canonical"[^>]+>/)[0], /share=|preview=|[?&]v=/);
    urls.add(url.href);
  }
  // The two legacy token "2" links are equivalent, all others remain distinct.
  assert.equal(urls.size, 5);
});

test("missing and unknown cards do not return cacheable image responses", async () => {
  for (const query of [{}, { id: "unknown" }]) {
    const res = responseRecorder();
    await cardOg({ headers: { host: "localhost" }, query }, res);
    assert.equal(res.statusCode, 404);
    assert.equal(res.headers["content-type"], "text/plain; charset=utf-8");
    assert.equal(res.body, "Card not found");
    assert.equal(res.headers["cdn-cache-control"], undefined);
    assert.equal(res.headers["vercel-cdn-cache-control"], undefined);
  }
});

test("the existing public OG endpoint and trailing-slash rewrite are preserved", () => {
  const config = JSON.parse(fs.readFileSync(path.join(__dirname, "../vercel.json"), "utf8"));
  for (const source of ["/api/cards/og", "/api/cards/og/"]) {
    assert.equal(config.rewrites.find((rewrite) => rewrite.source === source).destination, "/api/cards/og.js");
  }
});
