const test = require("node:test");
const assert = require("node:assert/strict");
const { route25ImageUrl } = require("../lib/route25-image-url");

test("serves public proxy images directly from the backend CDN", () => {
  assert.equal(
    route25ImageUrl("https://palettetown-backend.vercel.app/api/proxy/image?u=https%3A%2F%2Fimages.pokemontcg.io%2Fme1%2F1.png"),
    "https://palettetown-backend.vercel.app/api/proxy/image?u=https%3A%2F%2Fimages.pokemontcg.io%2Fme1%2F1.png"
  );
});

test("serves public local card images directly from the backend CDN", () => {
  assert.equal(
    route25ImageUrl("https://palettetown-backend.vercel.app/card-images/svp/svp-500.webp"),
    "https://palettetown-backend.vercel.app/card-images/svp/svp-500.webp"
  );
});

test("serves public set logos directly from the backend CDN", () => {
  assert.equal(
    route25ImageUrl("https://palettetown-backend.vercel.app/set-logos/me1.png"),
    "https://palettetown-backend.vercel.app/set-logos/me1.png"
  );
});

test("leaves approved third-party image sources unchanged", () => {
  assert.equal(
    route25ImageUrl("https://images.scrydex.com/pokemon/me4-1/small"),
    "https://images.scrydex.com/pokemon/me4-1/small"
  );
});

test("resolves relative public artwork to the backend CDN", () => {
  assert.equal(route25ImageUrl("/api/proxy/image?u=test"), "https://palettetown-backend.vercel.app/api/proxy/image?u=test");
  assert.equal(route25ImageUrl("/card-images/mep/mep-001.webp"), "https://palettetown-backend.vercel.app/card-images/mep/mep-001.webp");
});

test("preserves image resolution, encoded source, fallback and fragment", () => {
  const suffix = "/api/proxy/thumbnail?u=https%3A%2F%2Fimages.pokemontcg.io%2Fme1%2F1.png&w=640&fallback=%2Fcard-images%2Fme1%2F1.webp#art";
  assert.equal(route25ImageUrl(suffix), `https://palettetown-backend.vercel.app${suffix}`);
  assert.equal(route25ImageUrl("/api/__proxy/set-logos/sv9-ja.png?v=2"),
    "https://palettetown-backend.vercel.app/set-logos/sv9-ja.png?v=2");
});

test("retains the proxy for non-public paths and protected preview artwork", () => {
  assert.equal(route25ImageUrl("/api/private-photo?id=1"), "/api/__proxy/api/private-photo?id=1");
  const preview = "https://palettetown-backend-preview.vercel.app";
  assert.equal(route25ImageUrl(`${preview}/api/proxy/image?u=test`, preview), "/api/proxy/image?u=test");
  assert.equal(route25ImageUrl(`${preview}/card-images/me1/1.png`, preview), "/card-images/me1/1.png");
  assert.equal(route25ImageUrl(""), "");
});

test("uses the configured backend origin for protected previews", () => {
  const originalOrigin = process.env.ROUTE25_BACKEND_ORIGIN;
  process.env.ROUTE25_BACKEND_ORIGIN = "https://palettetown-backend-japanese-preview.vercel.app";
  try {
    assert.equal(
      route25ImageUrl("https://palettetown-backend-japanese-preview.vercel.app/set-logos/sv9-ja.png"),
      "/api/__proxy/set-logos/sv9-ja.png"
    );
  } finally {
    if (originalOrigin == null) delete process.env.ROUTE25_BACKEND_ORIGIN;
    else process.env.ROUTE25_BACKEND_ORIGIN = originalOrigin;
  }
});
