/**
 * A racing labyrinth's board, built on maze-core (pure data). The same 6 × 6-square tiles, doorways and wall geometry as
 * the labyrinths; here the tiles are the circuit. A venue describes its LAYOUT: fixed rooms (single tiles or clusters),
 * the sectors with their two branch slots, the infield between them, gates and hidden detours. The board lays itself:
 * the paddock and the pits at the start, a sector's branch faces and the node beyond when the crew reaches its fork (or a
 * hero opens the gate on foot), detours when their door is opened. Between laps a sector's branches may swap slots,
 * turning half round as they go; tokens ride their tile (maze-core carryPoint) and occupied tiles never move.
 */
import * as M from "./maze-core.mjs";

export const LAYOUT = { maxN: 9, cols: [-4, 3], rows: [-4, 1], rooms: {}, sectors: {}, routes: {}, gates: [], begin: [] };
const SIDES = M.SIDES;

/** Wall segments for one tile of a room: full sides, or two pieces round a doorway; none on a side inside the room. */
function tileWalls(doors, inner) {
  const T = M.TILE, [a, b] = M.DOOR, out = [];
  const seg = { N: [[0, 0], [T, 0]], E: [[T, 0], [T, T]], S: [[T, T], [0, T]], W: [[0, T], [0, 0]] };
  for (const s of SIDES) {
    if (inner.includes(s)) continue;
    const [[x1, y1], [x2, y2]] = seg[s];
    if (!doors.includes(s)) { out.push([x1, y1, x2, y2, "solid"]); continue; }
    const pt = t => [x1 + (x2 - x1) * t, y1 + (y2 - y1) * t];
    // the doorway is squares 2–4 of the edge, measured the same way round whichever way the edge runs
    const lo = s === "S" || s === "W" ? (T - b) / T : a / T, hi = s === "S" || s === "W" ? (T - a) / T : b / T;
    out.push([x1, y1, ...pt(lo), "solid"], [...pt(hi), x2, y2, "solid"]);
  }
  return out;
}
/** Register a venue's layout with maze-core (tile codes, edges and walls). */
export function configureCircuit(layout) {
  Object.assign(LAYOUT, layout);
  const TILES = {};
  for (const [rid, R] of Object.entries(LAYOUT.rooms)) {
    R.slots.forEach((k, i) => {
      const inner = SIDES.filter(s => R.slots.includes(M.neighbour(k, s)));
      const doors = (R.doors ?? []).filter(([dk]) => dk === k).map(([, s]) => s);
      TILES[`${rid}#${i}`] = { name: R.name ?? rid, room: rid, edges: [...inner, ...doors].join(""), walls: tileWalls(doors, inner), fixed: true, cat: R.cat ?? "room" };
    });
  }
  for (const [route, doors] of Object.entries(LAYOUT.routes)) TILES[route] = { name: route, room: route, edges: doors.join(""), walls: tileWalls(doors, []), fixed: false, cat: "branch" };
  M.REG.TILES = TILES; M.REG.UNIQUE = new Set(); M.REG.START = []; M.REG.FIXED_START = 0; M.REG.HUB = "x";
  return LAYOUT;
}
export const planned = () => { const s = new Set(); for (const R of Object.values(LAYOUT.rooms)) R.slots.forEach(k => s.add(k)); for (const S of Object.values(LAYOUT.sectors)) { s.add(S.slots[1]); s.add(S.slots[2]); } return s; };
export const roomCode = (rid, i = 0) => `${rid}#${i}`;

