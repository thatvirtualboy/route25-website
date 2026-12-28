const { renderSiteHeader } = require("../../lib/site-header");
const { readChineseCatalog, SOURCE } = require("../../lib/chinese-catalog");
const {
  BACKEND_ORIGIN,
  catalogRegion,
  catalogLanguagePrefix,
  isJapaneseSetId,
  route25BackendHeaders,
  route25BackendUrl
} = require("../../lib/route25-backend");
const APP_STORE_URL = "https://apps.apple.com/us/app/route-25-tcg-social-network/id6755665546";
const GOOGLE_PLAY_URL = "https://play.google.com/store/apps/details?id=app.route25.palettetown";
const DISCORD_URL = "https://discord.gg/WncmGEFuNw";
const EBAY_CAMPAIGN_ID = "5339132958";
const TCGPLAYER_PROMOTION_URL = "https://partner.tcgplayer.com/c/6678178/1780961/21018";
const TCGPLAYER_SEARCH_API_URL = "https://mp-search-api.tcgplayer.com/v1/search/request";
const APP_STORE_ID = "6755665546";
const SOCIAL_PREVIEW_VERSION = "3";
const { route25ImageUrl } = require("../../lib/route25-image-url");
const { canonicalCardId, canonicalCardSetId } = require("../../lib/card-set-id");
const { isPokemonTcgPocket, isPokemonTcgPocketCardId } = require("../../lib/card-product");
const tcgplayerResolveCache = new Map();
const {
  tcgplayerProductOverride,
  withTcgplayerProductOverride
} = require("../tcgplayer-overrides");

function escapeHtml(value) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function jsonScript(value) {
  return JSON.stringify(value).replaceAll("<", "\\u003c");
}

function absoluteUrl(value, origin = "https://route25.app") {
  if (!value) return "";
  try {
    return new URL(value, origin).href;
  } catch {
    return "";
  }
}

function cardSetId(cardId) {
  const id = String(cardId || "").trim();
  const chinese = id.match(/^(.+?_cn)-/i);
  if (chinese) return chinese[1];
  const idx = id.lastIndexOf("-");
  return idx > 0 ? id.slice(0, idx) : "";
}

function tcgplayerProductIds(card) {
  const ids = [];
  const variants = Array.isArray(card?.cardVariants) ? card.cardVariants : [];
  for (const variant of variants) {
    const productId = variant?.sourceRefs?.tcgplayerProductId;
    if (productId && !ids.includes(productId)) ids.push(productId);
  }
  return ids;
}

function resolvedCardImages(card, large = true) {
  const candidates = [];
  const id = String(card?.id || "");
  if (id.toLowerCase() === "mep-500") {
    candidates.push(`${BACKEND_ORIGIN}/card-images/mep/mep-500.webp`);
  }

  if (String(card?.set?.id || cardSetId(card?.id)).toLowerCase() === "mep" || String(card?.id || "").toLowerCase().startsWith("mep-")) {
    for (const productId of tcgplayerProductIds(card)) {
      candidates.push(`https://tcgplayer-cdn.tcgplayer.com/product/${productId}${large ? "_in_1000x1000" : "_200w"}.jpg`);
    }
  }

  const image = large
    ? (card?.images?.large || card?.images?.small)
    : (card?.images?.small || card?.images?.large);
  if (image) candidates.push(absoluteUrl(image, BACKEND_ORIGIN));
  const setId = String(card?.set?.id || cardSetId(card?.id)).toLowerCase();
  if (catalogRegion(setId) !== "international") {
    return candidates.filter((candidate, index) => candidate && candidates.indexOf(candidate) === index);
  }
  if (setId !== "mep" && !String(card?.id || "").toLowerCase().startsWith("mep-")) {
    if (id) candidates.push(`https://images.scrydex.com/pokemon/${encodeURIComponent(id)}/${large ? "large" : "small"}`);
    return candidates.filter((candidate, index) => candidate && candidates.indexOf(candidate) === index);
  }

  const number = String(card?.number || "").padStart(3, "0");
  const imageKey = id.toLowerCase().startsWith("mep-") ? id.slice(4) : number;
  if (imageKey) candidates.push(`${BACKEND_ORIGIN}/card-images/mep/mep-${imageKey}.webp`);
  return candidates.filter((candidate, index) => candidate && candidates.indexOf(candidate) === index);
}

function resolvedCardImage(card, large = true) {
  return resolvedCardImages(card, large)[0] || "";
}

function imageFallbackAttribute(candidates) {
  return candidates.length > 1
    ? ` data-fallbacks="${escapeHtml(candidates.slice(1).join("|"))}" onerror="route25CardImageFallback(this)"`
    : "";
}

function imageUpgradeAttribute(candidates, initialImage) {
  const upgradeCandidates = candidates.filter((candidate) => candidate && candidate !== initialImage);
  return upgradeCandidates.length
    ? ` data-hires-candidates="${escapeHtml(upgradeCandidates.join("|"))}"`
    : "";
}

function titleCaseSlug(value) {
  return String(value || "")
    .replace(/[-_]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/\b[a-z]/g, (letter) => letter.toUpperCase());
}

function manualPromoCard(cardId) {
  const id = String(cardId || "").trim();
  const cards = {
    "basep-ancient-mew": {
      id: "basep-ancient-mew",
      name: "Ancient Mew",
      number: "No. 001",
      rarity: "Promo",
      supertype: "Pokemon",
      subtypes: ["Basic"],
      types: ["Psychic"],
      images: {
        small: "https://static.tcgcollector.com/content/images/4e/72/3b/4e723beab389aad8ad532e80f3228d6257a5b5e72240e9489502b1453c1e1346.jpg",
        large: "https://static.tcgcollector.com/content/images/4e/72/3b/4e723beab389aad8ad532e80f3228d6257a5b5e72240e9489502b1453c1e1346.jpg"
      },
      set: {
        id: "basep-ancient",
        name: "Miscellaneous Promos",
        printedTotal: "001",
        images: {}
      }
    }
  };
  return cards[id.toLowerCase()] || null;
}

function route25CardId(cardId) {
  const id = canonicalCardId(cardId);
  const setId = cardSetId(id);
  if (setId.toLowerCase() === "sv35") {
    return id.replace(/^sv35-/i, "sv3pt5-");
  }
  return id;
}

function appDeepLink(path) {
  const cleanPath = String(path || "").replace(/^\/+/, "");
  return `route25://${cleanPath}`;
}

function requestOrigin(req) {
  const host = req.headers["x-forwarded-host"] || req.headers.host || "route25.app";
  const proto = req.headers["x-forwarded-proto"] || "https";
  return `${proto}://${host}`;
}

function socialShareParam(query = {}) {
  for (const key of ["share", "preview", "v"]) {
    const value = String(query[key] || "").trim();
    if (value) return value;
  }
  return "";
}

function cardSocialImageUrl(req, cardId) {
  const url = new URL("/api/cards/og", requestOrigin(req));
  url.searchParams.set("id", cardId);
  // Keep the renderer version independent of legacy share/preview/v tokens so
  // old share links cannot reuse a cached image from a previous encoding.
  url.searchParams.set("v", SOCIAL_PREVIEW_VERSION);
  const shareToken = socialShareParam(req.query);
  if (shareToken) url.searchParams.set("share", shareToken);
  if (req.query?.variant) url.searchParams.set("variant", String(req.query.variant));
  return url.href;
}

function cardPageUrl(req, cardId) {
  const url = new URL(`/cards/${encodeURIComponent(cardId)}`, requestOrigin(req));
  if (req.query?.variant) url.searchParams.set("variant", String(req.query.variant));
  return url.href;
}

function pokemonText() {
  return "Pokemon";
}

function cleanText(value) {
  const text = String(value ?? "").trim();
  if (!text || /^(none|null|undefined|n\/a)$/i.test(text)) return "";
  return text;
}

function listText(value) {
  if (Array.isArray(value)) return value.map(cleanText).filter(Boolean).join(", ");
  return cleanText(value);
}

function formatDate(value) {
  const date = new Date(String(value || ""));
  if (Number.isNaN(date.getTime())) return "";
  return new Intl.DateTimeFormat("en-US", { year: "numeric", month: "long", day: "numeric" }).format(date);
}

function formatWeaknesses(items) {
  if (!Array.isArray(items)) return "";
  return items.map((item) => [item?.type, item?.value].map(cleanText).filter(Boolean).join(" ")).filter(Boolean).join(", ");
}

function formatCurrency(amount, currencyCode = "USD") {
  const value = Number(amount);
  if (!Number.isFinite(value) || value <= 0) return "";
  try {
    return new Intl.NumberFormat("en-US", {
      style: "currency",
      currency: String(currencyCode || "USD").toUpperCase(),
      maximumFractionDigits: 2,
      minimumFractionDigits: 2
    }).format(value);
  } catch {
    return `$${value.toFixed(2)}`;
  }
}

