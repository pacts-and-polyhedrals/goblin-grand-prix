export const MID = "goblin-grand-prix";
export const SOCKET = `module.${MID}`;
export const PAD = 6;                 // one tile of padding round the board, in squares
export const G = 100;                 // pixels per square
export const ASSET = p => `modules/${MID}/assets/${p}`;
export const TIER_NAMES = ["Bronze", "Silver", "Gold", "Platinum"];
/** Which rules the world plays: Imagi-Nations (the book's primary system) or the 5e-compatible statistics. */
export const SYS = () => (game.system?.id === "dnd5e" ? "dnd5e" : "imagi");
export const isImagi = () => SYS() === "imagi";

export function registerSettings() {
  const reg = (k, o) => game.settings.register(MID, k, o);
  reg("campaign", { scope: "world", config: false, type: Object, default: null });
  reg("installedVersion", { scope: "world", config: false, type: String, default: "" });
  reg("scenes", { scope: "world", config: false, type: Object, default: {} });
  reg("tier", { scope: "world", config: true, type: Number, default: 1, choices: { 1: "Bronze (Imagi 3–4 · 5e level 4)", 2: "Silver (Imagi 6–8 · 5e level 7)", 3: "Gold (Imagi 11–14 · 5e level 14)", 4: "Platinum (Imagi 16–18 · 5e level 18)" },
    name: "Tier", hint: "Choose one tier for the whole adventure (Bestiary & Tier Tables). It sets every room's difficulty, hazards and creatures, and the vehicle class the crew races in: Goblin Karts, Steam Buggies, Rune Racers or Sky Skimmers." });
  reg("storyMode", { scope: "world", config: true, type: Boolean, default: false, name: "Story Mode",
    hint: "The book's gentler option: Bronze rosters reduced to one minion, no character hazard damage, vehicle integrity loss at most 1, boss pulses become setbacks." });
  reg("printedTimetable", { scope: "world", config: true, type: Boolean, default: true, name: "Rivals keep the printed timetable",
    hint: "On: each team runs the Storyteller Book's sector times. Off (replay): the five timetables are dealt to the teams at random each race, so the same circuit never plays out the same way twice. Times never change to catch the crew." });
  reg("swapChance", { scope: "world", config: true, type: Number, default: 50, range: { min: 0, max: 100, step: 10 }, name: "Branches swap between laps (%)",
    hint: "The chance that a sector's two branches swap slots when the crew returns to the pits. Occupied tiles never move." });
  reg("autoSpawn", { scope: "world", config: true, type: Boolean, default: true, name: "Stage creatures on the tactical maps", hint: "When the crew goes to a tactical map, its creatures for the tier are placed (hidden until you reveal them)." });
  reg("spawnHidden", { scope: "world", config: true, type: Boolean, default: true, name: "Place creatures hidden" });
  reg("autoFinaleRounds", { scope: "world", config: true, type: Boolean, default: true, name: "Finale: run the end of each combat round",
    hint: "In the Overdrive Chamber, when the combat round advances the module runs the end of the round: the safety clock, closed lanes, thermal pulses, phase changes and Furnace Imps." });
  reg("useTrapForge", { scope: "world", config: true, type: Boolean, default: true, name: "Offer the hazards to Trap Forge",
    hint: "With Trap Forge (pp-trap-forge) active in a 5e world, the Grand Prix's hazards appear in its preset list under Goblin Grand Prix. The module's own hazard zones run either way." });
  // the foe AI (5e), as in the Labyrinth of Madness
  reg("soloAI", { scope: "world", config: true, type: Boolean, default: false, name: "Solo play: foes act on their own (5e)",
    hint: "dnd5e worlds: on a hostile creature's turn the foe AI plans what it does, moves it, rolls its attacks and asks you to confirm each step. Creatures that have stood down (their objective met) never act." });
  reg("soloPause", { scope: "world", config: true, type: String, default: "plan", name: "Solo play: when the foe AI waits for you",
    choices: { plan: "Confirm its plan, every hit, save and lot of damage", hits: "Only hits, saves and damage", none: "Never" } });
  reg("flanking", { scope: "world", config: true, type: Boolean, default: true, name: "Flanking (optional rule, 5e)" });
  reg("soloRecharge", { scope: "world", config: true, type: Boolean, default: true, name: "Solo play: roll foes' recharge abilities" });
  reg("soloAdvance", { scope: "world", config: true, type: Boolean, default: false, name: "Solo play: move on to the next turn by itself" });
}
export const setting = k => game.settings.get(MID, k);
export const setSetting = (k, v) => game.settings.set(MID, k, v);
export const tier = () => Math.min(4, Math.max(1, Number(setting("tier")) || 1));
export const tierName = (t = tier()) => TIER_NAMES[t - 1];
export const story = () => !!setting("storyMode");
