/**
 * The Goblin Grand Prix (AM-025), registered into the race engine: its vehicle classes and rival fields, gadgets,
 * keystones, crew roles, sectors and route faces, adaptive tracks, the rooms' awards and rewards, and its local rules.
 *
 * Bronze (Goblin Karts, the five goblin teams) is the book as printed. Silver, Gold and Platinum are this module's own
 * vehicle lines and rival fields, so that each level the crew climbs brings new vehicles and new competitors; they keep
 * the book's tested numbers (ratings, costs, timetable shapes) under new designs.
 */
import { REG, hasKey, face, faceLap, emergency, isNPC, bumpTrack } from "./race-core.mjs";
import { ROOMS, ROUTES } from "./gp-data.mjs";

/* ------------------------------------------------------------------ vehicle classes */
const SURF = { mud: ["GRAVEL", "MUD"], slicks: ["DRY", "HOT PAVED"], winter: ["SLICK", "ICE"] };
/** The book's catalogue as numbers; each class names and describes it in its own way. */
function catalogue(n) {
  return {
    chassis: {
      [n.c[0][0]]: { name: n.c[0][1], cost: 1, power: 1, handling: 1, integrity: 4, feature: `First pit repair restores 1 extra integrity.`, flags: { firstPitRepairBonus: true }, look: n.c[0][2] },
      [n.c[1][0]]: { name: n.c[1][1], cost: 1, power: 0, handling: 0, integrity: 7, feature: `Ignore the first 1 integrity loss each race.`, flags: { ignoreFirstDamageRace: true }, look: n.c[1][2] },
      [n.c[2][0]]: { name: n.c[2][1], cost: 0, power: 1, handling: 0, integrity: 5, feature: "The loaner. No special feature.", loaner: true, look: n.c[2][2] },
    },
    engine: {
      [n.e[0][0]]: { name: n.e[0][1], cost: 0, power: 0, heat: 1, feature: "Reliable baseline." },
      [n.e[1][0]]: { name: n.e[1][1], cost: 2, power: 1, heat: 2, feature: "Once per lap, start with 1 boost if none is held.", flags: { lapStartBoost: true } },
      [n.e[2][0]]: { name: n.e[2][1], cost: 2, power: 1, heat: 1, feature: "Tune automatically succeeds once per lap.", flags: { autoTuneLap: true } },
    },
    tyres: {
      [n.t[0][0]]: { name: n.t[0][1], cost: 0, handling: 0, surfaces: [], feature: "Any surface." },
      [n.t[1][0]]: { name: n.t[1][1], cost: 1, handling: 1, surfaces: SURF.mud, feature: "+1 handling only on gravel or mud (G10 lap 2, G13 lap 3)." },
      [n.t[2][0]]: { name: n.t[2][1], cost: 1, handling: 1, surfaces: SURF.slicks, feature: "+1 handling only on dry paving (G09 lap 1, G10 lap 1, G11)." },
      [n.t[3][0]]: { name: n.t[3][1], cost: 1, handling: 1, surfaces: SURF.winter, feature: "+1 handling only on slick or icy surfaces (G09 laps 2–3)." },
    },
    upgrade: {
      [n.u[0][0]]: { name: n.u[0][1], cost: 1, feature: "Raise G13 safe pace by 1 (max 3); does not stack with K2.", flags: { safeBonus: { routes: ["G13"], n: 1, max: 3, group: "climb" } } },
      [n.u[1][0]]: { name: n.u[1][1], cost: 1, feature: "On G11, or G10 when dry, one boost per lap saves 2 ticks instead of 1.", flags: { boostDouble: { when: [{ route: "G11" }, { route: "G10", surface: "DRY" }] } } },
      [n.u[2][0]]: { name: n.u[2][1], cost: 1, heatCap: 1, feature: "Heat capacity 5 instead of 4." },
      [n.u[3][0]]: { name: n.u[3][1], cost: 1, feature: "Ignore the first 1 integrity loss from a gravel or rough hazard each lap.", flags: { springs: { surfaces: ["GRAVEL", "ROUGH"] } } },
      [n.u[4][0]]: { name: n.u[4][1], cost: 1, feature: "Once per lap, ignore a failed handling test's time penalty; damage still applies.", flags: { stabiliserLap: true } },
      [n.u[5][0]]: { name: n.u[5][1], cost: 2, integrity: 2, power: -1, feature: "+2 max integrity, −1 power (minimum 2).", flags: { powerMin: 2 } },
      [n.u[6][0]]: { name: n.u[6][1], cost: 1, feature: "At G12, ignore the first wind failure penalty once per race.", flags: { windRace: true } },
      [n.u[7][0]]: { name: n.u[7][1], cost: 1, feature: "Pit repair restores one extra integrity per spare.", flags: { pitRepairBonus: true } },
      [n.u[8][0]]: { name: n.u[8][1], cost: 0, feature: "All crew may communicate regardless of which station they occupy." },
    },
  };
}
/** The book's rival timetable shapes (Storyteller Book, Rivals): laps 1, 2 and the restart, sectors A/B/C. */
const PROFILE = [
  { 1: [3, 4, 4], 2: [4, 5, 4], restart: [3, 4, 4], stall: { room: "G16" }, hook: "Needs cooling" },
  { 1: [4, 4, 4], 2: [4, 4, 5], restart: [4, 4, 4], hook: "Offers a tow" },
  { 1: [4, 3, 4], 2: [4, 4, 4], restart: [4, 3, 4], hook: "Shares maps" },
  { 1: [3, 5, 4], 2: [5, 4, 5], restart: [3, 5, 4], stall: { room: "G12" }, hook: "Needs a spare" },
  { 1: [3, 3, 5], 2: [4, 4, 5], restart: [3, 3, 5], hook: "Sponsor attention" },
];
const rivals = list => list.map(([id, team, captain, vehicle, look], i) => ({ id, team, captain, vehicle, look, times: { 1: PROFILE[i][1], 2: PROFILE[i][2], restart: PROFILE[i].restart }, stall: PROFILE[i].stall ?? null, hook: PROFILE[i].hook, profile: i }));