function ebayAffiliateUrl(query, customId) {
  const trimmed = String(query || "").trim();
  if (!trimmed) return "";
  const url = new URL("https://www.ebay.com/sch/i.html");
  url.searchParams.set("_nkw", trimmed);
  url.searchParams.set("mkevt", "1");
  url.searchParams.set("mkcid", "1");
  url.searchParams.set("mkrid", "711-53200-19255-0");
  url.searchParams.set("siteid", "0");
  url.searchParams.set("campid", EBAY_CAMPAIGN_ID);
  url.searchParams.set("toolid", "10001");
  if (customId) url.searchParams.set("customid", customId);
  return url.href;
}

function selectedTcgplayerProductId(card, selectedVariant) {
  const selectedProductId = selectedVariant?.sourceRefs?.tcgplayerProductId;
  if (selectedProductId) return selectedProductId;
  const overrideProductId = tcgplayerProductOverride(card)?.productId;
  if (overrideProductId) return overrideProductId;
  return tcgplayerProductIds(card)[0] || "";
}

function normalizeLookupText(value) {
  return String(value || "")
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/gi, " ")
    .toLowerCase()
    .trim();
}

function normalizeCardNumber(value) {
  const text = String(value || "").toLowerCase();
  const match = text.match(/[a-z]*0*([0-9]+)[a-z]*/);
  return match ? match[1] : text.replace(/^0+/, "");
}

function tcgplayerSetUrlValue(card) {
  const setId = String(card?.set?.id || cardSetId(card?.id) || "").toLowerCase();
  const setName = tcgplayerSlugPart(card?.set?.name || "");
  if (!setId || !setName) return "";
  const meMatch = setId.match(/^me(\d+)$/);
  if (meMatch) return `me${meMatch[1].padStart(2, "0")}-${setName}`;
  if (/^sv\d+$/i.test(setId)) return `${setId}-${setName}`;
  return `${setId}-${setName}`;
}

function productNumberMatches(card, product) {
  const cardNumber = normalizeCardNumber(card?.number);
  if (!cardNumber) return false;
  const productNumber = normalizeCardNumber(product?.customAttributes?.number || product?.productName || "");
  return productNumber === cardNumber;
}

function productNameMatches(card, product) {
  const cardName = normalizeLookupText(card?.name);
  if (!cardName) return false;
  const productName = normalizeLookupText(String(product?.productName || "").replace(/\s+-\s+[0-9a-z/]+$/i, ""));
  return productName === cardName || productName.includes(cardName) || cardName.includes(productName);
}

async function resolveTcgplayerProduct(card, timings = []) {
  if (tcgplayerProductIds(card).length) return card;
  const setUrlValue = tcgplayerSetUrlValue(card);
  if (!setUrlValue) return card;
  const cacheKey = `${setUrlValue}:${normalizeCardNumber(card?.number)}:${normalizeLookupText(card?.name)}`;
  const cached = tcgplayerResolveCache.get(cacheKey);
  if (cached === null) return card;
  if (cached) return withTcgplayerProductOverride({
    ...card,
    cardVariants: [cached, ...(Array.isArray(card.cardVariants) ? card.cardVariants : [])]
  });

  const startedAt = Date.now();
  try {
    for (let from = 0; from <= 144; from += 24) {
      const payload = await fetchJsonWithTimeout(TCGPLAYER_SEARCH_API_URL, 1000, {
        method: "POST",
        body: JSON.stringify({
          algorithm: "salesrel",
          from,
          size: 24,
          filters: {
            term: {
              productLineName: ["pokemon"],
              setName: [setUrlValue],
              productTypeName: ["Cards"]
            }
          },
          query: [card?.name, card?.number, card?.set?.name, "Pokemon"].filter(Boolean).join(" ")
        })
      });
      const result = Array.isArray(payload?.results) ? payload.results[0] : null;
      const products = Array.isArray(result?.results) ? result.results : [];
      const match = products.find((product) => productNumberMatches(card, product) && productNameMatches(card, product));
      if (match?.productId) {
        const variant = {
          id: `${card.id}:tcgplayer`,
          cardId: card.id,
          label: "TCGPlayer",
          kind: "master",
          isDefault: true,
          sourceRefs: {
            tcgplayerProductId: String(Math.trunc(Number(match.productId))),
            tcgplayerSlug: match.productUrlName ? tcgplayerSlugPart(match.productUrlName) : undefined
          },
          pricing: Number(match.marketPrice) > 0 ? { marketUsd: Number(match.marketPrice) } : undefined
        };
        tcgplayerResolveCache.set(cacheKey, variant);
        timings.push(`tcgplayer_resolve;dur=${Date.now() - startedAt}`);
        return {
          ...card,
          cardVariants: [variant, ...(Array.isArray(card.cardVariants) ? card.cardVariants : [])]
        };
      }
      if (!products.length || from + 24 >= Number(result?.totalResults || 0)) break;
    }
  } catch (error) {
    timings.push(`tcgplayer_resolve_${error.name === "AbortError" || error.name === "TimeoutError" ? "timeout" : "error"};dur=${Date.now() - startedAt}`);
    return card;
  }
  tcgplayerResolveCache.set(cacheKey, null);
  timings.push(`tcgplayer_resolve_miss;dur=${Date.now() - startedAt}`);
  return card;
}

function tcgplayerSearchQuery(card) {
  return [
    card?.name,
    card?.number,
    card?.set?.name || card?.set?.id,
    "Pokemon"
  ].filter(Boolean).join(" ");
}

