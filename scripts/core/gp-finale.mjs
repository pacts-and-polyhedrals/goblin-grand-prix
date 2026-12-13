/**
 * The Overdrive Engine finale (Storyteller Book, part 4), as pure data. Four stations (DRIVE, COOLANT, PEOPLE,
 * PRIORITY ACCESS) each 0/2, a separate STOP fallback, three phases, the safety clock, the priority puzzle, and the
 * round-8 contingency. Combat is optional: every station is reachable without defeating the Engine.
 */
import { STATION_DISCOVERIES, trackBand } from "./gp-content.mjs";

export const STATIONS = {
  drive: { name: "DRIVE", keys: ["K1", "K2"], effect: "Ram and the shift pulse are disabled; the Engine cannot move.", stat: ["smarts", "skill"], dnd: [{ kind: "check", key: "int" }, { kind: "skill", key: "ath" }] },
  coolant: { name: "COOLANT", keys: ["K5"], effect: "Thermal Burst and the heat pulse are disabled; spawned Furnace Imps leave at the end of the round.", stat: ["smarts", "skill"], dnd: [{ kind: "check", key: "int" }, { kind: "skill", key: "arc" }] },
  people: { name: "PEOPLE", keys: ["K4"], effect: "The spectator clock stops; the evacuation is complete.", stat: ["charm", "senses"], dnd: [{ kind: "skill", key: "per" }, { kind: "skill", key: "prc" }] },
  priority: { name: "PRIORITY ACCESS", keys: ["K6"], effect: "The console accepts the priority sequence.", stat: ["smarts", "skill"], dnd: [{ kind: "skill", key: "inv" }, { kind: "check", key: "int" }] },
};
/** The evidence relations; together they admit exactly one order. */
export const PRIORITIES = { people: "Protect people", circuit: "Maintain the circuit", ingenuity: "Test ingenuity", entertain: "Entertain spectators" };
export const RELATIONS = [["people", "circuit", "P1"], ["circuit", "ingenuity", "P2"], ["ingenuity", "entertain", "P3"]];
export const FI_BY_TIER = [1, 1, 2, 2];

export function startFinale(C, { engStation = null } = {}) {
  const tr = C.tracks, s = { drive: 0, coolant: 0, people: 0, priority: 0 };
  let peopleBonus = false;
  if (C.keys.includes("K4") || tr.safety >= 5) { s.people = 2; peopleBonus = true; }
  else if (tr.safety >= 3) s.people = 1;
  if (trackBand(tr.engineering) >= 1 && engStation && s[engStation] < 1) s[engStation] = 1;
  C.finale = { round: 1, phase: 1, stations: s, stop: 0, fails: { drive: 0, coolant: 0, people: 0, priority: 0, stop: 0 }, override: {}, discUsed: {},
               clock: 0, peopleBonus, peopleBeforeClock: peopleBonus, skipPulse: tr.engineering >= 5, pulses: 0, npcAction: tr.reputation >= 5, npcUsed: false,
               titanRepair: !!C.flags.titanSaved, reroll: tr.cohesion >= 5, lanes: [], fi: 0, fiPending: 0, oeDown: false, resolved: null, wrong: [], log: [] };
  return C.finale;
}
export const complete = (F, st) => F.stations[st] >= 2;
const note = (F, t) => { F.log.push({ round: F.round, t }); return t; };

/**
 * One action at a station. how: "key" | "success" | "fail" | "discovery" | "override" | "npc".
 * Returns {ok, text, progress}.
 */