export const CLASSES = {
  bronze: { name: "Goblin Karts", tier: 1, vehicle: "kart", league: "The Goblin Grand Prix",
    blurb: "Scrap-built go-karts from the GAQE workshops: the Grand Prix as it has always been run.",
    PARTS: catalogue({
      c: [["skimmer", "Scrap Skimmer", "skimmer"], ["irontoad", "Iron Toad", "tank"], ["raptor", "Road Raptor (loaner)", "racer"]],
      e: [["cranker", "Clockwork Cranker"], ["embercore", "Embercore"], ["stormcoil", "Storm Coil"]],
      t: [["general", "General-purpose"], ["mud", "Mud Grippers"], ["slicks", "Track Slicks"], ["winter", "Winter Treads"]],
      u: [["reduction", "Reduction gearing"], ["highspeed", "High-speed gearing"], ["fins", "Cooling fins"], ["springs", "Spring suspension"], ["stabiliser", "Stabiliser"],
          ["frame", "Reinforced frame"], ["streamlined", "Streamlined body"], ["hubs", "Quick-release hubs"], ["crystal", "Communications crystal"]] }),
    EXCLUSIVE: [["reduction", "highspeed"]], DEFAULT_KART: { chassis: "raptor", engine: "cranker", tyres: "general", upgrades: [] },
    RIVALS: rivals([
      ["sprockets", "Screaming Sprockets", "Skid McSprocket", "Sprocket Screamer", { body: "#d8452b", trim: "#f2c94c", shape: "racer" }],
      ["irontoads", "Iron Toads", "Brakka", "The Toad Wagon", { body: "#4f6b3a", trim: "#a7b08a", shape: "tank" }],
      ["quietrev", "Quiet Revolution", "Luma", "Hush Runner", { body: "#3b5a8a", trim: "#cfe1ff", shape: "skimmer" }],
      ["turnips", "Thunder Turnips", "Pip", "Turnip Thunderer", { body: "#7a3d8f", trim: "#e9e2c0", shape: "buggy" }],
      ["goldenpiston", "Golden Piston", "Valeo", "The Gilded Piston", { body: "#c9a227", trim: "#5a3a12", shape: "racer" }]]) },
  silver: { name: "Steam Buggies", tier: 2, vehicle: "buggy", league: "The Brasslung League",
    blurb: "Pressure-boilered buggies from the dwarf and gnome foundries, admitted to the Grand Prix after the Treaty of the Twelve Spanners.",
    PARTS: catalogue({
      c: [["kettle", "Kettle Crawler", "skimmer"], ["tortoise", "Boilerplate Tortoise", "tank"], ["courier", "Cog Courier (loaner)", "buggy"]],
      e: [["puffer", "Piston Puffer"], ["firebox", "Firebox Furnace"], ["dynamo", "Galvanic Dynamo"]],
      t: [["rims", "All-weather Rims"], ["cleats", "Cleated Drums"], ["bands", "Polished Bands"], ["studs", "Spiked Studs"]],
      u: [["crawlerbox", "Crawler gearbox"], ["overdrive", "Overdrive gearbox"], ["radiator", "Copper radiator"], ["leaf", "Leaf springs"], ["gyro", "Gyro-stabiliser"],
          ["cage", "Riveted roll cage"], ["cowling", "Wind-cheat cowling"], ["quicklock", "Quick-lock axles"], ["tube", "Speaking tube"]] }),
    EXCLUSIVE: [["crawlerbox", "overdrive"]], DEFAULT_KART: { chassis: "courier", engine: "puffer", tyres: "rims", upgrades: [] },
    RIVALS: rivals([
      ["bellows", "The Brass Bellows", "Puffa Cogsworth", "Old Bellows", { body: "#b8733b", trim: "#f1d39a", shape: "buggy" }],
      ["rusthooks", "Rusthook Rollers", "Grizzle Hookjaw", "The Rust Roller", { body: "#7c4a2d", trim: "#c7a27a", shape: "tank" }],
      ["kettles", "The Copper Kettles", "Mim Tinderly", "Whistling Mim", { body: "#c8662f", trim: "#7fd1c7", shape: "skimmer" }],
      ["sootstack", "Sootstack Stampede", "Bolt Bramblefoot", "The Sootstack", { body: "#3a3a3a", trim: "#e0623a", shape: "buggy" }],
      ["gauge", "The Gilded Gauge", "Countess Vellum Spoke", "Gauge Royal", { body: "#e0c36a", trim: "#2a2a5a", shape: "racer" }]]) },
  gold: { name: "Rune Racers", tier: 3, vehicle: "skiff", league: "The Runewheel Circuit",
    blurb: "Glyph-carved skiffs that ride a hand's breadth above the road on ley-runners: the first vehicles of the planar era.",
    PARTS: catalogue({
      c: [["glyphskiff", "Glyphskiff", "skimmer"], ["bastion", "Wardstone Bastion", "tank"], ["leyrunner", "Ley Runner (loaner)", "racer"]],
      e: [["hearth", "Hearthstone Rune"], ["wyrmfire", "Wyrmfire Rune"], ["stormcall", "Stormcall Rune"]],
      t: [["leyskids", "Ley Skids"], ["earthward", "Earthward Runners"], ["sunward", "Sunward Runners"], ["frostward", "Frostward Runners"]],
      u: [["anchor", "Anchor glyph"], ["haste", "Haste glyph"], ["frost", "Frost sigil"], ["cushion", "Cushioning ward"], ["balance", "Balance ward"],
          ["plating", "Bastion plating"], ["veil", "Slipstream veil"], ["mending", "Mending knot"], ["whisper", "Whisper stones"]] }),
    EXCLUSIVE: [["anchor", "haste"]], DEFAULT_KART: { chassis: "leyrunner", engine: "hearth", tyres: "leyskids", upgrades: [] },
    RIVALS: rivals([
      ["hexwheel", "The Hexwheel Coven", "Morwen Ashlock", "Cauldron Comet", { body: "#3d2a5c", trim: "#7cf0a0", shape: "skimmer" }],
      ["orrery", "The Obsidian Orrery", "Archivist Quillon", "The Orrery", { body: "#1f2430", trim: "#b8c4ff", shape: "tank" }],
      ["mendicants", "The Moonlit Mendicants", "Sister Fennick", "Lantern Skiff", { body: "#5c6e8a", trim: "#f3f0d8", shape: "skimmer" }],
      ["thornwheel", "The Thornwheel Druids", "Old Barkle", "Bramble Barque", { body: "#3d5a2a", trim: "#d6a85a", shape: "buggy" }],
      ["auric", "The Auric Ascendancy", "Lord Glimmerwick", "Sunspear", { body: "#e8c34a", trim: "#7a1f2a", shape: "racer" }]]) },
  platinum: { name: "Sky Skimmers", tier: 4, vehicle: "skimmer", league: "The Interplanar Invitational",
    blurb: "Hover-hulled skimmers with aether turbines, built for the circuits beyond the Material Plane.",
    PARTS: catalogue({
      c: [["featherhull", "Featherhull", "skimmer"], ["thunderkeel", "Thunderkeel", "tank"], ["cloudcutter", "Cloudcutter (loaner)", "racer"]],
      e: [["aether", "Aether Turbine"], ["dragonheart", "Dragonheart Core"], ["tempest", "Tempest Coil"]],
      t: [["pads", "Hover pads"], ["gritfans", "Grit fans"], ["glidevanes", "Glide vanes"], ["icevanes", "Ice vanes"]],
      u: [["ballast", "Trim ballast"], ["afterburner", "Afterburner lens"], ["manifold", "Frost manifold"], ["gimbal", "Gimbal mounts"], ["gyrokeel", "Gyro keel"],
          ["mithral", "Mithral ribs"], ["fairing", "Sky-sail fairing"], ["skyhook", "Skyhook clamps"], ["shells", "Sending shells"]] }),
    EXCLUSIVE: [["ballast", "afterburner"]], DEFAULT_KART: { chassis: "cloudcutter", engine: "aether", tyres: "pads", upgrades: [] },
    RIVALS: rivals([
      ["wyrmwing", "The Wyrmwing Riders", "Captain Scaleby", "Scaleby's Wyrm", { body: "#2f7a5a", trim: "#ffd36a", shape: "racer" }],
      ["cartographers", "The Celestial Cartographers", "Navigator Orrin", "The Astrolabe", { body: "#e6ecf5", trim: "#3a6ad1", shape: "skimmer" }],
      ["gale", "The Gale Sisters", "Zephyra and Zenna", "Twin Gale", { body: "#7fc8e8", trim: "#ffffff", shape: "skimmer" }],
      ["armada", "The Ironsky Armada", "Admiral Grubnok", "Ironsky Flagship", { body: "#4a4f57", trim: "#d1402a", shape: "tank" }],
      ["sovereign", "The Sovereign Sparks", "Prince Halcyon", "Halcyon's Spark", { body: "#d8d8e8", trim: "#9a6ad1", shape: "racer" }]]) },
};