function tcgplayerSlugPart(value) {
  return String(value || "")
    .replace(/&/g, " and ")
    .replace(/['’]/g, "")
    .toLowerCase()
    .match(/[a-z0-9]+/g)?.join("-") || "";
}

function tcgplayerProductSlug(card) {
  const set = card?.set || {};
  const setPrefix = /^sv/i.test(String(set.id || "")) ? "sv" : "";
  const setPart = [setPrefix, set.series, set.name].map(tcgplayerSlugPart).filter(Boolean).join("-");
  const numberPart = [card?.number, set.printedTotal || set.cardCount?.official || card?.printedTotal]
    .map(tcgplayerSlugPart)
    .filter(Boolean)
    .join("-");
  return [
    "pokemon",
    setPart,
    tcgplayerSlugPart(card?.name),
    numberPart
  ].filter(Boolean).join("-");
}

function tcgplayerProductUrl(productId, card, selectedVariant) {
  const slug = selectedVariant?.sourceRefs?.tcgplayerSlug || tcgplayerProductOverride(card)?.slug || tcgplayerProductSlug(card);
  const url = new URL(`https://www.tcgplayer.com/product/${encodeURIComponent(productId)}${slug ? `/${slug}` : ""}`);
  url.searchParams.set("page", "1");
  url.searchParams.set("Language", isJapaneseSetId(card?.set?.id || cardSetId(card?.id)) ? "Japanese" : "English");
  return url.href;
}

function tcgplayerAffiliateUrl(card, selectedVariant) {
  const productId = selectedTcgplayerProductId(card, selectedVariant);
  const destination = productId
    ? tcgplayerProductUrl(productId, card, selectedVariant)
    : (() => {
        const url = new URL("https://www.tcgplayer.com/search/pokemon/product");
        url.searchParams.set("productLineName", "pokemon");
        url.searchParams.set("q", tcgplayerSearchQuery(card));
        url.searchParams.set("view", "grid");
        return url.href;
      })();
  const url = new URL(TCGPLAYER_PROMOTION_URL);
  url.searchParams.set("u", destination);
  url.searchParams.set("subId1", "affiliate");
  return url.href;
}

function ebaySearchQuery(card) {
  return [
    card?.name,
    card?.number,
    card?.set?.name || card?.set?.id,
    "Pokemon card"
  ].filter(Boolean).join(" ");
}

async function fetchJson(url, options = {}) {
  const response = await fetch(url, {
    method: options.method || "GET",
    headers: route25BackendHeaders(url, {
      accept: "application/json",
      ...(options.body ? { "content-type": "application/json" } : {})
    }),
    body: options.body,
    signal: options.signal
  });
  if (!response.ok) {
    throw new Error(`Fetch failed ${response.status} for ${url}`);
  }
  return response.json();
}

async function fetchJsonWithTimeout(url, timeoutMs, fetchOptions = {}) {
  const controller = new AbortController();
  let timeout = null;
  try {
    return await Promise.race([
      fetchJson(url, { ...fetchOptions, signal: controller.signal }),
      new Promise((_, reject) => {
        timeout = setTimeout(() => {
          controller.abort();
          const error = new Error("Fetch timed out");
          error.name = "TimeoutError";
          reject(error);
        }, timeoutMs);
        if (typeof timeout.unref === "function") timeout.unref();
      })
    ]);
  } finally {
    if (timeout) clearTimeout(timeout);
  }
}

function hasRequestHints(query = {}) {
  const hintKeys = [
    "name",
    "number",
    "setName",
    "rarity",
    "hp",
    "supertype",
    "subtypes",
    "types",
    "artist",
    "illustrator",
    "flavorText",
    "attacks",
    "abilities",
    "weaknesses",
    "resistances",
    "retreatCost",
    "convertedRetreatCost",
    "regulationMark",
    "legalities",
    "tcgplayerProductId",
    "imageSmall",
    "imageLarge",
    "imageFallbacks"
  ];
  return hintKeys.some((key) => String(query[key] || "").trim());
}

function cleanCardPath(cardId, query = {}) {
  const url = new URL(`/cards/${encodeURIComponent(cardId)}`, "https://route25.app");
  if (query.variant) url.searchParams.set("variant", String(query.variant));
  return url.pathname + url.search;
}

async function fetchCard(cardId, timings = [], options = {}) {
  const lookupCardId = route25CardId(cardId);
  if (isPokemonTcgPocketCardId(lookupCardId)) return null;
  const setId = cardSetId(lookupCardId);
  if (!setId) return null;
  if (catalogRegion(setId) === "cn") return (await readChineseCatalog("card", { id: lookupCardId })).data;
  const manualCard = manualPromoCard(lookupCardId);
  if (manualCard) {
    timings.push("manual;dur=0");
    return manualCard;
  }
  const allowBroadFallback = options.allowBroadFallback !== false;
  const isJapanese = isJapaneseSetId(setId);

  let card = null;
  let setCard = null;
  let successfulLookups = 0;
  if (!isJapanese) try {
    const startedAt = Date.now();
    const cardUrl = `${BACKEND_ORIGIN}/api/tcg/cards?q=${encodeURIComponent(`id:${lookupCardId}`)}&pageSize=1`;
    const cardPayload = await fetchJsonWithTimeout(cardUrl, 1800);
    successfulLookups += 1;
    timings.push(`direct;dur=${Date.now() - startedAt}`);
    const items = Array.isArray(cardPayload.data) ? cardPayload.data : [];
    const match = items.find((card) => canonicalCardId(card?.id).toLowerCase() === lookupCardId.toLowerCase());
    if (match) card = withTcgplayerCardVariants(match);
  } catch (error) {
    timings.push(`direct_${error.name === "AbortError" || error.name === "TimeoutError" ? "timeout" : "error"};dur=1800`);
    // Fall through to the broader set endpoints below.
  }

  if (allowBroadFallback && card && !tcgplayerProductIds(card).length) {
    try {
      const startedAt = Date.now();
      setCard = await fetchCardFromSet(setId, lookupCardId);
      successfulLookups += 1;
      timings.push(`byset_supplement;dur=${Date.now() - startedAt}`);
    } catch (error) {
      timings.push(`byset_supplement_${error.name === "AbortError" || error.name === "TimeoutError" ? "timeout" : "error"};dur=1800`);
    }
  }

  if (!card && allowBroadFallback) {
    try {
      const startedAt = Date.now();
      setCard = await fetchCardFromSet(setId, lookupCardId);
      successfulLookups += 1;
      timings.push(`byset;dur=${Date.now() - startedAt}`);
      if (setCard) card = setCard;
    } catch (error) {
      timings.push(`byset_${error.name === "AbortError" || error.name === "TimeoutError" ? "timeout" : "error"};dur=1800`);
      // Fall through to the seed endpoint below.
    }
  }

  if (!card && allowBroadFallback && !isJapanese) {
    try {
      const startedAt = Date.now();
      const seedUrl = `${BACKEND_ORIGIN}/api/seed/cards?set=${encodeURIComponent(setId)}&page=1&pageSize=500`;
      const seedPayload = await fetchJsonWithTimeout(seedUrl, 1800);
      successfulLookups += 1;
      timings.push(`seed;dur=${Date.now() - startedAt}`);
      const seedItems = Array.isArray(seedPayload.data) ? seedPayload.data : [];
      card = seedItems.find((card) => canonicalCardId(card?.id).toLowerCase() === lookupCardId.toLowerCase()) || null;
    } catch (error) {
      timings.push(`seed_${error.name === "AbortError" || error.name === "TimeoutError" ? "timeout" : "error"};dur=1800`);
    }
  }

  if (setCard) {
    const cardHasTcgplayerProduct = tcgplayerProductIds(card).length > 0;
    card = {
      ...setCard,
      ...card,
      cardVariants: cardHasTcgplayerProduct ? card.cardVariants : (setCard.cardVariants || card.cardVariants),
      images: {
        ...(setCard?.images || {}),
        ...(card?.images || {})
      },
      set: {
        ...(setCard?.set || {}),
        ...(card?.set || {}),
        images: {
          ...(setCard?.set?.images || {}),
          ...(card?.set?.images || {})
        }
      }
    };
  }

  if (!card) {
    if (successfulLookups === 0) {
      const error = new Error("Card providers are temporarily unavailable");
      error.name = "CardLookupUnavailableError";
      throw error;
    }
    return null;
  }
  if (isPokemonTcgPocket(card)) return null;
  card = withTcgplayerProductOverride(card);
  const enrichStartedAt = Date.now();
  const enrichedCard = await enrichCardSet(card, setId);
  timings.push(`enrich;dur=${Date.now() - enrichStartedAt}`);
  const resolvedCard = await resolveTcgplayerProduct(withTcgplayerProductOverride(enrichedCard), timings);
  return withTcgplayerProductOverride(resolvedCard);
}

async function fetchCardFromSet(setId, lookupCardId) {
  const bySetUrl = route25BackendUrl("/api/tcg/by-set", setId, { set: setId, pageSize: 500 });
  const bySetPayload = await fetchJsonWithTimeout(bySetUrl, 1800);
  const items = Array.isArray(bySetPayload.items)
    ? bySetPayload.items
    : Array.isArray(bySetPayload.data)
      ? bySetPayload.data
      : [];
  return items.find((card) => canonicalCardId(card?.id).toLowerCase() === lookupCardId.toLowerCase()) || null;
}

async function enrichCardSet(card, setId) {
  const currentSetId = String(card?.set?.id || "").trim();
  if (currentSetId && currentSetId.toLowerCase() !== setId.toLowerCase()) return card;
  if (
    card?.set?.name
    && (card?.set?.printedTotal || card?.set?.cardCount?.official || card?.printedTotal)
    && (card?.set?.images?.logo || card?.set?.images?.localLogo)
  ) {
    return card;
  }

  let enrichedCard = card;
  const needsOfficialSet = !isJapaneseSetId(setId) && !(
    card?.set?.printedTotal
    || card?.set?.cardCount?.official
    || card?.printedTotal
  );

  const [setsResult, officialSetResult] = await Promise.allSettled([
    fetchJsonWithTimeout(route25BackendUrl("/api/tcg/sets", setId), 1200),
    needsOfficialSet ? fetchOfficialSet(setId) : Promise.resolve(null)
  ]);

  if (setsResult.status === "fulfilled") {
    const sets = Array.isArray(setsResult.value?.data) ? setsResult.value.data : [];
    const set = sets.find((item) => String(item?.id || "").toLowerCase() === setId.toLowerCase());
    if (set) {
      enrichedCard = {
        ...enrichedCard,
        set: {
          ...set,
          ...(enrichedCard.set || {}),
          name: set.name || enrichedCard?.set?.name,
          images: {
            ...(set.images || {}),
            ...(enrichedCard?.set?.images || {})
          }
        }
      };
    }
  }

  if (officialSetResult.status === "fulfilled") {
    const officialSet = officialSetResult.value;
    if (officialSet) {
      enrichedCard = {
        ...enrichedCard,
        set: {
          ...officialSet,
          ...(enrichedCard.set || {}),
          printedTotal: officialSet.printedTotal || enrichedCard?.set?.printedTotal,
          images: {
            ...(officialSet.images || {}),
            ...(enrichedCard?.set?.images || {})
          }
        }
      };
    }
  }

  return enrichedCard;
}

function setCacheHeaders(res, value) {
  res.setHeader("cache-control", "public, max-age=0, must-revalidate");
  res.setHeader("cdn-cache-control", value);
  res.setHeader("vercel-cdn-cache-control", value);
}

async function fetchOfficialSet(setId) {
  const payload = await fetchJsonWithTimeout(`https://api.pokemontcg.io/v2/sets/${encodeURIComponent(setId)}`, 1200);
  return payload?.data || null;
}

function metaDescription(card) {
  const setName = card?.set?.name || card?.set?.id || "Pokemon TCG";
  const number = formatCardNumber(card) || (card?.number ? `#${card.number}` : card?.id);
  const rarity = cleanText(card?.rarity) ? `${cleanText(card.rarity)} ` : "";
  return `${card.name} ${number} from ${setName}. View card details, artwork, rarity, type, artist, and set information for this ${rarity}${pokemonText()} TCG card on Route 25.`;
}

function cardSeoProfile(card) {
  const name = cleanText(card?.name) || "Pokemon card";
  const setName = cleanText(card?.set?.name || card?.set?.id) || "Pokemon TCG";
  const fullNumber = formatCardNumber(card) || cleanText(card?.number || card?.id);
  const rarity = cleanText(card?.rarity);
  const artist = cleanText(card?.artist || card?.illustrator);
  const cardLabel = `${name}${fullNumber ? ` ${fullNumber}` : ""}`;
  const rarityText = rarity ? `${rarity} ` : "";
  const languageLabel = catalogLanguagePrefix(card?.set?.id || cardSetId(card?.id));

  if (String(card?.id || "").toLowerCase() !== "me4-116") {
    return {
      title: `${cardLabel} — ${setName} ${languageLabel}Pokemon Card | Route 25`,
      description: `${cardLabel} from ${setName}. View the ${rarityText}${languageLabel}Pokemon TCG card, artwork, card text, artist, set details, and current value on Route 25.`,
      heading: `${cardLabel} card guide`,
      summary: `${cardLabel} is a ${rarityText}card from ${setName}${artist ? `, illustrated by ${artist}` : ""}.`,
      facts: [],
      faqs: []
    };
  }
  return {
    title: "Mega Greninja ex 116/086 — Chaos Rising Card Guide | Route 25",
    description: "Mega Greninja ex 116/086 from Pokemon TCG: Mega Evolution—Chaos Rising. See the Special Illustration Rare artwork, card text, artist, set details, and current value.",
    summary: "Mega Greninja ex 116/086 is a Special Illustration Rare from Pokemon TCG: Mega Evolution—Chaos Rising, illustrated by Susumu Maeya. It is one of the set's signature chase cards and completes a connected-art scene with Froakie and Frogadier.",
    heading: "Mega Greninja ex 116/086 card guide",
    facts: [
      ["Full card number", "116/086"],
      ["Expansion", "Mega Evolution—Chaos Rising"],
      ["Rarity", "Special Illustration Rare (SIR)"],
      ["Illustrator", "Susumu Maeya"],
      ["Release date", "May 22, 2026"]
    ],
    faqs: [
      ["What set is Mega Greninja ex 116/086 from?", "Mega Greninja ex 116/086 is from Pokemon TCG: Mega Evolution—Chaos Rising, released May 22, 2026."],
      ["What rarity is Mega Greninja ex 116/086?", "It is a Special Illustration Rare, commonly abbreviated SIR."],
      ["Who illustrated Mega Greninja ex 116/086?", "The card was illustrated by Susumu Maeya. Its artwork connects horizontally with the Froakie and Frogadier illustration rares from Chaos Rising."],
      ["What does Mega Greninja ex do?", "Its Mortal Shuriken Ability places six damage counters on one of the opponent's Pokemon after a Basic Water Energy is discarded, while Ninja Spinner does 120 damage plus 80 more when a Water Energy attached to Mega Greninja ex is returned to the hand."]
    ]
  };
}

function cardStructuredData(card, pageUrl, image, description, seoProfile) {
  const setName = card?.set?.name || card?.set?.id || "Pokemon TCG";
  const setId = card?.set?.id || cardSetId(card.id);
  return {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "WebPage",
        "@id": `${pageUrl}#webpage`,
        url: pageUrl,
        name: `${card.name} ${setName} ${catalogLanguagePrefix(setId)}Pokemon TCG Card | Route 25`,
        description,
        image
      },
      {
        "@type": "CreativeWork",
        "@id": `${pageUrl}#card`,
        name: `${card.name} ${formatCardNumber(card) || card?.number || ""}`.trim(),
        description,
        image,
        url: pageUrl,
        identifier: card.id,
        genre: "Collectible trading card",
        isPartOf: {
          "@type": "CreativeWork",
          name: setName
        },
        creator: cleanText(card?.artist || card?.illustrator) ? {
          "@type": "Person",
          name: cleanText(card?.artist || card?.illustrator)
        } : undefined,
        about: {
          "@type": "Thing",
          name: card.name
        }
      },
      {
        "@type": "BreadcrumbList",
        "@id": `${pageUrl}#breadcrumb`,
        itemListElement: [
          {
            "@type": "ListItem",
            position: 1,
            name: "Route 25",
            item: "https://route25.app/"
          },
          {
            "@type": "ListItem",
            position: 2,
            name: "Pokemon TCG sets",
            item: "https://route25.app/browse?view=sets"
          },
          setId ? {
            "@type": "ListItem",
            position: 3,
            name: setName,
            item: `https://route25.app/sets/${encodeURIComponent(setId)}`
          } : null,
          {
            "@type": "ListItem",
            position: 4,
            name: card.name,
            item: pageUrl
          }
        ].filter(Boolean)
      },
      {
        "@type": "SoftwareApplication",
        name: "Route 25",
        applicationCategory: "LifestyleApplication",
        operatingSystem: "iOS",
        url: "https://route25.app/",
        downloadUrl: APP_STORE_URL
      },
      seoProfile?.faqs?.length ? {
        "@type": "FAQPage",
        "@id": `${pageUrl}#faq`,
        mainEntity: seoProfile.faqs.map(([name, text]) => ({
          "@type": "Question",
          name,
          acceptedAnswer: { "@type": "Answer", text }
        }))
      } : null
    ].filter(Boolean)
  };
}

