/**
 * The Amazing Mazes race engine, as pure data. No Foundry calls live here, so every rule can be tested in Node.
 *
 * The engine knows how a racing labyrinth runs (Racing Handbook, AM-025): a lap is a chain of sectors; each sector forks
 * into branches whose faces change every lap; the crew declares a pace, each role acts once, a handling test is made only
 * above the effective safe pace; heat, integrity, boosts and spares are tracked; time is
 *     max(1, base + (3 − pace) + delays − discounts),  discounts capped at 2;
 * the pits come after the last sector; rivals run to a printed timetable; a red flag can freeze the race.
 *
 * It knows NO vehicles, teams, circuits or keys of its own. Each location registers its content in REG (as maze-core
 * does for tiles): the parts its vehicles are built from, its gadgets and keystones, its crew roles, its rivals and their
 * timetable, its sectors and route faces. The Goblin Grand Prix does this in gp-content.mjs; the next location brings
 * different vehicles and different competitors through the same registry.
 *
 * Effects are declarative tags that parts, keys and gadgets carry; the engine understands the vocabulary below.
 *   part:   power, handling, integrity, heat (per Push), heatCap, tyre {surfaces, handling}
 *   flags:  ignoreFirstDamageRace, firstPitRepairBonus, lapStartBoost, autoTuneLap, stabiliserLap, pitRepairBonus,
 *           springs {surfaces}, safeBonus {routes, n, max, group, needsAction?}, boostDouble {when:[{route, surface?}]},
 *           windRace (ignore the first checkpoint wind penalty of the race), powerMin
 *   keys:   skipTestLap, cancelFailLap, coolLap, safeBonus, autoSpecial {routes}, shortcutLap {routes}
 *   gadget: cancelDamage, handlingBonus, cancelCheckpoint {checkpoints}, boostHeat, restore, cancelBlocked, combat
 */
export const REG = {
  id: "location", title: "", TIERS: ["Bronze", "Silver", "Gold", "Platinum"],
  BASE: { power: 2, handling: 2, heatCap: 4, maxBoost: 2, credits: 6, spares: 2, discountCap: 2, bonusCap: 2, minTime: 1 },
  /**
   * Vehicle classes, one per tier of play: each brings its own parts (the vehicles) and its own rival field. When the
   * crew levels up, the garage promotes it to the next class: new vehicles, new competitors.
   *   { id: { name, tier, vehicle, PARTS: {chassis, engine, tyres, upgrade}, EXCLUSIVE, DEFAULT_KART, RIVALS } }
   */
  CLASSES: {}, CLASS_ORDER: [],
  GADGETS: {}, MAX_GADGETS: 2, STARTER_GADGETS: [], KEYS: {}, ROLES: {}, ROLE_ORDER: [],
  SECTORS: [], ROUTES: {}, ROOMS: {}, TRACKS: {}, TRACK_MAX: 6,
  LAPS: { official: 2, total: 3, redFlag: null },          // redFlag: { lap, after: sectorId }
  PIT: { cool: 1, repair: 1, repairRestores: 2, replace: 4 },
  hooks: {},                                                // location rules: effSafe, special, checkpoint, onSector, ...
};
export const PACE = { 1: { name: "Cautious", add: 2 }, 2: { name: "Steady", add: 1 }, 3: { name: "Push", add: 0 } };
export const classOf = C => REG.CLASSES[C?.classId] ?? REG.CLASSES[REG.CLASS_ORDER[0]];
export const classForTier = tier => REG.CLASS_ORDER.find(id => REG.CLASSES[id].tier === tier) ?? REG.CLASS_ORDER[0];
/** The class's field. In replay, each race deals the printed timetables (and who stalls under the red flag) to the teams afresh. */
export const rivalsOf = C => (classOf(C)?.RIVALS ?? []).map(r => (C?.deal?.[r.id] != null && REG.PROFILES?.[C.deal[r.id]] ? { ...r, ...REG.PROFILES[C.deal[r.id]], profile: C.deal[r.id] } : r));
export function dealTimetables(C) {
  const rng = rngOf(C), ids = (classOf(C)?.RIVALS ?? []).map(r => r.id), prof = ids.map((_, i) => i);
  for (let i = prof.length - 1; i > 0; i--) { const j = rng.int(i + 1); [prof[i], prof[j]] = [prof[j], prof[i]]; }
  rng.save(); C.deal = Object.fromEntries(ids.map((id, i) => [id, prof[i]])); return C.deal;
}
const H = (name, ...a) => (REG.hooks[name] ? REG.hooks[name](...a) : undefined);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

/* ------------------------------------------------------------------ random */
export function makeRng(seed = Date.now()) {
  let s = (Number(seed) >>> 0) || 1;
  const next = () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; };
  return { next, int: n => Math.floor(next() * n), die: n => 1 + Math.floor(next() * n), get seed() { return s; } };
}
export function rngOf(C) { const r = makeRng(C.rng); return { ...r, save: () => { C.rng = r.seed; } }; }

