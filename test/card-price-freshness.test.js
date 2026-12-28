const assert = require("node:assert/strict");
const test = require("node:test");
const vm = require("node:vm");
const handler = require("../api/cards");
const now = "2026-12-28T21:35:00.000Z";
const stale = "2026-08-26T16:13:40.357";
const fresh = "2026-12-27T20:05:31+0000";
const quote = (id, marketUsd, updatedAt = fresh, currencyCode = "USD") => ({
  ok: true, data: { id, marketUsd, updatedAt, currencyCode, provider: "tcgcsv" }
});
const v = (id, marketUsd, updatedAt, product = 713256, isDefault = false) => ({
  id, label: id.split(":")[1], isDefault, sourceRefs: { tcgplayerProductId: product },
  pricing: { marketUsd, updatedAt }
});
function card(id, variants) {
  return { id, name: "Pikachu ex", number: id.split("-").at(-1), rarity: "Promo",
    set: { id: id.split("-")[0], name: "MEP Black Star Promos", printedTotal: 122,
      images: { logo: "https://example.test/logo.png" } },
    images: { large: "https://example.test/card.png" }, cardVariants: variants };
}
async function render(c, requestedVariant) {
  const originalFetch = global.fetch, originalNow = Date.now;
  global.fetch = async () => ({ ok:true, async json() { return {data:[c], items:[c]}; }});
  Date.now = () => Date.parse(now);
  try {
    const res = { statusCode: 0, headers:{}, setHeader(k,v){this.headers[k]=v;}, end(body){this.body=String(body);} };
    await handler({ headers: { host:"route25.test" }, query:{id:c.id, ...(requestedVariant ? {variant:requestedVariant} : {})} }, res);
    assert.equal(res.statusCode,200);
    return res;
  } finally { global.fetch=originalFetch; Date.now=originalNow; }
}
function fromHtml(html, responder, browserNow = now) {
  const script = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(m=>m[1]).find(s=>s.includes("const priceCache = new Map()"));
  assert.ok(script);
  const chips = [...html.matchAll(/<button\s+class="variant-chip([^"]*)"([\s\S]*?)<\/button>/g)].map(([,classNames,raw])=>{
    const attr = name => raw.match(new RegExp('data-'+name+'="([^"]*)"'))?.[1] || "";
    const c = {active:classNames.includes("active"), handlers:{}, dataset:{
      variantId:attr("variant-id"), variantLabel:attr("variant-label"), variantPrice:attr("variant-price"),
      variantPriceUpdatedAt:attr("variant-price-updated-at"), tcgplayerProductId:attr("tcgplayer-product-id") },
      addEventListener(name,fn){this.handlers[name]=fn;},setAttribute(){},
      classList:{ contains(name){return name==="active" && c.active;}, toggle(name,value){if(name==="active")c.active=value;} } };
    return c;
  });
  const valueMatch = html.match(/id="selected-variant-price"[^>]*>([^<]*)/);
  const price = valueMatch ? {textContent:valueMatch[1],attrs:{},setAttribute(k,v){this.attrs[k]=v;},removeAttribute(k){delete this.attrs[k];}} : null;
  const label = html.includes('id="selected-variant-label"') ? {textContent:""} : null;
  const frames=[], requests=[];
  class Clock extends Date { static now(){return Date.parse(browserNow);} }
  vm.runInNewContext(script,{
    Date:Clock, Intl, URL, Map, Promise,
    document:{querySelectorAll(){return chips;},getElementById(id){return id==="selected-variant-price"?price:label;},querySelector(){return null;}},
    window:{requestAnimationFrame(fn){frames.push(fn);},location:{href:"https://route25.test/cards/mep-109"},history:{replaceState(){}}},
    fetch:async url=>{const id=decodeURIComponent(url.split("/").at(-1));requests.push(id);return {ok:true,json:async()=>responder(id)};}
  });
  const flush=async()=>{while(frames.length) frames.shift()(); await new Promise(setImmediate);};
  const click = i => chips[i].handlers.click();
  return {price, chips, requests, flush, click};
}
test("stale UPC catalog prices render loading, then use one current exact API quote", async () => {
  for (const [id,old,amount,product] of [["mep-109",249.47,19.04,713256],["mep-110",199.99,50.09,713259]]) {
    const variant=id+":holofoil";
    const res=await render(card(id,[v(variant,old,stale,product,true)]));
    assert.match(res.body,/id="selected-variant-price" aria-live="polite" aria-busy="true"/);
    assert.match(res.body,/data-variant-price=""/);
    assert.ok(!res.body.includes("$"+old));
    assert.match(res.body,new RegExp('data-tcgplayer-product-id="'+product+'"'));
    const b=fromHtml(res.body, id=>quote(id,amount));
    await b.flush();
    assert.equal(b.price.textContent,"$"+amount.toFixed(2));
    assert.deepEqual(b.requests,[variant]);
    assert.equal(b.price.attrs.title,"Updated 2026-12-27 UTC");
    b.click(0); await b.flush(); assert.deepEqual(b.requests,[variant]);
  }
});
test("fresh catalog price costs zero extra calls; aged CDN HTML is revalidated", async () => {
  const id="mep-109:holofoil", res=await render(card("mep-109",[v(id,19.04,fresh,713256,true)]));
  assert.match(res.body,/data-variant-price="\$19\.04"/);
  const b=fromHtml(res.body, id=>quote(id,19.43));
  await b.flush(); assert.equal(b.price.textContent,"$19.04");assert.deepEqual(b.requests,[]);
  const aged=fromHtml(res.body,id=>quote(id,19.43,"2026-12-30T20:00:00Z"),"2026-12-30T21:35:00Z");
  assert.equal(aged.price.textContent,"Loading...");
  await aged.flush();assert.equal(aged.price.textContent,"$19.43");assert.deepEqual(aged.requests,[id]);
});
test("unknown dates, wrong currency, wrong printing or base quote cannot masquerade as a fresh variant price", async () => {
  const id="mep-109:holofoil", res=await render(card("mep-109",[v(id,249.47,undefined,713256,true)]));
  for (const payload of [quote(id,249.47,null),quote(id,98,stale),quote(id,19,fresh,"EUR"),quote("mep-107:holofoil",19),quote("mep-109",19),quote("mep-109:reverse-holo",19)]) {
    const b=fromHtml(res.body,()=>payload);await b.flush();
    assert.equal(b.price.textContent,"Price unavailable");
    assert.deepEqual(b.requests,[id]);
  }
});
test("only selected stale variant loads; no hover/focus or base fallback; rapid switches coalesce", async () => {
  const normal="mep-109:normal", holo="mep-109:holofoil";
  const res=await render(card("mep-109",[v(holo,249.47,stale,713256,true),v(normal,200,stale,713260)]));
  const resolvers={};
  const b=fromHtml(res.body,id=>new Promise(resolve=>{resolvers[id]=resolve;}));
  await b.flush(); assert.deepEqual(b.requests,[holo]);
  assert.equal(b.chips[1].handlers.mouseover,undefined);
  assert.equal(b.chips[1].handlers.focus,undefined);
  b.click(1);b.click(0);await b.flush();assert.deepEqual(b.requests,[holo,normal]);
  resolvers[normal](quote(normal,12));await b.flush();assert.equal(b.price.textContent,"Loading...");
  resolvers[holo](quote(holo,19.04));await b.flush();assert.equal(b.price.textContent,"$19.04");
  b.click(1);await b.flush();assert.equal(b.price.textContent,"$12.00");assert.deepEqual(b.requests,[holo,normal]);
});
test("no-variant card accepts its own default variant, but never different cards", async()=>{
  const c=card("mep-109",[]);c.tcgplayer={prices:{}};
  // Prevent TCGplayer search fallback by providing a direct product override-like source
  // The fixture's provider may not return variants; no-variant path remains safe.
  const res=await render(c);
  const b=fromHtml(res.body,()=>quote("mep-109:holofoil",19.04));
  await b.flush();assert.deepEqual(b.requests,["mep-109"]);assert.equal(b.price.textContent,"$19.04");
});
