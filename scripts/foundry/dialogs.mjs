/**
 * The Storyteller's windows (opened on the clicking Storyteller's screen; what they decide runs on the leader): the
 * workshop, crew roles, the shop, the sector planner, the pit stop, the priority console, station checks, the garage and
 * the league. Also the paddock handlers those windows call.
 */
import { MID, tier, isImagi, story } from "../config.mjs";
import * as R from "../core/race-core.mjs";
import * as F from "../core/gp-finale.mjs";
import { CLASSES, GADGETS, KEYS, ROLES, ROLE_ORDER } from "../core/gp-content.mjs";
import { ROOMS } from "../core/gp-data.mjs";
import { registerHandler, requireGM, request } from "./net.mjs";
import { loadS, withS, getGarage, saveGarage, ensureGarage, syncVehicleArt, GR, LG } from "./state.mjs";
import { esc, btn, row, whisper, announce, partyActors } from "./util.mjs";
import { dashboard } from "./race.mjs";
import { gadgetOverflow } from "./rooms.mjs";

const { DialogV2 } = foundry.applications.api;
const gm = fn => async data => { requireGM(data.userId); return fn(data); };
const opt = (v, label, sel) => `<option value="${esc(v)}"${sel ? " selected" : ""}>${esc(label)}</option>`;
const form = el => Object.fromEntries(new FormData(el.form ?? el.querySelector("form") ?? el).entries());
async function ask(title, content, { width = 520, ok = "Done" } = {}) {
  return DialogV2.prompt({ window: { title }, position: { width }, content: `<div class="gp-dialog">${content}</div>`, ok: { label: ok, callback: (ev, button) => {
    const f = button.form; const out = {}; for (const el of f.elements) { if (!el.name) continue; if (el.type === "checkbox") { if (el.checked) (out[el.name] ??= []).push(el.value); } else if (el.type === "radio") { if (el.checked) out[el.name] = el.value; } else out[el.name] = el.value; } return out; } }, rejectClose: false });
}
const send = (a, d) => request(a, d).catch(e => ui.notifications.error(e.message));

