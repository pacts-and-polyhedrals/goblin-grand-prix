/** Installs the Grand Prix: journals, the actors for this world's system, the six tactical maps and the macros. Safe to run again. */
import { MID, setting, setSetting, SYS } from "../config.mjs";
import { tacticalData, links } from "./util.mjs";
import { installTactical } from "./tactical.mjs";
import { loadS, syncVehicleArt } from "./state.mjs";
const TITLE = "The Goblin Grand Prix";
const data = async f => (await fetch(`modules/${MID}/data/${f}`)).json();
async function folder(name, type, parent = null) {
  return game.folders.find(f => f.type === type && f.name === name && (f.folder?.id ?? null) === (parent?.id ?? null)) ?? Folder.create({ name, type, color: "#2d6a3a", folder: parent?.id ?? null, sorting: "m" });
}
async function installJournals() {
  const journals = await data("journals.json"), root = await folder(TITLE, "JournalEntry");
  const F = { book: await folder("The Books", "JournalEntry", root), rooms: await folder("Locations G01–G18", "JournalEntry", root), handouts: await folder("For the Players", "JournalEntry", root), lore: null }, sub = {};
  F.lore = F.handouts;
  for (const j of journals) if (j.subfolder && !sub[j.subfolder]) sub[j.subfolder] = await folder(j.subfolder, "JournalEntry", F[j.folder] ?? root);
  const docs = journals.map(j => { const { folder: f, subfolder, ...rest } = j; return { ...rest, folder: (subfolder ? sub[subfolder] : F[f] ?? root).id }; });
  const old = docs.filter(d => game.journal.get(d._id)).map(d => d._id);
  if (old.length) await JournalEntry.deleteDocuments(old);
  for (let i = 0; i < docs.length; i += 10) await JournalEntry.createDocuments(docs.slice(i, i + 10), { keepId: true });
  // pages the players had already found stay found
  const S = loadS(), L = await links(), cf = game.journal.get(L.crewFolder);
  if (S && cf) {
    const pages = [...(S.C.discoveries ?? []).map(d => L.discoveries[d]?.page), ...Object.keys(S.revealed ?? {}).map(k => L.handouts[k]?.page)].filter(Boolean);
    if (pages.length) await cf.updateEmbeddedDocuments("JournalEntryPage", pages.map(p => ({ _id: p, "ownership.default": -1 })));
  }
  return docs.length;
}
async function installActors() {
  const actors = await data(`actors-${SYS() === "dnd5e" ? "dnd5e" : "imagi-nations"}.json`), root = await folder(TITLE, "Actor");
  const F = { creatures: await folder("Creatures by tier", "Actor", root), cast: await folder("Festival cast", "Actor", root), vehicles: await folder("Vehicles", "Actor", root) };
  const docs = actors.map(a => ({ ...a, folder: (a.flags[MID].creature ? F.creatures : a.flags[MID].cast ? F.cast : F.vehicles).id,
    ...(a.flags[MID].key === "crew-vehicle" ? { ownership: { default: CONST.DOCUMENT_OWNERSHIP_LEVELS.OBSERVER } } : {}) }));
  const fresh = docs.filter(d => !game.actors.get(d._id)), old = docs.filter(d => game.actors.get(d._id));
  for (let i = 0; i < fresh.length; i += 20) await Actor.createDocuments(fresh.slice(i, i + 20), { keepId: true });
  for (const d of old) { const { items, _id, ...rest } = d; if (d.flags[MID].key === "crew-vehicle") { delete rest.img; delete rest.prototypeToken; } await game.actors.get(_id).update(rest); }
}
async function installScenes() {
  const T = await tacticalData(), root = await folder(TITLE, "Scene");
  for (const [rid, def] of Object.entries(T)) await installTactical(rid, def, root);
}
async function installMacros() {
  const root = await folder(TITLE, "Macro");
  for (const m of [{ name: "Grand Prix Panel", img: `modules/${MID}/assets/markers/gp.webp`, command: `game.modules.get("${MID}").api.panel();` },
                   { name: "Grand Prix League Tables", img: `modules/${MID}/assets/markers/stamp.webp`, command: `game.modules.get("${MID}").api.league();` }]) {
    const have = game.macros.find(x => x.name === m.name && x.getFlag(MID, "macro")); const d = { ...m, type: "script", folder: root.id, flags: { [MID]: { macro: true } } };
    if (have) await have.update(d); else await Macro.create(d);
  }
}
export async function install() {
  const v = game.modules.get(MID).version, failed = [];
  ui.notifications.info(`${TITLE}: installing content ${v}…`);
  for (const [name, fn] of [["journals", installJournals], ["actors", installActors], ["maps", installScenes], ["macros", installMacros]]) {
    try { await fn(); } catch (e) { console.error(`${MID} | ${name}`, e); failed.push(`${name} (${e.message})`); }
  }
  const S = loadS(); if (S) { try { await syncVehicleArt(S.C); } catch (e) { /* optional */ } }
  if (!failed.length || !failed.some(f => f.startsWith("journals") || f.startsWith("actors"))) await setSetting("installedVersion", v);
  if (failed.length) ui.notifications.error(`${TITLE}: some content did not install: ${failed.join("; ")}. Use "Install / update content" in the panel to try again.`, { permanent: true });
  else ui.notifications.info(`${TITLE} ${v} is installed. Choose the tier in the module settings, then open the Grand Prix Panel.`);
  return !failed.length;
}
export const contentStatus = () => ({ module: game.modules.get(MID).version, installed: setting("installedVersion") || null });
export async function offerInstall() {
  const v = game.modules.get(MID).version, have = setting("installedVersion"); if (have === v) return;
  const ok = await foundry.applications.api.DialogV2.confirm({ window: { title: TITLE }, rejectClose: false, yes: { label: have ? "Update now" : "Install now" }, no: { label: "Later" },
    content: `<p>${have ? `Update from ${have} to ${v}?` : "Install the Goblin Grand Prix into this world?"}</p><p>Adds the Storyteller Book, the Racing Handbook, the Bestiary and Discovery Handbook, a journal for each of the 18 locations, <em>A History of the Goblin Grand Prix</em>, the players' Crew Folder (pages appear as the crew finds them), ${SYS() === "dnd5e" ? "5e" : "Imagi-Nations"} actors for every creature at all four tiers, the festival cast and every vehicle, six tactical maps and two macros.</p>` });
  if (ok) await install(); else ui.notifications.warn(`${TITLE}: content ${v} is not installed yet. The panel has "Install / update content".`, { permanent: true });
}
