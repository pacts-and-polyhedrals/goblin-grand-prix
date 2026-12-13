/**
 * The running Grand Prix lives in one world setting: { C (race-core state), board (circuit-core state), tier, story }.
 * The crew's garage (vehicle, career, season) lives on the crew's vehicle actor, so it travels with the crew.
 */
import { MID, setting, setSetting, tier } from "../config.mjs";
import * as R from "../core/race-core.mjs";
import * as GR from "../core/garage-core.mjs";
import * as LG from "../core/league-core.mjs";
import { actorByKey } from "./util.mjs";

export const loadS = () => { const s = setting("campaign"); return s ? foundry.utils.deepClone(s) : null; };
export async function saveS(S) {
  if (S.C?.log?.length > 300) S.C.log = S.C.log.slice(-300);
  if (S.board?.log?.length > 200) S.board.log = S.board.log.slice(-200);
  await setSetting("campaign", S);
}
/** Load, change and save; fn may return a value. */
export async function withS(fn) { const S = loadS(); if (!S) throw new Error("The Grand Prix has not begun: open the panel and press Begin."); const out = await fn(S); await saveS(S); return out; }

/* ------------------------------------------------------------------ the garage, on the crew's vehicle */
export const crewVehicle = () => game.actors.find(a => a.getFlag(MID, "key") === "crew-vehicle") ?? null;
export function getGarage() {
  const a = crewVehicle(); const V = a?.getFlag(MID, "garage");
  return V ? foundry.utils.deepClone(V) : null;
}
export async function saveGarage(V) { const a = crewVehicle(); if (!a) throw new Error("The crew's vehicle actor is missing: install the content."); await a.setFlag(MID, "garage", V); }
export async function ensureGarage() {
  let V = getGarage(); if (V) { V.season ??= LG.createSeason(); return V; }
  V = GR.createGarage({ crewName: "The crew", tier: tier() }); V.season = LG.createSeason();
  await saveGarage(V); return V;
}
/** The vehicle class the current tier races in. */
export const classForTier = (t = tier()) => R.classForTier(t);
export const vehicleImg = (classId, chassis) => `modules/${MID}/assets/vehicles/crew-${classId}-${chassis}.webp`;
export async function syncVehicleArt(C) {
  const a = crewVehicle(); if (!a) return;
  const img = vehicleImg(C.classId, C.kart.chassis);
  if (a.img !== img) await a.update({ img, "prototypeToken.texture.src": img });
  for (const s of game.scenes) for (const t of s.tokens) if (t.actorId === a.id && t.texture.src !== img) await t.update({ "texture.src": img });
}
export { R, GR, LG };
