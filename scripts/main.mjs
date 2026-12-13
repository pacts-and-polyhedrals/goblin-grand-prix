/**
 * Amazing Mazes AM-025: The Goblin Grand Prix — a self-building racing labyrinth for Foundry VTT v14, in Imagi-Nations
 * or 5e, on the Labyrinth engine (maze-core) with the Amazing Mazes race engine, garage and league.
 * Asmo, Pacts & Polyhedrals (Ben Vale).
 */
import { MID, registerSettings, setting, isImagi } from "./config.mjs";
import { installSocket, isLeader, request, registerHandler, requireGM } from "./foundry/net.mjs";
import { configureGP } from "./core/gp-content.mjs";
import { configureGPCircuit } from "./core/gp-circuit.mjs";
import * as R from "./core/race-core.mjs";
import * as CC from "./core/circuit-core.mjs";
import * as LG from "./core/league-core.mjs";
import { registerAI } from "./ai/run.mjs";
import { GPPanel, clickAction } from "./foundry/panel.mjs";
import { LeagueWindow, registerPaddock } from "./foundry/dialogs.mjs";
import { offerInstall, install } from "./foundry/install.mjs";
import { wireRollButtons, onRollResult, onImagiPrompt } from "./foundry/checks.mjs";
import { registerRace, sectorRoll, dashboard } from "./foundry/race.mjs";
import { registerFinale, stationResult } from "./foundry/finale.mjs";
import { roomCard, giveRewardH, awardH, discoverH, revealHandout, switchH, titanRegenerates } from "./foundry/rooms.mjs";
import { stage, standDown, toBoard } from "./foundry/tactical.mjs";
import { onTacticalMove, hazardResult, checkHazard, hazardPick, registerWithTrapForge } from "./foundry/hazards.mjs";
import { loadS, withS } from "./foundry/state.mjs";
import { boardScene, draw, roomOfToken } from "./foundry/board.mjs";
import { announce, whisper, isHero, roomText, esc, heal } from "./foundry/util.mjs";
const quiet = p => p.catch(e => console.warn(`${MID} |`, e));
const gm = fn => async data => { requireGM(data.userId); return fn(data); };

Hooks.once("init", () => {
  configureGP(); configureGPCircuit();
  registerSettings();
  let league = null;
  game.modules.get(MID).api = {
    panel: () => GPPanel.open(), league: () => (league ??= new LeagueWindow()).render({ force: true }), install: () => install(),
    /** For planar expansions: the race engine, the circuit builder and the league they plug into. */
    engine: { race: R, circuit: CC, league: LG, registerVenue: LG.registerVenue },
  };
});

/** Where a roll was for. */
async function dispatch(purpose, ok) {
  if (!purpose) return;
  if (purpose.type === "sector") return sectorRoll(purpose, ok);
  if (purpose.type === "station" || purpose.type === "stop") return stationResult(purpose, ok);
  if (purpose.type === "hazard" || purpose.type === "pulse") return hazardResult(purpose, ok);
}
async function doorOpened({ sceneId, wallId }) {
  const scene = game.scenes.get(sceneId), wall = scene?.walls.get(wallId), opens = wall?.getFlag(MID, "opens"); if (!opens) return;
  const S0 = loadS(); if (!S0) return;
  if (opens.sector) {
    if (CC.sectorLaid(S0.board, opens.sector)) return;
    await withS(async S => { CC.laySector(S.board, opens.sector, S.C.faces[opens.sector]); });
    await draw(loadS());
    return announce("A gate swings open", `<p>Beyond it, ${R.sectorDef(opens.sector).name}'s track faces are laid out, waiting.</p>`);
  }
  if (opens.room === "G18") { if (S0.board.gates.stop !== "open") return; return request("gp.openG18", { userId: game.user.id }); }
  if (opens.room) {
    if (S0.board.laid[opens.room]) return;
    await withS(async S => { CC.layRoom(S.board, opens.room); });
    await draw(loadS());
    return roomCard(opens.room, { why: "A door opens onto it." });
  }
}
async function heroMoved({ sceneId, tokenId }) {
  const scene = game.scenes.get(sceneId), t = scene?.tokens.get(tokenId); if (!t || !isHero(t)) return;
  if (scene.getFlag(MID, "tactical")) return onTacticalMove(t);
  if (!scene.getFlag(MID, "board")) return;
  const S = loadS(); if (!S) return;
  const rid = roomOfToken(S.board, t); if (!rid || S.cards?.[rid]) return;
  await withS(async S2 => { S2.cards ??= {}; S2.cards[rid] = true; if (!S2.C.visited.includes(rid) && R.REG.ROUTES[rid]) S2.C.visited.push(rid); });
  return roomCard(rid, { why: `${t.name} enters.` });
}
function registerHandlers() {
  registerRace(); registerFinale(); registerPaddock();
  registerHandler("gp.install", gm(() => install()));
  registerHandler("gp.read", gm(async ({ rid }) => { const T = (await roomText())[rid]; if (T) await announce(`${rid} · ${T.name}`, `<div class="lom-read"><p>${esc(T.read)}</p></div>`, { kind: "handout" }); }));
  registerHandler("gp.reward", gm(giveRewardH));
  registerHandler("gp.award", gm(awardH));
  registerHandler("gp.discover", gm(discoverH));
  registerHandler("gp.handout", gm(({ key }) => revealHandout(key)));
  registerHandler("gp.switch", gm(switchH));
  registerHandler("gp.standDown", gm(({ rid }) => standDown(rid)));
  registerHandler("gp.tactical", gm(({ rid, go }) => stage(rid, { go })));
  registerHandler("gp.toBoard", gm(() => toBoard()));
  registerHandler("gp.hazardCheck", gm(({ rid }) => hazardPick(rid)));
  registerHandler("gp.hazardAsk", gm(({ rid, actorId, name, stats, save }) => checkHazard(rid, actorId, { name, stats, save })));
  registerHandler("gp.rollResult", async data => { const r = await onRollResult(data); if (r) await dispatch(r.purpose, r.ok); });
  registerHandler("gp.rollManual", gm(({ purpose, ok }) => dispatch(purpose, ok)));
  registerHandler("gp.door", doorOpened);
  registerHandler("gp.moved", heroMoved);
}

