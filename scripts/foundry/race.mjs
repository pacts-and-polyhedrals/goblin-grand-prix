/**
 * Running the race on the board: begin, lay each sector's faces as the crew reaches its fork, the crew's plan and rolls,
 * finishing a sector (checkpoint, special challenge, stops), the pits and the lap change (faces change, branches swap),
 * the red flag and the emergency inspection, the STOP TEST door, the restart, standings and the debrief.
 */
import { MID, tier, tierName, setting, story, isImagi } from "../config.mjs";
import * as R from "../core/race-core.mjs";
import * as CC from "../core/circuit-core.mjs";
import * as F from "../core/gp-finale.mjs";
import { ROOMS } from "../core/gp-data.mjs";
import { GADGETS, KEYS, ROLES, CLASSES } from "../core/gp-content.mjs";
import { registerHandler, requireGM, isLeader } from "./net.mjs";
import { loadS, saveS, withS, ensureGarage, saveGarage, getGarage, classForTier, syncVehicleArt, GR, LG } from "./state.mjs";
import { ensureBoard, boardScene, draw, placeParty, placeCast, stageVehicles, stallVehicles, driveCrew, slotOfToken, CC as BC } from "./board.mjs";
import { esc, btn, row, whisper, announce, links, partyActors, plural } from "./util.mjs";
import { askRoll } from "./checks.mjs";
import { roomCard } from "./rooms.mjs";

const gm = fn => async data => { requireGM(data.userId); return fn(data); };
const T = () => tier();
const sectorName = sid => R.sectorDef(sid)?.name ?? sid;
export const STEP = C => {
  const r = C.race;
  if (r.status === "prep") return "Paddock: build the vehicle, choose roles, then start the race.";
  if (r.pending) return `${sectorName(r.sector)}: ${r.pending.waiting?.length ? "waiting for rolls" : "finish the sector"}.`;
  if (r.status === "pits") return `Pits after lap ${r.lap}.`;
  if (r.status === "emergencyDone") return "Emergency inspection done: open the STOP TEST door.";
  if (r.status === "over") return "The race is over: standings and debrief.";
  if (["racing", "restart", "emergency"].includes(r.status)) return `${r.status === "emergency" ? "Red flag: emergency inspection, " : r.restart ? "Restart: " : `Lap ${r.lap}${r.rehearsal ? " (rehearsal)" : ""}: `}${sectorName(r.sector)} next.`;
  return r.status;
};

/* ------------------------------------------------------------------ beginning */
async function begin({ userId }) {
  requireGM(userId);
  const V = await ensureGarage(); let promoted = null;
  const want = classForTier(), wantTier = CLASSES[want].tier, haveTier = CLASSES[V.classId]?.tier ?? 1;
  if (wantTier > haveTier) { promoted = GR.promote(V, want); }
  const party = partyActors(), C = R.createRace({ seed: Date.now() % 2147483647, partySize: party.length || 5, classId: V.classId });
  R.fromGarage(C, V); C.credits.earned += GR.licenceCredits(V); C.crewName = V.crewName;
  if (!setting("printedTimetable")) R.dealTimetables(C);
  const S = { C, board: CC.createBoard(), tier: T(), story: story(), began: Date.now(), cards: {}, settled: false };
  await saveS(S); await saveGarage(V);
  await ensureBoard(); await draw(S); await placeParty(S, "G01"); await placeCast(S); await stageVehicles(S, "pits"); await syncVehicleArt(C);
  const sc = boardScene(); if (sc) await sc.view();
  const K = R.classOf(C);
  await announce("The Goblin Grand Prix", `<p>The festival gates are open. Horngrim's booth stands at Reception; the departments are through the arches, the pit lane beyond, and somewhere past the Switching Yard the track rearranges itself with a distant metallic cough.</p>
    <p><b>${esc(K.league)}</b> · ${esc(K.name)}. The field: ${esc(R.rivalsOf(C).map(r => r.team).join(", "))}.</p>`);
  if (promoted) await announce("A new class", `<p>The crew has moved up to <b>${esc(K.name)}</b> (${esc(K.league)}). The old vehicle is retired to the garage${promoted.refund ? ` and its parts trade in for ${promoted.refund} credit(s)` : ""}. New vehicles, new rivals.</p>`);
  if (C.carriedDamage) await whisper("The garage", `<p>The crew's vehicle arrives carrying damage: integrity <b>${C.kart.integrity}/${R.kartStats(C).intMax}</b>${C.kart.wear ? `, chassis wear ${C.kart.wear}` : ""}. Repairs at the Pit Lane workshop or in the garage cost credits or spares.</p>`);
  await roomCard("G01", { why: "The crew arrives." });
}