function formatCardNumber(card) {
  if (card?.printedNumber && catalogRegion(card?.set?.id) === "cn") return card.printedNumber;
  const number = card?.number;
  const printedTotal = card?.set?.printedTotal
    || card?.set?.cardCount?.official
    || card?.printedTotal;
  if (!number) return "";
  return printedTotal ? `${number}/${printedTotal}` : String(number);
}

function detailRows(card, options = {}) {
  const cardNumber = formatCardNumber(card);
  const variantQuote = options.enableAsyncPricing === true ? variantPricingQuote(options.selectedVariant) : null;
  const tcgcsvValue = variantQuote ? formatCurrency(variantQuote.amount, variantQuote.currencyCode) : "";
  const showAsyncPrice = options.enableAsyncPricing === true;
  const rows = [
    ["Set", card?.set?.name || card?.set?.id],
    ["Card No.", cardNumber],
    ["Variant", options.selectedVariant?.label],
    ["Rarity", cleanText(card?.rarity)],
    ["Type", listText(card?.types)],
    ["Artist", cleanText(card?.artist || card?.illustrator)],
    ["Regulation", cleanText(card?.regulationMark)],
    ["Estimated Value", tcgcsvValue || (showAsyncPrice ? "Loading..." : null)],
    ["TCGPlayer", options.tcgplayerUrl ? "Shop on TCGPlayer" : "", options.tcgplayerUrl, true],
    ["eBay", "Search eBay listings", options.ebayUrl, true]
  ].filter(([, value]) => value);

  return rows.map(([label, value, linkUrl, isExternal]) => `
    <div class="detail-row">
      <dt>${escapeHtml(label)}</dt>
      <dd>${label === "Variant"
        ? `<span id="selected-variant-label">${escapeHtml(value)}</span>`
        : label === "Estimated Value"
          ? `<span id="selected-variant-price" aria-live="polite" aria-busy="${value === "Loading..." ? "true" : "false"}"${variantQuote ? ` title="Updated ${escapeHtml(variantQuote.updatedAt.slice(0, 10))} UTC"` : ""}>${value === "Loading..."
            ? '<span class="price-loading"><span class="price-spinner" aria-hidden="true"></span><span>Loading price</span></span>'
            : escapeHtml(value)}</span>`
        : linkUrl
        ? `<a class="detail-link" href="${escapeHtml(linkUrl)}" target="_blank" rel="nofollow sponsored noopener noreferrer"${label === "TCGPlayer" ? " data-tcgplayer-affiliate-link" : ""}${label === "eBay" ? ' aria-describedby="ebay-affiliate-disclosure"' : ""}>${escapeHtml(value)}${isExternal ? '<span class="external-link-icon" aria-hidden="true">↗</span>' : ""}<span class="sr-only"> Opens in a new tab</span></a>`
        : escapeHtml(value)}
      </dd>
    </div>
  `).join("");
}

function renderInfoRows(rows) {
  return rows.filter(([, value]) => value).map(([label, value]) => `
    <div class="reference-row">
      <dt>${escapeHtml(label)}</dt>
      <dd>${escapeHtml(value)}</dd>
    </div>
  `).join("");
}

function attackCostText(cost) {
  return Array.isArray(cost) && cost.length ? cost.join(", ") : "";
}

function renderAbilities(card) {
  const abilities = Array.isArray(card?.abilities) ? card.abilities : [];
  if (!abilities.length) return "";
  return `<article class="reference-card">
    <h3>Abilities</h3>
    ${abilities.map((ability) => `
      <div class="rules-entry">
        <strong>${escapeHtml(cleanText(ability?.name) || "Ability")}</strong>
        ${ability?.type ? `<span>${escapeHtml(ability.type)}</span>` : ""}
        ${ability?.text ? `<p>${escapeHtml(ability.text)}</p>` : ""}
      </div>
    `).join("")}
  </article>`;
}

function renderAttacks(card) {
  const attacks = Array.isArray(card?.attacks) ? card.attacks : [];
  if (!attacks.length) return "";
  return `<article class="reference-card">
    <h3>Attacks</h3>
    ${attacks.map((attack) => {
      const bits = [attackCostText(attack?.cost), attack?.damage ? `${attack.damage} damage` : ""].filter(Boolean).join(" | ");
      return `<div class="rules-entry">
        <strong>${escapeHtml(cleanText(attack?.name) || "Attack")}</strong>
        ${bits ? `<span>${escapeHtml(bits)}</span>` : ""}
        ${attack?.text ? `<p>${escapeHtml(attack.text)}</p>` : ""}
      </div>`;
    }).join("")}
  </article>`;
}

function legalityRows(card) {
  if (!card?.legalities || typeof card.legalities !== "object") return [];
  return Object.entries(card.legalities)
    .map(([format, status]) => [`${titleCaseSlug(format)} legality`, cleanText(status)])
    .filter(([, status]) => status);
}

