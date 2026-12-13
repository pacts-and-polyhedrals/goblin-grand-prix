/**
 * Exposed-person hazards (Racing Handbook §3; Bestiary, Difficulty protocol). A hero who crosses a hazard zone on a
 * tactical map, or who is caught by a finale pulse or a closing lane, makes the room's check: Imagi-Nations Skill or Tough
 * against the room's modifier, 5e a Dexterity save (Constitution against heat) at the room's DC. Damage only on a failure,
 * once per triggered event; the finale's thermal pulse does half on a successful 5e save. Story Mode: no hazard damage.
 * Riders inside the vehicle never take foot-hazard damage.
 */
import { MID, G, tier, story, isImagi, setting } from "../config.mjs";
import { ROOMS } from "../core/gp-data.mjs";
import { askRoll } from "./checks.mjs";
import { esc, whisper, announce, btn, row, isHero, tacticalData, hurt, partyActors } from "./util.mjs";
import { tacticalScene } from "./tactical.mjs";

const cfg = rid => ROOMS[rid]?.tiers?.[(story() ? 1 : tier()) - 1] ?? { imagi: 3, dc: 12, hazI: "1d3", hazD: "1d6" };
const STAT_TXT = { skill: "Skill", tough: "Tough", senses: "Senses" };
export async function checkHazard(rid, actorId, { name = "Hazard", stats = ["skill"], save = "dex", kind = "hazard", text = "" } = {}) {
  const c = cfg(rid), a = game.actors.get(actorId); if (!a) return;
  return askRoll({ title: `${name}: ${a.name}`, text: text || "An exposed hazard: the room's check.", actorId,
    imagi: { stats, mod: c.imagi }, dnd: { options: [{ kind: "save", key: save }], dc: c.dc }, purpose: { type: kind, rid, actorId, name } });
}
/** Leader: a hazard check came back. */
export async function hazardResult(purpose, ok) {
  const a = game.actors.get(purpose.actorId); if (!a) return;
  const c = cfg(purpose.rid), formula = isImagi() ? c.hazI : c.hazD;
  if (story()) return announce(purpose.name, `<p>${esc(a.name)} ${ok ? "steps clear" : "is caught: a setback, no harm (Story Mode)"}.</p>`);
  if (ok && !(purpose.type === "pulse" && !isImagi())) return announce(purpose.name, `<p>${esc(a.name)} steps clear.</p>`);
  if (!formula || formula === "0") return announce(purpose.name, `<p>${esc(a.name)} ${ok ? "steps clear" : "is caught, but it does no harm here"}.</p>`);
  const roll = await new Roll(formula).evaluate(); let n = roll.total;
  if (ok) n = Math.floor(n / 2);       // the thermal pulse: half on a successful 5e save
  await roll.toMessage({ speaker: { alias: "The Grand Prix" }, flavor: `${purpose.name}: ${a.name}${ok ? " (half)" : ""}` });
  await hurt(a, n);
  return announce(purpose.name, `<p>${esc(a.name)} takes <b>${n}</b>${ok ? " (half, on a successful save)" : ""}.</p>`);
}
/** A hero token moved on a tactical map: did it cross a hazard zone? */
export async function onTacticalMove(token) {
  const rid = token.parent?.getFlag(MID, "tactical"); if (!rid || !isHero(token)) return;
  const T = await tacticalData(), zones = (T[rid]?.hazards ?? []).filter(h => !h.manual); if (!zones.length) return;
  const cx = (token.x + token.width * G / 2) / G - 1, cy = (token.y + token.height * G / 2) / G - 1, seen = token.getFlag(MID, "hazards") ?? [];
  for (const h of zones) {
    const [x, y, w, hh] = h.rect;
    if (cx < x || cx >= x + w || cy < y || cy >= y + hh || seen.includes(h.id)) continue;
    if (!token.parent.tiles.some(t => t.getFlag(MID, "hazard") === h.id)) continue;       // only when the zone is staged
    await token.setFlag(MID, "hazards", [...seen, h.id]);
    await checkHazard(rid, token.actorId, { name: h.name, stats: h.imagi, save: h.dnd });
  }
}
/** The finale's thermal pulse: every hero within 2 squares of the core. */
export async function thermalPulse() {
  const scene = tacticalScene("G18"); if (!scene) return whisper("Thermal pulse", "<p>Everyone within 2 squares of the core saves or takes hazard damage (theatre of the mind: ask the players).</p>");
  const oe = scene.tokens.find(t => t.getFlag(MID, "code") === "OE");
  const [ox, oy] = oe ? [oe.x / G + oe.width / 2, oe.y / G + oe.height / 2] : [4.5, 4.5];
  const heroes = scene.tokens.filter(t => isHero(t) && Math.max(Math.abs(t.x / G + 0.5 - ox), Math.abs(t.y / G + 0.5 - oy)) <= 2 + (oe ? oe.width / 2 : 0.5));
  if (!heroes.length) return announce("Thermal pulse", "<p>Heat rolls off the core, but nobody is close enough to be caught.</p>");
  await announce("Thermal pulse", `<p>The core flares. ${esc(heroes.map(t => t.name).join(", "))}: ${isImagi() ? "Tough or Skill against the chamber (none on a success)" : "a Constitution save (half on a success)"}.</p>`);
  for (const t of heroes) await checkHazard("G18", t.actorId, { name: "Thermal pulse", stats: ["tough", "skill"], save: "con", kind: "pulse" });
}
export async function laneCaught(tokens, lane) {
  const heroes = tokens.filter(isHero);
  if (!heroes.length) return;
  return whisper(`The ${lane} lane closes`, `<p>${esc(heroes.map(t => t.name).join(", "))} ${heroes.length > 1 ? "are" : "is"} on it: step one square toward the centre, or if unwilling make the check.</p>${row(...heroes.map(t => btn(`Check: ${t.name}`, "gp.hazardAsk", { rid: "G18", actorId: t.actorId, name: "The closing lane", stats: ["skill"], save: "dex" })))}`);
}
/** The Storyteller asks one hero for a room's hazard check (G05's live test, a closing lane). */
export async function hazardPick(rid) {
  return whisper(`${rid}: hazard check`, `<p>Who is exposed?</p>${row(...partyActors().map(a => btn(a.name, "gp.hazardAsk", { rid, actorId: a.id, name: rid === "G05" ? "The live brake test" : "Hazard", stats: ["skill", "tough"], save: "dex" })))}`);
}
/** Trap Forge (5e): offer the hazards as presets under "Goblin Grand Prix". */
export async function registerWithTrapForge() {
  const tf = game.modules.get("pp-trap-forge"); if (!tf?.active || isImagi() || !setting("useTrapForge")) return 0;
  if (!tf.api?.features?.includes?.("registerPresets")) return 0;
  const T = await tacticalData(), list = [];
  for (const [rid, def] of Object.entries(T)) for (const h of def.hazards ?? []) {
    const c = cfg(rid); list.push({ category: "Goblin Grand Prix", name: `${rid}: ${h.name}`, triggerText: `${h.name}.`, damage: c.hazD, damageType: h.kind === "slick" ? "bludgeoning" : "fire",
      save: h.dnd, dc: c.dc, customSave: "", success: h.kind === "pulse" ? "half" : "none", failureEffect: "", sizeX: Math.max(2, h.rect[2]), sizeY: Math.max(2, h.rect[3]), reset: "always", cooldown: 0,
      targets: "pcs", av: "auto", hidden: true, armed: true, reveal: true });
  }
  try { return tf.api.registerPresets("Goblin Grand Prix", list) ?? list.length; } catch (e) { console.warn(`${MID} | Trap Forge presets`, e); return 0; }
}
