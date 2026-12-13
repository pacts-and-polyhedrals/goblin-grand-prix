/** The Storyteller's Grand Prix Panel: where the crew stands, and only the buttons for the step it is on. */
import { MID, tier, tierName, setting, isImagi, story } from "../config.mjs";
import * as R from "../core/race-core.mjs";
import * as F from "../core/gp-finale.mjs";
import { GADGETS, KEYS, TRACKS, CLASSES, trackBand } from "../core/gp-content.mjs";
import { loadS, getGarage, GR } from "./state.mjs";
import { request } from "./net.mjs";
import { esc, btn, row, links, partyActors } from "./util.mjs";
import { contentStatus } from "./install.mjs";
import { STEP, standingsHtml, dashboard } from "./race.mjs";
import { finaleStatus } from "./finale.mjs";
import { openWorkshop, openRoles, openShop, openPlanner, openPit, openPriority, openStationRoll, openGarage, LeagueWindow } from "./dialogs.mjs";
import { boardScene } from "./board.mjs";
import { tacticalScene } from "./tactical.mjs";

const { ApplicationV2, DialogV2 } = foundry.applications.api;
export class GPPanel extends ApplicationV2 {
  static DEFAULT_OPTIONS = { id: "gp-panel", classes: ["loe-panel", "gp-panel"], tag: "div", window: { title: "The Goblin Grand Prix", icon: "fa-solid fa-flag-checkered", resizable: true }, position: { width: 580, height: "auto" } };
  static #i = null;
  static open() { (this.#i ??= new this()).render({ force: true }); }
  static refresh() { if (this.#i?.rendered) this.#i.render(); }
  async _renderHTML() {
    const S = loadS(), C = S?.C, cs = contentStatus(), V = getGarage(), b = btn;
    let h = `<p>${tierName()} tier · ${isImagi() ? "Imagi-Nations" : "5e-compatible"}${story() ? " · Story Mode" : ""} · vehicle class <b>${esc(CLASSES[R.classForTier(tier())].name)}</b>${V ? ` · garage: ${esc(V.crewName)}, licence ${esc(GR.licenceName(V))}` : ""}</p>`;
    if (cs.installed !== cs.module) h += `<p class="loe-warn"><strong>Content ${cs.installed ? cs.installed + " is out of date" : "is not installed"}</strong> (module ${cs.module}).</p>${row(b("Install / update content now", "gp.install", {}, "primary"))}`;
    if (!C) {
      h += `<p>Choose the tier in the module settings first. Beginning lays the paddock, the pit lane and the Switching Yard, puts the party at Reception with Horngrim, and lines the vehicles up in the pit lane. The circuit lays itself as the crew reaches each fork.</p>${row(b("Begin the Grand Prix", "gp.begin", {}, "primary"), b("The garage", "local.garage"), b("League tables", "local.league"))}`;
    } else {
      const r = C.race, K = R.classOf(C);
      h += `<p class="gp-step"><b>Now:</b> ${esc(STEP(C))}</p>${dashboard(C)}`;
      h += `<section class="loe-status">
        <div><span>Keys</span><strong>${esc(C.keys.join(", ") || "none")}</strong></div>
        <div><span>Gadgets</span><strong>${esc(C.gadgets.map(g => GADGETS[g].name).join(", ") || "none")}</strong></div>
        <div><span>Credits</span><strong>${R.creditsLeft(C)}</strong> <small>prep ticks ${C.prepTicks} ${b("−", "gp.prep", { delta: -1 })}${b("+", "gp.prep", { delta: 1 })}</small></div>
        <div><span>Evidence</span><strong>${["P1", "P2", "P3"].map(p => C.evidence[p] ? p : `<s>${p}</s>`).join(" ")}</strong></div>
        <div style="grid-column:1/-1"><span>Discoveries</span><strong>${esc(C.discoveries.sort().join(", ") || "none")}</strong></div>
        ${Object.entries(TRACKS).map(([k, t]) => `<div><span>${t.name}</span><strong>${C.tracks[k]}/6</strong> ${b("−", "gp.track", { track: k, delta: -1 })}${b("+", "gp.track", { track: k, delta: 1 })} <small>${esc(t.tiers[trackBand(C.tracks[k])])}</small></div>`).join("")}
        <div><span>Sportsmanship</span><strong>${C.sportsmanship}</strong></div></section>`;
      // the step
      if (r.status === "prep") h += `<h3>The paddock</h3>${row(b("Workshop", "local.workshop"), b("Crew roles", "local.roles"), b("Stores", "local.shop"))}${row(b("Start the race", "gp.startRace", {}, "primary"))}`;
      else if (r.pending) h += `<h3>${esc(R.sectorDef(r.sector).name)}: ${esc(r.pending.plan.route)}</h3><p class="small">Waiting for: ${esc(r.pending.waiting.join(", ") || "the Storyteller's finish card")}</p>${row(b("Count missing rolls as failures", "gp.resolveMissing"), b("Abandon this sector", "gp.abandonSector", {}, "danger"))}`;
      else if (["racing", "restart", "emergency"].includes(r.status) && r.sector) h += row(b(`Go: ${R.sectorDef(r.sector).name}`, "gp.sector", {}, "primary"));
      else if (r.status === "pits") h += row(b("Pit stop", "local.pit", {}, "primary"), b("Crew roles", "local.roles"), b("Workshop", "local.workshop"), b("Stores", "local.shop"));
      else if (r.status === "emergencyDone" && !C.finale) h += row(b("Open the Overdrive Chamber", "gp.openG18", {}, "primary"));
      if (r.status === "emergency") h += `<p class="small">Stranded rivals:</p>${row(...R.rivalsOf(C).filter(x => x.stall).map(x => C.rivals[x.id].assisted ? `<span class="gp-done">✓ ${esc(x.team)}</span>` : b(`Assist ${x.team}`, "gp.assist", { id: x.id })))}`;
      if (C.finale) {
        const Fi = C.finale;
        h += `<h3>The Overdrive Engine</h3>${finaleStatus(C)}`;
        if (!Fi.resolved) {
          for (const [k, s] of Object.entries(F.STATIONS)) {
            if (F.complete(Fi, k)) { h += `<p class="small">✓ ${s.name} complete.</p>`; continue; }
            h += `<div class="loe-row"><b class="gp-st">${s.name}</b>${s.keys.some(x => C.keys.includes(x)) ? b(`Key (${s.keys.filter(x => C.keys.includes(x)).join("/")})`, "gp.station", { st: k, how: "key" }, "primary") : ""}${b("Ask for a check", "local.stationRoll", { st: k })}${b("✓", "gp.station", { st: k, how: "success" })}${b("✗", "gp.station", { st: k, how: "fail" })}${!Fi.discUsed[k] ? b("Discovery", "gp.station", { st: k, how: "discovery" }) : ""}${Fi.fails[k] >= 2 ? b("Staff override", "gp.station", { st: k, how: "override" }) : ""}${Fi.npcAction && !Fi.npcUsed ? b("NPC helps", "gp.station", { st: k, how: "npc" }) : ""}</div>`;
          }
          if (F.stopReady(Fi)) h += `<div class="loe-row"><b class="gp-st">STOP</b>${C.keys.includes("K3") ? b("K3: STOP", "gp.stop", { how: "k3" }, "primary") : ""}${b("Ask for a check", "local.stationRoll", { st: "stop" })}${b("✓", "gp.stop", { how: "success" })}${b("✗", "gp.stop", { how: "fail" })}</div>`;
          h += row(Object.keys(F.STATIONS).every(k => F.complete(Fi, k)) ? b("Priority console", "local.priority", {}, "primary") : "", b("End the round", "gp.endRound"), Fi.oeDown ? "" : b("The Engine is at 0", "gp.engineDown", {}, "danger"));
        } else h += `<p><b>${esc(F.ENDINGS[Fi.resolved].name)}.</b> ${esc(F.ENDINGS[Fi.resolved].text)}</p>${row(Fi.resolved === "reprogrammed" && !r.restart ? b("Recertify and restart lap 3", "gp.restart", {}, "primary") : "", b("Debrief", "gp.debrief"))}`;
      }
      if (r.status === "over" || C.finale?.resolved) h += row(b("Debrief", "gp.debrief"), S.paid ? "" : b("Pay the contract", "gp.pay"), S.settled ? "" : b("Settle into the garage and league", "gp.settle", {}, "primary"));
      h += `<details class="lom-fold"><summary>Standings</summary>${standingsHtml(C)}</details>`;
      h += `<details class="lom-fold"><summary>Maps</summary>${row(b("The circuit", "local.view", { board: true }), ...["G09", "G11", "G12", "G14", "G15", "G18"].map(k => b(k, "local.view", { rid: k })))}</details>`;
      h += `<details class="lom-fold"><summary>Solo play (5e foe AI)</summary><p class="small">${isImagi() ? "The foe AI runs in dnd5e worlds." : setting("soloAI") ? "Foes act on their own." : "Off: switch on in the module settings."}</p>${isImagi() ? "" : row(b("Run this foe's turn", "gp.ai.run"), b("AI off for selected", "local.aiToggle", { off: true }), b("AI on for selected", "local.aiToggle", { off: false }))}</details>`;
      h += `<details class="lom-fold"><summary>Garage, league, content</summary>${row(b("The garage", "local.garage"), b("League tables", "local.league"), b("Reinstall content", "gp.install"), b("Begin again", "gp.begin", {}, "danger"))}</details>`;
    }
    const d = document.createElement("div"); d.innerHTML = h; return d;
  }
  _replaceHTML(r, c) { c.replaceChildren(r); }
  _onRender() { this.element.querySelectorAll("[data-loe-action]").forEach(el => el.addEventListener("click", ev => clickAction(ev))); }
}
let league = null;
export async function clickAction(ev) {
  ev.preventDefault();
  const el = ev.currentTarget, action = el.dataset.loeAction; let args = {}; try { args = JSON.parse(el.dataset.loeArgs || "{}"); } catch (e) { /* none */ }
  if (!game.user.isGM) return ui.notifications.warn("Only the Storyteller can use that.");
  const local = { "local.workshop": openWorkshop, "local.roles": openRoles, "local.shop": openShop, "local.plan": openPlanner, "local.pit": openPit, "local.priority": openPriority,
    "local.stationRoll": openStationRoll, "local.garage": openGarage, "local.league": () => (league ??= new LeagueWindow()).render({ force: true }),
    "local.view": a => (a.board ? boardScene() : tacticalScene(a.rid))?.view() };
  if (local[action]) { try { await local[action](args); } catch (e) { ui.notifications.error(e.message); } return GPPanel.refresh(); }
  if (action === "local.aiToggle") { const ids = (canvas.tokens?.controlled ?? []).map(t => [t.document.parent.id, t.document.id]); if (!ids.length) return ui.notifications.warn("Select the foes' tokens first."); return request("gp.ai.toggle", { ids, off: !!args.off }); }
  if (action === "gp.begin" && loadS()) { const ok = await DialogV2.confirm({ window: { title: "Begin again?" }, content: "<p>This clears the running Grand Prix (the board and the race) and starts from Reception. The garage, career and league are kept.</p>" }); if (!ok) return; }
  el.disabled = true;
  try { await request(action, args); } catch (e) { ui.notifications.error(e.message); } finally { el.disabled = false; GPPanel.refresh(); }
}