function renderCollectorDetails(card, seoProfile) {
  const setName = cleanText(card?.set?.name || card?.set?.id);
  const collectorRows = renderInfoRows([
    ["Expansion", setName],
    ["Card number", formatCardNumber(card)],
    ["Rarity", cleanText(card?.rarity)],
    ["Illustrator", cleanText(card?.artist || card?.illustrator)],
    ["Release date", formatDate(card?.set?.releaseDate || card?.releaseDate)],
    ["Pokemon type", listText(card?.types)],
    ["Card stage", listText(card?.subtypes)],
    ["Regulation mark", cleanText(card?.regulationMark)]
  ]);
  return `<article class="reference-card collector-details">
    <h3>Collector details</h3>
    ${seoProfile?.summary ? `<p class="collector-summary">${escapeHtml(seoProfile.summary)}</p>` : ""}
    ${collectorRows ? `<dl class="reference-list">${collectorRows}</dl>` : ""}
  </article>`;
}

function renderCollectorQuestions(seoProfile) {
  const questions = Array.isArray(seoProfile?.faqs) ? seoProfile.faqs : [];
  if (!questions.length) return "";
  return `<div class="collector-questions">
    <h4>Collector questions</h4>
    ${questions.map(([question, answer]) => `<details><summary>${escapeHtml(question)}</summary><p>${escapeHtml(answer)}</p></details>`).join("")}
  </div>`;
}

function renderCardDetailsSection(card, seoProfile) {
  const gameplayRows = renderInfoRows([
    ["HP", cleanText(card?.hp)],
    ["Weakness", formatWeaknesses(card?.weaknesses)],
    ["Resistance", formatWeaknesses(card?.resistances)],
    ["Retreat cost", listText(card?.retreatCost)],
    ["Converted retreat cost", cleanText(card?.convertedRetreatCost)],
    ...legalityRows(card)
  ]);
  const collectorQuestions = renderCollectorQuestions(seoProfile);
  const cards = [
    renderAbilities(card),
    renderAttacks(card),
    gameplayRows || collectorQuestions
      ? `<article class="reference-card"><h3>Gameplay details</h3>${gameplayRows ? `<dl class="reference-list">${gameplayRows}</dl>` : ""}${collectorQuestions}</article>`
      : "",
    renderCollectorDetails(card, seoProfile)
  ].filter(Boolean).join("");

  if (!cards) return "";

  return `<section class="container reference-section" aria-labelledby="card-details-title">
    <div class="reference-heading">
      <h2 id="card-details-title">Card details</h2>
    </div>
    <div class="reference-grid">${cards}</div>
  </section>`;
}

function cardVariants(card) {
  return Array.isArray(card?.cardVariants)
    ? card.cardVariants.filter((variant) => variant?.id && variant?.label)
    : [];
}

function hasCardVariants(card) {
  return cardVariants(card).length > 0;
}

function hasFastCardVariants(card) {
  return cardVariants(card).length > 1;
}

function withTcgplayerCardVariants(card) {
  if (!card || hasCardVariants(card)) return card;
  const variants = variantsFromTcgplayerPrices(card);
  return variants.length ? { ...card, cardVariants: variants } : card;
}

function variantsFromTcgplayerPrices(card) {
  const cardId = String(card?.id || "").trim();
  const prices = card?.tcgplayer?.prices;
  if (!cardId || !prices || typeof prices !== "object") return [];

  const configs = [
    { key: "normal", suffix: "normal", label: "Normal", finish: "normal", kind: "master", isDefault: true },
    { key: "holofoil", suffix: "holo", label: "Holo", finish: "holo", kind: "master", isDefault: true },
    { key: "reverseHolofoil", suffix: "reverse-holo", label: "Reverse Holo", finish: "reverse_holo", kind: "additional" },
    { key: "1stEditionHolofoil", suffix: "first-edition-holo", label: "1st Edition Holo", finish: "first_edition_holo", kind: "master", isDefault: true },
    { key: "1stEditionNormal", suffix: "first-edition-normal", label: "1st Edition Normal", finish: "first_edition_normal", kind: "master", isDefault: true },
  ];

  return configs.flatMap((config) => {
    const price = pickTcgplayerPrice(prices[config.key]);
    if (!price) return [];
    return [{
      id: `${cardId}:${config.suffix}`,
      cardId,
      label: config.label,
      kind: config.kind,
      finish: config.finish,
      size: "standard",
      isDefault: config.isDefault,
      pricing: {
        // Preserve known finishes, but do not present a low/mid listing as market value.
        marketUsd: Number(prices[config.key]?.market ?? prices[config.key]?.marketPrice) || undefined,
        updatedAt: typeof card?.tcgplayer?.updatedAt === "string" ? card.tcgplayer.updatedAt : undefined,
      },
    }];
  });
}

function pickTcgplayerPrice(price) {
  for (const key of ["market", "marketPrice", "mid", "midPrice", "low", "lowPrice"]) {
    const value = Number(price?.[key]);
    if (Number.isFinite(value) && value > 0) return value;
  }
  return null;
}

function selectedVariant(card, req) {
  const variants = cardVariants(card);
  if (!variants.length) return null;
  const requested = String(req.query?.variant || "").trim();
  if (requested) {
    const match = variants.find((variant) => String(variant.id) === requested);
    if (match) return match;
  }
  return variants.find((variant) => variant.isDefault === true) || variants[0];
}

// TCGCSV publishes daily; tolerate one missed refresh, not months-old catalog data.
function freshPriceTimestamp(value, now = Date.now()) {
  if (typeof value !== "string" || !value.trim()) return null;
  const text = value.trim();
  // Provider source timestamps without a zone are UTC, not the viewer's local zone.
  const timestamp = Date.parse(/T/.test(text) && !/(?:Z|[+-]\d{2}:?\d{2})$/i.test(text) ? text + "Z" : text);
  if (!Number.isFinite(timestamp) || timestamp > now + 5 * 60 * 1000 || now - timestamp > 48 * 60 * 60 * 1000) return null;
  return new Date(timestamp).toISOString();
}

function variantPricingQuote(variant) {
  const marketUsd = Number(variant?.pricing?.marketUsd);
  const updatedAt = freshPriceTimestamp(variant?.pricing?.updatedAt);
  if (!Number.isFinite(marketUsd) || marketUsd <= 0 || !updatedAt) return null;
  return { amount: marketUsd, currencyCode: "USD", updatedAt };
}

// Never substitute a base-card quote for a selected finish or a different printing.
function priceMatchesRequest(quotedId, requestId) {
  const actual = String(quotedId || "").trim().toLowerCase();
  const desired = String(requestId || "").trim().toLowerCase();
  if (!actual || !desired) return false;
  if (actual === desired) return true;
  // A card without known variants may resolve to that same card's default finish.
  if (!desired.includes(":")) return actual.startsWith(desired + ":");
  // Legacy provider finish spellings only; no stamps or product-SKU substitutions.
  const normalize = (id) => id.replace(/:(holofoil|holo)$/,":holo")
    .replace(/:(reverse-holofoil|reverse-holo|reverse_holo)$/,":reverse-holo");
  return normalize(actual) === normalize(desired);
}

function variantChips(card, selected) {
  const variants = cardVariants(card);
  if (!variants.length) return "";
  const chips = variants.map((variant) => {
    const isSelected = selected && variant.id === selected.id;
    const price = catalogRegion(card?.set?.id) === "cn" ? null : variantPricingQuote(variant);
    const formattedPrice = price ? formatCurrency(price.amount, price.currencyCode) : "";
    const productId = variant?.sourceRefs?.tcgplayerProductId || "";
    const affiliateUrl = productId ? tcgplayerAffiliateUrl(card, variant) : "";
    return `<button
      class="variant-chip${isSelected ? " active" : ""}"
      type="button"
      data-variant-id="${escapeHtml(variant.id)}"
      data-variant-label="${escapeHtml(variant.label)}"
      data-variant-price="${escapeHtml(formattedPrice)}"
      data-variant-price-updated-at="${escapeHtml(price?.updatedAt || "")}"
      ${catalogRegion(card?.set?.id) === "cn" ? `data-card-image="${escapeHtml(variant.sourceRefs?.imageUrl || card.images?.large || "")}"` : ""}
      data-tcgplayer-product-id="${escapeHtml(productId)}"
      data-tcgplayer-affiliate-url="${escapeHtml(affiliateUrl)}"
      aria-pressed="${isSelected ? "true" : "false"}"
    >${escapeHtml(variant.label)}</button>`;
  }).join("");

  return `<div class="variant-chip-row" aria-label="Select card variant">${chips}</div>`;
}