/* ------------------------------------------------------------------ the workshop */
export async function openWorkshop() {
  const S = loadS(); if (!S) return ui.notifications.warn("Begin the Grand Prix first.");
  const C = S.C, K = R.classOf(C), P = K.PARTS, k = C.kart, owned = new Set([...(C.garageOwned ?? []), ...(C.race.started ? C.kart.owned : [])]);
  const own = (slot, id) => owned.has(`${slot}:${id}`) ? " (owned)" : "";
  const sel = slot => Object.entries(P[slot]).map(([id, p]) => opt(id, `${p.name} — ${p.cost} cr${own(slot, id)}${p.feature ? `: ${p.feature}` : ""}`, k[slot] === id)).join("");
  const ups = Object.entries(P.upgrade).map(([id, p]) => `<label class="gp-check"><input type="checkbox" name="upgrades" value="${id}"${k.upgrades.includes(id) ? " checked" : ""}> <b>${esc(p.name)}</b> (${p.cost} cr${own("upgrade", id)}): ${esc(p.feature)}</label>`).join("");
  const st = R.kartStats(C);
  const r = await ask(`Workshop · ${K.name}`, `<p>${esc(K.blurb)}</p><p>Credits left: <b>${R.creditsLeft(C)}</b> (${C.credits.base} contract + ${C.credits.earned} earned − ${C.credits.spent} spent). ${C.race.started ? "The race has begun: no refunds, owned parts refit free." : "Before the start, purchases can be undone."}</p>
    <p class="small">Now: Power ${st.power} · Handling ${st.handling} · Integrity ${k.integrity}/${st.intMax}${k.wear ? ` (wear ${k.wear})` : ""} · Heat cap ${st.heatCap}.</p>
    <form><label>Chassis <select name="chassis">${sel("chassis")}</select></label><label>Engine <select name="engine">${sel("engine")}</select></label><label>Running gear <select name="tyres">${sel("tyres")}</select></label><fieldset><legend>Upgrades (one of each)</legend>${ups}</fieldset>
    <fieldset><legend>Repairs from the crew's budget</legend><label>Credits on repairs (2 integrity each) <input type="number" name="repairCredits" value="0" min="0" max="${R.creditsLeft(C)}"></label><label>Overhaul chassis wear (2 credits a point) <input type="number" name="overhaul" value="0" min="0" max="${k.wear ?? 0}"></label></fieldset></form>`, { width: 640, ok: "Fit the vehicle" });
  if (!r) return;
  await send("gp.fit", { kart: { chassis: r.chassis, engine: r.engine, tyres: r.tyres, upgrades: r.upgrades ?? [] }, repairCredits: Number(r.repairCredits) || 0, overhaul: Number(r.overhaul) || 0 });
}
async function fitH({ kart, repairCredits = 0, overhaul = 0 }) {
  let res, msg = [];
  await withS(async S => {
    const C = S.C; res = R.fitKart(C, kart); if (!res.ok) return;
    const left = R.creditsLeft(C), oh = Math.min(overhaul, C.kart.wear ?? 0, Math.floor(left / 2)); if (oh) { C.kart.wear -= oh; C.credits.spent += oh * 2; msg.push(`overhauled ${oh} point(s) of wear`); }
    const rc = Math.min(repairCredits, R.creditsLeft(C)), max = R.kartStats(C).intMax;
    if (rc && C.kart.integrity < max) { const add = Math.min(max - C.kart.integrity, rc * 2); const used = Math.ceil(add / 2); C.kart.integrity += add; C.credits.spent += used; msg.push(`repaired ${add} integrity for ${used} credit(s)`); }
  });
  if (!res.ok) throw new Error(res.error);
  const C = loadS().C; await syncVehicleArt(C);
  await announce("The workshop", `<p>The crew fits ${esc(R.equipped(C.kart, C).map(x => x.p.name).join(", "))}${res.cost ? ` for ${res.cost} credit(s)` : ""}${msg.length ? `, and ${msg.join(" and ")}` : ""}. Mags signs it off.</p>${dashboard(C)}`);
}
/* ------------------------------------------------------------------ crew roles */
export async function openRoles() {
  const S = loadS(); if (!S) return ui.notifications.warn("Begin the Grand Prix first.");
  const C = S.C, party = partyActors();
  const rows = ROLE_ORDER.map(r => `<label>${esc(ROLES[r].name)} <select name="${r}">${opt("", `Crew (NPC default: ${ROLES[r].npc})`, !C.roles[r])}${party.map(a => opt(a.id, a.name, C.roles[r] === a.id)).join("")}</select></label>`).join("");
  const starter = !C.flags.starter ? `<label>Starter gadget <select name="starter">${R.REG.STARTER_GADGETS.map(g => opt(g, `${GADGETS[g].name}: ${GADGETS[g].text}`)).join("")}</select></label>` : "";
  const r = await ask("Crew roles", `<p>One role each; swap at the pits. Unfilled roles run the crew's NPC default without a roll. Fewer than four players: a player may take a second role but rolls once a sector.</p><form>${rows}${starter}
    <label class="gp-check"><input type="checkbox" name="inspectors" value="1"${C.inspectors ? " checked" : ""}> Race as inspectors (same track and puzzles, no ranked times)</label><label>Crew name <input type="text" name="crewName" value="${esc(C.crewName ?? "")}"></label></form>`, { ok: "Set the crew" });
  if (r) await send("gp.roles", { roles: Object.fromEntries(ROLE_ORDER.map(k => [k, r[k] || null])), starter: r.starter ?? null, inspectors: !!r.inspectors, crewName: r.crewName });
}
async function rolesH({ roles, starter, inspectors, crewName }) {
  await withS(async S => {
    for (const k of ROLE_ORDER) S.C.roles[k] = null;
    for (const [k, v] of Object.entries(roles)) if (v) R.setRole(S.C, k, v);
    if (starter && !S.C.flags.starter && GADGETS[starter]) { S.C.flags.starter = starter; S.C.gadgets.push(starter); }
    if (!S.C.race.started) S.C.inspectors = !!inspectors;
    if (crewName) S.C.crewName = crewName;
  });
  if (crewName) { const V = getGarage(); if (V && V.crewName !== crewName) { V.crewName = crewName; await saveGarage(V); } }
  const C = loadS().C;
  await announce("The crew", `<p>${ROLE_ORDER.map(k => `${ROLES[k].name}: <b>${esc(C.roles[k] ? game.actors.get(C.roles[k])?.name : "crew default")}</b>`).join(" · ")}</p>${C.inspectors ? "<p>Racing as inspectors: unranked.</p>" : ""}`);
  await gadgetOverflow();
}
export async function openShop() {
  const C = loadS()?.C; if (!C) return;
  const buyable = Object.entries(GADGETS).filter(([, g]) => g.buy);
  const r = await ask("Pit Lane stores", `<p>Credits left: <b>${R.creditsLeft(C)}</b>. Gadgets held: ${esc(C.gadgets.map(g => GADGETS[g].name).join(", ") || "none")} (max two unspent).</p><form>${buyable.map(([id, g]) => `<label class="gp-check"><input type="radio" name="g" value="${id}"> ${esc(g.name)} (${g.buy} credit): ${esc(g.text)}</label>`).join("")}</form>`, { ok: "Buy" });
  if (r?.g) await send("gp.buy", { g: r.g });
}
async function buyH({ g }) {
  const G_ = GADGETS[g]; if (!G_?.buy) return;
  await withS(async S => { if (R.creditsLeft(S.C) < G_.buy) throw new Error("Not enough credits."); S.C.credits.spent += G_.buy; S.C.gadgets.push(g); });
  await announce("Pit Lane stores", `<p>The crew buys a ${esc(G_.name)}.</p>`); await gadgetOverflow();
}
/* ------------------------------------------------------------------ the sector planner */
export async function openPlanner({ route }) {
  const S = loadS(), C = S?.C; if (!C?.race?.sector) return ui.notifications.warn("No sector is waiting.");
  const em = R.emergency(C), f = R.face(C, route), safe = R.effSafe(C, route, {}), st = R.kartStats(C, f.surface);
  const paces = em ? `<label class="gp-check"><input type="radio" name="pace" value="1" checked> Marshal pace (red flag)</label>` : [1, 2, 3].map(p => `<label class="gp-check"><input type="radio" name="pace" value="${p}"${p === Math.min(2, Math.max(1, safe)) ? " checked" : ""}> ${R.PACE[p].name} (${p}): +${R.PACE[p].add} ticks${p > safe ? " · handling test" : ""}</label>`).join("");
  const acts = em ? "" : ROLE_ORDER.map(r => {
    const who = C.roles[r] ? game.actors.get(C.roles[r])?.name : null;
    if (!who) return `<p class="small"><b>${ROLES[r].name}</b> (crew): ${esc(ROLES[r].npc)}</p>`;
    const ok = Object.entries(ROLES[r].actions).filter(([, d]) => !d.when || d.when(C, { route }));
    return `<label>${esc(ROLES[r].name)} (${esc(who)}) <select name="act-${r}">${opt("", "No action")}${ok.map(([a, d]) => opt(a, d.name)).join("")}</select></label>`;
  }).join("");
  const gad = em ? "" : C.gadgets.filter(g => !GADGETS[g].effect.combat).map(g => `<label class="gp-check"><input type="checkbox" name="gadgets" value="${g}"> ${esc(GADGETS[g].name)}: ${esc(GADGETS[g].text)}</label>`).join("");
  const keys = em ? "" : [C.keys.includes("K1") && !C.race.usage.skipTest ? `<label class="gp-check"><input type="checkbox" name="useK1" value="1"> K1 Balance Plate: ignore this excess-pace test (once a lap)</label>` : "",
    C.keys.includes("K3") && !C.race.usage.cancelFail ? `<label class="gp-check"><input type="checkbox" name="useK3" value="1" checked> K3 Brake Governor: cancel a failed handling test (once a lap)</label>` : ""].join("");
  const r = await ask(`Plan: ${route} ${ROOMS[route].name}`, `<p>Lap face: base <b>${f.base}</b>, safe pace <b>${safe}</b>, ${esc(f.surface)}. <em>${esc(f.note)}</em></p><p class="small">Vehicle: Power ${st.power} (spend up to ${st.maxSpend} boost a sector) · Handling ${st.handling}${st.tyre ? " (tyres grip here)" : ""} · boosts held ${C.kart.boost} · heat ${C.kart.heat}/${st.heatCap}.</p>
    <form><fieldset><legend>Driver: pace</legend>${paces}</fieldset>${acts ? `<fieldset><legend>Each role acts once</legend>${acts}</fieldset>` : ""}${gad ? `<fieldset><legend>Gadgets</legend>${gad}</fieldset>` : ""}${keys}
    ${em ? "" : `<label>Boosts to spend <input type="number" name="boosts" value="0" min="0" max="${st.maxSpend}"></label><label class="gp-check"><input type="checkbox" name="puzzleSafe" value="1"> A direct, demonstrated solution changed the safe pace: no handling test</label>`}</form>`, { width: 620, ok: "Run the sector" });
  if (!r) return;
  const actions = Object.fromEntries(ROLE_ORDER.map(k => [k, r[`act-${k}`] || null]).filter(([, v]) => v));
  await send("gp.plan", { plan: { route, pace: Number(r.pace) || 1, actions, gadgets: r.gadgets ?? [], boosts: Number(r.boosts) || 0, useK1: !!r.useK1, useK3: r.useK3 ? true : (C.keys.includes("K3") ? false : undefined), puzzleSafe: !!r.puzzleSafe, assist: actions.safety === "assist" } });
}
/* ------------------------------------------------------------------ the pits */
export async function openPit() {
  const C = loadS()?.C; if (C?.race?.status !== "pits") return ui.notifications.warn("The crew is not in the pits.");
  const st = R.kartStats(C);
  const r = await ask(`Pit stop after lap ${C.race.lap}`, `<p>Integrity <b>${C.kart.integrity}/${st.intMax}</b> · heat <b>${C.kart.heat}/${st.heatCap}</b> · spares <b>${C.spares}</b>. At the pits a Mechanic's repair is automatic.</p>
    <form><label class="gp-check"><input type="checkbox" name="cool" value="1"${C.kart.heat ? " checked" : ""}> Cool to 0 (+1 tick)</label><label>Repairs (each: 1 spare, +1 tick, +2 integrity) <input type="number" name="repairs" value="${Math.min(C.spares, Math.ceil((st.intMax - C.kart.integrity) / 2))}" min="0" max="${C.spares}"></label>
    <label class="gp-check"><input type="checkbox" name="replace" value="1"> Replace the vehicle (+4 ticks, full integrity)</label></form>`, { ok: "Out of the pits" });
  if (r) await send("gp.pit", { pit: { cool: !!r.cool, repairs: Number(r.repairs) || 0, replace: !!r.replace } });
}
/* ------------------------------------------------------------------ the finale */
export async function openPriority() {
  const keys = Object.keys(F.PRIORITIES), sel = i => `<select name="p${i}">${keys.map((k, j) => opt(k, F.PRIORITIES[k], j === i)).join("")}</select>`;
  const r = await ask("The priority console", `<p>Enter the order the crew has worked out from the evidence (P1, P2, P3). A wrong order only flashes the broken pair.</p><form>${[0, 1, 2, 3].map(i => `<label>${i + 1}. ${sel(i)}</label>`).join("")}</form>`, { ok: "Enter the order" });
  if (r) await send("gp.priority", { order: [r.p0, r.p1, r.p2, r.p3] });
}
export async function openStationRoll({ st }) {
  const party = partyActors(), ctl = canvas.tokens?.controlled?.[0]?.actor;
  const r = await ask(`Check at ${st === "stop" ? "STOP" : F.STATIONS[st].name}`, `<form><label>Who acts? <select name="a">${party.map(a => opt(a.id, a.name, a === ctl)).join("")}</select></label></form>`, { ok: "Ask for the roll" });
  if (r?.a) await send("gp.stationAsk", { st, actorId: r.a });
}
/* ------------------------------------------------------------------ the garage and the league */
export async function openGarage() {
  const V = await ensureGarage(), st = GR.garageStats(V), K = CLASSES[V.classId];
  const tierClass = R.classForTier(tier()), canPromote = CLASSES[tierClass].tier > K.tier;
  const r = await ask("The garage", `<p><b>${esc(V.crewName)}</b> · ${esc(K.name)} (${esc(K.league)}) · licence <b>${esc(GR.licenceName(V))}</b> · prestige ${V.prestige}.</p>
    <p>Vehicle: ${esc(R.equipped(V.kart, { classId: V.classId }).map(x => x.p.name).join(", "))}. Integrity <b>${V.integrity ?? st.intMax}/${st.intMax}</b>${V.wear ? `, chassis wear ${V.wear}` : ""}. Credits ${V.credits}, spares ${V.spares}, gadgets ${esc((V.gadgets ?? []).map(g => GADGETS[g]?.name).join(", ") || "none")}.</p>
    <p class="small">Races: ${V.races.length}. Trophies: ${esc(V.trophies.join("; ") || "none yet")}.</p>
    <form><fieldset><legend>Between races</legend><label>Repair with credits (2 integrity each) <input type="number" name="credits" value="0" min="0" max="${V.credits}"></label><label>Repair with spares (2 integrity each) <input type="number" name="spares" value="0" min="0" max="${V.spares}"></label><label>Overhaul wear (2 credits a point) <input type="number" name="overhaul" value="0" min="0" max="${V.wear}"></label></fieldset>
    ${canPromote ? `<label class="gp-check"><input type="checkbox" name="promote" value="1"> Move up to ${esc(CLASSES[tierClass].name)} (${esc(CLASSES[tierClass].league)}): new vehicles, new rivals. Owned parts trade in at half value.</label>` : ""}</form>
    <p class="small">The garage lives on the actor <em>The Crew's Vehicle</em>: export it (right-click › Export Data) to carry this crew to another world or venue.</p>`, { width: 600, ok: "Done" });
  if (r) await send("gp.garage", { credits: Number(r.credits) || 0, spares: Number(r.spares) || 0, overhaul: Number(r.overhaul) || 0, promote: !!r.promote });
}
async function garageH({ credits, spares, overhaul, promote }) {
  const V = await ensureGarage(), out = [];
  if (credits || spares || overhaul) { const r = GR.repair(V, { credits, spares, overhaul }); out.push(`Repaired to ${r.integrity}/${r.max}${r.wear ? `, wear ${r.wear}` : ""}.`); }
  if (promote) { const p = GR.promote(V, R.classForTier(tier())); if (p) out.push(`Promoted to ${CLASSES[p.classId].name}${p.refund ? `; trade-in ${p.refund} credit(s)` : ""}.`); }
  await saveGarage(V);
  if (out.length) await announce("The garage", `<p>${esc(out.join(" "))}</p>`);
}
export class LeagueWindow extends foundry.applications.api.ApplicationV2 {
  static DEFAULT_OPTIONS = { id: "gp-league", classes: ["loe-panel", "gp-panel"], tag: "div", window: { title: "Interplanar Racing Federation", icon: "fa-solid fa-flag-checkered", resizable: true }, position: { width: 620, height: 640 } };
  async _renderHTML() {
    const V = getGarage(), S = V?.season ?? LG.createSeason(); let h = `<p>${esc(S.name)} · ${S.races.length} race(s) scored.</p>`;
    for (const [k, c] of Object.entries(LG.CHAMPIONSHIPS)) {
      const t = LG.table(S, k); h += `<h3>${esc(c.name)}</h3><p class="small">${esc(c.how)}</p>`;
      h += t.length ? `<table class="gp-table">${t.slice(0, k === "racing" ? 12 : 3).map(r => `<tr class="${r.crew ? "gp-crew" : ""}"><td>${r.place}</td><td>${esc(r.team)}</td><td>${r.score}</td>${k === "racing" ? `<td>${r.wins} win(s)</td>` : ""}</tr>`).join("")}</table>` : "<p class='small'>No races yet.</p>";
    }
    const q = LG.qualifiers(S); h += `<h3>The Grand Concordance</h3><p>${q.length ? `Qualifying now (top ${LG.FINALISTS}): ${esc(q.map(r => r.team).join(", "))}.` : "Nobody has qualified yet."}</p>`;
    h += `<h3>The championship road</h3><table class="gp-table">${Object.values(LG.VENUES).map(v => `<tr><td>${esc(v.catalogue ?? "")}</td><td>${esc(v.title)}</td><td>${esc(v.plane ?? "")}</td><td>${esc(v.cup)}</td><td>${v.planned ? "coming" : "available"}</td></tr>`).join("")}</table>`;
    h += `<h3>Grand Prix Engineering Library</h3><p>${S.library.length ? esc(S.library.map(d => d.id).join(", ")) : "Empty: Discovery Cards land here when a race is settled."}</p>`;
    const d = document.createElement("div"); d.innerHTML = h; return d;
  }
  _replaceHTML(r, c) { c.replaceChildren(r); }
}
export function registerPaddock() {
  registerHandler("gp.fit", gm(fitH));
  registerHandler("gp.roles", gm(rolesH));
  registerHandler("gp.buy", gm(buyH));
  registerHandler("gp.garage", gm(garageH));
  registerHandler("gp.dropGadget", gm(async ({ i }) => { await withS(async S => { S.C.gadgets.splice(i, 1); }); await gadgetOverflow(); }));
  registerHandler("gp.prep", gm(async ({ delta = 1 }) => { await withS(async S => { S.C.prepTicks = Math.max(0, S.C.prepTicks + delta); }); const n = loadS().C.prepTicks; if (n >= 3) await whisper("Prep ticks", `<p>Prep ticks ${n}: Mags finishes the routine work. (Prep ticks are narrative only.)</p>`); }));
  registerHandler("gp.track", gm(async ({ track, delta }) => { await withS(async S => { R.bumpTrack(S.C, track, delta); }); }));
}