Hooks.once("ready", async () => {
  installSocket(); registerHandlers();
  if (!isImagi()) registerAI();
  if (!["imagi-nations", "dnd5e"].includes(game.system?.id)) ui.notifications.warn("The Goblin Grand Prix runs in Imagi-Nations or dnd5e worlds.");
  if (isLeader()) await offerInstall();
  if (game.user.isGM) setTimeout(() => quiet(registerWithTrapForge()), 0);
});
Hooks.on("updateWall", (wall, changes) => {
  if (!isLeader() || changes.ds !== CONST.WALL_DOOR_STATES.OPEN || wall.getFlag(MID, "managed") !== "wall") return;
  quiet(request("gp.door", { sceneId: wall.parent.id, wallId: wall.id }));
});
Hooks.on("updateToken", (doc, changes, options) => {
  if (!isLeader() || options?.[MID]?.carry || !("x" in changes || "y" in changes)) return;
  if (!doc.parent?.getFlag(MID, "board") && !doc.parent?.getFlag(MID, "tactical")) return;
  quiet(request("gp.moved", { sceneId: doc.parent.id, tokenId: doc.id }));
});
Hooks.on("renderChatMessageHTML", (message, html) => {
  const root = html instanceof HTMLElement ? html : html[0]; if (!root) return;
  wireRollButtons(message, root);
  root.querySelectorAll("[data-loe-action]").forEach(el => { if (!game.user.isGM) { el.remove(); return; } el.addEventListener("click", clickAction); });
});
// Imagi-Nations prompts: when the hero answers, the leader resolves what it was for
Hooks.on("updateChatMessage", message => { if (!isLeader() || !message.getFlag(MID, "purpose")) return; quiet(onImagiPrompt(message).then(r => r && dispatch(r.purpose, r.ok))); });
// the finale: the end of each combat round in the Overdrive Chamber; the Scrap Titan regenerates while its belts run
Hooks.on("updateCombat", (combat, changes) => {
  if (!isLeader()) return;
  const scene = combat.scene;
  if ("round" in changes && scene?.getFlag(MID, "tactical") === "G18" && setting("autoFinaleRounds") && changes.round > 1) {
    const S = loadS(); if (S?.C?.finale && !S.C.finale.resolved && S.C.finale.round === changes.round - 1) quiet(request("gp.endRound", { userId: game.user.id }));
  }
  if (("turn" in changes || "round" in changes) && scene?.getFlag(MID, "tactical") === "G15") {
    const t = combat.combatant?.token; const S = loadS();
    if (t?.getFlag(MID, "code") === "ST" && !t.getFlag(MID, "stoodDown") && S && titanRegenerates(S.C)) {
      const n = [2, 4, 8, 12][Math.max(0, (S.tier ?? 1) - 1)], n5 = [4, 8, 15, 22][Math.max(0, (S.tier ?? 1) - 1)];
      quiet(heal(t.actor, isImagi() ? n : n5).then(() => whisper("The Scrap Titan regenerates", `<p>Both supply belts still feed it: +${isImagi() ? n : n5}. Switch both bins to RECYCLE to stop it.</p>`)));
    }
  }
});
Hooks.on("updateSetting", s => { if (s.key === `${MID}.campaign`) GPPanel.refresh(); });
Hooks.on("getSceneControlButtons", controls => {
  if (!game.user.isGM) return;
  try { const t = controls.tokens ?? controls.token; if (t?.tools) t.tools.gpPanel = { name: "gpPanel", title: "Goblin Grand Prix Panel", icon: "fa-solid fa-flag-checkered", order: 97, button: true, visible: true, onChange: () => GPPanel.open() }; } catch (e) { /* use the macro */ }
});
