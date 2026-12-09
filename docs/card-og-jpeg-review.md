# Card OG JPEG review

Measured December 9, 2026 against `origin/main` at `f2bc187`. No deployment, cache purge, or bot-rule change was performed.

## Change and share links

The existing 1200×630 canvas is encoded with Sharp JPEG quality 92 and `4:4:4` chroma sampling. The canvas, fonts, artwork sizing, logos, and text layout are unchanged. Sharp was already a production dependency. The API returns `image/jpeg`; `og:image:type` agrees, and Open Graph and Twitter still reference the same image URL and dimensions.

Image URLs now always use renderer version `v=3`. Incoming `share`, `preview`, and legacy `v` tokens keep their existing precedence but are carried separately as the image URL's `share` parameter. For example, `/cards/base1-4?share=old-token` now emits `/api/cards/og?id=base1-4&v=3&share=old-token`, rather than allowing the token to replace the renderer version. This avoids old PNG cache keys even for previously distributed share links. Variant tokens, canonical page URLs, app links, and the public OG endpoint (including its trailing-slash rewrite) are preserved.

## Size and quality

Downloaded the current production PNGs, encoded each at qualities 90, 92, and 95 with `4:4:4`, then fetched the changed handler locally with real catalog data. Its JPEG sizes exactly matched the quality-92 conversions below. Sizes are bytes, with no HTTP compression applied.

| Card | Existing PNG | JPEG 90 | JPEG 92 (selected) | JPEG 95 | Reduction at 92 |
| --- | ---: | ---: | ---: | ---: | ---: |
| Base Charizard (`base1-4`) | 575,086 | 159,157 | 175,621 | 224,200 | 69.46% |
| Full-art Charizard ex (`sv3pt5-199`) | 491,826 | 141,534 | 156,126 | 200,139 | 68.26% |
| Japanese Caterpie (`sv9_ja-1`) | 480,922 | 140,061 | 155,111 | 200,464 | 67.75% |
| Ancient Mew (`basep-ancient-mew`) | 604,356 | 161,579 | 176,206 | 218,905 | 70.84% |

