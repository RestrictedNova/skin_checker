(function () {
  "use strict";

  const $ = id => document.getElementById(id);
  const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const safeColor = c => (/^#[0-9a-f]{6}$/i.test(c || "") ? c : "");

  const TIERS = [["FN", "Factory New", 0, 0.07], ["MW", "Minimal Wear", 0.07, 0.15], ["FT", "Field-Tested", 0.15, 0.38], ["WW", "Well-Worn", 0.38, 0.45], ["BS", "Battle-Scarred", 0.45, 1]];
  const GEM_PHASES = { Ruby: 1, Sapphire: 1, "Black Pearl": 1, Emerald: 1 };
  const HINTS = {
    Slaughter: "The seed changes the shape of the pattern (hearts, diamonds, angel wings). Check it against a seed chart.",
    "Tiger Tooth": "The seed moves the stripes. Only small premiums.",
    "Blue Steel": "Seeds with lots of blue carry a premium.",
    "Gamma Doppler": "The phase decides the value. Emerald is the top phase.",
    "Marble Fade": "Value depends on the colours at the tip. There's no seed list for this knife here yet.",
    "Crimson Web": "Value depends on web placement on the play side. There's no seed list for this knife here yet.",
    "Case Hardened": "Blue coverage sets the price. There's no seed data for this weapon here yet.",
    "Heat Treated": "Blue coverage sets the price. There's no seed data for this weapon here yet."
  };
  // Skins whose look changes past a float threshold. Bands are checked top-down.
  const SPECIAL_FLOATS = [
    { w: "AWP", f: "Asiimov", source: "CSBoard Blackiimov guide", bands: [
      [0.98, 3, "Blackiimov, top band (0.98+). The scope is fully black. These are the most collected and priced well above a normal Battle-Scarred."],
      [0.95, 3, "Pure Blackiimov (0.95+). The white areas have worn to black and collectors pay a clear premium."],
      [0.90, 2, "Blackiimov (0.90+). The white is mostly worn to black. Above 0.95 it counts as pure, which is worth more."]
    ] }
  ];
  const GROUPS = new Map();
  const PHASE_ORDER = ["Phase 1", "Phase 2", "Phase 3", "Phase 4", "Ruby", "Sapphire", "Black Pearl", "Emerald"];
  // [swatch colour, how to recognise it in game]
  const PHASE_INFO = {
    "Doppler|Phase 1": ["#3b2540", "Mostly black, a little pink"],
    "Doppler|Phase 2": ["#c2559c", "Lots of pink and purple"],
    "Doppler|Phase 3": ["#3e8f86", "Green and blue, little pink"],
    "Doppler|Phase 4": ["#3d6bd6", "Mostly blue, some purple"],
    "Ruby": ["#c3122d", "Solid deep red"],
    "Sapphire": ["#1c4fd6", "Solid bright blue"],
    "Black Pearl": ["#2a1f3d", "Dark, almost black, purple sheen"],
    "Gamma Doppler|Phase 1": ["#1e4b34", "Dark green with black"],
    "Gamma Doppler|Phase 2": ["#2fae5a", "Bright green"],
    "Gamma Doppler|Phase 3": ["#24a3a0", "Teal and cyan"],
    "Gamma Doppler|Phase 4": ["#4f9f3a", "Lime and cyan mix"],
    "Emerald": ["#0d9b55", "Solid green"]
  };
  const NICKNAMES = { "Desert Eagle": "deagle", "Dual Berettas": "duals dualies", "SSG 08": "scout" };
  const SAVE_KEY = "cs2checker.saved.v1";
  const PAGE = 200;

  let SKINS = [], FADE = new Map(), BLUE = new Map(), PATS = new Map(), BY_INSPECT = new Map(), BY_SLUG = new Map(), BY_PI = new Map();
  let state = { q: "", cat: "", rar: "", only: false, id: null, f: "", s: "" };
  let shown = [], limit = PAGE, saved = loadSaved();

  /* ---------- data ---------- */

  async function fetchJson(url, onBytes) {
    const res = await fetch(url);
    if (!res.ok) throw new Error(url + " " + res.status);
    if (!res.body || !res.body.getReader) return res.json();
    const reader = res.body.getReader(), parts = [];
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      parts.push(value);
      onBytes(value.length);
    }
    const all = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
    let o = 0;
    for (const p of parts) { all.set(p, o); o += p.length; }
    return JSON.parse(new TextDecoder().decode(all));
  }

  async function loadData() {
    let got = 0;
    const tick = n => { got += n; $("loading").textContent = `Loading skin data… ${Math.round(got / 1024)} KB`; };
    const [skins, fade, blue, pats] = await Promise.all(["skins", "fade", "blue", "patterns"].map(n => fetchJson(`data/${n}.json`, tick)));
    SKINS = skins;
    for (const r of fade) FADE.set(r.finish + "|" + r.weapon, r.pct);
    for (const r of blue) BLUE.set(r.finish + "|" + r.weapon, r);
    for (const p of pats) {
      const k = p.w + "|" + p.f;
      if (!PATS.has(k)) PATS.set(k, []);
      PATS.get(k).push(p);
    }
    for (const s of SKINS) {
      s.name = s.w + (s.f ? " | " + s.f : "") + (s.ph ? " (" + s.ph + ")" : "");
      // The weapon's name in one piece too, so "ak47", "usps" and "m4a1s" find the AK-47, USP-S and M4A1-S.
      s.hay = [s.name, s.c, s.r, s.w.replace(/[\s-]+/g, ""), NICKNAMES[s.w] || ""].join(" ").toLowerCase();
      if (s.di != null && s.pi != null) BY_INSPECT.set(s.di + "|" + s.pi, s);
      if (s.pi != null) { if (!BY_PI.has(s.pi)) BY_PI.set(s.pi, []); BY_PI.get(s.pi).push(s); }
      let slug = s.name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
      if (BY_SLUG.has(slug)) slug += "-" + s.id;
      s.slug = slug;
      BY_SLUG.set(slug, s);
      s.tags = dataTags(s);
    }
    // The game names every phase just "Doppler" / "Gamma Doppler", so group them under one list entry.
    for (const s of SKINS) {
      if (!s.ph) continue;
      const k = s.w + "|" + s.f;
      if (!GROUPS.has(k)) GROUPS.set(k, []);
      GROUPS.get(k).push(s);
    }
    for (const [k, vs] of GROUPS) {
      vs.sort((a, b) => PHASE_ORDER.indexOf(a.ph) - PHASE_ORDER.indexOf(b.ph));
      const lead = vs[0];
      lead.lead = true;
      lead.baseName = lead.w + " | " + lead.f;
      lead.groupHay = vs.map(v => v.hay).join(" ");
      lead.groupTags = [...new Set(vs.flatMap(v => v.tags.filter(t => !GEM_PHASES[t] && !/^Phase/.test(t))))];
      for (const v of vs) v.group = k;
    }
  }

  function patsFor(s) {
    return (PATS.get(s.w + "|" + s.f) || []).filter(p => (!p.pi || p.pi === s.pi) && (!p.ph || p.ph === s.ph));
  }

  function dataTags(s) {
    const t = [];
    if (FADE.has(s.f + "|" + s.w)) t.push("Fade %");
    if (BLUE.has(s.f + "|" + s.w)) t.push("Blue %");
    if (patsFor(s).length) t.push("Tiers");
    if (s.ph) t.push(s.ph);
    return t;
  }

  /* ---------- analysis ---------- */

  function rankOf(values, v) {
    let better = 0, n = 0;
    for (const x of values) { if (x == null) continue; n++; if (x > v) better++; }
    return { rank: better + 1, n };
  }

  function analyzeFloat(s, f, out) {
    const lo = s.lo ?? 0, hi = s.hi ?? 1;
    if (f < lo - 1e-9 || f > hi + 1e-9) {
      out.push({ l: -1, t: `Float ${f} can't exist on this skin. Its range is ${lo} to ${hi}, so re-check the number.` });
      return;
    }
    const t = TIERS.find(t => f >= t[2] && f < t[3]) || TIERS[4];
    const a = Math.max(t[2], lo), b = Math.min(t[3], hi);
    const pos = b > a ? (f - a) / (b - a) : 0;
    out.push({ l: 0, t: `${t[1]}. Your float sits ${(pos * 100).toFixed(1)}% of the way through this skin's ${t[0]} range.`, sub: "Lower is better unless you're going for a high-float collector piece." });
    if (lo > 0 && f <= lo + 0.0005) out.push({ l: 2, t: "This is about the lowest float this skin can roll." });
    else if (f < 0.001) out.push({ l: 2, t: "A 0.000 float. These are rare and sell at a clear premium." });
    else if (t[0] === "FN" && f < 0.01) out.push({ l: 1, t: "Sub-0.01 Factory New. Low-float buyers pay extra for these." });
    else if (t[0] !== "FN" && f - a < 0.003) out.push({ l: 1, t: `Right at the bottom of ${t[1]}. Best-in-wear floats get a premium.` });
    for (const sp of SPECIAL_FLOATS) {
      if (sp.w !== s.w || sp.f !== s.f) continue;
      const band = sp.bands.find(b => f >= b[0]);
      if (band) out.push({ l: band[1], t: band[2], sub: "Source: " + sp.source });
    }
    if (hi >= 0.99 && f >= 0.99) out.push({ l: 1, t: "Near the maximum float. Some collectors pay for these on skins that look good beaten up." });
    else if (t[0] !== "BS" && b - f < 0.003 && b - a > 0.006) out.push({ l: -1, t: `Very top of ${t[1]}, so it's a worse-than-average float for this wear.` });
  }

  function analyzeSeed(s, seed, out) {
    let any = false;
    const bk = s.f + "|" + s.w;
    const B = BLUE.get(bk);
    if (B) {
      any = true;
      const d = B.rows[seed];
      const r0 = rankOf(B.rows.map(r => r[0]), d[0]);
      const r1 = rankOf(B.rows.map(r => r[1]), d[1]);
      const side2 = B.regions[1] && d[2] != null ? `, ${d[2]}% blue on the ${B.regions[1]}` : "";
      const l = r0.rank <= 10 ? 3 : r0.rank <= 50 ? 2 : r0.rank <= 100 ? 1 : 0;
      const extra = l === 3 ? " A top-10 blue seed for this weapon." : l === 2 ? " Top 5% for blue." : l === 1 ? " Top 10% for blue." : "";
      out.push({ l, t: `${d[0]}% blue on the ${B.regions[0]}${side2}, ${d[1]}% gold. Blue rank #${r0.rank} of ${r0.n} seeds.${extra}` });
      if (B.regions[1] && d[2] != null) {
        const r2 = rankOf(B.rows.map(r => r[2]), d[2]);
        if (r2.rank <= 10) out.push({ l: 2, t: `Top-10 for blue on the ${B.regions[1]} too (rank #${r2.rank}).` });
      }
      if (s.f === "Case Hardened" && r1.rank <= 10 && d[1] >= 50) out.push({ l: 1, t: `Gold rank #${r1.rank} of ${r1.n}. A gold gem candidate.` });
    }
    const F = FADE.get(bk);
    if (F) {
      any = true;
      const p = F[seed];
      if (p != null) {
        const r = rankOf(F, p);
        const l = p >= 99 ? 3 : p >= 97 ? 2 : p >= 95 ? 1 : 0;
        const extra = l === 3 ? " That's full-fade territory, where the big premium is." : l === 2 ? " A strong fade." : l === 1 ? " A high fade, worth listing as one." : p < 85 ? " A low fade, so no pattern premium." : "";
        out.push({ l, t: `${p}% ${s.f.toLowerCase()}. Rank #${r.rank} of ${r.n} seeds.${extra}` });
      }
    }
    const misses = [];
    let hitAny = false;
    for (const p of patsFor(s)) {
      any = true;
      const hits = p.groups.filter(g => g.seeds.includes(seed));
      const use = p.multi ? hits : hits.slice(0, 1);
      if (use.length) {
        hitAny = true;
        const g = use[0];
        out.push({ l: g.lvl, t: `<b>${esc(use.map(x => x.label).join(", "))}</b>. ${esc(g.msg || (g.lvl >= 2 ? "A recognised rare pattern on this skin." : g.lvl === 1 ? "A recognised pattern with a smaller premium." : "Listed, but not one of the premium groups."))}`, sub: p.note ? `${p.note} Source: ${p.source}` : `Source: ${p.source}`, html: true });
      } else {
        misses.push(p);
      }
    }
    if (!hitAny && misses.length) {
      const p = misses[0];
      out.push({ l: 0, t: `Seed ${seed} isn't on any of the tier lists for this skin, so it's a standard pattern.`, sub: [p.note, "Sources: " + [...new Set(misses.map(m => m.source))].join("; ")].filter(Boolean).join(" "), html: true });
    }
    if (!any) out.push({ l: 0, t: HINTS[s.f] || "The seed has little or no effect on this skin's value." });
  }

  function analyze(s, fStr, sStr) {
    const out = [];
    if (s.ph) {
      if (GEM_PHASES[s.ph]) out.push({ l: 2, t: `${s.ph} is a gem phase, the rarest and most valuable version of this finish.` });
      else out.push({ l: 0, t: `${s.ph}. Regular phases are priced well below the gems (Ruby, Sapphire, Black Pearl, Emerald).` });
    }
    const f = parseFloat(fStr);
    if (fStr !== "" && !isNaN(f)) analyzeFloat(s, f, out);
    const seed = parseInt(sStr, 10);
    if (sStr !== "" && !isNaN(seed)) {
      if (seed < 0 || seed > 1000) out.push({ l: -1, t: "Pattern seeds run from 0 to 1000." });
      else analyzeSeed(s, seed, out);
    }
    const top = out.reduce((m, x) => Math.max(m, x.l), -1);
    return { out, top };
  }

  const VERDICT = {
    3: ["Rare. Get this one checked properly", "It hits a top-tier pattern or float. Confirm it with a specialist before you price it."],
    2: ["Notable", "It has something buyers pay extra for."],
    1: ["Small premium", "Slightly better than a standard copy."],
    0: ["Nothing special found", "Looks like a standard copy based on the data here."],
    "-1": ["Check your numbers", "Something doesn't add up."]
  };

  /* ---------- best seeds ---------- */

  function bestSeeds(s) {
    const sets = [];
    const B = BLUE.get(s.f + "|" + s.w);
    if (B) {
      const top = B.rows.map((r, i) => [i, r[0]]).sort((a, b) => b[1] - a[1]).slice(0, 10);
      sets.push({ title: `Most blue on the ${B.regions[0]}`, items: top.map(([i, v]) => [i, v + "%"]) });
    }
    const F = FADE.get(s.f + "|" + s.w);
    if (F) {
      const top = F.map((v, i) => [i, v]).filter(x => x[1] != null).sort((a, b) => b[1] - a[1]).slice(0, 10);
      sets.push({ title: "Highest fade", items: top.map(([i, v]) => [i, v + "%"]) });
    }
    for (const p of patsFor(s)) {
      const g = p.groups[0];
      if (g) sets.push({ title: g.label + (p.groups[1] && p.groups[1].lvl === g.lvl ? ` and ${p.groups[1].label}` : ""), items: [...g.seeds, ...(p.groups[1] && p.groups[1].lvl === g.lvl ? p.groups[1].seeds : [])].slice(0, 16).map(i => [i, ""]) });
    }
    return sets;
  }

  /* ---------- render: list ---------- */

  function filterList() {
    // Hyphens are optional, so "cz-75" finds the CZ75-Auto.
    const words = state.q.toLowerCase().split(/\s+/).filter(Boolean).map(w => [w, w.replace(/-/g, "") || w]);
    shown = SKINS.filter(s =>
      (!s.group || s.lead) &&
      (!state.cat || s.c === state.cat) &&
      (!state.rar || s.r === state.rar) &&
      (!state.only || (s.lead ? s.groupTags.length : s.tags.length)) &&
      words.every(([w, joined]) => (s.lead ? s.groupHay : s.hay).includes(w) || (s.lead ? s.groupHay : s.hay).includes(joined)));
  }

  function inSelected(s) {
    const cur = current();
    return !!cur && (cur.id === s.id || (!!s.group && cur.group === s.group));
  }

  function phasePicker(s) {
    if (!s.group) return "";
    const vs = GROUPS.get(s.group);
    return `<div class="phases"><p class="note">The game just says "${esc(s.f)}". Pick the colour your knife shows, or paste its inspect link to pick it for you.</p>
      <div class="ph">${vs.map(v => {
        const info = PHASE_INFO[s.f + "|" + v.ph] || PHASE_INFO[v.ph] || ["", ""];
        return `<button type="button" data-variant="${esc(v.id)}" aria-pressed="${v.id === s.id}"><span class="sw" style="background:${safeColor(info[0]) || "var(--mut)"}"></span><span><b>${esc(v.ph)}</b><small>${esc(info[1])}</small></span></button>`;
      }).join("")}</div></div>`;
  }

  function renderList() {
    filterList();
    $("count").textContent = `${shown.length.toLocaleString()} skin${shown.length === 1 ? "" : "s"}`;
    const rows = shown.slice(0, limit).map(s => {
      const c = safeColor(s.rc);
      const tags = s.lead ? s.groupTags : s.tags.filter(t => !GEM_PHASES[t] && !/^Phase/.test(t));
      return `<button class="row" type="button" role="listitem" data-id="${esc(s.id)}" aria-current="${inSelected(s)}">
        <span class="dot" style="${c ? "background:" + c : ""}"></span>
        <span class="rowtxt"><b>${esc(s.lead ? s.baseName : s.name)}</b><small>${esc(s.c)}${s.wears ? " · " + esc(s.wears.match(/../g).join(" ")) : ""}${s.lead ? " · all phases" : ""}</small></span>
        <span class="tags">${tags.map(t => `<span class="tag">${esc(t)}</span>`).join("")}</span>
      </button>`;
    }).join("");
    $("list").innerHTML = rows + (shown.length > limit ? `<button class="more" type="button" id="moreBtn">Show more (${(shown.length - limit).toLocaleString()} left)</button>` : "") + (!shown.length ? `<p class="note" style="padding:8px">No skins match. Try fewer words.</p>` : "");
  }

  /* ---------- render: panel ---------- */

  function current() { return SKINS.find(s => s.id === state.id) || null; }

  function wearBar(s, f) {
    const lo = s.lo ?? 0, hi = s.hi ?? 1, span = hi - lo || 1;
    const segs = TIERS.map(t => [t, Math.max(t[2], lo), Math.min(t[3], hi)]).filter(x => x[2] > x[1]);
    const fv = parseFloat(f);
    const inRange = !isNaN(fv) && fv >= lo && fv <= hi;
    return `<div class="wearbar" aria-label="Wear range">
      <div class="segs">${segs.map(([t, a, b]) => `<div class="${inRange && fv >= a && (fv < b || b === hi) ? "on" : ""}" style="width:${((b - a) / span) * 100}%" title="${t[1]}">${t[0]}</div>`).join("")}
      ${inRange ? `<i style="left:${((fv - lo) / span) * 100}%"></i>` : ""}</div>
      <div class="scale"><span>${lo}</span><span>${hi}</span></div></div>`;
  }

  function renderPanel() {
    const s = current();
    if (!s) return;
    const c = safeColor(s.rc);
    const sets = bestSeeds(s);
    $("panel").innerHTML = `
      <div class="title"><h2>${esc(s.group ? s.w + " | " + s.f : s.name)}</h2></div>
      ${phasePicker(s)}
      <div class="meta">
        <span class="pill rar" style="${c ? "color:" + c : ""}">${esc(s.r)}</span>
        <span class="pill">${esc(s.c)}</span>
        <span class="pill">Float ${s.lo ?? "?"} to ${s.hi ?? "?"}</span>
        ${s.wears ? `<span class="pill">${esc(s.wears.match(/../g).join(" "))}</span>` : ""}
        ${s.st ? `<span class="pill">StatTrak</span>` : ""}${s.sv ? `<span class="pill">Souvenir</span>` : ""}
      </div>
      <div class="inputs">
        <label for="fv">Float<input id="fv" inputmode="decimal" autocomplete="off" placeholder="e.g. 0.0071" value="${esc(state.f)}"></label>
        <label for="sv">Pattern seed<input id="sv" inputmode="numeric" autocomplete="off" placeholder="0 to 1000" value="${esc(state.s)}"></label>
      </div>
      <div id="wear">${wearBar(s, state.f)}</div>
      <div id="result"></div>
      ${sets.map(set => `<div class="best"><h3>${esc(set.title)}</h3><div class="chips">${set.items.map(([seed, v]) => `<button type="button" data-seed="${seed}">#${seed}${v ? `<em>${esc(v)}</em>` : ""}</button>`).join("")}</div></div>`).join("")}
      ${sets.length ? `<p class="note">Tap a seed to check it.</p>` : ""}
      <div class="actions">
        <button class="btn pri" type="button" id="saveBtn">Save to my skins</button>
        <button class="btn" type="button" id="copyBtn">Copy summary</button>
      </div>`;
    $("fv").addEventListener("input", e => { state.f = e.target.value.trim().replace(",", "."); renderResult(); });
    $("sv").addEventListener("input", e => { state.s = e.target.value.trim(); renderResult(); });
    renderResult();
  }

  function renderResult() {
    const s = current();
    if (!s || !$("result")) return;
    $("wear").innerHTML = wearBar(s, state.f);
    const { out, top } = analyze(s, state.f, state.s);
    const asked = state.f !== "" || state.s !== "";
    const v = VERDICT[asked ? top : (s.ph && GEM_PHASES[s.ph] ? 2 : null)];
    $("result").innerHTML = (v ? `<div class="verdict v${top}">${v[0]}<span>${v[1]}</span></div>` : "") +
      (out.length ? `<ul class="lines">${out.map(x => `<li class="${x.l < 0 ? "lw" : "l" + x.l}">${x.html ? x.t : esc(x.t)}${x.sub ? `<small>${esc(x.sub)}</small>` : ""}</li>`).join("")}</ul>` : `<p class="note">Enter the float and seed to see what you've got.</p>`);
    snap();
  }

  function summaryText(s, f, seed) {
    const { out, top } = analyze(s, f, seed);
    const strip = h => h.replace(/<[^>]+>/g, "").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;/g, "'");
    return [`${s.name}${f ? " · float " + f : ""}${seed !== "" ? " · seed " + seed : ""}`, (VERDICT[top] || VERDICT[0])[0], ...out.map(x => "- " + strip(x.t))].join("\n");
  }

  /* ---------- saved list ---------- */

  function loadSaved() {
    try { return JSON.parse(localStorage.getItem(SAVE_KEY) || "[]").filter(x => x && x.id); } catch (e) { return []; }
  }
  function storeSaved() {
    try { localStorage.setItem(SAVE_KEY, JSON.stringify(saved)); } catch (e) { toast("Couldn't save in this browser."); }
  }

  function renderSaved() {
    if (!saved.length) {
      $("savedBody").innerHTML = `<p class="note">Skins you save show up here, best first. The list stays in this browser only.</p>`;
      return;
    }
    const rows = saved.map((x, i) => {
      const s = SKINS.find(k => k.id === x.id);
      const top = s ? analyze(s, x.f, x.s).top : 0;
      return { x, i, s, top };
    }).sort((a, b) => b.top - a.top || b.x.t - a.x.t);
    $("savedBody").innerHTML = `<table class="stack"><thead><tr><th>Skin</th><th>Float</th><th>Seed</th><th>Verdict</th><th></th></tr></thead><tbody>${rows.map(({ x, i, s, top }) => `
      <tr><td>${esc(s ? s.name : x.name)}</td><td>${esc(x.f || "–")}</td><td>${esc(x.s || "–")}</td><td>${esc((VERDICT[top] || VERDICT[0])[0])}</td>
      <td><button class="btn" type="button" data-open="${i}">Open</button> <button class="btn" type="button" data-del="${i}" aria-label="Remove">Remove</button></td></tr>`).join("")}</tbody></table>`;
  }

  /* ---------- actions ---------- */

  function select(id, opts = {}) {
    if (state.id !== id && !opts.keepInputs) { state.f = ""; state.s = ""; }
    state.id = id;
    const s = current();
    if (s && location.hash.slice(1) !== s.slug) { try { history.replaceState(null, "", "#" + s.slug); } catch (e) { location.hash = s.slug; } }
    renderList();
    renderPanel();
    if (opts.scroll !== false && window.matchMedia("(max-width:860px)").matches) $("panel").scrollIntoView({ block: "start" });
  }

  let toastTimer;
  function toast(msg) {
    const t = $("toast");
    t.textContent = msg;
    t.classList.add("on");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => t.classList.remove("on"), 2200);
  }

  async function copy(text) {
    try { await navigator.clipboard.writeText(text); toast("Copied"); }
    catch (e) {
      const ta = document.createElement("textarea");
      ta.value = text; document.body.appendChild(ta); ta.select();
      let ok = false; try { ok = document.execCommand("copy"); } catch (e2) { /* ignore */ }
      ta.remove();
      toast(ok ? "Copied" : "Couldn't copy here");
    }
  }

  /* ---------- csgo_gc offline inventory (read only, on pages csgo_gc can allow) ---------- */
  // Wire format matches csgo_invedit's protocol.js (version 1): little-endian uint32s.
  const GC_URL = "ws://127.0.0.1:13001";
  const GC_FIELDS = ["highId", "inventory", "defIndex", "level", "quality", "flags", "origin", "inUse", "rarity"];
  const gc = { socket: null, items: new Map(), version: null, ready: false };

  function gcDecode(buffer) {
    const view = new DataView(buffer), dec = new TextDecoder("utf-8");
    let o = 0;
    const u32 = () => { if (o + 4 > view.byteLength) throw new Error("Truncated inventory message."); const v = view.getUint32(o, true); o += 4; return v; };
    const item = () => {
      const r = {};
      for (const f of GC_FIELDS) r[f] = u32();
      r.attributes = [];
      for (let i = 0, n = u32(); i < n; i++) {
        const defIndex = u32(), len = u32();
        if (o + len > view.byteLength) throw new Error("Truncated inventory message.");
        r.attributes.push({ defIndex, value: dec.decode(new Uint8Array(buffer, o, len)) });
        o += len;
      }
      for (let i = 0, n = u32(); i < n; i++) { u32(); u32(); }
      return r;
    };
    const cmds = [];
    while (o < view.byteLength) {
      const t = u32();
      if (t === 4) cmds.push({ t });
      else if (t === 0 || t === 1) cmds.push({ t, item: item() });
      else if (t === 2) cmds.push({ t, highId: u32() });
      else if (t === 3) cmds.push({ t, requestId: u32(), highId: u32() });
      else if (t === 5) cmds.push({ t, version: u32() });
      else throw new Error("Unexpected inventory command " + t + ".");
    }
    return cmds;
  }

  function gcApply(cmds) {
    if (gc.version === null) {
      if (cmds[0]?.t !== 5) throw new Error("csgo_gc didn't send its protocol version. Update csgo_gc.");
      if (cmds[0].version !== 1) throw new Error(`csgo_gc speaks protocol ${cmds[0].version}, the checker speaks 1.`);
      gc.version = cmds[0].version;
      return;
    }
    const snap = cmds[0]?.t === 4;
    if (snap) gc.items = new Map();
    for (const c of cmds) {
      if (c.t === 0 || c.t === 1) gc.items.set(c.item.highId, c.item);
      if (c.t === 2) gc.items.delete(c.highId);
    }
    if (snap) gc.ready = true;
  }

  function gcStatus(msg) { $("gcStatus").textContent = msg; }

  function gcConnect() {
    if (gc.socket) { gc.socket.close(); return; }
    gc.version = null; gc.ready = false; gc.items = new Map();
    let ws;
    try { ws = new WebSocket(GC_URL); } catch (e) { gcStatus("Couldn't open the connection: " + e.message); return; }
    ws.binaryType = "arraybuffer";
    gc.socket = ws;
    $("gcBtn").textContent = "Disconnect";
    gcStatus("Connecting to csgo_gc…");
    const timer = setTimeout(() => { if (gc.socket === ws && !gc.ready) gcStatus("No inventory yet. Check the game is running and inventory_editor_origin includes " + location.origin + "."); }, 8000);
    ws.onmessage = e => {
      try { gcApply(gcDecode(e.data)); }
      catch (err) { gcStatus(err.message); ws.close(); return; }
      if (gc.ready) { clearTimeout(timer); renderGc(); }
    };
    ws.onerror = () => gcStatus("Connection failed. Is the game running, and does inventory_editor_origin include " + location.origin + "?");
    ws.onclose = () => {
      clearTimeout(timer);
      if (gc.socket === ws) gc.socket = null;
      $("gcBtn").textContent = "Connect to csgo_gc";
      if (gc.ready) gcStatus(`Disconnected. Showing the last inventory (${gc.items.size} items).`);
    };
  }

  function gcRows() {
    const rows = [];
    for (const it of gc.items.values()) {
      const a = new Map(it.attributes.map(x => [x.defIndex, x.value]));
      const pi = Number(a.get(6));
      if (!a.has(6)) continue; // only painted items can be graded
      const s = BY_INSPECT.get(it.defIndex + "|" + pi);
      if (!s) continue;
      const seed = a.has(7) ? String(Math.round(Number(a.get(7)))) : "";
      const wear = a.has(8) ? String(Number(a.get(8))) : "";
      const { out, top } = analyze(s, wear, seed);
      const best = out.filter(x => x.l === top && x.l > 0)[0];
      rows.push({ s, seed, wear, top, why: best ? best.t.replace(/<[^>]+>/g, "") : "", name: a.get(111) || "", st: a.has(80) });
    }
    if ($("gcOnly").checked) return rows.filter(r => r.top >= 2);
    return rows.sort((x, y) => ($("gcRare").checked ? y.top - x.top : 0) || x.s.name.localeCompare(y.s.name));
  }

  function renderGc() {
    const rows = gcRows();
    const rare = rows.filter(r => r.top >= 2).length;
    gcStatus(`${gc.items.size} items in your inventory, ${rows.length} skins shown, ${rare} notable or rare. Click one to open it.`);
    $("gcBody").innerHTML = rows.length ? `<table class="stack"><thead><tr><th>Skin</th><th>Float</th><th>Seed</th><th>Verdict</th></tr></thead><tbody>${rows.map((r, i) => `
      <tr class="gcrow" data-gc="${i}" tabindex="0"><td><b>${esc(r.st ? "StatTrak " : "")}${esc(r.s.name)}</b>${r.name ? `<br><small>“${esc(r.name)}”</small>` : ""}</td>
      <td>${esc(r.wear ? Number(r.wear).toFixed(6) : "–")}</td><td>${esc(r.seed || "–")}</td>
      <td><span class="${r.top >= 2 ? "gold" : ""}">${esc((VERDICT[r.top] || VERDICT[0])[0])}</span>${r.why ? `<br><small>${esc(r.why.slice(0, 90))}</small>` : ""}</td></tr>`).join("")}</tbody></table>` : `<p class="note">No graded skins to show.</p>`;
    $("gcBody")._rows = rows;
  }

  /* ---------- quick entry: finish catalog + pattern template + wear ---------- */

  function quickCheck() {
    const fin = parseInt($("qf").value, 10);
    const out = $("qpick");
    if (isNaN(fin)) { out.textContent = ""; return; }
    const matches = BY_PI.get(fin) || [];
    if (!matches.length) { out.textContent = `No skin uses finish ${fin}. Check the number on the inspect screen.`; return; }
    const apply = s => {
      state.q = ""; $("q").value = "";
      state.s = $("qs").value.trim();
      state.f = $("qw").value.trim().replace(",", ".");
      select(s.id, { keepInputs: true });
    };
    const finishName = matches[0].f + (matches[0].ph ? " (" + matches[0].ph + ")" : "");
    if (matches.length === 1) {
      out.textContent = `Finish ${fin} is ${matches[0].name}. Results are below.`;
      apply(matches[0]);
      return;
    }
    const cur = current();
    const picked = cur && cur.pi === fin ? cur : null;
    out.innerHTML = `Finish ${fin} is <b>${esc(finishName)}</b>. Which item is it?<div class="qbtns">${matches.map(s =>
      `<button type="button" data-q="${esc(s.id)}" aria-pressed="${picked && picked.id === s.id}">${esc(s.w)}</button>`).join("")}</div>`;
    if (picked) apply(picked);
  }

  function readInspect() {
    const msg = $("insMsg");
    const r = decodeInspect($("ins").value);
    msg.className = "";
    if (r.error === "empty") { msg.textContent = ""; return; }
    if (r.error === "old") {
      msg.className = "bad";
      msg.textContent = "This is an older inspect link. It only points at the item, so the float and seed aren't inside it. Open it in game and read them off the inspect screen, then type them in.";
      return;
    }
    if (r.error) { msg.className = "bad"; msg.textContent = "Couldn't read that. Paste the whole inspect link, starting with steam://"; return; }
    const s = BY_INSPECT.get(r.defindex + "|" + r.paintindex);
    if (!s) { msg.className = "bad"; msg.textContent = `Read the link, but skin ${r.defindex}/${r.paintindex} isn't in the skin list (it may be a vanilla knife, sticker or newer item).`; return; }
    state.q = ""; $("q").value = "";
    state.f = r.paintwear != null ? String(r.paintwear) : "";
    state.s = r.paintseed != null ? String(r.paintseed) : "0";
    const bits = [`Found ${s.name}`];
    if (r.paintwear != null) bits.push(`float ${r.paintwear}`);
    bits.push(`seed ${state.s}`);
    if (r.killeatervalue != null) bits.push(`StatTrak (${r.killeatervalue} kills)`);
    if (r.customname) bits.push(`name tag “${r.customname}”`);
    if (r.stickers) bits.push(`${r.stickers} sticker${r.stickers > 1 ? "s" : ""}`);
    msg.textContent = bits.join(", ") + ".";
    select(s.id, { keepInputs: true });
  }

  /* ---------- state keep across republish ---------- */

  function snap() {
    try { window.claude?.hot?.snapshot?.(() => ({ ...state })); } catch (e) { /* ignore */ }
  }

  function applyHash() {
    const s = BY_SLUG.get(decodeURIComponent(location.hash.slice(1)));
    if (s && s.id !== state.id) select(s.id, { scroll: false });
  }

  /* ---------- boot ---------- */

  async function start(prev) {
    if (prev && typeof prev === "object") state = { ...state, ...prev };
    try {
      await loadData();
    } catch (e) {
      $("loading").textContent = "Couldn't load the skin data. Reload the page to try again.";
      return;
    }
    [...new Set(SKINS.map(s => s.c))].sort().forEach(c => $("cat").add(new Option(c, c)));
    ["Consumer Grade", "Industrial Grade", "Mil-Spec Grade", "Restricted", "Classified", "Covert", "Extraordinary", "Contraband"].filter(r => SKINS.some(s => s.r === r)).forEach(r => $("rar").add(new Option(r, r)));
    $("q").value = state.q; $("cat").value = state.cat; $("rar").value = state.rar; $("only").checked = state.only;

    $("q").addEventListener("input", e => { state.q = e.target.value; limit = PAGE; renderList(); snap(); });
    $("cat").addEventListener("change", e => { state.cat = e.target.value; limit = PAGE; renderList(); snap(); });
    $("rar").addEventListener("change", e => { state.rar = e.target.value; limit = PAGE; renderList(); snap(); });
    $("only").addEventListener("change", e => { state.only = e.target.checked; limit = PAGE; renderList(); snap(); });

    $("list").addEventListener("click", e => {
      if (e.target.closest("#moreBtn")) { limit += PAGE; renderList(); return; }
      const b = e.target.closest("button.row");
      if (b) {
        const s = SKINS.find(k => k.id === b.dataset.id);
        const cur = current();
        if (s && s.group && cur && cur.group === s.group) select(cur.id, { keepInputs: true });
        else select(b.dataset.id);
      }
    });
    $("list").addEventListener("keydown", e => {
      if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
      const rows = [...$("list").querySelectorAll("button.row")];
      const i = rows.indexOf(document.activeElement);
      const n = rows[i + (e.key === "ArrowDown" ? 1 : -1)];
      if (n) { e.preventDefault(); n.focus(); }
    });
    $("q").addEventListener("keydown", e => {
      if (e.key === "ArrowDown") { const r = $("list").querySelector("button.row"); if (r) { e.preventDefault(); r.focus(); } }
      if (e.key === "Enter" && shown[0]) select(shown[0].id);
    });

    $("panel").addEventListener("click", e => {
      const variant = e.target.closest("[data-variant]");
      if (variant) { select(variant.dataset.variant, { keepInputs: true, scroll: false }); return; }
      const chip = e.target.closest("[data-seed]");
      if (chip) { state.s = chip.dataset.seed; $("sv").value = state.s; renderResult(); return; }
      const s = current();
      if (!s) return;
      if (e.target.closest("#saveBtn")) {
        saved.unshift({ id: s.id, name: s.name, f: state.f, s: state.s, t: Date.now() });
        saved = saved.slice(0, 200);
        storeSaved(); renderSaved(); toast("Saved to my skins");
      }
      if (e.target.closest("#copyBtn")) copy(summaryText(s, state.f, state.s));
    });

    $("savedBody").addEventListener("click", e => {
      const o = e.target.closest("[data-open]"), d = e.target.closest("[data-del]");
      if (o) { const x = saved[+o.dataset.open]; if (x) { state.f = x.f; state.s = x.s; select(x.id, { keepInputs: true }); } }
      if (d) { saved.splice(+d.dataset.del, 1); storeSaved(); renderSaved(); }
    });
    $("copyAll").addEventListener("click", () => {
      if (!saved.length) return toast("Your list is empty");
      copy(saved.map(x => { const s = SKINS.find(k => k.id === x.id); return s ? summaryText(s, x.f, x.s) : x.name; }).join("\n\n"));
    });
    let armed = false, armTimer;
    $("clearAll").addEventListener("click", e => {
      if (!saved.length) return;
      if (!armed) { armed = true; e.target.textContent = "Tap again to clear"; armTimer = setTimeout(() => { armed = false; e.target.textContent = "Clear list"; }, 3000); return; }
      clearTimeout(armTimer); armed = false; e.target.textContent = "Clear list";
      saved = []; storeSaved(); renderSaved();
    });

    $("insForm").addEventListener("submit", e => { e.preventDefault(); readInspect(); });
    $("quick").addEventListener("submit", e => { e.preventDefault(); quickCheck(); });
    if (/^(\[::\]|\[::1\]|0\.0\.0\.0)$/.test(location.hostname) || location.protocol === "file:") {
      $("gcCard").hidden = false;
      $("gcBtn").hidden = true;
      gcStatus(location.protocol === "file:"
        ? "Open the checker through the local server (python -m http.server 8765), then go to http://localhost:8765."
        : `You opened ${location.origin}. Go to http://localhost:${location.port || 80} instead: csgo_gc only accepts that address.`);
    } else if (/^(localhost|127\.0\.0\.1|restrictednova\.github\.io)$/.test(location.hostname)) {
      $("gcCard").hidden = false;
      $("gcOrigin").textContent = location.origin;
      $("gcBtn").addEventListener("click", gcConnect);
      $("gcRare").addEventListener("change", () => gc.ready && renderGc());
      $("gcOnly").addEventListener("change", () => gc.ready && renderGc());
      const openRow = e => {
        const tr = e.target.closest("[data-gc]");
        const r = tr && $("gcBody")._rows?.[+tr.dataset.gc];
        if (!r) return;
        state.f = r.wear; state.s = r.seed; state.q = ""; $("q").value = "";
        select(r.s.id, { keepInputs: true });
        $("panel").scrollIntoView({ block: "start", behavior: "smooth" });
      };
      $("gcBody").addEventListener("click", openRow);
      $("gcBody").addEventListener("keydown", e => { if (e.key === "Enter") openRow(e); });
    }
    for (const id of ["qf", "qs", "qw"]) $(id).addEventListener("input", () => {
      const cur = current();
      if (id !== "qf" && cur && cur.pi === parseInt($("qf").value, 10)) {
        state.s = $("qs").value.trim(); state.f = $("qw").value.trim().replace(",", ".");
        if ($("sv")) { $("sv").value = state.s; $("fv").value = state.f; }
        renderResult();
      } else if (id === "qf") quickCheck();
    });
    $("qpick").addEventListener("click", e => {
      const b = e.target.closest("[data-q]");
      if (!b) return;
      const s = SKINS.find(k => k.id === b.dataset.q);
      if (!s) return;
      state.q = ""; $("q").value = "";
      state.s = $("qs").value.trim(); state.f = $("qw").value.trim().replace(",", ".");
      select(s.id, { keepInputs: true });
      for (const x of $("qpick").querySelectorAll("[data-q]")) x.setAttribute("aria-pressed", x === b);
    });
    $("ins").addEventListener("paste", () => setTimeout(readInspect, 0));

    document.addEventListener("keydown", e => {
      if (e.key === "/" && !/INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName)) { e.preventDefault(); $("q").focus(); }
    });
    window.addEventListener("hashchange", applyHash);
    window.addEventListener("claude:export", e => e.detail?.setRows?.("#list", shown.map(s => ({ Skin: s.name, Type: s.c, Rarity: s.r, "Float range": `${s.lo ?? "?"} to ${s.hi ?? "?"}`, Wears: s.wears, "Pattern data": s.tags.join(", ") }))));

    renderList();
    renderSaved();
    const fromHash = BY_SLUG.get(decodeURIComponent(location.hash.slice(1)));
    if (fromHash) { state.id = fromHash.id; if (prev?.id !== fromHash.id) { state.f = ""; state.s = ""; } }
    if (current()) { renderList(); renderPanel(); }
  }

  const hot = window.claude?.hot;
  if (hot && hot.ready) hot.ready(d => start(d)); else start(hot?.data ?? null);
})();