/* ------------------------------------------------------------------ the race state */
export function createRace({ seed = Date.now(), partySize = 5, classId = REG.CLASS_ORDER[0] } = {}) {
  const B = REG.BASE, K = REG.CLASSES[classId];
  const C = {
    version: 1, location: REG.id, seed, rng: seed || 1, partySize, classId,
    kart: { ...structuredClone(K.DEFAULT_KART), owned: [], heat: 0, boost: 0, integrity: 0 },
    credits: { base: B.credits, earned: 0, spent: 0 }, spares: B.spares, gadgets: [], keys: [], discoveries: [], evidence: {},
    roles: Object.fromEntries(REG.ROLE_ORDER.map(r => [r, null])), inspectors: false,
    tracks: Object.fromEntries(Object.keys(REG.TRACKS).map(k => [k, 0])), awards: {}, sportsmanship: 0, prepTicks: 0,
    race: { status: "prep", lap: 0, sector: null, at: REG.SECTORS[0]?.fork ?? null, started: false, ledger: [], laps: {}, pits: {},
            frozen: null, restart: false, usage: {}, raceUsage: {}, pending: null, rehearsal: null },
    faces: {}, rivals: Object.fromEntries(K.RIVALS.map(r => [r.id, { status: "running", assisted: false }])),
    visited: [], done: {}, flags: {}, log: [],
  };
  for (const s of REG.SECTORS) C.faces[s.id] = { 1: s.routes[0], 2: s.routes[1] };
  C.puzzles = {};
  fitKart(C, C.kart, { free: true });
  C.kart.integrity = kartStats(C).intMax;
  return C;
}
/** Bring the garage's vehicle into this race: its class, the parts it owns and fits, its damage, its credits and spares. */
export function fromGarage(C, V) {
  if (!V) return C;
  C.classId = V.classId in REG.CLASSES ? V.classId : C.classId;
  C.garageOwned = [...(V.owned ?? [])];
  C.kart = { ...C.kart, ...structuredClone(V.kart ?? {}), owned: [], heat: 0, boost: 0, wear: V.wear ?? 0 };
  if (!fitKart(C, C.kart, { free: true }).ok) { C.kart = { ...structuredClone(classOf(C).DEFAULT_KART), owned: [], heat: 0, boost: 0 }; fitKart(C, C.kart, { free: true }); }
  const max = kartStats(C).intMax;
  C.kart.integrity = clamp(V.integrity ?? max, 0, max); C.carriedDamage = C.kart.integrity < max;
  C.credits.earned += V.credits ?? 0; C.spares += V.spares ?? 0;
  C.gadgets = [...(V.gadgets ?? [])].slice(0, REG.MAX_GADGETS);
  C.rivals = Object.fromEntries(rivalsOf(C).map(r => [r.id, { status: "running", assisted: false }]));
  log(C, "garage", { classId: C.classId, integrity: C.kart.integrity });
  return C;
}
export const log = (C, t, data = {}) => { C.log.push({ t, ...data }); if (C.log.length > 400) C.log = C.log.slice(-400); };

/* ------------------------------------------------------------------ the vehicle */
export const partOf = (C, slot, id) => classOf(C)?.PARTS?.[slot]?.[id] ?? null;
export function equipped(k, C) {
  return [["chassis", k.chassis], ["engine", k.engine], ["tyres", k.tyres], ...(k.upgrades ?? []).map(u => ["upgrade", u])]
    .map(([s, id]) => ({ slot: s, id, p: partOf(C, s, id) })).filter(x => x.p);
}
export const hasFlag = (C, f) => equipped(C.kart, C).some(x => x.p.flags?.[f]);
export const flagOf = (C, f) => equipped(C.kart, C).map(x => x.p.flags?.[f]).filter(Boolean);
export const hasKey = (C, k) => C.keys.includes(k);
export const keyFlag = (C, f) => C.keys.map(k => REG.KEYS[k]?.flags?.[f] ? { key: k, v: REG.KEYS[k].flags[f] } : null).filter(Boolean);
export const creditsLeft = C => C.credits.base + C.credits.earned - C.credits.spent;

/** The vehicle's ratings, for a surface (tyre handling counts only on a compatible surface). */
export function kartStats(C, surface = null) {
  const B = REG.BASE, eq = equipped(C.kart, C);
  let power = B.power, handling = B.handling, intMax = 0, heatCap = B.heatCap, heat = 1, powerMin = 0, tyre = 0;
  for (const { slot, p } of eq) {
    power += p.power ?? 0; heatCap += p.heatCap ?? 0; intMax += p.integrity ?? 0;
    if (slot === "tyres") { if (surface && (p.surfaces ?? []).includes(surface)) tyre = p.handling ?? 0; }
    else handling += p.handling ?? 0;
    if (slot === "engine") heat = p.heat ?? heat;
    if (p.flags?.powerMin) powerMin = Math.max(powerMin, p.flags.powerMin);
  }
  if (powerMin) power = Math.max(powerMin, power);
  intMax = Math.max(2, intMax - (C.kart.wear ?? 0));                  // chassis wear from breakdowns, until it is overhauled
  const H2 = handling + tyre;
  return { power, handling: H2, hBonus: H2 >= 4 ? 2 : H2 === 3 ? 1 : 0, intMax, heatCap, heatPerPush: heat, maxSpend: power >= 4 ? 2 : 1, tyre };
}
export function kartCost(C, k) { return equipped(k, C).reduce((n, x) => n + (x.p.cost ?? 0), 0); }
/**
 * Fit parts to the vehicle. Before the race starts parts can be swapped freely (the cost is recalculated); after it,
 * parts already bought can be refitted for free and only new parts cost credits ("no refunds after the race begins").
 * Returns {ok, error, cost}.
 */