/* ------------------------------------------------------------------ the sector */
async function startRace({ userId }) {
  requireGM(userId);
  await withS(async S => { if (S.C.race.started) return; R.startRace(S.C); });
  const S = loadS(); await stageVehicles(S, "G08");
  await announce("Green flag", `<p>${S.C.inspectors ? "The crew sets out as the official inspectors: same track, same puzzles, no ranked times." : "The race begins: two timed laps, then the third."} The vehicles roll out of the pit lane into the Switching Yard.</p>${dashboard(S.C)}`);
  return sector({ userId });
}
async function sector({ userId }) {
  requireGM(userId);
  const S0 = loadS(), C0 = S0.C; if (!C0.race.sector) return whisper("No sector", `<p>${esc(STEP(C0))}</p>`);
  if (C0.race.pending) return whisper("A sector is running", `<p>${esc(STEP(C0))}</p>`);
  const sid = C0.race.sector, laid = CC.sectorLaid(S0.board, sid), tag = `${C0.race.lap}:${sid}:${C0.race.restart ? "r" : ""}:${C0.race.status}`, again = S0.sectorCard === tag;
  await withS(async S => { if (!CC.sectorLaid(S.board, sid)) CC.laySector(S.board, sid, S.C.faces[sid]); S.sectorCard = tag; });
  const S = loadS(), C = S.C; await draw(S);
  const sec = R.sectorDef(sid), routes = sec.routes.map(r => ({ r, f: R.face(C, r), slot: CC.routeIn(S.board, sid, 1) === r ? 1 : 2 })).sort((a, b) => a.slot - b.slot);
  const em = R.emergency(C);
  const card = ({ r, f, slot }) => `<div class="gp-branch"><b>Slot ${slot}: ${esc(R.REG.ROUTES[r].port)} · ${esc(r)} ${esc(ROOMS[r].name)}</b><br>Base ${f.base} · safe pace ${R.effSafe(C, r, {})} · ${esc(f.surface)}<br><em>${esc(f.note)}</em></div>`;
  if (!again) await announce(`${sectorName(sid)}${em ? " (red flag: inspection at marshal pace)" : ` · lap ${R.faceLap(C)}${C.race.restart ? " (repaired faces)" : ""}`}`,
    `<p>${laid ? "The Navigator reads the posted lap faces." : "Gates swing open: the sector's track faces are laid ahead."}</p>${routes.map(card).join("")}<p class="small">Signs: blue square ordinary · amber triangle caution · red bar closed.</p>`);
  await whisper(`${sectorName(sid)}: choose a branch`, `<p>The crew picks a branch, then the Driver declares the pace and each role acts once.</p>${row(...routes.map(({ r }) => btn(`${r} ${ROOMS[r].name}`, "local.plan", { route: r }, "primary")))}`);
}
/** Leader: a plan arrives from the planner dialog. */
async function plan({ userId, plan }) {
  requireGM(userId);
  const S0 = loadS(); if (S0.C.race.pending) throw new Error("A sector is already running.");
  plan = { ...plan, tier: T(), story: story() };
  const err = R.validatePlan(S0.C, plan); if (err) throw new Error(err);
  const pid = foundry.utils.randomID();
  const need = R.rollsFor(S0.C, plan);
  await withS(async S => { S.C.race.pending = { pid, plan, results: {}, waiting: need.filter(n => n.wave === 1).map(n => n.role), wave: 1, need }; });
  const C = loadS().C;
  if (!C.visited.includes(plan.route) && !loadS().cards?.[plan.route]) { await roomCard(plan.route, { why: `The crew takes ${plan.route}.` }); await withS(async S => { S.cards[plan.route] = true; }); }
  await announce(`${sectorName(C.race.sector)}: ${plan.route} ${ROOMS[plan.route].name}`, `<p>Pace: <b>${R.PACE[plan.pace].name}</b>. ${Object.entries(plan.actions ?? {}).filter(([, a]) => a).map(([r, a]) => `${ROLES[r].name}: ${ROLES[r].actions[a]?.name ?? a}`).join(" · ") || "The crew runs its defaults."}${plan.gadgets?.length ? ` · Gadgets: ${plan.gadgets.map(g => GADGETS[g].name).join(", ")}` : ""}${plan.boosts ? ` · ${plural(plan.boosts, "boost")}` : ""}</p>`);
  return nextWave();
}
function difficulty(C, route) { const c = ROOMS[route]?.tiers?.[T() - 1] ?? { imagi: 3, dc: 12 }; return { mod: c.imagi, dc: c.dc }; }
async function nextWave() {
  const S = loadS(), C = S.C, P = C.race.pending; if (!P) return;
  const wave = P.need.filter(n => n.wave === P.wave && !(n.role in P.results));
  if (!wave.length) {
    if (P.wave === 1 && P.need.some(n => n.wave === 2)) { await withS(async S2 => { S2.C.race.pending.wave = 2; S2.C.race.pending.waiting = P.need.filter(n => n.wave === 2).map(n => n.role); }); return nextWave(); }
    await withS(async S2 => { S2.C.race.pending.waiting = []; });
    return finishCard();
  }
  const d = difficulty(C, P.plan.route);
  for (const n of wave) {
    const actorId = C.roles[n.role], role = ROLES[n.role];
    let bonus = 0, text = "";
    if (n.test) { const hb = R.handlingBonus(C, P.plan, P.results); bonus = hb.bonus; text = `Above the safe pace: the handling test.${hb.parts.length ? ` Bonus ${hb.parts.map(p => `${p[0]} +${p[1]}`).join(", ")} (max +2).` : ""}`; }
    else if (n.action === "line") text = "No test needed: hold the safe line to save a tick.";
    else text = role.actions[n.action]?.name ?? n.action;
    await askRoll({ title: `${role.name}${n.test ? ": handling test" : ""} (${P.plan.route})`, text, actorId,
      imagi: { stats: role.imagi, mod: d.mod, bonus }, dnd: { options: role.dnd, dc: d.dc, bonus }, purpose: { type: "sector", pid: P.pid, role: n.role } });
  }
}
/** Leader: a roll for the running sector came back. */
export async function sectorRoll({ pid, role }, ok) {
  const S = loadS(), P = S.C.race.pending; if (!P || P.pid !== pid || role in P.results) return;
  await withS(async S2 => { const p = S2.C.race.pending; p.results[role] = ok; p.waiting = p.waiting.filter(r => r !== role); });
  const P2 = loadS().C.race.pending; if (!P2.waiting.length) return nextWave();
}
/** The Storyteller's last word on a sector: the checkpoint and the special challenge, then commit. */
async function finishCard() {
  const S = loadS(), C = S.C, P = C.race.pending, sid = C.race.sector, sec = R.sectorDef(sid), em = R.emergency(C);
  const pre = R.computeSector(C, P.plan, P.results, { checkpoint: "ok", special: "ok" });
  let h = `<p>Rolls: ${Object.entries(P.results).map(([r, ok]) => `${ROLES[r].name} ${ok ? "✓" : "✗"}`).join(" · ") || "none needed"}.</p><p>With a clean checkpoint: <b>${em ? "no time (red flag)" : `${pre.time} ticks`}</b>.</p>`;
  const outs = [btn(em ? "Finish the inspection" : `${sec.checkpoint.name}: clean`, "gp.finish", { stops: { checkpoint: "ok", special: "ok" } }, "primary")];
  if (!em) for (const [k, label] of Object.entries(sec.checkpoint.outcomes ?? {})) outs.push(btn(label, "gp.finish", { stops: { checkpoint: k, special: "ok" } }));
  if (P.plan.route === "G16" && !em) outs.push(btn("Service lane not cleared (+2)", "gp.finish", { stops: { checkpoint: "ok", special: "fail" } }));
  if (sid === "A" && !em) outs.push(btn("Took the wrong gate first (+1)", "gp.finish", { stops: { checkpoint: "ok", wrongGate: true, special: "ok" } }));
  if (!em) outs.push(btn("Stopped on foot (+2)", "gp.finish", { stops: { checkpoint: "ok", footStop: true, special: "ok" } }));
  if (P.plan.route === "G14" && !em) outs.push(btn("Detoured into G15 (+2)", "gp.finish", { stops: { checkpoint: "ok", detour: true, detourLabel: "Salvage detour (G15)", special: "ok" } }));
  if (sid === "B" && R.faceLap(C) === 2 && !em) h += `<p class="small">Lap 2: the Gale Rotor blocks the Wind Tunnel gate until both fan consoles are neutral. Bypass via Mags costs +2 (a Wind Deflector or streamlined body cancels it).</p>`;
  if (sid === "C" && !em) h += `<p class="small">The Final Gate: stamps A, B, C in order. A wrong order costs +1 and the route corrects itself.</p>`;
  return whisper(`${sectorName(sid)}: finish`, h + `<div class="loe-row gp-stack">${outs.join("")}</div>`);
}
async function finish({ userId, stops = {} }) {
  requireGM(userId);
  const S0 = loadS(), P = S0.C.race.pending; if (!P) throw new Error("No sector is waiting to finish.");
  const sid = S0.C.race.sector;
  let res, out;
  await withS(async S => { res = R.computeSector(S.C, P.plan, P.results, stops); out = R.commitSector(S.C, res); if (stops.detour) S.C.flags.detourG15 = true; });
  const S = loadS(), C = S.C, sec = R.sectorDef(sid);
  const lines = [...res.delays.map(d => `+${d[1]} ${esc(d[0])}`), ...res.discounts.map(d => `−${d[1]} ${esc(d[0])}`)];
  await announce(`${sectorName(sid)} · ${res.route} ${ROOMS[res.route].name}`, `${res.emergency ? "<p>Red flag: the crew inspects at marshal pace. No time counts.</p>" : `<p><b>${res.time} ticks</b> = base ${res.base} + ${res.paceAdd} for ${R.PACE[res.pace].name}${lines.length ? `, ${lines.join(", ")}` : ""}${res.discountCap ? " (discounts capped at 2)" : ""}.${res.official ? "" : " <em>Not official.</em>"}</p>`}
    ${res.notes.length ? `<ul>${res.notes.map(n => `<li>${esc(n)}</li>`).join("")}</ul>` : ""}${dashboard(C)}`);
  await driveCrew(S, res.route, sec.merge);
  await stageRivals(S, sec.merge, sid);
  await draw(S);
  return after(out);
}
async function stageRivals(S, at, sid) {
  const C = S.C, lap = C.race.lap, n = R.sectorIndex(sid) + 1;
  if (R.emergency(C) || C.race.status === "emergencyDone") return;
  const rows = R.rivalsOf(C).map(r => ({ id: r.id, t: R.rivalTime(C, r, { upToLap: Math.min(lap - 1, R.REG.LAPS.official), sectors: { lap: C.race.restart ? "restart" : lap, n } }) }));
  rows.push({ id: "crew", t: R.officialTime(C) + (C.race.rehearsal ? 0 : 0) });
  rows.sort((a, b) => a.t - b.t);
  await stageVehicles(S, at, rows.map(r => r.id));
}
async function after(out) {
  const S = loadS(), C = S.C;
  if (out.next) return whisper("Next", `<p>${esc(STEP(C))}</p>${row(btn(`Go: ${sectorName(out.next)}`, "gp.sector", {}, "primary"))}`);
  if (out.pits) {
    await placeAtPits(S);
    return whisper(`Pits after lap ${out.pits}`, `<p>The crew is back in the pit lane. Swap roles, refit zero-cost parts, cool and repair. Lap ${out.pits} took <b>${R.lapTime(C, out.pits)}</b> ticks.</p>${dashboard(C)}${row(btn("Pit stop", "local.pit", {}, "primary"), btn("Crew roles", "local.roles"), btn("Workshop", "local.workshop"))}`);
  }
  if (out.redFlag) return redFlagNow();
  if (out.emergencyDone) {
    await withS(async S2 => { CC.unlockGate(S2.board, "stop"); }); await draw(loadS());
    await announce("STOP TEST", "<p>At the Final Gate the unmarked door marked STOP TEST clicks open. Behind it an emergency bell refuses to stop ringing.</p>");
    await roomCard("G17", { why: "The emergency inspection reaches the Final Gate." });
    return whisper("The Overdrive Chamber", `<p>The door to G18 is open. Open it on the board, or:</p>${row(btn("Open the Overdrive Chamber", "gp.openG18", {}, "primary"))}`);
  }
  if (out.finished) return raceOver();
}
async function placeAtPits(S) { await stageVehicles(S, "pits", ["crew", ...R.rivalsOf(S.C).map(r => r.id)]); }
async function pit({ userId, pit: p }) {
  requireGM(userId);
  let res, swaps = [], moves = [];
  const scene = boardScene();
  const occupied = S => (sid, n) => { const k = CC.LAYOUT.sectors[sid].slots[n]; return !!scene?.tokens.some(t => slotOfToken(S.board, t) === k); };
  await withS(async S => {
    res = R.commitPit(S.C, p);
    swaps = R.rollSwaps(S.C, { occupied: occupied(S), chance: Number(setting("swapChance")) / 100 });
    for (const s of swaps) if (s.swapped && CC.sectorLaid(S.board, s.sector)) moves.push(...(CC.swapSector(S.board, s.sector) ?? []));
  });
  const S = loadS(), C = S.C;
  await draw(S, { moves });
  await stageVehicles(S, "G08");
  await announce(`Pit stop · lap ${C.race.lap}${C.race.rehearsal ? " (rehearsal)" : ""}`, `<p>${res.notes.length ? res.notes.map(esc).join(" ") : "A quick stop."} Pit time: <b>${res.ticks}</b>.</p>
    <p>The track rearranges itself with a distant metallic cough. ${swaps.filter(s => s.swapped).length ? `Branches swap: ${swaps.filter(s => s.swapped).map(s => `Sector ${s.sector}`).join(", ")} (labels travel with them).` : "The branches keep their slots."}${swaps.some(s => s.held) ? " A tile with someone on it holds still." : ""} New faces are posted for lap ${R.faceLap(C)}.</p>
    ${C.race.rehearsal ? "<p><b>Lap 3 is a rehearsal:</b> Sector A runs as a restart rehearsal, not an official time. A hot relay is announced.</p>" : ""}${dashboard(C)}`);
  return whisper("Next", `<p>${esc(STEP(C))}</p>${row(btn(`Go: ${sectorName(C.race.sector)}`, "gp.sector", {}, "primary"))}`);
}