Visual inspection covered full images and 2× nearest-neighbor crops of card lettering, colored artwork edges, logos, and the yellow/gray captions. Quality 92 keeps the small colored lettering and artwork clear at the original size; tiny differences are visible under magnification, as expected for lossy encoding. No resizing or sharpening filter is applied. Full-resolution color sampling avoids the colored-edge smearing of 4:2:0. See [Sharp's JPEG options](https://sharp.pixelplumbing.com/api-output/#jpeg).

RGB PSNR against the decoded PNG was 41.26, 42.27, 41.74, and 42.68 dB respectively. This supplements visual inspection; it is not a guarantee of perceptual equivalence. JPEG encoding took 7.56–8.10 ms locally (single observations, not a latency benchmark). Environment: Node 25.1.0, Sharp 0.34.5, `@vercel/og` 0.8.6. CI uses Node 24.

To reproduce the encoding comparison on saved baseline PNGs:

```sh
# Capture before rollout; confirm the saved response is image/png.
curl --fail --silent --show-error -D before.headers \
  'https://route25.app/api/cards/og?id=base1-4&v=2' -o before.png
node <<'JS'
const fs = require('node:fs');
const sharp = require('sharp');
(async () => {
  const png = fs.readFileSync('before.png');
  if ((await sharp(png).metadata()).format !== 'png') throw Error('Expected baseline PNG');
  for (const quality of [90, 92, 95]) {
    const jpg = await sharp(png).jpeg({ quality, chromaSubsampling: '4:4:4' }).toBuffer();
    fs.writeFileSync(`after-${quality}.jpg`, jpg);
    console.log({ quality, before: png.length, after: jpg.length,
      reduction: `${(100 * (1 - jpg.length / png.length)).toFixed(2)}%` });
  }
})();
JS
```

## CDN cache check

Repeated ordinary GETs of each exact production URL (`https://route25.app/api/cards/og?id=<id>&v=2`), without cookies, cache-bypass headers, or random cache-busting parameters, showed:

| Card | Initial request | Repeat | Bytes on repeat |
| --- | --- | --- | ---: |
| `base1-4` | `MISS`, age 0 | `HIT`, age 36 | 575,086 |
| `sv3pt5-199` | `MISS`, age 0 | `HIT`, age 0 | 491,826 |
| `sv9_ja-1` | `MISS`, age 0 | `HIT`, age 0 | 480,922 |
| `basep-ancient-mew` | `MISS`, age 0 | `HIT`, age 0 | 604,356 |

All responses were HTTP 200, `image/png`, in region path `cle1::iad1`. The first Charizard request ID was `cle1::iad1::696jb-1796835006515-d14fc419e4f1`; the repeat was `cle1::iad1::76j4b-1796835046006-798e64dcd86d`. A zero age on an immediate repeat still returned `x-vercel-cache: HIT`.

The changed handler preserves these exact headers, verified with a real encoded response in the regression test:

```text
Cache-Control: public, max-age=0, must-revalidate
CDN-Cache-Control: public, s-maxage=86400, stale-while-revalidate=604800
Vercel-CDN-Cache-Control: public, s-maxage=86400, stale-while-revalidate=604800
```

**This confirms the existing production PNG's CDN behavior, not a deployed JPEG cache hit.** The JPEG has not been deployed. Following approval to deploy, fetch the URL emitted by the new page twice, require `image/jpeg` both times, verify the decoded 1200×630 body, and require `x-vercel-cache: HIT` on the repeat. Keep `v=3` and any share/variant token identical for both requests.

## Social preview checks

The site links to Discord and X; additional crawler probes covered Facebook, WhatsApp, and Slack. The platform list was not confirmed by the requester.

| Check | Result | Scope |
| --- | --- | --- |
| Browser image decoding | All four changed JPEGs displayed at natural size 1200×630; no browser console errors | Local HTTP server executing the changed handler with real catalog/art assets |
| Apple LinkPresentation | `LPMetadataProvider` fetched the local share page and returned the correct Charizard title, canonical card URL, and card artwork; its image provider decoded to 1024×537 | Native macOS preview framework, using the new JPEG; no message sent and no actual iMessage conversation tested |
| Discord crawler UA | Page 200; advertised image 200; PNG metadata/body agree; image `HIT` | Existing production PNG only |
| X / Twitterbot UA | Same successful result | Existing production PNG only |
| Facebook external hit UA | Same successful result | Existing production PNG only |
| WhatsApp UA | Same successful result | Existing production PNG only |
| Slack link-expanding UA | Same successful result | Existing production PNG only |

Apple's returned image provider advertised `public.png`: the framework normalizes its extracted image. The source endpoint was independently verified to emit JPEG bytes and `image/jpeg`. The returned image was visually inspected and contained the full card canvas, not a favicon or fallback image. See [Apple's metadata-provider API](https://developer.apple.com/documentation/LinkPresentation/LPMetadataProvider).

Crawler-UA probes do not prove behavior from a platform's own network or its cached unfurl. **Actual Discord/X/other external JPEG unfurls remain unverified until an explicitly permitted, crawler-accessible deployment exists.** Then use the Discord Embed Debugger, X's unsent composer preview, and an iMessage preview to check the same freshly versioned share link. Existing platform-cached messages can retain the previous preview; this change does not purge their caches. No firewall or bot rules were changed.

## Automated validation and deployment guard

- `npm test`: 142 passed, 0 failed, including actual JPEG rendering/decoding, MIME/metadata agreement, 4:4:4 sampling, cache headers, legacy tokens, variant preservation, canonical/app links, and missing-card behavior.
- `npm run verify:production`: passed (local production-contract check, not a deployment).
- `git diff --check`: passed.
- No dependencies or image dimensions changed.
- `vercel.json` disables Git deployments only for `codex/card-og-jpeg` so the requested review PR does not launch a preview deployment. Other branches keep their existing behavior. This can be removed when a deployment of this review branch is explicitly authorized. See [Vercel's branch deployment configuration](https://vercel.com/docs/project-configuration/git-configuration#git.deploymentenabled).