export function fitKart(C, k, { free = false } = {}) {
  for (const s of ["chassis", "engine", "tyres"]) if (!partOf(C, s, k[s])) return { ok: false, error: `Choose a ${s}.` };
  const ups = [...new Set(k.upgrades ?? [])];
  for (const u of ups) if (!partOf(C, "upgrade", u)) return { ok: false, error: `Unknown upgrade ${u}.` };
  for (const grp of classOf(C).EXCLUSIVE ?? []) if (grp.filter(g => ups.includes(g)).length > 1) return { ok: false, error: `Choose one of ${grp.map(g => partOf(C, "upgrade", g).name).join(" or ")}, not both.` };
  const want = { chassis: k.chassis, engine: k.engine, tyres: k.tyres, upgrades: ups };
  const items = equipped(want, C).map(x => `${x.slot}:${x.id}`);
  // parts the garage already owns (from earlier races) are always free to fit; before the start, this race's purchases can be undone
  const owned = new Set([...(C.garageOwned ?? []), ...(C.race.started ? C.kart.owned : [])]);
  const priced = equipped(want, C).filter(x => !owned.has(`${x.slot}:${x.id}`)).reduce((n, x) => n + (x.p.cost ?? 0), 0);
  let cost;
  if (free) cost = 0;
  else if (!C.race.started) cost = priced - C.credits.spent;
  else cost = priced;
  if (cost > creditsLeft(C)) return { ok: false, error: `That costs ${cost} more credit(s); the crew has ${creditsLeft(C)}.` };
  const before = kartStats(C).intMax;
  Object.assign(C.kart, want);
  C.credits.spent += cost;
  C.kart.owned = C.race.started ? [...new Set([...C.kart.owned, ...items])] : items;
  const after = kartStats(C).intMax;
  if (!C.race.started && !C.carriedDamage) C.kart.integrity = after;
  else if (!C.race.started) C.kart.integrity = clamp(C.kart.integrity + Math.max(0, after - before), 0, after);
  else C.kart.integrity = clamp(C.kart.integrity + Math.max(0, after - before), 0, after);
  C.kart.boost = clamp(C.kart.boost, 0, REG.BASE.maxBoost);
  log(C, "fit", { kart: want, cost });
  return { ok: true, cost };
}

/* ------------------------------------------------------------------ crew, tracks, awards */
export function setRole(C, role, actorId) { if (!(role in C.roles)) return false; for (const r of Object.keys(C.roles)) if (actorId && C.roles[r] === actorId && r !== role) C.roles[r] = null; C.roles[role] = actorId || null; return true; }
export const isNPC = (C, role) => !C.roles[role];
export function bumpTrack(C, track, n) { if (!(track in C.tracks)) return 0; const was = C.tracks[track]; C.tracks[track] = clamp(was + n, 0, REG.TRACK_MAX); return C.tracks[track] - was; }
/** An award listed by a room ("once each"). Returns false if it was already given. */
export function award(C, a) {
  if (C.awards[a.id]) return false;
  C.awards[a.id] = true;
  for (const [t, n] of Object.entries(a.tracks ?? {})) bumpTrack(C, t, n);
  log(C, "award", { id: a.id });
  return true;
}
export function addGadget(C, g) {
  if (!REG.GADGETS[g]) return { ok: false, error: "Unknown gadget." };
  C.gadgets.push(g);
  const over = C.gadgets.length > REG.MAX_GADGETS;
  return { ok: true, over };                                  // the crew chooses which to keep when over the limit
}
export function dropGadget(C, g) { const i = C.gadgets.indexOf(g); if (i < 0) return false; C.gadgets.splice(i, 1); return true; }
export function addKey(C, k) { if (!REG.KEYS[k] || C.keys.includes(k)) return false; C.keys.push(k); C.keys.sort(); return true; }

/* ------------------------------------------------------------------ laps and faces */
export const sectorDef = id => REG.SECTORS.find(s => s.id === id);
export const sectorIndex = id => REG.SECTORS.findIndex(s => s.id === id);
/** Which printed lap face a route shows: the restart runs on the repaired lap-1 faces. */
export const faceLap = C => (C.race.restart ? 1 : clamp(C.race.lap || 1, 1, REG.LAPS.total));
export function face(C, route) { const r = REG.ROUTES[route]; return r ? r.laps[faceLap(C) - 1] : null; }
export const emergency = C => C.race.status === "emergency";
export const timed = C => ["racing", "restart"].includes(C.race.status) && !C.inspectors;