export function createBoard() {
  const st = { version: 1, maxN: LAYOUT.maxN, n: LAYOUT.maxN, slots: {}, used: [], lw: {}, anchors: [], laid: {}, gates: {}, log: [] };
  for (const rid of LAYOUT.begin) layRoom(st, rid);
  return st;
}
export function layRoom(st, rid) {
  const R = LAYOUT.rooms[rid]; if (!R || st.laid[rid]) return [];
  R.slots.forEach((k, i) => M.place(st, k, roomCode(rid, i), 0, { fixed: true, room: rid }));
  st.laid[rid] = true;
  for (const g of LAYOUT.gates) if (g.room === rid && g.locked && !st.gates[g.id]) { st.gates[g.id] = "locked"; M.setThreshold(st, g.slot, g.side, "gate"); st.slots[g.slot].thresholds[g.side].gate = g.id; }
  st.log.push({ t: "lay", rid });
  return [...R.slots];
}
/** Lay a sector's branch faces (slot 1 as drawn, slot 2 turned half round), its infield and the node it leads to. */
export function laySector(st, sid, faces) {
  const S = LAYOUT.sectors[sid]; if (!S) return [];
  const out = [];
  for (const n of [1, 2]) { const k = S.slots[n]; if (!st.slots[k]) { M.place(st, k, faces[n], n === 1 ? 0 : 2, { route: faces[n], sector: sid }); out.push(k); } }
  for (const rid of [S.infield, S.node, ...(S.with ?? [])]) if (rid) out.push(...layRoom(st, rid));
  st.laid[`sector:${sid}`] = true;
  return out;
}
export const sectorLaid = (st, sid) => !!st.laid[`sector:${sid}`];
/** The route shown in a sector slot. */
export const routeIn = (st, sid, n) => st.slots[LAYOUT.sectors[sid].slots[n]]?.route ?? null;
export const slotOfRoute = (st, route) => Object.keys(st.slots).find(k => st.slots[k].route === route) ?? null;
/** Swap a sector's branches. Returns the moves for carrying tokens, or null. */
export function swapSector(st, sid) {
  const S = LAYOUT.sectors[sid], a = S.slots[1], b = S.slots[2];
  if (!st.slots[a] || !st.slots[b]) return null;
  const A = st.slots[a], B = st.slots[b];
  st.slots[a] = { ...B, rot: (B.rot + 2) % 4 }; st.slots[b] = { ...A, rot: (A.rot + 2) % 4 };
  st.log.push({ t: "swap", sid });
  return [{ from: a, to: b, turn: 2 }, { from: b, to: a, turn: 2 }];
}
export function unlockGate(st, id) {
  const g = LAYOUT.gates.find(x => x.id === id); if (!g || st.gates[id] !== "locked") return false;
  const s = st.slots[g.slot]; if (s) delete s.thresholds[M.unrotSide(g.side, s.rot)];
  st.gates[id] = "open"; st.log.push({ t: "gate", id });
  return true;
}
/** Which room or route a slot belongs to. */
export const roomAt = (st, k) => st.slots[k]?.route ?? st.slots[k]?.room ?? null;
export const slotsOf = (st, rid) => Object.keys(st.slots).filter(k => roomAt(st, k) === rid);
/** What lies behind a slot that is still dark: a sector (its slot or node), a detour room, or nothing. */
export function opensTo(k) {
  for (const [sid, S] of Object.entries(LAYOUT.sectors)) if (S.slots[1] === k || S.slots[2] === k) return { sector: sid };
  for (const [rid, R] of Object.entries(LAYOUT.rooms)) if (R.slots.includes(k)) {
    if (R.detour) return { room: rid };
    for (const [sid, S] of Object.entries(LAYOUT.sectors)) if (S.node === rid || S.infield === rid) return { sector: sid };
    return { room: rid };
  }
  return null;
}
/** Every wall of the board, in squares. A doorway onto darkness that leads nowhere is drawn as wall. */
export function walls(st, pad) {
  const P = planned();
  return M.walls(st, pad).map(w => {
    if (w.kind === "door" && (w.boundary || (w.reveal && !P.has(w.reveal)))) return { ...w, kind: "solid", reveal: null, boundary: false };
    if (w.kind === "door" && w.reveal) return { ...w, opens: opensTo(w.reveal) };
    return w;
  });
}
/** The circuit's extent in squares (for the scene size). */
export function extent(pad) {
  const [c0, c1] = LAYOUT.cols, [r0, r1] = LAYOUT.rows, K = M.half(LAYOUT.maxN);
  return { x0: pad + (c0 + K) * M.TILE - pad, y0: pad + (r0 + K) * M.TILE - pad, w: (c1 - c0 + 1) * M.TILE + 2 * pad, h: (r1 - r0 + 1) * M.TILE + 2 * pad };
}
export { M };
