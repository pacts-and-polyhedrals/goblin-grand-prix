/**
 * The garage: the crew's vehicle and racing career, carried from one Amazing Mazes race to the next (pure data).
 *
 * A race starts from the garage (race-core fromGarage) and ends by settling back into it: the vehicle keeps the damage it
 * finished with and any chassis wear from breakdowns, the parts it owns, its unspent credits, spares and gadgets.
 * Between races the crew repairs and overhauls with credits or spares. Every race adds to the career (prestige, trophies);
 * prestige raises the racing licence, and when the party moves up a tier the garage is promoted to that tier's vehicle
 * class: a new line of vehicles to build from and a new field of rivals.
 */
import { REG, classOf, kartStats, creditsLeft, equipped, standings, officialTime, classForTier } from "./race-core.mjs";

export const REPAIR = { perCredit: 2, perSpare: 2, overhaulCost: 2 };
export const RESERVE = 6;          // credits the garage can keep between races
export const LICENCES = ["Novice", "Club", "Regional", "National", "Grand"];
export const PRESTIGE_PER_LICENCE = 4;

export function createGarage({ crewName = "The crew", tier = 1 } = {}) {
  const classId = classForTier(tier), K = REG.CLASSES[classId];
  return { version: 1, crewName, classId, kart: structuredClone(K.DEFAULT_KART), owned: [], integrity: null, wear: 0,
           credits: 0, spares: 0, gadgets: [], prestige: 0, races: [], trophies: [], vehicles: [], log: [] };
}
export const licence = V => Math.min(LICENCES.length - 1, Math.floor((V?.prestige ?? 0) / PRESTIGE_PER_LICENCE));
export const licenceName = V => LICENCES[licence(V)];
/** Extra requisition credits a contract gives for the crew's licence (+1 a licence above Novice, at most +3). */
export const licenceCredits = V => Math.min(3, licence(V));

/** The vehicle's ratings as the garage holds it (for the garage sheet). */
export function garageStats(V) {
  const fake = { classId: V.classId, kart: { ...V.kart, wear: V.wear } };
  const st = kartStats(fake);
  return { ...st, integrity: V.integrity ?? st.intMax };
}
/** Repair between races: credits and spares each restore 2 integrity. Overhaul removes chassis wear for 2 credits a point. */
export function repair(V, { credits = 0, spares = 0, overhaul = 0 } = {}) {
  const st = garageStats(V); let integ = V.integrity ?? st.intMax;
  credits = Math.min(credits, V.credits); spares = Math.min(spares, V.spares); overhaul = Math.min(overhaul, V.wear, Math.floor((V.credits - credits) / REPAIR.overhaulCost));
  V.credits -= credits + overhaul * REPAIR.overhaulCost; V.spares -= spares; V.wear -= overhaul;
  const max = garageStats(V).intMax;
  integ = Math.min(max, integ + credits * REPAIR.perCredit + spares * REPAIR.perSpare);
  V.integrity = integ;
  V.log.push({ t: "repair", credits, spares, overhaul, integrity: integ });
  return { integrity: integ, max, wear: V.wear };
}

/** What a finished race was worth to the career. outcome: {defect, people, cancelled, title} from the location. */
export function prestigeOf(C, outcome = {}) {
  const s = standings(C), crew = s.rows.find(r => r.crew), parts = [];
  if (C.inspectors) parts.push(["Completed the circuit as inspectors", 1]);
  else if (crew) {
    parts.push(["Finished the race", 1]);
    if (!s.provisional && crew.place === 1) parts.push(["Won", 3]);
    else if (!s.provisional && crew.place <= 3) parts.push(["Podium", 1]);
    else if (s.provisional && crew.place <= 3) parts.push(["Top three in the provisional standings", 1]);
  }
  if (C.sportsmanship) parts.push(["Sportsmanship", Math.min(2, C.sportsmanship)]);
  if (outcome.defect) parts.push(["Found and fixed the defect", 1]);
  if (outcome.people) parts.push(["Kept the people safe", 1]);
  return { parts, total: parts.reduce((n, p) => n + p[1], 0), place: s.provisional ? null : crew?.place ?? null, provisional: s.provisional };
}
/** Settle a finished race back into the garage. Returns the career entry. */
export function settleRace(V, C, outcome = {}) {
  const st = kartStats(C), p = prestigeOf(C, outcome);
  V.classId = C.classId;
  V.kart = { chassis: C.kart.chassis, engine: C.kart.engine, tyres: C.kart.tyres, upgrades: [...(C.kart.upgrades ?? [])] };
  V.owned = [...new Set([...(C.garageOwned ?? []), ...(C.kart.owned ?? [])])];
  V.integrity = Math.max(1, Math.min(st.intMax, C.kart.integrity));
  V.wear = C.kart.wear ?? 0;
  V.credits = Math.min(RESERVE, creditsLeft(C)) + (outcome.bonusCredits ?? 0);     // the garage keeps a reserve; the rest of the contract budget goes back
  V.spares = C.spares; V.gadgets = [...C.gadgets];
  const before = licence(V);
  V.prestige += p.total;
  const entry = { location: REG.id, title: outcome.title ?? REG.title, classId: C.classId, place: p.place, provisional: p.provisional, time: officialTime(C),
                  inspectors: !!C.inspectors, prestige: p.total, why: p.parts, breakdowns: C.race.breakdowns ?? 0, finishIntegrity: V.integrity, maxIntegrity: st.intMax,
                  sportsmanship: C.sportsmanship, outcome: outcome.ending ?? null };
  V.races.push(entry);
  if (p.place === 1) V.trophies.push(`${entry.title} — winners (${classOf(C).name})`);
  entry.licenceUp = licence(V) > before ? licenceName(V) : null;
  return entry;
}
/** The party has moved up a tier: trade the vehicle in for the new class. Owned parts return half their credit value. */
export function promote(V, classId) {
  if (!REG.CLASSES[classId] || classId === V.classId) return null;
  const old = REG.CLASSES[V.classId], value = (V.owned ?? []).reduce((n, it) => { const [slot, id] = it.split(":"); return n + (old?.PARTS?.[slot]?.[id]?.cost ?? 0); }, 0);
  const refund = Math.floor(value / 2);
  V.vehicles.push({ classId: V.classId, kart: V.kart, retired: true });
  V.classId = classId; V.kart = structuredClone(REG.CLASSES[classId].DEFAULT_KART); V.owned = []; V.integrity = null; V.wear = 0;
  V.credits += refund;
  V.log.push({ t: "promote", classId, refund });
  return { refund, classId };
}