export function stationAction(C, st, how, { discovery = null } = {}) {
  const F = C.finale, S = STATIONS[st]; if (!F || !S) return { ok: false, text: "No finale is running." };
  if (F.resolved) return { ok: false, text: "The finale is over." };
  if (complete(F, st)) return { ok: false, text: `${S.name} is already complete.` };
  let add = 0, text;
  if (how === "key") {
    const k = S.keys.find(x => C.keys.includes(x)); if (!k) return { ok: false, text: `The crew has no ${S.keys.join(" or ")}.` };
    add = 2 - F.stations[st]; text = `${k} auto-completes ${S.name}.`;
  } else if (how === "discovery") {
    if (F.discUsed[st]) return { ok: false, text: `A Discovery Card has already helped at ${S.name}.` };
    const d = discovery ?? STATION_DISCOVERIES[st].find(x => C.discoveries.includes(x));
    if (!d || !STATION_DISCOVERIES[st].includes(d) || !C.discoveries.includes(d)) return { ok: false, text: `The crew needs ${STATION_DISCOVERIES[st].join(" or ")} for ${S.name}.` };
    F.discUsed[st] = d; add = 1; text = `${d} adds one step at ${S.name}.`;
  } else if (how === "success") { add = 1; text = `A successful check adds one step at ${S.name}.`; }
  else if (how === "override") {
    if (F.fails[st] < 2) return { ok: false, text: "The staff override comes after two failures at that station." };
    add = 1; text = `Staff override: one step at ${S.name}.`;
  } else if (how === "npc") {
    if (!F.npcAction || F.npcUsed) return { ok: false, text: "No NPC station action is available (Reputation 5+, once)." };
    F.npcUsed = true; add = 1; text = `A festival NPC adds one step at ${S.name}.`;
  } else if (how === "fail") { F.fails[st]++; return { ok: true, text: note(F, `No progress at ${S.name}.${F.fails[st] >= 2 ? " After two failures the staff supply a safe override: the next action adds one step." : ""}`), progress: F.stations[st] }; }
  else return { ok: false, text: "Unknown action." };
  F.stations[st] = Math.min(2, F.stations[st] + add);
  if (st === "people" && complete(F, "people") && F.clock < 3) { F.peopleBeforeClock = true; F.peopleBonus = true; }
  if (complete(F, st)) text += ` ${S.name} complete: ${S.effect}`;
  return { ok: true, text: note(F, text), progress: F.stations[st] };
}
/** The Engine's allowed attack this round. */
export function oeAttack(F) {
  if (F.oeDown) return null;
  if (F.phase === 3 && !complete(F, "priority")) return "Relay Shock";
  if (!complete(F, "drive")) return "Ram";
  if (F.phase >= 2 && !complete(F, "coolant")) return "Thermal Burst";
  if (F.phase === 3 && !complete(F, "priority")) return "Relay Shock";
  return null;
}
/** End of a round: the clock, lanes, pulse, phase change and the round-8 contingency. Returns a report. */
export function endRound(C, tier = 1) {
  const F = C.finale, rep = { round: F.round, events: [] }; if (!F || F.resolved) return rep;
  if (!complete(F, "people")) {
    F.clock = Math.min(3, F.clock + 1); rep.events.push(`Safety clock ${F.clock}/3.`);
    if (F.clock >= 3) { F.stations.people = 2; F.peopleBonus = F.peopleBeforeClock; rep.events.push("The recovery staff complete the evacuation (PEOPLE 2/2). The QA safety bonus is lost unless it was already earned."); }
  }
  if (F.phase === 1 && !complete(F, "drive")) { const lane = F.round % 2 ? "left" : "right"; F.lanes.push(lane); rep.lane = lane; rep.events.push(`The drive shifts: the ${lane} lane closes. Creatures on it step one square toward the centre or take the hazard.`); }
  if (F.phase === 2 && !complete(F, "coolant")) {
    if (F.skipPulse && F.pulses === 0) { F.pulses++; rep.events.push("Engineering 5+: the crew skips the first thermal pulse."); }
    else { F.pulses++; rep.pulse = true; rep.events.push("Thermal pulse: everyone within 2 squares of the core saves or takes hazard damage."); }
  }
  if (complete(F, "coolant") && F.fi) { rep.fiLeave = F.fi; F.fi = 0; rep.events.push("COOLANT is complete: the Furnace Imps leave."); }
  // phases: never more than one a round
  if (F.phase === 1 && (F.round >= 2 || complete(F, "drive"))) { F.phase = 2; rep.phase = 2; rep.events.push("Phase 2: heat.");
    if (!complete(F, "coolant")) { const n = FI_BY_TIER[tier - 1] ?? 1; F.fi += n; rep.spawnFI = n; rep.events.push(`${n} Furnace Imp(s) arrive.`); } }
  else if (F.phase === 2 && (F.round >= 4 || complete(F, "coolant"))) { F.phase = 3; rep.phase = 3; rep.events.push("Phase 3: conflicting priorities."); }
  if (F.round >= 8 && !F.resolved) { F.resolved = "retreat"; rep.retreat = true; rep.events.push("Round 8: the emergency marshals isolate the power and call the retreat."); }
  F.round++;
  note(F, rep.events.join(" "));
  return rep;
}
/** Enter a priority order (array of PRIORITIES keys). Returns {ok, violated:[a,b,P]}. */
export function enterPriority(C, order) {
  const F = C.finale; if (!F || F.resolved) return { ok: false, text: "No finale is running." };
  for (const st of Object.keys(STATIONS)) if (!complete(F, st)) return { ok: false, text: "The console accepts the sequence only once DRIVE, COOLANT, PEOPLE and PRIORITY ACCESS are complete." };
  for (const [a, b, p] of RELATIONS) if (order.indexOf(a) > order.indexOf(b)) { F.wrong.push(order); return { ok: false, violated: [a, b, p], text: note(F, `The panel flashes: ${PRIORITIES[a]} must come before ${PRIORITIES[b]} (${p}). No harm done; try again.`) }; }
  F.resolved = "reprogrammed";
  return { ok: true, text: note(F, "The Engine accepts: Protect people → Maintain the circuit → Test ingenuity → Entertain spectators. It is safely reprogrammed.") };
}
export const stopReady = F => complete(F, "drive") && complete(F, "coolant") && complete(F, "people");
/** STOP: how "k3" | "success" | "fail". The safe shutdown, or (after the Engine is down) securing the venue. */
export function stopAction(C, how) {
  const F = C.finale; if (!F || F.resolved) return { ok: false, text: "No finale is running." };
  if (!stopReady(F)) return { ok: false, text: "STOP needs DRIVE, COOLANT and PEOPLE complete first: secure the venue." };
  if (F.oeDown) { F.resolved = "destroyed"; return { ok: true, text: note(F, "The venue is secured and the wreck is shut down. The prototype is lost, but everyone is safe.") }; }
  if (how === "k3") { if (!C.keys.includes("K3")) return { ok: false, text: "The crew has no K3 Brake Governor." }; F.resolved = "shutdown"; return { ok: true, text: note(F, "K3: the Brake Governor engages STOP. The Engine shuts down safely.") }; }
  if (how === "success") { F.stop++; if (F.stop >= 2) { F.resolved = "shutdown"; return { ok: true, text: note(F, "Two successful checks at STOP: the Engine shuts down safely.") }; } return { ok: true, text: note(F, "One of two checks made at STOP.") }; }
  F.fails.stop++; return { ok: true, text: note(F, "No progress at STOP.") };
}
/** The Engine reaches 0 Health/HP: it stops attacking, but residual heat, motion and people still need securing. */
export function engineDown(C) { const F = C.finale; if (!F || F.oeDown) return false; F.oeDown = true; note(F, "The Engine is down: it stops attacking. Secure DRIVE, COOLANT and PEOPLE, then one STOP action."); return true; }