/** The effective safe pace of a route this lap, after keys, parts and the crew's earlier work. */
export function effSafe(C, route, plan = {}) {
  const f = face(C, route); if (!f) return 1;
  let safe = H("effSafe", C, route, f.safe, plan) ?? f.safe;
  // safe-pace bonuses: parts and keys of the same group do not stack
  const groups = {};
  const consider = (b, src) => {
    if (!b.routes?.includes(route)) return;
    if (b.needsAction && plan.actions?.[b.needsAction.role] !== b.needsAction.action) return;
    const g = b.group ?? src; if (!groups[g] || groups[g].n < b.n) groups[g] = { n: b.n, max: b.max ?? 3 };
  };
  for (const b of flagOf(C, "safeBonus")) consider(b, "part");
  for (const { v } of keyFlag(C, "safeBonus")) consider(v, "key");
  for (const g of Object.values(groups)) safe = Math.max(safe, Math.min(g.max, safe + g.n));
  return clamp(safe, 1, 3);
}
export function startRace(C) {
  if (C.race.started) return false;
  C.race.started = true; C.race.status = "racing"; C.race.lap = 0;
  C.kart.integrity = clamp(C.kart.integrity || kartStats(C).intMax, 0, kartStats(C).intMax);
  H("onRaceStart", C);
  startLap(C, 1);
  log(C, "race");
  return true;
}
/** Begin a lap: per-lap usage resets, faces change (the swaps are the caller's to animate), lap-start effects. */
export function startLap(C, lap) {
  C.race.lap = lap; C.race.sector = REG.SECTORS[0].id; C.race.at = REG.SECTORS[0].fork; C.race.usage = {};
  if (flagOf(C, "lapStartBoost").length && C.kart.boost === 0) { C.kart.boost = 1; C.race.usage.lapStartBoost = true; }
  H("onLapStart", C, lap);
  log(C, "lap", { lap, restart: !!C.race.restart });
}
/** At the start of a new lap (back at the pits) each sector's two branches may swap slots; labels travel with them. */
export function rollSwaps(C, { occupied = () => false, chance = 0.5 } = {}) {
  const rng = rngOf(C), out = [];
  for (const s of REG.SECTORS) {
    if (rng.next() >= chance) continue;
    const f = C.faces[s.id];
    if (occupied(s.id, 1) || occupied(s.id, 2)) { out.push({ sector: s.id, held: true }); continue; }   // never move an occupied tile
    C.faces[s.id] = { 1: f[2], 2: f[1] };
    out.push({ sector: s.id, swapped: true, slot1: f[2], slot2: f[1] });
  }
  rng.save();
  return out;
}