/* ------------------------------------------------------------------ gadgets, keystones, roles */
export const GADGETS = {
  shield: { name: "Shield Plate", effect: { cancelDamage: 1 }, text: "Cancel 1 integrity damage. A response: no action.", buy: 1 },
  chalk: { name: "Traction Chalk", effect: { handlingBonus: 1 }, text: "+1 on one handling test (within the +2 cap)." },
  deflector: { name: "Wind Deflector", effect: { cancelCheckpoint: ["B"] }, text: "Ignore the wind delay at G12 once." },
  booster: { name: "Spark Booster", effect: { boostHeat: true }, text: "Gain 1 boost and 1 heat immediately.", buy: 1 },
  decoy: { name: "Magnetic Decoy", effect: { combat: true }, text: "Distract one Magnet Muncher for one round; it cannot pull this round." },
  patch: { name: "Quick Patch", effect: { restore: 1 }, text: "Restore 1 integrity without a spare (Mechanic action)." },
  beacon: { name: "Signal Beacon", effect: { cancelBlocked: true }, text: "Cancel a blocked-route delay, or mark one protected service route." },
};
export const KEYS = {
  K1: { name: "Certified Balance Plate", room: "G03", racing: "Once per lap, ignore one excess-pace test (not other hazards).", finale: "One action auto-completes DRIVE.", flags: { skipTestLap: true } },
  K2: { name: "Transmission Assembly", room: "G04", racing: "+1 safe pace at G13 (the Engineer's Climb); max 3, does not stack with reduction gearing.", finale: "One action auto-completes DRIVE.",
        flags: { safeBonus: { routes: ["G13"], n: 1, max: 3, group: "climb", needsAction: { role: "engineer", action: "climb" } } } },
  K3: { name: "Brake Governor", room: "G05", racing: "Once per lap, cancel the time and damage of one failed handling test.", finale: "One action enables STOP (once the venue is safe).", flags: { cancelFailLap: true } },
  K4: { name: "Emergency Marshal Pennant", room: "G06", racing: "Auto-resolves the G16 marshal request.", finale: "PEOPLE begins complete.", flags: { autoSpecial: { routes: ["G16"] } } },
  K5: { name: "Cooling Regulator", room: "G11", racing: "Once per lap, remove 1 heat as a free response before overheating.", finale: "One action auto-completes COOLANT; no Furnace Imps arrive.", flags: { coolLap: true } },
  K6: { name: "Control Relay", room: "G14", racing: "The Navigator saves 1 tick on G14 once per lap.", finale: "One action opens PRIORITY ACCESS.", flags: { shortcutLap: { routes: ["G14"] } } },
};
const rte = (C, plan) => plan.route;
export const ROLES = {
  driver: { name: "Driver", imagi: ["skill", "senses"], dnd: [{ kind: "check", key: "dex" }], npc: "Steady or lower, at safe pace; no saved tick.",
    actions: { line: { name: "Hold the safe line (save 1 tick once a lap)" } } },
  engineer: { name: "Engineer", imagi: ["smarts", "skill"], dnd: [{ kind: "skill", key: "arc" }, { kind: "check", key: "int" }], npc: "Cools 1 heat.",
    actions: { cool: { name: "Cool (remove 2 heat)" }, tune: { name: "Tune (earn 1 boost)" },
      climb: { name: "Climb (K2: +1 safe pace at G13)", roll: false, when: (C, p) => rte(C, p) === "G13" && hasKey(C, "K2"), whenText: "needs K2 at G13" } } },
  navigator: { name: "Navigator", imagi: ["senses", "smarts"], dnd: [{ kind: "skill", key: "prc" }, { kind: "skill", key: "inv" }], npc: "Scouts: reveals the printed pace and route.",
    actions: { guide: { name: "Guide (+1 to the handling test)" },
      shortcut: { name: "Controlled shortcut (K6 at G14: −1 tick once a lap)", roll: false, when: (C, p) => rte(C, p) === "G14" && hasKey(C, "K6"), whenText: "needs K6 at G14" } } },
  mechanic: { name: "Mechanic", imagi: ["muscle", "skill"], dnd: [{ kind: "check", key: "str" }, { kind: "check", key: "dex" }], npc: "Spends a spare to restore 1 if damaged.",
    actions: { repair: { name: "Repair (spend a spare: +2, or +1 on a failure)", when: C => C.spares > 0, whenText: "no spares left" },
      patch: { name: "Quick Patch (+1, no spare)", roll: false, when: C => C.gadgets.includes("patch"), whenText: "needs a Quick Patch" } } },
  strategist: { name: "Strategist", imagi: ["smarts", "charm"], dnd: [{ kind: "check", key: "int" }, { kind: "skill", key: "per" }], npc: "+1 to the handling test, not with a Guide.",
    actions: { coordinate: { name: "Coordinate (+1 to the handling test)" }, plan: { name: "Pit planning (save 1 tick once a lap)" } } },
  safety: { name: "Safety officer", imagi: ["senses", "tough"], dnd: [{ kind: "skill", key: "prc" }, { kind: "check", key: "con" }], npc: "Cancels 1 integrity loss once a lap.",
    actions: { shield: { name: "Shield (cancel 1 integrity loss)" }, assist: { name: "Assist a stranded racer (+1 tick, sportsmanship)", roll: false },
      marshal: { name: "Marshal the service lane (G16)", when: (C, p) => rte(C, p) === "G16", whenText: "only at G16", auto: C => hasKey(C, "K4") } } },
};
export const ROLE_ORDER = ["driver", "engineer", "navigator", "mechanic", "strategist", "safety"];
export const TRACKS = {
  engineering: { name: "Engineering", tiers: ["Normal boss stations", "Free boost before the race; one finale station starts at 1", "As 3–4, and skip the first thermal pulse"] },
  cohesion: { name: "Cohesion", tiers: ["Normal", "One reroll per lap", "As 3–4, and one finale reroll"] },
  safety: { name: "Safety", tiers: ["PEOPLE starts 0/2 unless K4", "PEOPLE starts 1/2", "PEOPLE starts complete"] },
  reputation: { name: "Reputation", tiers: ["Standard help", "1 spare before lap 2", "As 3–4, and one NPC station action in the finale"] },
};
export const trackBand = v => (v >= 5 ? 2 : v >= 3 ? 1 : 0);