function variantScript(cardId) {
  return `<script>
    (() => {
      const cardId = ${JSON.stringify(cardId)};
      const chips = Array.from(document.querySelectorAll(".variant-chip"));
      const variantLabel = document.getElementById("selected-variant-label");
      const variantPrice = document.getElementById("selected-variant-price");
      const tcgplayerLink = document.querySelector("[data-tcgplayer-affiliate-link]");
      const promotionUrl = ${JSON.stringify(TCGPLAYER_PROMOTION_URL)};
      const freshPriceTimestamp = ${freshPriceTimestamp.toString()};
      const priceMatchesRequest = ${priceMatchesRequest.toString()};
      const priceCache = new Map();
      const runAfterPaint = (callback) => {
        window.requestAnimationFrame(() => window.requestAnimationFrame(callback));
      };
      const formatUsd = (amount) => {
        const value = Number(amount);
        if (!Number.isFinite(value) || value <= 0) return "";
        try {
          return new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 2, minimumFractionDigits: 2 }).format(value);
        } catch {
          return "$" + value.toFixed(2);
        }
      };
      const fetchPrice = (id) => {
        if (!id) return Promise.resolve(null);
        if (priceCache.has(id)) return priceCache.get(id);
        // Cache in-flight requests too: switching away and back must not duplicate calls.
        const request = (async () => {
          try {
            const response = await fetch("/api/__proxy/api/pricing/" + encodeURIComponent(id), { headers: { accept: "application/json" } });
            if (!response.ok) return null;
            const payload = await response.json();
            const data = payload && payload.ok && payload.data;
            const updatedAt = freshPriceTimestamp(data?.updatedAt);
            if (!data || !updatedAt || data.currencyCode !== "USD" || !priceMatchesRequest(data.id, id)) return null;
            const formatted = formatUsd(data.marketUsd);
            return formatted ? { formatted, updatedAt } : null;
          } catch {
            return null;
          }
        })();
        priceCache.set(id, request);
        return request;
      };
      const catalogChipQuote = (chip) => {
        const updatedAt = freshPriceTimestamp(chip.dataset.variantPriceUpdatedAt);
        return updatedAt && chip.dataset.variantPrice ? { formatted: chip.dataset.variantPrice, updatedAt } : null;
      };
      const showPrice = (quote, loading = false) => {
        if (!variantPrice) return;
        variantPrice.textContent = loading ? "Loading..." : quote?.formatted || "Price unavailable";
        variantPrice.setAttribute("aria-busy", String(loading));
        if (quote?.updatedAt && !loading) variantPrice.setAttribute("title", "Updated " + quote.updatedAt.slice(0, 10) + " UTC");
        else variantPrice.removeAttribute("title");
      };
      const setPriceForChip = async (chip) => {
        if (!variantPrice) return;
        const existing = catalogChipQuote(chip);
        if (existing) {
          showPrice(existing);
          return;
        }
        showPrice(null, true);
        const fetched = await fetchPrice(chip.dataset.variantId);
        const quote = fetched && freshPriceTimestamp(fetched.updatedAt) ? fetched : null;
        if (quote) {
          chip.dataset.variantPrice = quote.formatted;
          chip.dataset.variantPriceUpdatedAt = quote.updatedAt;
        }
        if (chip.classList.contains("active")) showPrice(quote);
      };
      const affiliateUrl = (productId) => {
        if (!productId) return "";
        const destination = "https://www.tcgplayer.com/product/" + encodeURIComponent(productId);
        const url = new URL(promotionUrl);
        url.searchParams.set("u", destination);
        url.searchParams.set("subId1", "affiliate");
        return url.href;
      };
      const setTcgplayerLinkForChip = (chip) => {
        if (!tcgplayerLink) return;
        const next = chip.dataset.tcgplayerAffiliateUrl || affiliateUrl(chip.dataset.tcgplayerProductId || "");
        if (next) tcgplayerLink.href = next;
      };
      if (!chips.length || !variantLabel) {
        if (variantPrice) runAfterPaint(() => fetchPrice(cardId).then((quote) => showPrice(quote)));
        return;
      }
      for (const chip of chips) {
        chip.addEventListener("click", () => {
          for (const item of chips) {
            item.classList.toggle("active", item === chip);
            item.setAttribute("aria-pressed", item === chip ? "true" : "false");
          }
          variantLabel.textContent = chip.dataset.variantLabel || "";
          const art = document.querySelector(".card-art");
          if (art && chip.dataset.cardImage) art.src = chip.dataset.cardImage;
          setPriceForChip(chip);
          setTcgplayerLinkForChip(chip);
          const url = new URL(window.location.href);
          url.searchParams.set("variant", chip.dataset.variantId || "");
          window.history.replaceState({}, "", url);
        });
      }
      const active = chips.find((chip) => chip.classList.contains("active")) || chips[0];
      if (variantPrice && active && !catalogChipQuote(active)) {
        // Cached HTML can age after rendering. Clear its estimate before fetching.
        showPrice(null, true);
        runAfterPaint(() => {
          if (active.classList.contains("active")) setPriceForChip(active);
        });
      }
    })();
  </script>`;
}

