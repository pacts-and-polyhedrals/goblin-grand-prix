/**
 * The circuit board: one scene, drawn from circuit-core's state. Room tiles (single or cluster), branch tiles showing
 * this lap's face, walls and doors (gates onto the dark lay what lies beyond), journal pins, lap-face signs, the red flag,
 * and the vehicles. Everything the module draws carries flags[MID].managed.
 */
import { MID, PAD, G, ASSET } from "../config.mjs";
import * as CC from "../core/circuit-core.mjs";
import * as R from "../core/race-core.mjs";
import { LAYOUT } from "../core/circuit-core.mjs";
import { links, centre, isHero, partyActors, partyTokens, tokenData, noteData, actorByKey } from "./util.mjs";
const M = CC.M;

export const boardScene = () => game.scenes.find(s => s.getFlag(MID, "board")) ?? null;
const sq = v => v * G;
export async function ensureBoard() {
  let scene = boardScene(); if (scene) return scene;
  const L = await links(), E = CC.extent(PAD);
  scene = await Scene.create({ _id: L.boardScene, name: "The Goblin Grand Prix · The Circuit", navName: "The Circuit", width: sq(E.w), height: sq(E.h), padding: 0.05, backgroundColor: "#0c0d10",
    levels: [{ _id: L.boardLevel, name: "The Circuit", elevation: { bottom: 0, top: 20 } }],
    grid: { size: G, type: CONST.GRID_TYPES.SQUARE, distance: 5, units: "ft", color: "#000000", alpha: 0.12 },
    tokenVision: false, fog: { exploration: false }, environment: { darknessLevel: 0, globalLight: { enabled: true } }, navigation: true, flags: { [MID]: { board: true } } }, { keepId: true });
  return scene;
}
/* ------------------------------------------------------------------ geometry */
export const slotOfPoint = (st, x, y) => M.slotAt(st, x / G, y / G, PAD);
export const slotOfToken = (st, t) => { const [x, y] = centre(t); return slotOfPoint(st, x, y); };
export const slotCentre = (st, k) => { const [ox, oy] = M.origin(st, k, PAD); return [sq(ox + 3), sq(oy + 3)]; };
export const roomOfToken = (st, t) => { const k = slotOfToken(st, t); return k ? CC.roomAt(st, k) : null; };
function roomBox(st, rid) {
  const slots = LAYOUT.rooms[rid]?.slots ?? []; if (!slots.length) return null;
  const rc = slots.map(M.parse), r0 = Math.min(...rc.map(x => x[0])), c0 = Math.min(...rc.map(x => x[1])), r1 = Math.max(...rc.map(x => x[0])), c1 = Math.max(...rc.map(x => x[1]));
  const [ox, oy] = M.origin(st, M.key(r0, c0), PAD); return { x: sq(ox), y: sq(oy), w: sq((c1 - c0 + 1) * M.TILE), h: sq((r1 - r0 + 1) * M.TILE) };
}
export const surfaceImg = (route, surface) => ASSET(`tiles/${route}-${String(surface).replace(/ /g, "-")}.webp`);
const managed = (coll, kind) => coll.filter(d => d.getFlag(MID, "managed") === kind);
const centred = o => ({ ...o, x: Math.round(o.x + o.width / 2), y: Math.round(o.y + o.height / 2), texture: { ...(o.texture ?? {}), anchorX: 0.5, anchorY: 0.5 } });