/* ------------------------------------------------------------------ one sector */
/** The rolls a plan needs, in two waves: the crew's support actions, then (with their bonuses) the handling test. */
export function rollsFor(C, plan) {
  const route = plan.route, f = face(C, route), out = [];
  const act = plan.actions ?? {}, npc = r => isNPC(C, r);
  const need = (role, action, label) => out.push({ role, action, label, wave: 1 });
  if (!emergency(C)) {
    for (const role of REG.ROLE_ORDER) {
      const a = act[role]; if (!a || npc(role)) continue;
      const def = REG.ROLES[role]?.actions?.[a]; if (!def) continue;
      if (def.roll === false) continue;
      if (def.auto && def.auto(C, plan)) continue;
      if (role === "driver") continue;                   // the driver's roll is the handling test or the safe line, below
      need(role, a, def.name);
    }
  }
  const test = handlingNeeded(C, plan);
  if (test) out.push({ role: "driver", action: "handling", label: "Handling test", wave: 2, test: true });
  else if (act.driver === "line" && !npc("driver") && !C.race.usage.driverLine && !emergency(C)) out.push({ role: "driver", action: "line", label: "Hold the safe line", wave: 2 });
  return out.map(r => ({ ...r, route, surface: f?.surface }));
}
export function handlingNeeded(C, plan) {
  if (emergency(C)) return false;
  if (plan.puzzleSafe) return false;
  if (plan.pace <= effSafe(C, plan.route, plan)) return false;
  if (plan.useK1 && keyFlag(C, "skipTestLap").length && !C.race.usage.skipTest) return false;
  return true;
}
/** The handling bonus (vehicle, Guide, Coordinate, gadgets), capped. `results` are the support rolls so far. */
export function handlingBonus(C, plan, results = {}) {
  const f = face(C, plan.route), s = kartStats(C, f?.surface), parts = [];
  if (s.hBonus) parts.push(["Vehicle handling", s.hBonus]);
  const act = plan.actions ?? {};
  const guide = act.navigator === "guide" && !isNPC(C, "navigator") && results.navigator === true;
  if (guide) parts.push(["Guide", 1]);
  if (act.strategist === "coordinate" && !isNPC(C, "strategist") && results.strategist === true) parts.push(["Coordinate", 1]);
  else if (isNPC(C, "strategist") && !guide) parts.push(["Strategist (crew default)", 1]);
  for (const g of plan.gadgets ?? []) { const b = REG.GADGETS[g]?.effect?.handlingBonus; if (b && C.gadgets.includes(g)) parts.push([REG.GADGETS[g].name, b]); }
  const raw = parts.reduce((n, p) => n + p[1], 0);
  return { bonus: Math.min(REG.BASE.bonusCap, raw), raw, parts };
}
/** Check a plan before any roll: pace, boosts, gadgets and keys must be allowed. Returns an error string or null. */
export function validatePlan(C, plan) {
  const s = sectorDef(C.race.sector); if (!s) return "No sector is being run.";
  if (!s.routes.includes(plan.route)) return "Choose one of this sector's branches.";
  if (emergency(C)) { if (plan.pace !== 1) return "Under the red flag the crew moves at marshal pace (Cautious)."; }
  if (![1, 2, 3].includes(plan.pace)) return "Choose a pace.";
  const st = kartStats(C, face(C, plan.route)?.surface);
  if ((plan.boosts ?? 0) > Math.min(st.maxSpend, C.kart.boost + (plan.gadgets?.includes("booster") ? 1 : 0))) return `The vehicle can spend at most ${st.maxSpend} boost(s) a sector, and only boosts it holds.`;
  for (const g of plan.gadgets ?? []) if (!C.gadgets.includes(g)) return `The crew has no ${REG.GADGETS[g]?.name ?? g}.`;
  const used = new Set(); for (const [role, a] of Object.entries(plan.actions ?? {})) { if (!a) continue; const def = REG.ROLES[role]?.actions?.[a]; if (!def) return `${role} cannot ${a}.`;
    if (def.when && !def.when(C, plan)) return `${REG.ROLES[role].name}: ${def.name} isn't possible here (${def.whenText ?? "not this sector"}).`;
    const tag = `${role}:${a}`; if (used.has(tag)) return "The same action cannot be repeated within a sector."; used.add(tag); }
  return null;
}
/**
 * Work out a sector from its plan, the roll results ({role: true|false}, driver under "driver") and the stops the
 * Storyteller recorded ({checkpoint, special, footStop, detour, wrongGate}). Pure: returns the result without changing C.
 */
