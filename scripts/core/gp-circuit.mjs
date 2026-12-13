/** The Goblin Grand Prix circuit, laid out on the tile grid after the AM-025 race mat: G08 → Sector A → Checkpoint A →
 *  Sector B → G12 → Sector C → G17, two branch slots per sector, the pit lane (G07) as the return loop, the paddock
 *  (G02–G06 between the pits and Reception, G01) in front of it, G15 in Sector C's infield and G18 behind the STOP TEST door. */
import { configureCircuit } from "./circuit-core.mjs";
const row = (r, c0, c1) => Array.from({ length: c1 - c0 + 1 }, (_, i) => `${r},${c0 + i}`);
const col = (c, r0, r1) => Array.from({ length: r1 - r0 + 1 }, (_, i) => `${r0 + i},${c}`);
export const GP_LAYOUT = {
  maxN: 9, cols: [-4, 3], rows: [-4, 1],
  rooms: {
    G01: { name: "Grand Prix Reception", slots: row(1, -3, 1), doors: row(1, -3, 1).map(k => [k, "N"]), cat: "paddock" },
    G02: { name: "The Crew Exchange", slots: ["0,-3"], doors: [["0,-3", "N"], ["0,-3", "S"]], cat: "paddock" },
    G03: { name: "Scrutineering Station", slots: ["0,-2"], doors: [["0,-2", "N"], ["0,-2", "S"]], cat: "paddock" },
    G04: { name: "The Gearworks", slots: ["0,-1"], doors: [["0,-1", "N"], ["0,-1", "S"]], cat: "paddock" },
    G05: { name: "The Brake Laboratory", slots: ["0,0"], doors: [["0,0", "N"], ["0,0", "S"]], cat: "paddock" },
    G06: { name: "The Spectator Concourse", slots: ["0,1"], doors: [["0,1", "N"], ["0,1", "S"]], cat: "paddock" },
    G07: { name: "Pit Lane & Control Tower", slots: row(-1, -4, 2), doors: [["-1,-4", "N"], ["-1,2", "N"], ...row(-1, -3, 1).map(k => [k, "S"])], cat: "pits" },
    G08: { name: "The Switching Yard", slots: col(-4, -4, -2), doors: [["-4,-4", "E"], ["-2,-4", "E"], ["-2,-4", "S"]], cat: "node" },
    A: { name: "Checkpoint A", slots: col(-2, -4, -2), doors: [["-4,-2", "W"], ["-4,-2", "E"], ["-2,-2", "W"], ["-2,-2", "E"]], cat: "node" },
    G12: { name: "The Wind Tunnel", slots: col(0, -4, -2), doors: [["-4,0", "W"], ["-4,0", "E"], ["-2,0", "W"], ["-2,0", "E"]], cat: "node" },
    G17: { name: "The Final Gate", slots: col(2, -4, -2), doors: [["-4,2", "W"], ["-2,2", "W"], ["-2,2", "S"], ["-3,2", "E"]], cat: "node" },
    IA: { name: "Infield: the Gremlin Pond", slots: ["-3,-3"], cat: "infield" },
    IB: { name: "Infield: the Sponsors' Lawn", slots: ["-3,-1"], cat: "infield" },
    G15: { name: "The Salvage Cul-de-Sac", slots: ["-3,1"], doors: [["-3,1", "N"], ["-3,1", "S"]], cat: "detour", detour: true },
    G18: { name: "The Overdrive Chamber", slots: ["-3,3"], doors: [["-3,3", "W"]], cat: "detour", detour: true },
  },
  sectors: {
    A: { slots: { 1: "-4,-3", 2: "-2,-3" }, infield: "IA", node: "A" },
    B: { slots: { 1: "-4,-1", 2: "-2,-1" }, infield: "IB", node: "G12" },
    C: { slots: { 1: "-4,1", 2: "-2,1" }, infield: null, node: "G17" },
  },
  // branch tiles as drawn in slot 1 (slot 2 shows them turned half round): every branch runs west–east; G14 also opens on the infield
  routes: { G09: ["W", "E"], G10: ["W", "E"], G11: ["W", "E"], G13: ["W", "E"], G14: ["W", "E", "S"], G16: ["W", "E"] },
  gates: [{ id: "stop", room: "G17", slot: "-3,2", side: "E", locked: true, to: "G18", name: "STOP TEST" }],
  begin: ["G01", "G02", "G03", "G04", "G05", "G06", "G07", "G08"],
};
export const configureGPCircuit = () => configureCircuit(GP_LAYOUT);