export const ENDINGS = {
  reprogrammed: { name: "Reprogrammed", text: "Rivetta inspects, Grindle verifies the priorities. An official restart of lap 3 on repaired faces is possible." },
  shutdown: { name: "Safe shutdown", text: "The festival becomes an exhibition: provisional standings only." },
  destroyed: { name: "Destroyed / contained", text: "The prototype is lost and public safety restored; no restart." },
  retreat: { name: "Emergency retreat", text: "Staff isolate the power; the test report and the repairs become a future quest." },
};

/* ------------------------------------------------------------------ the debrief (Storyteller Book, part 5) */
export const MILESTONES = [
  { id: "cert", name: "Certification G03–G05", gp: 50, imagi: "Certified tester badge", test: C => ["certG03", "certG04", "certG05"].every(f => C.flags[f]) },
  { id: "inspect", name: "Inspect one route per sector", gp: 50, imagi: "Route map archive", test: C => [["G09", "G10"], ["G11", "G13"], ["G14", "G16"]].every(p => p.some(r => C.visited.includes(r))) },
  { id: "dept", name: "Department assistance (G02, G06, G07, G15)", gp: 25, per: true, cap: 100, imagi: "One commendation per job",
    count: C => ["dept-G02", "dept-G06", "dept-G07", "dept-G15"].filter(f => C.flags[f] || (f === "dept-G02" && Object.keys(C.awards).some(a => a.startsWith("G02")))).length },
  { id: "complete", name: "Complete the official race, or all three emergency sectors", gp: 100, imagi: "Crew trophy of completion", test: C => C.race.status === "over" || C.race.ledger.some(e => e.emergency && e.sector === "C") || C.race.ledger.filter(e => e.official).length >= 6 },
  { id: "defect", name: "Identify the defect and resolve it safely", gp: 150, imagi: "Upgrade schematic", test: C => ["reprogrammed", "shutdown"].includes(C.finale?.resolved) },
  { id: "people", name: "Complete PEOPLE before the clock reaches 3", gp: 150, imagi: "Safety commendation", test: C => !!C.finale?.peopleBonus },
  { id: "win", name: "Win the completed official race", gp: 200, imagi: "Grand Prix trophy", test: (C, s) => !!s && !s.provisional && s.rows.find(r => r.crew)?.place === 1 },
];
export const GP_MULT = [1, 3, 8, 20];
export function debrief(C, standings, tier = 1) {
  const out = [];
  for (const m of MILESTONES) {
    if (m.per) { const n = m.count(C); if (n) out.push({ ...m, n, gpTotal: Math.min(m.cap, m.gp * n) * GP_MULT[tier - 1] }); continue; }
    if (m.test(C, standings)) out.push({ ...m, n: 1, gpTotal: m.gp * GP_MULT[tier - 1] });
  }
  return { rows: out, total: out.reduce((n, r) => n + r.gpTotal, 0) };
}