function renderCardPage(card, req, options = {}) {
  const selected = selectedVariant(card, req);
  const variantImage = catalogRegion(card?.set?.id) === "cn" && selected?.sourceRefs?.imageUrl;
  const pageUrl = cardPageUrl(req, card.id);
  const hintedFallbacks = Array.isArray(card?.images?.fallbacks)
    ? card.images.fallbacks.map((value) => route25ImageUrl(value))
    : [];
  const lowResCandidates = resolvedCardImages(card, false).map((value) => route25ImageUrl(value)).concat(hintedFallbacks)
    .filter((candidate, index, all) => candidate && all.indexOf(candidate) === index);
  const highResCandidates = resolvedCardImages(card, true).map((value) => route25ImageUrl(value)).concat(hintedFallbacks)
    .filter((candidate, index, all) => candidate && all.indexOf(candidate) === index);
  const imageCandidates = lowResCandidates.concat(highResCandidates)
    .filter((candidate, index, all) => candidate && all.indexOf(candidate) === index);
  const image = variantImage || (options.cleanUrl ? lowResCandidates[0] : highResCandidates[0]) || imageCandidates[0] || "";
  const socialImage = cardSocialImageUrl(req, card.id);
  const setLogo = route25ImageUrl(absoluteUrl(card?.set?.images?.localLogo || card?.set?.images?.logo, BACKEND_ORIGIN));
  const setName = card?.set?.name || card?.set?.id || "Pokemon TCG";
  const browseSetId = card?.set?.id || cardSetId(card.id);
  const browseSetUrl = browseSetId ? `/sets/${encodeURIComponent(browseSetId)}` : "/search";
  const appCardUrl = appDeepLink(`cards/${card.id}`);
  const cardNumber = card?.number ? ` #${card.number}` : "";
  const setCardNumber = formatCardNumber(card);
  const seoProfile = cardSeoProfile(card);
  const title = seoProfile?.title || `${card.name}${cardNumber} ${setName} ${pokemonText()} Card | Route 25`;
  const description = seoProfile?.description || metaDescription(card);
  const typeText = [card?.supertype, ...(Array.isArray(card?.subtypes) ? card.subtypes : [])].filter(Boolean).join(" / ");
  const flavorText = card?.flavorText ? `<blockquote>${escapeHtml(card.flavorText)}</blockquote>` : "";
  const ebayUrl = ebayAffiliateUrl(ebaySearchQuery(card), `r25-card-${card.id}`);
  const tcgplayerUrl = catalogRegion(browseSetId) === "cn" ? "" : tcgplayerAffiliateUrl(card, selected);
  const detailsSection = renderCardDetailsSection(card, seoProfile);

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>${escapeHtml(title)}</title>
  <meta name="description" content="${escapeHtml(description)}" />
  <meta name="robots" content="index, follow, max-image-preview:large" />
  <meta name="theme-color" content="#ffffff" />
  <meta name="apple-itunes-app" content="app-id=${APP_STORE_ID}, app-argument=${escapeHtml(appCardUrl)}" />
  <meta property="og:title" content="${escapeHtml(title)}" />
  <meta property="og:description" content="${escapeHtml(description)}" />
  <meta property="og:type" content="website" />
  <meta property="og:url" content="${escapeHtml(pageUrl)}" />
  <meta property="og:image" content="${escapeHtml(socialImage)}" />
  <meta property="og:image:secure_url" content="${escapeHtml(socialImage)}" />
  <meta property="og:image:type" content="image/jpeg" />
  <meta property="og:image:width" content="1200" />
  <meta property="og:image:height" content="630" />
  <meta name="twitter:card" content="summary_large_image" />
  <meta name="twitter:title" content="${escapeHtml(title)}" />
  <meta name="twitter:description" content="${escapeHtml(description)}" />
  <meta name="twitter:image" content="${escapeHtml(socialImage)}" />
  <meta name="twitter:image:alt" content="${escapeHtml(`${card.name} ${setName} card preview on Route 25`)}" />
  <link rel="canonical" href="${escapeHtml(pageUrl)}" />
  <link rel="icon" href="/favicon.png" />
  <link rel="apple-touch-icon" href="/apple-touch-icon.png" />
  <link rel="stylesheet" href="/assets/site.css" />
  <script>
    window.route25CardImageFallback = function(img) {
      const fallbacks = String(img.dataset.fallbacks || "").split("|").filter(Boolean);
      const next = fallbacks.shift();
      if (!next) {
        img.removeAttribute("onerror");
        return;
      }
      img.dataset.fallbacks = fallbacks.join("|");
      img.src = next;
    };
  </script>
  <script type="application/ld+json">${jsonScript(cardStructuredData(card, pageUrl, image, description, seoProfile))}</script>
  <style>
    .card-share-hero {
      min-height: calc(100vh - 64px);
      padding: clamp(34px, 6vw, 72px) 0 48px;
      display: grid;
      align-items: center;
    }
    .page-breadcrumb {
      grid-column: 1 / -1;
      color: rgba(255, 255, 255, 0.62);
      font-size: 13px;
      margin-bottom: -8px;
    }
    .page-breadcrumb a { color: rgba(255, 255, 255, 0.9); }
    .card-share-grid {
      display: grid;
      grid-template-columns: minmax(260px, 0.9fr) minmax(0, 1.1fr);
      gap: clamp(28px, 5vw, 72px);
      align-items: center;
    }
    .card-art-stage {
      position: relative;
      display: grid;
      place-items: center;
      min-height: 560px;
    }
    .card-art-stage::before {
      content: "";
      position: absolute;
      inset: 9% 0 4%;
      border-radius: 999px;
      background:
        radial-gradient(circle at 38% 32%, rgba(88, 199, 255, 0.32), transparent 35%),
        radial-gradient(circle at 65% 74%, rgba(138, 93, 255, 0.34), transparent 40%),
        rgba(255, 255, 255, 0.04);
      filter: blur(10px);
      transform: rotate(-8deg);
    }
    .card-art {
      position: relative;
      width: min(100%, 420px);
      border-radius: 18px;
      filter: drop-shadow(0 34px 44px rgba(0, 0, 0, 0.58));
      transform: rotate(-2.5deg);
    }
    .card-copy {
      max-width: 620px;
    }
    .card-kicker {
      display: inline-flex;
      align-items: center;
      gap: 10px;
      color: var(--muted);
      font-weight: 700;
      font-size: 12px;
      letter-spacing: 0.12em;
      text-transform: uppercase;
    }
    .set-logo {
      max-height: 64px;
      max-width: 230px;
      object-fit: contain;
    }
    .card-copy h1 {
      font-size: clamp(52px, 8vw, 104px);
      line-height: 0.9;
      margin: 18px 0;
      max-width: 8ch;
    }
    .card-meta-line {
      color: var(--muted);
      font-size: clamp(17px, 2vw, 22px);
      line-height: 1.45;
      margin: 0 0 22px;
      max-width: 36ch;
    }
    .detail-list {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 10px;
      margin: 28px 0;
    }
    .detail-row {
      padding: 14px;
      border: 1px solid rgba(255, 255, 255, 0.1);
      border-radius: 16px;
      background: rgba(255, 255, 255, 0.055);
    }
    .detail-row dt {
      color: rgba(255, 255, 255, 0.54);
      font-size: 11px;
      text-transform: uppercase;
      letter-spacing: 0.1em;
      margin-bottom: 5px;
    }
    .detail-row dd {
      margin: 0;
      font-weight: 760;
    }
    .price-loading {
      display: inline-flex;
      align-items: center;
      gap: 7px;
      color: rgba(255, 255, 255, 0.72);
    }
    .price-spinner {
      width: 13px;
      height: 13px;
      border: 2px solid rgba(255, 255, 255, 0.24);
      border-top-color: var(--accent);
      border-radius: 50%;
      animation: price-spin 0.75s linear infinite;
    }
    @keyframes price-spin {
      to { transform: rotate(360deg); }
    }
    @media (prefers-reduced-motion: reduce) {
      .price-spinner { animation-duration: 1.5s; }
    }
    .variant-chip-row {
      display: flex;
      flex-wrap: nowrap;
      gap: 8px;
      margin: -6px 0 22px;
      overflow-x: auto;
      padding-bottom: 4px;
      scrollbar-width: thin;
    }
    .variant-chip {
      appearance: none;
      flex: 0 0 auto;
      padding: 8px 12px;
      border: 1px solid rgba(255, 255, 255, 0.1);
      border-radius: 999px;
      color: inherit;
      font: inherit;
      font-size: 13px;
      font-weight: 760;
      line-height: 1;
      background: rgba(5, 6, 10, 0.28);
      cursor: pointer;
    }
    .variant-chip:hover {
      border-color: rgba(88, 199, 255, 0.5);
      background: rgba(88, 199, 255, 0.08);
    }
    .variant-chip.active {
      border-color: rgba(255, 214, 82, 0.58);
      background: rgba(255, 214, 82, 0.1);
    }
    .detail-link {
      display: inline-flex;
      align-items: baseline;
      gap: 6px;
      color: inherit;
      text-decoration: none;
    }
    .detail-link:hover {
      color: var(--accent);
    }
    .affiliate-disclosure {
      margin: -12px 0 0;
      color: rgba(255, 255, 255, 0.72);
      font-size: 13px;
      line-height: 1.6;
    }
    .external-link-icon {
      font-size: 0.86em;
      line-height: 1;
      opacity: 0.72;
    }
    .sr-only {
      position: absolute;
      width: 1px;
      height: 1px;
      padding: 0;
      margin: -1px;
      overflow: hidden;
      clip: rect(0, 0, 0, 0);
      white-space: nowrap;
      border: 0;
    }
    blockquote {
      margin: 26px 0 0;
      padding-left: 18px;
      border-left: 3px solid rgba(88, 199, 255, 0.72);
      color: rgba(255, 255, 255, 0.78);
      font-size: 17px;
      line-height: 1.6;
    }
    .reference-section {
      padding: clamp(28px, 5vw, 54px) 0 0;
    }
    .reference-heading {
      max-width: 760px;
      margin-bottom: 20px;
    }
    .reference-heading h2 {
      font-size: clamp(30px, 4vw, 52px);
      line-height: 1;
      margin: 0 0 10px;
    }
    .reference-card p {
      color: rgba(255, 255, 255, 0.72);
      line-height: 1.58;
      margin: 0;
    }
    .reference-grid {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 12px;
    }
    .reference-card {
      border: 1px solid rgba(255, 255, 255, 0.1);
      border-radius: 12px;
      background: rgba(255, 255, 255, 0.05);
      padding: 18px;
    }
    .reference-card h3 {
      font-size: 18px;
      line-height: 1.15;
      margin: 0 0 14px;
    }
    .reference-list {
      display: grid;
      gap: 10px;
      margin: 0;
    }
    .reference-row {
      display: grid;
      grid-template-columns: minmax(110px, 0.7fr) minmax(0, 1fr);
      gap: 12px;
      align-items: baseline;
    }
    .reference-row dt {
      color: rgba(255, 255, 255, 0.54);
      font-size: 11px;
      font-weight: 780;
      letter-spacing: 0.08em;
      text-transform: uppercase;
    }
    .reference-row dd {
      margin: 0;
      font-weight: 720;
    }
    .rules-entry + .rules-entry {
      margin-top: 16px;
      padding-top: 16px;
      border-top: 1px solid rgba(255, 255, 255, 0.1);
    }
    .rules-entry strong,
    .rules-entry span {
      display: block;
    }
    .rules-entry span {
      margin-top: 4px;
      color: rgba(255, 255, 255, 0.56);
      font-size: 13px;
      font-weight: 720;
    }
    .rules-entry p {
      margin-top: 8px;
    }
    .collector-summary {
      margin-bottom: 16px !important;
    }
    .collector-questions {
      margin-top: 20px;
      padding-top: 18px;
      border-top: 1px solid rgba(255, 255, 255, 0.1);
    }
    .collector-questions h4 {
      margin: 0 0 8px;
      font-size: 14px;
    }
    .collector-questions details {
      border-top: 1px solid rgba(255, 255, 255, 0.08);
      padding: 10px 0;
    }
    .collector-questions summary {
      cursor: pointer;
      font-weight: 720;
      line-height: 1.35;
    }
    .collector-questions details p {
      margin: 8px 0 0;
    }
    .card-actions {
      display: flex;
      flex-wrap: wrap;
      gap: 12px;
      margin-top: 28px;
    }
    .community-cta {
      margin-top: clamp(28px, 5vw, 56px);
      padding: clamp(28px, 5vw, 44px);
      border: 1px solid rgba(255, 255, 255, 0.12);
      border-radius: 22px;
      background:
        linear-gradient(135deg, rgba(88, 199, 255, 0.14), rgba(255, 214, 82, 0.12)),
        rgba(255, 255, 255, 0.055);
    }
    .community-cta h2 {
      font-size: clamp(30px, 4.4vw, 56px);
      line-height: 0.98;
      margin: 0 0 12px;
      max-width: 13ch;
    }
    .community-cta p {
      color: rgba(255, 255, 255, 0.74);
      font-size: clamp(16px, 1.6vw, 20px);
      line-height: 1.5;
      max-width: 48ch;
      margin: 0 0 22px;
    }
    @media (max-width: 820px) {
      .card-share-grid {
        grid-template-columns: 1fr;
      }
      .card-art-stage {
        min-height: auto;
        padding: 14px 0 8px;
      }
      .card-art {
        width: min(74vw, 320px);
        transform: rotate(-1.5deg);
      }
      .card-copy h1 {
        max-width: 10ch;
      }
      .set-logo {
        max-height: 54px;
        max-width: 190px;
      }
      .detail-list {
        grid-template-columns: 1fr;
      }
      .reference-grid {
        grid-template-columns: 1fr;
      }
      .reference-row {
        grid-template-columns: 1fr;
        gap: 3px;
      }
    }
  </style>
<link rel="stylesheet" href="/assets/public.css?v=20261121a" />
<script defer src="/assets/public.js?v=20261121a"></script>
<link rel="stylesheet" href="/assets/navigation.css?v=20261121a" />
</head>
<body class="public-page card-page">
  ${renderSiteHeader("browse")}
  <main class="card-share-hero">
    <div class="container card-share-grid">
      <nav class="page-breadcrumb" aria-label="Breadcrumb"><a href="/">Route 25</a> / <a href="/browse?view=sets">Pokemon TCG sets</a>${browseSetId ? ` / <a href="${escapeHtml(browseSetUrl)}">${escapeHtml(setName)}</a>` : ""} / <span>${escapeHtml(card.name)}</span></nav>
      <div class="card-art-stage">
        ${image ? `<img class="card-art" src="${escapeHtml(image)}" alt="${escapeHtml(`${card.name}${setCardNumber ? ` ${setCardNumber}` : ""} ${card?.rarity || "Pokemon"} card from ${setName}`)}" fetchpriority="high" decoding="async"${imageFallbackAttribute(imageCandidates)}${options.cleanUrl ? imageUpgradeAttribute(highResCandidates, image) : ""} />` : ""}
      </div>
      <section class="card-copy">
        <div class="card-kicker">
          ${setLogo ? `<img class="set-logo" src="${escapeHtml(setLogo)}" alt="" onerror="this.remove()" />` : ""}
          <span>${escapeHtml(card?.set?.name || card?.set?.id || "Pokemon TCG")}</span>
        </div>
        <h1>${escapeHtml(card.name)}</h1>
        <p class="card-meta-line">${escapeHtml([typeText, card?.rarity, setCardNumber ? `Card ${setCardNumber}` : null].filter(Boolean).join(" | "))}</p>
        ${variantChips(card, selected)}
        <dl class="detail-list">${detailRows(card, { ebayUrl, tcgplayerUrl, selectedVariant: selected, enableAsyncPricing: catalogRegion(browseSetId) !== "cn" })}</dl>
        <p class="affiliate-disclosure" id="ebay-affiliate-disclosure">Route 25 contains eBay affiliate links. As an eBay Partner Network affiliate, we earn commissions from qualifying purchases.</p>
        ${catalogRegion(browseSetId) === "cn" ? SOURCE : ""}
        ${flavorText}
        <div class="card-actions">
          <a class="button primary" href="${APP_STORE_URL}" target="_blank" rel="noopener noreferrer">Get Route 25</a>
          <a class="button" href="${escapeHtml(browseSetUrl)}">Browse this set</a>
          <a class="button" href="https://route25.app" data-app-card-url="${escapeHtml(appCardUrl)}">Open this in Route 25</a>
        </div>
      </section>
    </div>
    ${detailsSection}
    <section class="container community-cta" aria-labelledby="community-cta-title">
      <h2 id="community-cta-title">Join a better ${pokemonText()} TCG community.</h2>
      <p>Track your collection, share pulls, talk trades, and connect with collectors who care about the cards as much as you do.</p>
      <div class="card-actions">
        <a class="button primary" href="${APP_STORE_URL}" target="_blank" rel="noopener noreferrer">Download Route 25</a>
        <a class="button" href="${DISCORD_URL}" target="_blank" rel="noopener noreferrer">Join the Discord</a>
      </div>
    </section>
  </main>
  <script>
    ${options.cleanUrl ? `window.history.replaceState({}, "", ${JSON.stringify(cleanCardPath(card.id, req.query))});` : ""}
    (function wireAppCardLink() {
      // Keep the download landing page on platforms without a Route 25 app.
      const link = document.querySelector("[data-app-card-url]");
      const supportsApp = /Android|iPhone|iPad|iPod|Macintosh|Mac OS X/i.test(navigator.userAgent || "");
      if (link && supportsApp) link.href = link.dataset.appCardUrl;
    })();
    (function upgradeCardImage() {
      const img = document.querySelector(".card-art[data-hires-candidates]");
      if (!img) return;
      const candidates = String(img.dataset.hiresCandidates || "").split("|").filter(Boolean);
      const loadNext = function() {
        const next = candidates.shift();
        if (!next || next === img.currentSrc || next === img.src) return;
        const hiRes = new Image();
        hiRes.decoding = "async";
        hiRes.onload = function() {
          img.removeAttribute("onerror");
          img.removeAttribute("data-fallbacks");
          img.src = next;
        };
        hiRes.onerror = loadNext;
        hiRes.src = next;
      };
      if ("requestIdleCallback" in window) {
        window.requestIdleCallback(loadNext, { timeout: 1200 });
      } else {
        window.setTimeout(loadNext, 250);
      }
    })();
  </script>
  ${variantScript(card.id)}
</body>
</html>`;
}

function renderNotFound(cardId) {
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>Card not found | Route 25</title>
  <meta name="robots" content="noindex, nofollow" />
  <link rel="stylesheet" href="/assets/site.css" />
<link rel="stylesheet" href="/assets/public.css?v=20261121a" />
<script defer src="/assets/public.js?v=20261121a"></script>
<link rel="stylesheet" href="/assets/navigation.css?v=20261121a" />
</head>
<body class="public-page card-page">
${renderSiteHeader("browse")}
  <main class="hero">
    <div class="container">
      <p class="badge">Card not found</p>
      <h1>We could not find ${escapeHtml(cardId)}.</h1>
      <p class="lead">This card may not be available on the public Route 25 card pages yet.</p>
      <div class="hero-actions"><a class="button primary" href="/">Back to Route 25</a></div>
    </div>
  </main>
</body>
</html>`;
}