export function computeSector(C, plan, results = {}, stops = {}) {
  const route = plan.route, f = face(C, route), room = REG.ROOMS[route], t = (plan.tier ?? 1) - 1;
  const cfg = room?.tiers?.[t] ?? { kart: 0 }, sec = sectorDef(C.race.sector), st = kartStats(C, f.surface);
  const usage = { ...C.race.usage }, raceUsage = { ...C.race.raceUsage }, act = plan.actions ?? {}, npc = r => isNPC(C, r);
  const delays = [], discounts = [], notes = [], k = { ...C.kart }, gadgetsUsed = [];
  let spares = C.spares, sportsmanship = 0;
  const em = emergency(C), safe = effSafe(C, route, plan);
  const useGadget = g => { if (plan.gadgets?.includes(g) && C.gadgets.includes(g) && !gadgetsUsed.includes(g)) { gadgetsUsed.push(g); return true; } return false; };
  const ok = role => results[role] === true;
  if (em) notes.push("Red flag: marshal pace, no times counted.");

  // gadgets that act first
  if (useGadget("booster")) { k.boost = Math.min(REG.BASE.maxBoost, k.boost + 1); k.heat += 1; notes.push("Spark Booster: +1 boost, +1 heat."); }
  // the crew's actions, cooling before heating
  if (!em) {
    if (npc("engineer")) { if (k.heat > 0) { k.heat -= 1; notes.push("Engineer (crew default) cools 1 heat."); } }
    else if (act.engineer === "cool") { if (ok("engineer")) { const c = Math.min(2, k.heat); k.heat -= c; notes.push(`Engineer cools ${c} heat.`); } else notes.push("Engineer's cooling fails."); }
    else if (act.engineer === "tune") {
      const auto = flagOf(C, "autoTuneLap").length && !usage.autoTune;
      if (auto) usage.autoTune = true;
      if (auto || ok("engineer")) { k.boost = Math.min(REG.BASE.maxBoost, k.boost + 1); notes.push(`Engineer tunes: +1 boost${auto ? " (automatic once a lap)" : ""}.`); }
      else notes.push("Engineer's tune fails: no boost.");
    }
  }
  // the handling test
  const test = handlingNeeded(C, plan), hb = handlingBonus(C, plan, results);
  let failedHandling = false, damage = 0, extraHeat = 0;
  if (!test && plan.useK1 && plan.pace > safe && !plan.puzzleSafe && !em) { usage.skipTest = true; notes.push(`${REG.KEYS.K1?.name ?? "Key"}: the excess-pace test is ignored.`); }
  if (test) {
    if (results.driver === true) notes.push(`Handling test passed (+${hb.bonus}).`);
    else {
      failedHandling = true;
      const cancel = keyFlag(C, "cancelFailLap")[0];
      if (cancel && plan.useK3 !== false && !usage.cancelFail) { usage.cancelFail = true; notes.push(`Handling test failed; ${REG.KEYS[cancel.key].name} cancels the time and damage.`); failedHandling = "cancelled"; }
      else {
        if (flagOf(C, "stabiliserLap").length && !usage.stabiliser && plan.useStabiliser !== false) { usage.stabiliser = true; notes.push("Handling test failed; the stabiliser saves the time (damage still applies)."); }
        else delays.push(["Failed handling", 2]);
        damage += plan.story ? Math.min(1, cfg.kart) : cfg.kart;        // Story Mode: integrity loss at most 1
        extraHeat += H("failHeat", C, route) ?? 0;
      }
    }
  }
  // the safe line (no test needed): one saved tick a lap
  if (!test && !em && act.driver === "line" && !npc("driver") && !usage.driverLine && ok("driver")) { usage.driverLine = true; discounts.push(["Driver holds the safe line", 1]); }
  // navigation discounts
  if (!em && act.navigator === "guide" && !npc("navigator") && ok("navigator")) {
    const d = H("guideDiscount", C, route); if (d && !usage.navSave) { usage.navSave = true; discounts.push([d.label, d.n]); }
  }
  if (!em && act.navigator === "shortcut") {
    const sc = keyFlag(C, "shortcutLap").find(x => x.v.routes.includes(route));
    if (sc && !usage.shortcut) { usage.shortcut = true; discounts.push([`${REG.KEYS[sc.key].name}: controlled shortcut`, 1]); }
  }
  if (!em && act.strategist === "plan" && !npc("strategist") && !usage.stratPlan && ok("strategist")) { usage.stratPlan = true; discounts.push(["Strategist's pit planning", 1]); }
  // the route's special challenge and the checkpoint
  if (stops.wrongGate && !em) { if (useGadget("beacon")) notes.push("Signal Beacon cancels the blocked-route delay."); else delays.push(["Wrong gate (blocked spur)", 1]); }
  const sp = H("special", C, route, plan, stops, results); if (sp) { for (const d of sp.delays ?? []) delays.push(d); for (const n of sp.notes ?? []) notes.push(n); }
  if (stops.checkpoint && stops.checkpoint !== "ok" && !em) {
    const cp = H("checkpointDelay", C, sec, stops.checkpoint) ?? { label: "Checkpoint", n: 0 };
    let cancelled = false;
    if (cp.wind) {
      if (flagOf(C, "windRace").length && !raceUsage.wind) { raceUsage.wind = true; cancelled = true; notes.push("Streamlined body: the first wind penalty of the race is ignored."); }
      else if (Object.entries(REG.GADGETS).some(([g, d]) => d.effect?.cancelCheckpoint && plan.gadgets?.includes(g) && useGadget(g))) { cancelled = true; notes.push("Wind Deflector: the wind delay is ignored."); }
    }
    if (!cancelled && cp.n) delays.push([cp.label, cp.n]);
  }
  if (stops.footStop && !em) { if (!(stops.footStopDelayed)) delays.push(["Stopped on foot", 2]); }
  if (stops.detour && !em) delays.push([stops.detourLabel ?? "Detour", 2]);
  if (act.safety === "assist" && !npc("safety") && plan.assist) { if (!em) delays.push(["Assisting a stranded racer", 1]); sportsmanship = 1; notes.push("Sportsmanship: the crew helps a stranded racer."); }

  // damage, with everything that soaks it
  if (damage > 0) {
    let soak = 0;
    if (flagOf(C, "ignoreFirstDamageRace").length && !raceUsage.firstDamage) { raceUsage.firstDamage = true; soak++; notes.push("Iron chassis shrugs off the first point of damage this race."); }
    const spr = flagOf(C, "springs")[0];
    if (spr && spr.surfaces.includes(f.surface) && !usage.springs && damage - soak > 0) { usage.springs = true; soak++; notes.push("Spring suspension soaks 1."); }
    if (npc("safety")) { if (!usage.npcShield && damage - soak > 0) { usage.npcShield = true; soak++; notes.push("Safety officer (crew default) shields 1."); } }
    else if (act.safety === "shield" && ok("safety") && damage - soak > 0) { soak++; notes.push("Safety officer's shield cancels 1."); }
    if (damage - soak > 0 && useGadget("shield")) { soak++; notes.push("Shield Plate cancels 1."); }
    damage = Math.max(0, damage - soak);
    k.integrity -= damage;
    if (damage) notes.push(`The vehicle loses ${damage} integrity.`);
  }
  // repairs
  if (!em) {
    if (npc("mechanic")) { if (k.integrity < st.intMax && spares > 0 && (damage > 0 || k.integrity < st.intMax)) { spares--; k.integrity += 1; notes.push("Mechanic (crew default) spends a spare: +1 integrity."); } }
    else if (act.mechanic === "repair" && spares > 0) { spares--; const n = ok("mechanic") ? 2 : 1; k.integrity += n; notes.push(`Mechanic spends a spare: +${n} integrity.`); }
    else if (act.mechanic === "patch" && useGadget("patch")) { k.integrity += 1; notes.push("Quick Patch: +1 integrity."); }
  }
  k.integrity = Math.min(st.intMax, k.integrity);
  // heat: push heat once a sector, then the extra heat of a failed hot section
  if (plan.pace === 3 && !em) k.heat += st.heatPerPush;
  k.heat += extraHeat; if (extraHeat) notes.push(`+${extraHeat} heat from the failed hot section.`);
  const coolKey = keyFlag(C, "coolLap")[0];
  if (coolKey && !usage.coolKey && k.heat >= st.heatCap) { usage.coolKey = true; k.heat -= 1; notes.push(`${REG.KEYS[coolKey.key].name} removes 1 heat before it boils over.`); }
  let overheated = false, broke = false;
  if (k.heat >= st.heatCap) { overheated = true; delays.push(["Overheated", 2]); k.heat = 2; }
  if (k.integrity <= 0) { broke = true; delays.push(["Breakdown: recovery", 4]); k.integrity = Math.min(2, st.intMax); }
  k.heat = Math.max(0, k.heat);
  // boosts
  let spent = 0;
  if (!em && plan.boosts) {
    spent = Math.min(plan.boosts, st.maxSpend, k.boost); k.boost -= spent;
    let saved = spent;
    const dbl = flagOf(C, "boostDouble")[0];
    if (spent && dbl && !usage.boostDouble && dbl.when.some(w => w.route === route && (!w.surface || w.surface === f.surface))) { usage.boostDouble = true; saved += 1; notes.push("High-speed gearing: one boost saves 2 ticks."); }
    if (saved) discounts.push([`Boost × ${spent}`, saved]);
  }
  const base = f.base, paceAdd = PACE[plan.pace].add;
  const delayT = delays.reduce((n, d) => n + d[1], 0), discRaw = discounts.reduce((n, d) => n + d[1], 0), disc = Math.min(REG.BASE.discountCap, discRaw);
  const time = em ? 0 : Math.max(REG.BASE.minTime, base + paceAdd + delayT - disc);
  return { route, face: f, safe, pace: plan.pace, test, bonus: hb, failedHandling, base, paceAdd, delays, discounts, discountCap: discRaw > disc, time,
           kart: { heat: k.heat, boost: k.boost, integrity: k.integrity }, spares, overheated, broke, gadgetsUsed, usage, raceUsage, sportsmanship, notes,
           emergency: em, official: timed(C) && !C.race.rehearsal };
}
/** Commit a computed sector to the race: ledger, vehicle, usage, and move on to the next sector (or the pits). */
export function commitSector(C, res) {
  const lap = C.race.lap, sid = C.race.sector;
  Object.assign(C.kart, res.kart); C.spares = res.spares; C.race.usage = res.usage; C.race.raceUsage = res.raceUsage;
  for (const g of res.gadgetsUsed) dropGadget(C, g);
  if (res.broke && !res.emergency) { C.kart.wear = (C.kart.wear ?? 0) + 1; C.race.breakdowns = (C.race.breakdowns ?? 0) + 1; }
  C.sportsmanship += res.sportsmanship;
  const rehearsal = !!C.race.rehearsal;
  C.race.ledger.push({ lap, sector: sid, route: res.route, base: res.base, pace: res.pace, delay: res.delays.reduce((n, d) => n + d[1], 0),
    discount: Math.min(REG.BASE.discountCap, res.discounts.reduce((n, d) => n + d[1], 0)), time: res.time, heat: res.kart.heat, integrity: res.kart.integrity,
    official: res.official && !rehearsal, rehearsal, emergency: res.emergency, restart: !!C.race.restart });
  if (!C.visited.includes(res.route)) C.visited.push(res.route);
  C.race.pending = null;
  H("onSectorDone", C, sid, res);
  const i = sectorIndex(sid), next = REG.SECTORS[i + 1];
  C.race.at = sectorDef(sid).merge;
  const rf = REG.LAPS.redFlag;
  if (rf && !C.race.restart && lap === rf.lap && sid === rf.after && C.race.status === "racing") { redFlag(C); return { redFlag: true }; }
  if (next) { C.race.sector = next.id; return { next: next.id }; }
  C.race.sector = null;
  if (C.race.status === "emergency") { C.race.status = "emergencyDone"; return { emergencyDone: true }; }
  if (C.race.restart) { C.race.status = "over"; return { finished: true }; }
  if (lap >= REG.LAPS.total) { C.race.status = "over"; return { finished: true }; }
  C.race.status = "pits"; return { pits: lap };
}
export const lapTime = (C, lap, { restart = false } = {}) => C.race.ledger.filter(e => e.lap === lap && e.official && e.restart === restart).reduce((n, e) => n + e.time, 0);

