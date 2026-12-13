/** The Overdrive Engine finale on the table: stations, STOP, the priority console, rounds, phases, imps, pulses, lanes. */
import { MID, tier, story, isImagi } from "../config.mjs";
import * as F from "../core/gp-finale.mjs";
import { ROOMS } from "../core/gp-data.mjs";
import { registerHandler, requireGM } from "./net.mjs";
import { loadS, withS } from "./state.mjs";
import { esc, btn, row, whisper, announce, partyActors } from "./util.mjs";
import { askRoll } from "./checks.mjs";
import { spawnFI, removeFI, closeLane } from "./tactical.mjs";
import { thermalPulse, laneCaught } from "./hazards.mjs";
import { finaleEnded } from "./race.mjs";

const gm = fn => async data => { requireGM(data.userId); return fn(data); };
export function finaleStatus(C) {
  const Fi = C.finale; if (!Fi) return "";
  const pip = n => "●".repeat(n) + "○".repeat(2 - n);
  return `<div class="gp-dash"><span>Round <b>${Fi.round}</b> · phase <b>${Fi.phase}</b></span><span>Safety clock <b>${Fi.clock}/3</b></span>${Object.entries(F.STATIONS).map(([k, s]) => `<span>${s.name} <b>${pip(Fi.stations[k])}</b></span>`).join("")}<span>STOP <b>${Fi.stop}/2</b></span><span>Engine attack: <b>${esc(F.oeAttack(Fi) ?? "none")}</b></span></div>`;
}
async function start({ engStation = null }) {
  if (loadS().C.finale) return whisper("The finale", "<p>The finale is already running.</p>");
  await withS(async S => { F.startFinale(S.C, { engStation }); });
  const C = loadS().C;
  await announce("The Overdrive Engine", `<p>The enormous Engine lurches on its industrial chassis. Three consoles glow: DRIVE, COOLANT and PRIORITY. A fourth sign flashes: AUDIENCE EXCITEMENT BELOW TARGET.</p><p>Make the venue safe: stabilise the drive, cool the core, protect the people, and set the priorities, or shut it down. Fighting it is optional.</p>${finaleStatus(C)}`);
  return whisper("Finale: how it runs", `<p>Station actions: an adjacent hero spends one action. The right key completes a station; otherwise a successful check (Smarts/Skill, People: Charm/Senses) adds one step; a relevant Discovery Card adds one step once per station; after two failures the staff override adds one. The panel has every button.</p>${C.finale.peopleBonus ? "<p>PEOPLE begins complete (K4 or Safety 5+).</p>" : ""}`);
}
async function station({ st, how }) {
  let r; await withS(async S => { r = F.stationAction(S.C, st, how); });
  if (!r.ok) return whisper("Not possible", `<p>${esc(r.text)}</p>`);
  const C = loadS().C;
  await announce(`Finale: ${F.STATIONS[st].name}`, `<p>${esc(r.text)}</p>${finaleStatus(C)}`);
  if (st === "coolant" && F.complete(C.finale, "coolant") && C.finale.fi) { /* imps leave at the end of the round */ }
  if (Object.keys(F.STATIONS).every(k => F.complete(C.finale, k))) await whisper("The console is ready", `<p>All four stations are complete: one action at the priority console enters the order.</p>${row(btn("Enter the priority order", "local.priority", {}, "primary"))}`);
  else if (F.stopReady(C.finale)) await whisper("STOP is available", `<p>DRIVE, COOLANT and PEOPLE are complete: STOP shuts the Engine down safely (K3 in one action, or two successful checks).</p>`);
}
/** Ask a hero to make a station or STOP check. */
async function ask({ st, actorId }) {
  const S = loadS(), c = ROOMS.G18.tiers[(story() ? 1 : tier()) - 1], def = st === "stop" ? { name: "STOP", stat: ["smarts", "skill"], dnd: [{ kind: "check", key: "int" }] } : F.STATIONS[st];
  return askRoll({ title: `Finale: ${def.name}`, text: "One action at the station.", actorId, imagi: { stats: def.stat, mod: c.imagi }, dnd: { options: def.dnd, dc: c.dc }, purpose: { type: st === "stop" ? "stop" : "station", st } });
}
export async function stationResult(purpose, ok) {
  if (purpose.type === "stop") return stop({ how: ok ? "success" : "fail" });
  return station({ st: purpose.st, how: ok ? "success" : "fail" });
}
async function stop({ how }) {
  let r; await withS(async S => { r = F.stopAction(S.C, how); });
  if (!r.ok) return whisper("Not possible", `<p>${esc(r.text)}</p>`);
  await announce("Finale: STOP", `<p>${esc(r.text)}</p>${finaleStatus(loadS().C)}`);
  if (loadS().C.finale.resolved) return finaleEnded();
}
async function priority({ order }) {
  let r; await withS(async S => { r = F.enterPriority(S.C, order); });
  await announce("The priority console", `<p>${esc(r.text)}</p>`);
  if (r.ok) return finaleEnded();
}
async function down() { let ok; await withS(async S => { ok = F.engineDown(S.C); }); if (ok) await announce("The Engine stops attacking", "<p>Its core stutters and its arms fall still. But residual heat, motion and people still need securing: DRIVE, COOLANT and PEOPLE, then one STOP action.</p>"); }
let lastRound = 0;
export async function endRound({ round = null } = {}) {
  const S0 = loadS(); if (!S0?.C?.finale || S0.C.finale.resolved) return;
  if (round != null && round <= lastRound) return; if (round != null) lastRound = round;
  let rep; await withS(async S => { rep = F.endRound(S.C, story() ? 1 : tier()); });
  const C = loadS().C;
  await announce(`End of round ${rep.round}`, `<ul>${rep.events.map(e => `<li>${esc(e)}</li>`).join("")}</ul>${finaleStatus(C)}`);
  if (rep.lane) { const caught = await closeLane(rep.lane); await laneCaught(caught, rep.lane); }
  if (rep.pulse) await thermalPulse();
  if (rep.spawnFI) await spawnFI(rep.spawnFI);
  if (rep.fiLeave) await removeFI();
  if (rep.retreat) return finaleEnded();
}
export function registerFinale() {
  registerHandler("gp.finaleStart", gm(start));
  registerHandler("gp.station", gm(station));
  registerHandler("gp.stationAsk", gm(ask));
  registerHandler("gp.stop", gm(stop));
  registerHandler("gp.priority", gm(priority));
  registerHandler("gp.engineDown", gm(down));
  registerHandler("gp.endRound", gm(() => endRound()));
  registerHandler("gp.combatRound", async ({ round }) => endRound({ round }));
}