function renderUnavailable(cardId) {
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>Card temporarily unavailable | Route 25</title>
  <meta name="robots" content="noindex, nofollow" />
  <link rel="stylesheet" href="/assets/site.css" />
<link rel="stylesheet" href="/assets/public.css?v=20261121a" />
<script defer src="/assets/public.js?v=20261121a"></script>
<link rel="stylesheet" href="/assets/navigation.css?v=20261121a" />
</head>
<body class="public-page card-page">
${renderSiteHeader("browse")}
  <main class="hero">
    <div class="container">
      <p class="badge">Temporary lookup issue</p>
      <h1>We could not load ${escapeHtml(cardId)} just yet.</h1>
      <p class="lead">The card catalog is taking longer than expected. Please retry in a moment.</p>
      <div class="hero-actions"><a class="button primary" href="/browse">Back to card search</a></div>
    </div>
  </main>
</body>
</html>`;
}

const cardPageHandler = async (req, res) => {
  const cardId = String(req.query?.id || "").trim();
  if (!cardId || isPokemonTcgPocketCardId(cardId)) {
    res.statusCode = 404;
    res.setHeader("content-type", "text/html; charset=utf-8");
    res.setHeader("cache-control", "no-store");
    res.end(renderNotFound(""));
    return;
  }

  const canonicalId = route25CardId(cardId);
  if (hasRequestHints(req.query) || canonicalId !== cardId) {
    res.statusCode = 308;
    res.setHeader("location", cleanCardPath(canonicalId, req.query));
    res.setHeader("cache-control", "public, max-age=86400");
    res.end();
    return;
  }

  const startedAt = Date.now();
  const timings = [];
  try {
    const card = await fetchCard(cardId, timings);
    if (!card) {
      res.statusCode = 404;
      res.setHeader("content-type", "text/html; charset=utf-8");
      res.setHeader("cache-control", "no-store");
      res.setHeader("server-timing", timings.join(", "));
      res.end(renderNotFound(cardId));
      return;
    }
    res.statusCode = 200;
    res.setHeader("content-type", "text/html; charset=utf-8");
    res.setHeader("server-timing", timings.join(", "));
    setCacheHeaders(res, "public, s-maxage=86400, stale-while-revalidate=604800");
    const totalMs = Date.now() - startedAt;
    if (totalMs > 1500) {
      console.log(JSON.stringify({
        route: "card-detail",
        cardId,
        totalMs,
        timings
      }));
    }
    res.end(renderCardPage(card, req));
  } catch (error) {
    const unavailable = error?.name === "CardLookupUnavailableError";
    res.statusCode = unavailable ? 503 : 500;
    res.setHeader("content-type", "text/html; charset=utf-8");
    res.setHeader("cache-control", "no-store");
    res.setHeader("server-timing", timings.join(", "));
    if (unavailable) res.setHeader("retry-after", "5");
    console.error(JSON.stringify({
      route: "card-detail",
      cardId,
      totalMs: Date.now() - startedAt,
      error: String(error?.message || error || "Card lookup failed").slice(0, 240),
      timings
    }));
    res.end(renderUnavailable(cardId));
  }
};

module.exports = cardPageHandler;
module.exports.fetchCardForSocial = fetchCard;
module.exports.formatCardNumberForSocial = formatCardNumber;
module.exports.metaDescriptionForSocial = metaDescription;
module.exports.absoluteUrlForSocial = absoluteUrl;
module.exports.cardImageForSocial = resolvedCardImage;
module.exports.BACKEND_ORIGIN = BACKEND_ORIGIN;