/* ------------------------------------------------------------------ rooms: discoveries, keys, gadgets, awards (Storyteller Book, part 3) */
const aw = (id, label, tracks) => ({ id, label, tracks });
export const EXTRAS = {
  G01: { awards: [aw("G01-fair", "Negotiated fair terms for all crew, substitutes included", { reputation: 1 })],
         rewards: [{ id: "G01-contract", label: "Contract, map and 6 requisition credits", evidence: "P1", flag: "contract" }], handouts: ["contract", "jobs"] },
  G02: { disc: ["D14", "D17"], awards: [aw("G02-shared", "Explicit shared jobs and consent", { cohesion: 1 }), aw("G02-teach", "A player taught a teammate their role", { cohesion: 1 })],
         rewards: [{ id: "G02-nixie", label: "Nixie included: 1 spare part", spares: 1 }], roles: true },
  G03: { disc: ["D07", "D10", "D13"], awards: [aw("G03-test", "Balanced the test cart", { engineering: 1 }), aw("G03-all", "Completed every inspection", { safety: 1 })],
         rewards: [{ id: "G03-k1", label: "K1 Certified Balance Plate", keys: ["K1"], flag: "certG03" }, { id: "G03-credit", label: "Found the missing fastener and loose brake line: +1 credit", credits: 1 }],
         handouts: ["G03"], failure: { label: "Rivetta demonstrates (+1 prep tick)", prep: 1 } },
  G04: { disc: ["D04", "D05", "D06"], awards: [aw("G04-demo", "Completed the gear demonstration", { engineering: 1 }), aw("G04-explain", "Someone explained it to another player", { cohesion: 1 })],
         rewards: [{ id: "G04-k2", label: "K2 Transmission Assembly and 1 spare", keys: ["K2"], spares: 1, flag: "certG04" }], handouts: ["G04"], failure: { label: "Tested blindly (+1 prep tick)", prep: 1 } },
  G05: { disc: ["D01", "D02", "D03"], awards: [aw("G05-safe", "Identified the safe approach", { safety: 1 }), aw("G05-diag", "Correct diagnosis", { engineering: 1 })],
         rewards: [{ id: "G05-k3", label: "K3 Brake Governor and the traction chart", keys: ["K3"], flag: "certG05" }], handouts: ["G05"], hazard: "G05" },
  G06: { disc: ["D15", "D16", "D17"], awards: [aw("G06-solve", "Solved the stand allocation", { safety: 1 }), aw("G06-heard", "Residents heard; accessible routes included", { reputation: 1 })],
         rewards: [{ id: "G06-k4", label: "K4 Marshal Pennant and a Signal Beacon", keys: ["K4"], gadgets: ["beacon"], flag: "dept-G06" }], handouts: ["G06"] },
  G07: { disc: ["D12", "D15", "D17"], awards: [aw("G07-plan", "A clear pit plan", { cohesion: 1 }), aw("G07-test", "A controlled test", { engineering: 1 })],
         rewards: [{ id: "G07-memo", label: "Pit memo (Evidence P2)", evidence: "P2", flag: "dept-G07" }], handouts: ["G07"], workshop: true },
  G08: { disc: ["D13", "D17"], awards: [aw("G08-route", "Crew agreed on routing before moving", { cohesion: 1 })] },
  G09: { disc: ["D02", "D03"], awards: [aw("G09-contain", "Contained the Grease Gremlin", { safety: 1 })],
         rewards: [{ id: "G09-chalk", label: "Traction Chalk", gadgets: ["chalk"] }, { id: "G09-gone", label: "Gremlin contained: no gremlin or extra slick on later laps", flag: "gremlinContained" }], tactical: true, hazard: "G09" },
  G10: { disc: ["D01", "D07", "D09"], awards: [aw("G10-rail", "Reported the broken upper rail", { safety: 1 })],
         rewards: [{ id: "G10-rail-flag", label: "Rail reported: lap 3 safe pace stays 2", flag: "railReported" }] },
  G11: { disc: ["D08", "D12"], awards: [aw("G11-air", "Restored the airflow", { engineering: 1 })],
         rewards: [{ id: "G11-k5", label: "K5 Cooling Regulator", keys: ["K5"] }], tactical: true, hazard: "G11" },
  G12: { disc: ["D09", "D12"], awards: [aw("G12-air", "Corrected the airflow (not by destroying the rotor)", { engineering: 1 })],
         rewards: [{ id: "G12-notice", label: "Ventilation notice (Evidence P3)", evidence: "P3" }, { id: "G12-deflector", label: "Both consoles neutral: Wind Deflector", gadgets: ["deflector"] }],
         handouts: ["G12"], tactical: true },
  G13: { disc: ["D04", "D05", "D06"], awards: [aw("G13-explain", "Explained the force–distance trade-off", { engineering: 1 })],
         rewards: [{ id: "G13-spare", label: "Approached safely: 1 spare from lift storage", spares: 1 }], handouts: ["G13"] },
  G14: { disc: ["D11", "D12"], awards: [aw("G14-bridge", "Stabilised the bridge", { engineering: 1 })],
         rewards: [{ id: "G14-k6", label: "K6 Control Relay", keys: ["K6"] }, { id: "G14-intact", label: "Bridge intact: 1 spare and a Magnetic Decoy", spares: 1, gadgets: ["decoy"] },
                   { id: "G14-l1", label: "Repaired on lap 1: lap 2 bridge safe pace +1", flag: "bridgeL1" }], handouts: ["G14"], tactical: true },
  G15: { disc: ["D10", "D13"], awards: [aw("G15-sorter", "Preserved the sorter", { reputation: 1 }), aw("G15-feed", "Solved the feed", { engineering: 1 })],
         rewards: [{ id: "G15-loot", label: "2 spares, a Quick Patch and a reinforced chassis voucher", spares: 2, gadgets: ["patch"], flag: "dept-G15" }, { id: "G15-titan", label: "Titan saved: lends an extra repair in the finale", flag: "titanSaved" }], tactical: true },
  G16: { disc: ["D14", "D16", "D17"], awards: [aw("G16-assist", "Assisted competitors without rushing the crowd", { safety: 1, reputation: 1 })],
         rewards: [{ id: "G16-sign", label: "Duplicate sign: People before course (Evidence P1)", evidence: "P1" }, { id: "G16-commend", label: "Safety commendation", flag: "commendation" }] },
  G17: { disc: ["D12", "D18"], awards: [aw("G17-honest", "Reported defects honestly", { reputation: 1 })], handouts: ["strips"] },
  G18: { disc: ["D18"] },
};
/** Discovery Cards that add one automatic step at each finale station. */
export const STATION_DISCOVERIES = { drive: ["D04", "D07"], coolant: ["D08", "D12"], people: ["D16", "D17"], priority: ["D12", "D18"] };

