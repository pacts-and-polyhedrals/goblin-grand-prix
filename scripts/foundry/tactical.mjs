/**
 * The six tactical maps (G09, G11, G12, G14, G15, G18): scenes made at install with their art on a v14 Level, walls round
 * the arena with the book's openings, a journal pin, and creatures staged for the chosen tier when the crew goes there.
 */
import { MID, G, tier, setting, story, ASSET } from "../config.mjs";
import { ROOMS, CREATURES } from "../core/gp-data.mjs";
import { esc, whisper, announce, links, tacticalData, tokenData, partyActors, noteData, onLevel, levelOf } from "./util.mjs";
import { boardScene } from "./board.mjs";

export const tacticalScene = rid => game.scenes.find(s => s.getFlag(MID, "tactical") === rid) ?? null;
const sq = ([x, y]) => [(x + 1.5) * G, (y + 1.5) * G];          // arena square centre, in px (one square of surround)

/** Install (or rebuild) one tactical scene. */
export async function installTactical(rid, def, folder = null) {
  const L = await links();
  const base = { name: def.name, navName: def.name, width: 9 * G, height: 9 * G, padding: 0.1, backgroundColor: "#0c0d10", folder: folder?.id ?? null,
    grid: { size: G, type: CONST.GRID_TYPES.SQUARE, distance: 5, units: "ft", color: "#000000", alpha: 0.15 },
    tokenVision: false, fog: { exploration: false }, environment: { darknessLevel: 0, globalLight: { enabled: true } }, navigation: true, flags: { [MID]: { tactical: rid } } };
  let scene = game.scenes.get(def.id);
  if (!scene) scene = await Scene.create({ _id: def.id, ...base, levels: [{ _id: def.level, name: def.name, background: { src: def.img }, elevation: { bottom: 0, top: 20 } }] }, { keepId: true });
  else {
    await scene.update(base);
    const lvl = scene.levels?.contents?.[0];
    if (lvl && lvl.background?.src !== def.img) await lvl.update({ "background.src": def.img });
    else if (!lvl) await scene.createEmbeddedDocuments("Level", [{ _id: def.level, name: def.name, background: { src: def.img }, elevation: { bottom: 0, top: 20 } }], { keepId: true });
    for (const [coll, cls] of [["walls", "Wall"], ["notes", "Note"]]) { const ids = scene[coll].filter(d => d.getFlag(MID, "installed")).map(d => d.id); if (ids.length) await scene.deleteEmbeddedDocuments(cls, ids); }
  }
  // walls round the arena, open where the book has IN / EXIT
  const open = new Set(def.openings.map(o => o.join(","))), walls = [];
  const W = CONST.WALL_SENSE_TYPES.NORMAL, edge = (x1, y1, x2, y2) => walls.push({ c: [x1, y1, x2, y2].map(v => v * G), move: CONST.WALL_MOVEMENT_TYPES.NORMAL, sight: W, light: W, sound: W, flags: { [MID]: { installed: true } } });
  for (let i = 0; i < 7; i++) {
    if (!open.has(`${i},0,N`)) edge(1 + i, 1, 2 + i, 1);
    if (!open.has(`${i},6,S`)) edge(1 + i, 8, 2 + i, 8);
    if (!open.has(`0,${i},W`)) edge(1, 1 + i, 1, 2 + i);
    if (!open.has(`6,${i},E`)) edge(8, 1 + i, 8, 2 + i);
  }
  await scene.createEmbeddedDocuments("Wall", walls);
  const pin = noteData(scene, L.rooms[rid], 0.5 * G, 0.5 * G, def.name, { installed: true, room: rid }); if (pin) await scene.createEmbeddedDocuments("Note", [pin]);
  try { const th = await scene.createThumbnail({ img: def.img }); await scene.update({ thumb: th.thumb }); } catch (e) { /* optional */ }
  return scene;
}
/** Put the room's creatures for the tier on its map (and its hazard zones). go: take the party there too. */
export async function stage(rid, { go = false } = {}) {
  const T = await tacticalData(), def = T[rid], scene = tacticalScene(rid); if (!def || !scene) return whisper("No map", `<p>${esc(rid)} has no tactical map; install the content.</p>`);
  const t = story() ? 1 : tier(), cfg = ROOMS[rid].tiers[t - 1];
  const old = scene.tokens.filter(x => x.getFlag(MID, "staged")).map(x => x.id); if (old.length) await scene.deleteEmbeddedDocuments("Token", old);
  const oldT = scene.tiles.filter(x => x.getFlag(MID, "managed") === "hazard").map(x => x.id); if (oldT.length) await scene.deleteEmbeddedDocuments("Tile", oldT);
  const mk = [];
  if (setting("autoSpawn")) for (const [code, n0] of cfg.roster) {
    const n = story() ? Math.min(1, n0) : n0, pts = def.spawn[code] ?? [];
    for (let i = 0; i < n; i++) {
      const [x, y] = sq(pts[i % pts.length] ?? [3, 2]), size = code === "OE" ? 3 : code === "ST" ? 2 : 1;
      const d = await tokenData(scene, `${code}-${t}`, x + (size - 1) * G / 2, y + (size - 1) * G / 2, { hidden: !!setting("spawnHidden"), flags: { [MID]: { staged: true, code, room: rid } } });
      if (d) mk.push(d);
    }
  }
  if (mk.length) await scene.createEmbeddedDocuments("Token", mk);
  const hz = (def.hazards ?? []).filter(h => !h.manual).map(h => onLevel(scene, { texture: { src: ASSET(`markers/${h.kind === "heat" ? "heat" : "slick"}.webp`), anchorX: 0, anchorY: 0 }, x: (h.rect[0] + 1) * G, y: (h.rect[1] + 1) * G, width: h.rect[2] * G, height: h.rect[3] * G,
    alpha: 0.55, sort: 5, flags: { [MID]: { managed: "hazard", hazard: h.id, room: rid } } }, true));
  if (hz.length) await scene.createEmbeddedDocuments("Tile", hz);
  if (go) { await bringParty(rid); await scene.activate(); }
  else await scene.view();
  await whisper(`${def.name}: staged`, `<p>${mk.length ? `${mk.length} creature(s) for ${["Bronze", "Silver", "Gold", "Platinum"][t - 1]}${setting("spawnHidden") ? ", hidden until you reveal them" : ""}.` : "No creatures at this tier."} ${hz.length ? "Hazard zones are marked: a hero who crosses one makes the room's check." : ""}</p><p class="small">${esc(CREATURES[cfg.roster[0]?.[0]]?.name ?? "")}</p>`);
  return scene;
}
export async function bringParty(rid) {
  const T = await tacticalData(), def = T[rid], scene = tacticalScene(rid), party = partyActors(); if (!scene) return;
  const have = new Map(scene.tokens.filter(t => t.actor && party.includes(t.actor)).map(t => [t.actor.id, t])), mk = [], ups = [];
  for (const [i, a] of party.entries()) {
    const [x, y] = sq(def.party[i % def.party.length]), w = (a.prototypeToken?.width || 1) * G / 2;
    if (have.has(a.id)) ups.push({ _id: have.get(a.id).id, x: x - w, y: y - w });
    else mk.push(onLevel(scene, (await a.getTokenDocument({ x: x - w, y: y - w })).toObject()));
  }
  if (ups.length) await scene.updateEmbeddedDocuments("Token", ups, { animate: false });
  if (mk.length) await scene.createEmbeddedDocuments("Token", mk);
  for (const t of scene.tokens) if (t.getFlag(MID, "hazards")) await t.unsetFlag(MID, "hazards");     // a new visit: hazards can trigger again
}
/** The room's objective is met: its creatures stop being hostile at once, even at full health. */
export async function standDown(rid, codes = null, { quiet = false } = {}) {
  const scene = tacticalScene(rid); if (!scene) return;
  const ups = scene.tokens.filter(t => t.getFlag(MID, "staged") && (!codes || codes.includes(t.getFlag(MID, "code")))).map(t => ({ _id: t.id, disposition: CONST.TOKEN_DISPOSITIONS.NEUTRAL, [`flags.${MID}.stoodDown`]: true }));
  if (ups.length) await scene.updateEmbeddedDocuments("Token", ups);
  if (!quiet || ups.length) await announce(`${rid}: the objective is met`, `<p>${ups.length ? "The creatures stop at once and go back to their work, or retreat. Nobody had to win the fight." : "Nothing here is still hostile."}</p>`);
}
/** Finale: Furnace Imps arrive (phase 2), or leave (COOLANT complete). */
export async function spawnFI(n) {
  const scene = tacticalScene("G18"), T = await tacticalData(); if (!scene || !n) return;
  const t = story() ? 1 : tier(), pts = T.G18.spawn.FI, mk = [];
  for (let i = 0; i < n; i++) { const [x, y] = sq(pts[i % pts.length]); const d = await tokenData(scene, `FI-${t}`, x, y, { flags: { [MID]: { staged: true, code: "FI", room: "G18", reinforce: true } } }); if (d) mk.push(d); }
  if (mk.length) await scene.createEmbeddedDocuments("Token", mk);
}
export async function removeFI() { const scene = tacticalScene("G18"); if (!scene) return; const ids = scene.tokens.filter(t => t.getFlag(MID, "code") === "FI").map(t => t.id); if (ids.length) await scene.deleteEmbeddedDocuments("Token", ids); }
export async function closeLane(lane) {
  const scene = tacticalScene("G18"), T = await tacticalData(); if (!scene) return [];
  const r = T.G18.lanes[lane]; if (!r) return [];
  await scene.createEmbeddedDocuments("Tile", [onLevel(scene, { texture: { src: ASSET("markers/lane-closed.webp"), anchorX: 0, anchorY: 0 }, x: (r[0] + 1) * G, y: (r[1] + 1) * G, width: r[2] * G, height: r[3] * G, alpha: 0.7, sort: 6, flags: { [MID]: { managed: "hazard", lane } } }, true)]);
  // who is standing on it
  return scene.tokens.filter(t => { const cx = t.x / G - 1 + 0.5, cy = t.y / G - 1 + 0.5; return cx >= r[0] && cx < r[0] + r[2] && cy >= r[1] && cy < r[1] + r[3]; });
}
export async function toBoard() { const b = boardScene(); if (b) await b.activate(); }