/* ------------------------------------------------------------------ the pits */
/** pit: {cool, repairs, replace}. Returns {ticks, notes} without changing C. */
export function computePit(C, pit = {}) {
  const P = REG.PIT, st = kartStats(C), notes = [];
  let ticks = 0, integ = C.kart.integrity, heat = C.kart.heat, spares = C.spares, usedSkimmer = !!C.race.raceUsage.firstPitRepair;
  if (pit.replace) { ticks += P.replace; integ = st.intMax; heat = 0; notes.push(`Replace the vehicle: +${P.replace} ticks.`); }
  else {
    if (pit.cool && heat > 0) { ticks += P.cool; heat = 0; notes.push(`Cool to 0: +${P.cool} tick.`); }
    const n = Math.min(pit.repairs ?? 0, spares);
    for (let i = 0; i < n && integ < st.intMax; i++) {
      let r = P.repairRestores + (flagOf(C, "pitRepairBonus").length ? 1 : 0);
      if (!usedSkimmer && flagOf(C, "firstPitRepairBonus").length) { r += 1; usedSkimmer = true; }
      integ = Math.min(st.intMax, integ + r); spares--; ticks += P.repair; notes.push(`Repair with a spare: +${r} integrity, +${P.repair} tick.`);
    }
  }
  return { ticks, kart: { integrity: integ, heat }, spares, usedSkimmer, notes };
}
export function commitPit(C, pit = {}) {
  const lap = C.race.lap, res = computePit(C, pit);
  Object.assign(C.kart, res.kart); C.spares = res.spares; if (res.usedSkimmer) C.race.raceUsage.firstPitRepair = true;
  C.race.pits[lap] = (C.race.pits[lap] ?? 0) + (timed(C) ? res.ticks : 0);
  H("onPit", C, lap, res);
  log(C, "pit", { lap, ticks: res.ticks });
  C.race.status = "racing";
  startLap(C, lap + 1);
  if (REG.LAPS.redFlag && lap + 1 === REG.LAPS.redFlag.lap) C.race.rehearsal = true;
  return res;
}