/* ------------------------------------------------------------------ drawing */
function wantTiles(S) {
  const st = S.board, out = new Map();
  for (const rid of Object.keys(LAYOUT.rooms)) if (st.laid[rid]) { const b = roomBox(st, rid); out.set(`room:${rid}`, { img: ASSET(`tiles/${rid}.webp`), ...b, rotation: 0, room: rid }); }
  for (const [sid, sec] of Object.entries(LAYOUT.sectors)) for (const n of [1, 2]) {
    const k = sec.slots[n], s = st.slots[k]; if (!s?.route) continue;
    const f = R.face(S.C, s.route), [ox, oy] = M.origin(st, k, PAD);
    out.set(`route:${s.route}`, { img: surfaceImg(s.route, f?.surface ?? "DRY"), x: sq(ox), y: sq(oy), w: sq(M.TILE), h: sq(M.TILE), rotation: s.rot * 90, room: s.route, slot: k });
  }
  return out;
}
function wallDoc(w) {
  const S = CONST.WALL_SENSE_TYPES, Mv = CONST.WALL_MOVEMENT_TYPES, D = CONST.WALL_DOOR_TYPES;
  const base = { c: w.c.map(v => Math.round(sq(v))), move: Mv.NORMAL, sight: S.NORMAL, light: S.NORMAL, sound: S.NORMAL, door: D.NONE, ds: CONST.WALL_DOOR_STATES.CLOSED,
                 flags: { [MID]: { managed: "wall", kind: w.kind, slot: w.slot, side: w.side ?? null, opens: w.opens ?? null, gate: w.gate ?? null } } };
  if (w.kind === "door") base.door = D.DOOR;
  if (w.kind === "gated") { base.door = D.DOOR; base.ds = CONST.WALL_DOOR_STATES.LOCKED; }
  return base;
}
export async function draw(S, { moves = [], animate = true } = {}) {
  const st = S.board, scene = boardScene(); if (!st || !scene) return;
  if (moves.length) await carryTokens(st, scene, moves, animate);
  // tiles: one per room (clusters are one picture), one per branch slot
  const want = wantTiles(S), have = managed(scene.tiles, "tile"), ups = [], mk = [], del = [];
  for (const t of have) {
    const id = t.getFlag(MID, "id"), w = want.get(id); if (!w) { del.push(t.id); continue; }
    const c = centred({ x: w.x, y: w.y, width: w.w, height: w.h });
    if (t.x !== c.x || t.y !== c.y || t.rotation !== w.rotation || t.texture.src !== w.img) ups.push({ _id: t.id, x: c.x, y: c.y, width: w.w, height: w.h, rotation: w.rotation, "texture.src": w.img, "texture.anchorX": 0.5, "texture.anchorY": 0.5 });
    want.delete(id);
  }
  for (const [id, w] of want) mk.push(centred({ texture: { src: w.img }, x: w.x, y: w.y, width: w.w, height: w.h, rotation: w.rotation, sort: 0, flags: { [MID]: { managed: "tile", id, room: w.room } } }));
  if (del.length) await scene.deleteEmbeddedDocuments("Tile", del);
  if (ups.length) await scene.updateEmbeddedDocuments("Tile", ups);
  if (mk.length) await scene.createEmbeddedDocuments("Tile", mk);
  // walls
  const oldW = managed(scene.walls, "wall").map(w => w.id); if (oldW.length) await scene.deleteEmbeddedDocuments("Wall", oldW);
  const walls = CC.walls(st, PAD).filter(w => w.c).map(wallDoc); if (walls.length) await scene.createEmbeddedDocuments("Wall", walls);
  await drawSigns(S, scene);
  await syncPins(st, scene);
}
/** The lap faces, as the Navigator reveals them: a sign on each branch (blue square, amber triangle) and its printed numbers. */
async function drawSigns(S, scene) {
  const st = S.board, C = S.C;
  const oldT = managed(scene.tiles, "sign").map(t => t.id); if (oldT.length) await scene.deleteEmbeddedDocuments("Tile", oldT);
  const oldD = managed(scene.drawings, "label").map(d => d.id); if (oldD.length) await scene.deleteEmbeddedDocuments("Drawing", oldD);
  const tiles = [], draws = [];
  for (const [sid, sec] of Object.entries(LAYOUT.sectors)) for (const n of [1, 2]) {
    const k = sec.slots[n], s = st.slots[k]; if (!s?.route) continue;
    const f = R.face(C, s.route), r = R.REG.ROUTES[s.route], [ox, oy] = M.origin(st, k, PAD), safe = R.effSafe(C, s.route, {});
    const closed = R.emergency(C) ? false : false;
    const img = ASSET(`markers/${closed ? "sign-red" : safe >= 2 ? "sign-blue" : "sign-amber"}.webp`);
    const top = n === 1;
    tiles.push(centred({ texture: { src: img }, x: sq(ox) + 20, y: top ? sq(oy) + 20 : sq(oy + M.TILE) - 100, width: 80, height: 80, sort: 60, flags: { [MID]: { managed: "sign" } } }));
    draws.push({ x: sq(ox) + 110, y: top ? sq(oy) + 18 : sq(oy + M.TILE) - 102, shape: { type: "r", width: 470, height: 84 }, fillType: 1, fillColor: "#111111", fillAlpha: 0.72, strokeWidth: 2, strokeColor: "#c9a227",
      text: `${r.port} · ${s.route} ${r.name}\nLap ${R.faceLap(C)}${C.race.restart ? " (repaired)" : ""}: base ${f.base} · safe ${safe} · ${f.surface}`, fontSize: 22, textColor: "#f2efe6", fontFamily: "Signika", textAlpha: 1, sort: 61, flags: { [MID]: { managed: "label" } } });
  }
  if (C.race.status === "emergency" || C.race.status === "emergencyDone" || C.race.frozen != null && !C.race.restart) {
    const b = roomBox(st, "A"); if (b) tiles.push(centred({ texture: { src: ASSET("markers/red-flag.webp") }, x: b.x + 160, y: b.y + 680, width: 260, height: 260, sort: 62, flags: { [MID]: { managed: "sign" } } }));
  }
  if (tiles.length) await scene.createEmbeddedDocuments("Tile", tiles);
  if (draws.length) await scene.createEmbeddedDocuments("Drawing", draws);
}
async function syncPins(st, scene) {
  const L = await links(), have = new Map(managed(scene.notes, "pin").map(n => [n.getFlag(MID, "room"), n])), mk = [];
  const rooms = [...Object.keys(LAYOUT.rooms).filter(r => st.laid[r] && L.rooms[r]), ...Object.values(st.slots).filter(s => s.route).map(s => s.route)];
  for (const rid of rooms) {
    let x, y; const k = CC.slotOfRoute(st, rid);
    if (k) [x, y] = slotCentre(st, k); else { const b = roomBox(st, rid); x = b.x + b.w / 2; y = b.y + Math.min(b.h, 600) / 2; }
    y -= 120; const n = have.get(rid); have.delete(rid);
    if (n) { if (n.x !== Math.round(x) || n.y !== Math.round(y)) await n.update({ x: Math.round(x), y: Math.round(y) }); continue; }
    const name = rid === "A" ? "Checkpoint A" : `${rid} · ${(await import("../core/gp-data.mjs")).ROOMS[rid]?.name ?? rid}`;
    const d = noteData(scene, L.rooms[rid], x, y, name, { managed: "pin", room: rid }); if (d) mk.push(d);
  }
  for (const n of have.values()) await n.delete();
  if (mk.length) await scene.createEmbeddedDocuments("Note", mk);
}
async function carryTokens(st, scene, moves, animate) {
  const ups = [];
  for (const t of scene.tokens) {
    const [x, y] = centre(t), k = M.slotAt(st, x / G, y / G, PAD), mv = moves.find(m => m.from === k); if (!mv) continue;
    const [nx, ny] = M.carryPoint(st, x / G, y / G, mv, PAD);
    ups.push({ _id: t.id, x: Math.round(sq(nx) - t.width * G / 2), y: Math.round(sq(ny) - t.height * G / 2) });
  }
  if (ups.length) await scene.updateEmbeddedDocuments("Token", ups, { animate, animation: { duration: 1200 }, [MID]: { carry: true } });
}