/* ------------------------------------------------------------------ red flag, emergency, the chamber, restart */
async function redFlagNow() {
  const S = loadS(), C = S.C; await stallVehicles(S); await draw(S);
  const st = R.rivalsOf(C).filter(r => r.stall);
  await announce("RED FLAG", `<p>A red flag rises over the circuit. All competitors stop at Checkpoint A. Race times are frozen after lap 2: the crew's official time stands at <b>${C.race.frozen}</b> ticks.</p><p>Traffic stops. The crew may inspect Sectors B and C at marshal pace. No attacks against rivals; nobody wins by ignoring a red flag.</p>${standingsHtml(C)}`);
  return whisper("Red flag: the emergency", `<p>Stranded: ${st.map(r => `${esc(r.team)} near ${esc(r.stall.room)} (${esc(r.hook)})`).join("; ")}. Helping each earns a sportsmanship mark; unhelped, the NPC recovery saves them but they are out of any restart (DNF).</p>
    ${row(...st.map(r => btn(`Assist ${r.team}`, "gp.assist", { id: r.id })))}${row(btn(`Go: ${sectorName(C.race.sector)} (inspection)`, "gp.sector", {}, "primary"))}`);
}
async function assist({ userId, id }) {
  requireGM(userId); let ok = false;
  await withS(async S => { ok = R.assistRival(S.C, id); });
  const S = loadS(), r = R.rivalsOf(S.C).find(x => x.id === id);
  if (ok) await announce("Sportsmanship", `<p>The crew stops to help <b>${esc(r.team)}</b> (${esc(r.captain)}). The Spanner Stone's second line: whoever stops to help keeps their honour.</p>`);
}
async function openG18({ userId }) {
  requireGM(userId);
  await withS(async S => { CC.unlockGate(S.board, "stop"); CC.layRoom(S.board, "G18"); });
  await draw(loadS());
  await roomCard("G18", { why: "The crew enters the Overdrive Chamber." });
  const { stage } = await import("./tactical.mjs");
  await stage("G18", { go: false });
  const C = loadS().C;
  return whisper("The finale", `<p>Use the G18 map (or the theatre of the mind). ${C.tracks.engineering >= 3 ? "Engineering 3+: choose one station to start at 1 progress." : ""}</p>${C.tracks.engineering >= 3 ? row(...Object.entries(F.STATIONS).map(([k, s]) => btn(`Begin: ${s.name} starts at 1`, "gp.finaleStart", { engStation: k }, k === "drive" ? "primary" : ""))) : row(btn("Begin the finale", "gp.finaleStart", {}, "primary"))}${row(btn("Take the party to G18", "gp.tactical", { rid: "G18", go: true }))}`);
}
async function restart({ userId }) {
  requireGM(userId);
  await withS(async S => { if (S.C.finale?.resolved !== "reprogrammed") throw new Error("A restart needs the Engine reprogrammed and the venue recertified."); R.startRestart(S.C); });
  const S = loadS(); await draw(S); await stageVehicles(S, "G08");
  await announce("Recertified: the restart", `<p>Rivetta inspects; Grindle verifies the priorities. Lap 3 restarts officially from G08 on the repaired lap-1 faces, continuing the frozen totals.${R.rivalsOf(S.C).filter(r => S.C.rivals[r.id].status === "dnf").map(r => ` ${esc(r.team)} are out (DNF).`).join("")}</p>`);
  return sector({ userId });
}
async function raceOver() {
  const S = loadS(), C = S.C;
  await announce("The chequered flag", `<p>${C.race.restart ? "The restart is complete: final standings." : "The race is over."}</p>${standingsHtml(C)}`);
  return whisper("Debrief", `<p>Tally the contract, then settle the race into the crew's garage and the league.</p>${row(btn("Debrief and rewards", "gp.debrief", {}, "primary"))}`);
}
async function finaleEnded() {
  const S = loadS(), C = S.C, e = C.finale?.resolved; if (!e) return;
  await announce(F.ENDINGS[e].name, `<p>${esc(F.ENDINGS[e].text)}</p>`);
  const rows = [];
  if (e === "reprogrammed") rows.push(btn("Recertify and restart lap 3", "gp.restart", {}, "primary"));
  rows.push(btn(e === "reprogrammed" ? "No restart: provisional standings" : "Standings and debrief", "gp.debrief"));
  return whisper("After the finale", `<p>${e === "reprogrammed" ? "An official restart is possible. Without one, only provisional standings stand and there is no overall winner." : "Provisional standings only: no overall winner, but every contract milestone is still paid."}</p>${row(...rows)}`);
}
export { finaleEnded };