/* ------------------------------------------------------------------ red flag, restart, standings */
export function redFlag(C) {
  C.race.frozen = officialTime(C); C.race.status = "emergency"; C.race.rehearsal = null;
  const i = sectorIndex(REG.LAPS.redFlag.after); C.race.sector = REG.SECTORS[i + 1]?.id ?? null; C.race.usage = {};
  for (const r of rivalsOf(C)) if (r.stall) C.rivals[r.id].status = "stalled";
  H("onRedFlag", C);
  log(C, "redflag", { frozen: C.race.frozen });
}
export function assistRival(C, id) {
  const r = C.rivals[id]; if (!r || r.assisted) return false;
  r.assisted = true; if (r.status === "stalled") r.status = "running"; C.sportsmanship++;
  log(C, "assist", { id }); return true;
}
/** Official time: laps 1..official plus their pits, plus the restart lap if it was run. */
export function officialTime(C) {
  let t = 0; for (let l = 1; l <= REG.LAPS.official; l++) t += lapTime(C, l) + (C.race.pits[l] ?? 0);
  if (C.race.restartDone || C.race.restart) t += lapTime(C, REG.LAPS.total, { restart: true });
  return t;
}
/** Recertified after the emergency: the last lap is run again, officially, on the repaired first-lap faces. */
export function startRestart(C) {
  C.race.restart = true; C.race.status = "restart";
  for (const r of rivalsOf(C)) if (C.rivals[r.id].status === "stalled") C.rivals[r.id].status = "dnf";
  startLap(C, REG.LAPS.total);
  log(C, "restart");
}
export function rivalTime(C, r, { upToLap = REG.LAPS.official, sectors = null } = {}) {
  let t = 0;
  for (let l = 1; l <= upToLap; l++) t += (r.times[l] ?? []).reduce((a, b) => a + b, 0);
  if (sectors) t += (r.times[sectors.lap] ?? []).slice(0, sectors.n).reduce((a, b) => a + b, 0);
  return t;
}
/** Standings: rivals by their printed timetable, the crew by its ledger. Ties share a place. */
export function standings(C) {
  const restart = !!(C.race.restart && C.race.status === "over");
  const rows = rivalsOf(C).map(r => {
    const st = C.rivals[r.id].status;
    let t = rivalTime(C, r); if (restart) t += (r.times.restart ?? []).reduce((a, b) => a + b, 0);
    return { id: r.id, team: r.team, captain: r.captain, time: t, status: restart && st === "dnf" ? "dnf" : st, rival: true };
  });
  if (!C.inspectors) rows.push({ id: "crew", team: C.crewName || "The crew", time: C.race.frozen != null && !C.race.restart ? C.race.frozen : officialTime(C), status: "running", crew: true });
  const ranked = rows.filter(r => r.status !== "dnf").sort((a, b) => a.time - b.time);
  let place = 0, last = null; ranked.forEach((r, i) => { if (r.time !== last) { place = i + 1; last = r.time; } r.place = place; });
  return { rows: [...ranked, ...rows.filter(r => r.status === "dnf")], restart, provisional: !restart };
}