/* ------------------------------------------------------------------ people and vehicles on the board */
export function spots(st, rid, n, { dx = 0 } = {}) {
  const b = roomBox(st, rid); if (!b) return [];
  const cx = b.x + b.w / 2 + dx, cy = b.y + Math.min(b.h, 600) / 2 + (b.h > 600 ? b.h / 2 - 300 : 0);
  const offs = [[0, 0], [1, 0], [-1, 0], [0, 1], [1, 1], [-1, 1], [0, -1], [1, -1], [-1, -1], [2, 0], [-2, 0], [2, 1]];
  return Array.from({ length: n }, (_, i) => [cx + offs[i % offs.length][0] * G, cy + offs[i % offs.length][1] * G]);
}
export async function placeParty(S, rid = "G01") {
  const scene = boardScene(), party = partyActors(); if (!scene) return;
  const pts = spots(S.board, rid, party.length), have = new Map(scene.tokens.filter(t => t.actor && party.includes(t.actor)).map(t => [t.actor.id, t]));
  const ups = [], mk = [];
  for (const [i, a] of party.entries()) {
    const w = (a.prototypeToken?.width || 1) * G / 2, [x, y] = pts[i];
    if (have.has(a.id)) ups.push({ _id: have.get(a.id).id, x: x - w, y: y - w });
    else { const td = (await a.getTokenDocument({ x: x - w, y: y - w })).toObject(); mk.push(td); }
  }
  if (ups.length) await scene.updateEmbeddedDocuments("Token", ups, { animate: false, [MID]: { carry: true } });
  if (mk.length) await scene.createEmbeddedDocuments("Token", mk);
}
/** The festival staff in their departments. */
export const CAST_AT = { G01: ["horngrim"], G02: ["nixie"], G03: ["rivetta"], G04: ["torque"], G05: [], G06: ["tikka", "breeza"], G07: ["mags", "penny", "grindle"], G17: ["garrick"] };
export async function placeCast(S) {
  const scene = boardScene(); if (!scene) return;
  const mk = [];
  for (const [rid, who] of Object.entries(CAST_AT)) {
    if (!S.board.laid[rid]) continue;
    const pts = spots(S.board, rid, who.length + 4).slice(4);
    for (const [i, k] of who.entries()) {
      if (scene.tokens.some(t => t.getFlag(MID, "cast") === k)) continue;
      const d = await tokenData(scene, `cast-${k}`, pts[i][0], pts[i][1], { flags: { [MID]: { cast: k, managed: "cast" } } }); if (d) mk.push(d);
    }
  }
  if (mk.length) await scene.createEmbeddedDocuments("Token", mk);
}
/** Where the vehicles line up: the pit lane grid, or a node after a sector. */
function vehiclePoints(S, at, n) {
  const st = S.board;
  if (at === "pits") { const b = roomBox(st, "G07"); return Array.from({ length: n }, (_, i) => [b.x + 300 + i * 220, b.y + 300]); }
  const b = roomBox(st, at); if (!b) return vehiclePoints(S, "pits", n);
  const mid = b.h > 600 ? b.y + b.h / 2 : b.y + 300;
  return Array.from({ length: n }, (_, i) => [b.x + 160 + (i % 3) * 140, mid - 150 + Math.floor(i / 3) * 300]);
}
export const vehicleTokens = scene => (scene?.tokens ?? []).filter(t => t.actor?.getFlag(MID, "vehicle"));
export async function stageVehicles(S, at = "pits", order = null) {
  const scene = boardScene(); if (!scene) return;
  const C = S.C, rivals = R.rivalsOf(C), keys = ["crew-vehicle", ...rivals.map(r => `rival-${r.id}`)];
  const ids = order ? order.map(o => (o === "crew" ? "crew-vehicle" : `rival-${o}`)) : keys;
  const pts = vehiclePoints(S, at, ids.length), mk = [], ups = [];
  // vehicles of other classes leave the board
  const stale = vehicleTokens(scene).filter(t => !keys.includes(t.actor.getFlag(MID, "key"))).map(t => t.id); if (stale.length) await scene.deleteEmbeddedDocuments("Token", stale);
  for (const [i, key] of ids.entries()) {
    const status = key === "crew-vehicle" ? "running" : C.rivals[key.slice(6)]?.status;
    if (status === "stalled") continue;
    const t = scene.tokens.find(x => x.actor?.getFlag(MID, "key") === key), [x, y] = pts[i];
    if (t) ups.push({ _id: t.id, x: x - G / 2, y: y - G / 2, hidden: status === "dnf" });
    else { const d = await tokenData(scene, key, x, y, { flags: { [MID]: { managed: "vehicle" } } }); if (d) mk.push(d); }
  }
  if (ups.length) await scene.updateEmbeddedDocuments("Token", ups, { animate: true, animation: { duration: 1600 }, [MID]: { carry: true } });
  if (mk.length) await scene.createEmbeddedDocuments("Token", mk);
}
/** Stranded rivals under the red flag: put each beside the room it stalled in. */
export async function stallVehicles(S) {
  const scene = boardScene(); if (!scene) return;
  for (const r of R.rivalsOf(S.C)) {
    if (!r.stall) continue; const t = scene.tokens.find(x => x.actor?.getFlag(MID, "key") === `rival-${r.id}`); if (!t) continue;
    const k = CC.slotOfRoute(S.board, r.stall.room) ?? (LAYOUT.rooms[r.stall.room]?.slots?.[1]); if (!k) continue;
    const [x, y] = slotCentre(S.board, k);
    await t.update({ x: x - G / 2 + 120, y: y - G / 2 + 120, hidden: S.C.rivals[r.id].status === "dnf" }, { animate: true, [MID]: { carry: true } });
  }
}
/** Drive the crew's vehicle along a branch: to the branch, then on to the node. */
export async function driveCrew(S, route, to) {
  const scene = boardScene(); const t = scene?.tokens.find(x => x.actor?.getFlag(MID, "key") === "crew-vehicle"); if (!t) return;
  const k = CC.slotOfRoute(S.board, route); if (k) { const [x, y] = slotCentre(S.board, k); await t.update({ x: x - G / 2, y: y - G / 2 }, { animate: true, animation: { duration: 1200 }, [MID]: { carry: true } }); }
  const [px, py] = vehiclePoints(S, to, 1)[0]; await t.update({ x: px - G / 2, y: py - G / 2 }, { animate: true, animation: { duration: 1200 }, [MID]: { carry: true } });
}
export { CC, M };