/* ------------------------------------------------------------------ standings, debrief, the garage and the league */
export function standingsHtml(C) {
  const s = R.standings(C);
  return `<table class="gp-table"><tr><th>#</th><th>Team</th><th>Time</th><th></th></tr>${s.rows.map(r => `<tr class="${r.crew ? "gp-crew" : ""}"><td>${r.place ?? "—"}</td><td>${esc(r.team)}</td><td>${r.status === "dnf" ? "DNF" : r.time}</td><td>${r.status === "stalled" ? "stalled" : ""}</td></tr>`).join("")}</table>${s.provisional ? '<p class="small">Provisional: laps 1 and 2.</p>' : ""}${C.inspectors ? '<p class="small">The crew raced as inspectors: unranked.</p>' : ""}`;
}
export function dashboard(C) {
  const st = R.kartStats(C), k = C.kart, K = R.classOf(C);
  const name = id => R.partOf(C, "chassis", k.chassis)?.name ?? id;
  return `<div class="gp-dash"><span>${esc(name(k.chassis))} · ${esc(K.name)}</span><span>Integrity <b>${k.integrity}/${st.intMax}</b>${k.wear ? ` (wear ${k.wear})` : ""}</span><span>Heat <b>${k.heat}/${st.heatCap}</b></span><span>Boost <b>${k.boost}/2</b></span><span>Spares <b>${C.spares}</b></span><span>Clock <b>${R.officialTime(C)}</b></span></div>`;
}
async function debrief({ userId }) {
  requireGM(userId);
  const S = loadS(), C = S.C, s = R.standings(C), d = F.debrief(C, C.race.status === "over" ? s : null, T());
  const lines = d.rows.map(r => `<tr><td>${esc(r.name)}${r.n > 1 ? ` × ${r.n}` : ""}</td><td>${isImagi() ? esc(r.imagi) : `${r.gpTotal} gp`}</td></tr>`).join("");
  await whisper("Debrief: contract payments", `<table class="gp-table"><tr><th>Milestone</th><th>${isImagi() ? "Award" : `GP (${tierName()})`}</th></tr>${lines || "<tr><td colspan=2>Nothing earned yet.</td></tr>"}</table>${isImagi() ? "" : `<p>Total <b>${d.total} gp</b>.</p>`}
    ${row(btn(isImagi() ? "Announce the awards" : `Pay ${d.total} gp to the party`, "gp.pay", {}, "primary"), btn("Settle into the garage and the league", "gp.settle"))}`);
  await announce("The debrief", `<p>Horngrim reads the contract back, tallies what was earned, and asks each of you to name one discovery and one way someone else helped. Drawing or writing is welcome.</p><p><em>"You've identified a fault in our product. That makes you both successful contractors and commercially inconvenient witnesses."</em></p>`);
}
async function pay({ userId }) {
  requireGM(userId);
  const S = loadS(), C = S.C; if (S.paid) return whisper("Already paid", "<p>The contract has been paid.</p>");
  const s = R.standings(C), d = F.debrief(C, C.race.status === "over" ? s : null, T());
  if (isImagi()) await announce("Awards", `<ul>${d.rows.map(r => `<li><b>${esc(r.imagi)}</b> (${esc(r.name)})</li>`).join("")}</ul><p>Imagi-Nations uses narrative rewards and a normal milestone, not currency.</p>`);
  else {
    const party = partyActors(), each = party.length ? Math.floor(d.total / party.length) : 0;
    for (const a of party) { const gp = Number(a.system?.currency?.gp ?? 0); await a.update({ "system.currency.gp": gp + each }); }
    await announce("Contract payment", `<p>${d.total} gp, ${each} gp each to ${esc(party.map(a => a.name).join(", "))}.</p>`);
  }
  await withS(async S2 => { S2.paid = true; });
}
async function settle({ userId }) {
  requireGM(userId);
  const S = loadS(); if (S.settled) return whisper("Already settled", "<p>This race is already in the garage and the league.</p>");
  const C = S.C, V = getGarage() ?? await ensureGarage(); V.season ??= LG.createSeason();
  const ending = C.finale?.resolved ?? null, defect = ["reprogrammed", "shutdown"].includes(ending), people = !!C.finale?.peopleBonus;
  const entry = GR.settleRace(V, C, { defect, people, ending, title: "The Goblin Grand Prix" });
  const s = R.standings(C), rolesPlayed = Object.values(C.roles).filter(Boolean).length;
  LG.scoreRace(V.season, { venue: "goblin-grand-prix", title: "The Goblin Grand Prix", classId: C.classId, standings: s, provisional: s.provisional,
    crew: { id: "crew", team: V.crewName, stats: { engineering: C.tracks.engineering, cohesion: C.tracks.cohesion, safety: C.tracks.safety, routes: C.visited.length, detours: C.flags.detourG15 ? 1 : 0,
      rolesPlayed, sportsmanship: C.sportsmanship, newDiscoveries: LG.shelve(V.season, C.discoveries, "goblin-grand-prix").length, appliedDiscoveries: Object.keys(C.finale?.discUsed ?? {}).length, defect, people } } });
  await saveGarage(V); await withS(async S2 => { S2.settled = true; });
  const top = LG.table(V.season, "racing").slice(0, 6);
  await announce("Into the garage", `<p>The vehicle goes home with integrity <b>${V.integrity}/${entry.maxIntegrity}</b>${V.wear ? ` and chassis wear ${V.wear}` : ""}, ${V.credits} credit(s), ${V.spares} spare(s). Prestige +${entry.prestige} (${entry.why.map(w => esc(w[0])).join(", ")}): licence <b>${GR.licenceName(V)}</b>${entry.licenceUp ? " (up!)" : ""}.</p>
    <h4>Interplanar Racing Federation: Racing Championship</h4><table class="gp-table">${top.map(r => `<tr class="${r.crew ? "gp-crew" : ""}"><td>${r.place}</td><td>${esc(r.team)}</td><td>${r.score} pts</td></tr>`).join("")}</table>${row(btn("The league tables", "local.league"))}`);
}

export function registerRace() {
  registerHandler("gp.begin", begin);
  registerHandler("gp.startRace", startRace);
  registerHandler("gp.sector", sector);
  registerHandler("gp.plan", plan);
  registerHandler("gp.finish", finish);
  registerHandler("gp.pit", pit);
  registerHandler("gp.assist", assist);
  registerHandler("gp.openG18", openG18);
  registerHandler("gp.restart", restart);
  registerHandler("gp.debrief", debrief);
  registerHandler("gp.pay", pay);
  registerHandler("gp.settle", settle);
  registerHandler("gp.resolveMissing", gm(async () => { const P = loadS().C.race.pending; if (!P) return; for (const r of P.waiting) await sectorRoll({ pid: P.pid, role: r }, false); }));
  registerHandler("gp.abandonSector", gm(async () => withS(async S => { S.C.race.pending = null; })));
}