/* ------------------------------------------------------------------ the circuit */
export const SECTORS = [
  { id: "A", name: "Sector A", fork: "G08", merge: "A", routes: ["G09", "G10"], checkpoint: { room: "A", name: "Checkpoint A" } },
  { id: "B", name: "Sector B", fork: "A", merge: "G12", routes: ["G11", "G13"], checkpoint: { room: "G12", name: "Checkpoint B: the Wind Tunnel", outcomes: { bypass: "Bypass via Mags (+2 ticks)" } } },
  { id: "C", name: "Sector C", fork: "G12", merge: "G17", routes: ["G14", "G16"], checkpoint: { room: "G17", name: "Checkpoint C: the Final Gate", outcomes: { wrong: "Stamps out of order (+1 tick)" } } },
];

/** Register the Goblin Grand Prix with the race engine. */
export function configureGP() {
  Object.assign(REG, {
    id: "goblin-grand-prix", title: "The Goblin Grand Prix",
    CLASSES, CLASS_ORDER: ["bronze", "silver", "gold", "platinum"],
    GADGETS, MAX_GADGETS: 2, STARTER_GADGETS: ["shield", "chalk"], KEYS, ROLES, ROLE_ORDER,
    SECTORS, ROUTES, ROOMS, TRACKS, TRACK_MAX: 6,
    LAPS: { official: 2, total: 3, redFlag: { lap: 3, after: "A" } },
    PROFILES: PROFILE.map(p => ({ times: { 1: p[1], 2: p[2], restart: p.restart }, stall: p.stall ?? null, hook: p.hook })),
  });
  REG.hooks = {
    effSafe(C, route, safe) {
      const lap = faceLap(C);
      if (route === "G10" && lap === 3 && !C.race.restart && C.flags.railReported) return Math.max(safe, 2);
      if (route === "G14" && lap === 2 && C.flags.bridgeL1) return safe + 1;
      return safe;
    },
    failHeat: (C, route) => (route === "G11" ? 1 : 0),
    guideDiscount: (C, route) => (route === "G10" ? { label: "Smooth run on the Banked Ridge (Navigator)", n: 1 } : null),
    special(C, route, plan, stops, results) {
      if (route !== "G16" || emergency(C)) return null;
      if (hasKey(C, "K4")) return { notes: ["K4 Marshal Pennant: the marshal request resolves itself."] };
      if (plan.actions?.safety === "marshal" && !isNPC(C, "safety") && results.safety === true) return { notes: ["The Safety officer marshals the service lane."] };
      if (stops.special === "ok") return { notes: ["The service lane is cleared."] };
      return { delays: [["Marshal stops traffic at the service lane", 2]], notes: ["Stewards assist automatically."] };
    },
    checkpointDelay(C, sec, outcome) {
      if (sec.id === "B" && outcome === "bypass") return { label: "Wind Tunnel bypass (Mags)", n: 2, wind: true };
      if (sec.id === "C" && outcome === "wrong") return { label: "Stamps out of order", n: 1 };
      return { label: "Checkpoint", n: 0 };
    },
    onRaceStart(C) { if (C.tracks.engineering >= 3 && !C.flags.freeBoost) { C.flags.freeBoost = true; C.kart.boost = Math.min(REG.BASE.maxBoost, C.kart.boost + 1); } },
    onPit(C, lap) { if (lap === 1 && C.tracks.reputation >= 3 && !C.flags.repSpare) { C.flags.repSpare = true; C.spares += 1; } },
  };
  return REG;
}
/** A finished room reward: apply it to the race. Returns false if already given. */
export function giveReward(C, rw) {
  if (C.done[rw.id]) return false;
  C.done[rw.id] = true;
  for (const k of rw.keys ?? []) if (!C.keys.includes(k)) { C.keys.push(k); C.keys.sort(); }
  for (const g of rw.gadgets ?? []) C.gadgets.push(g);
  C.spares += rw.spares ?? 0;
  C.credits.earned += rw.credits ?? 0;
  if (rw.evidence) C.evidence[rw.evidence] = true;
  if (rw.flag) C.flags[rw.flag] = true;
  return true;
}
export const roomExtras = rid => EXTRAS[rid] ?? {};
export { bumpTrack };
