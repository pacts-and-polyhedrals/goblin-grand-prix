/** Room cards (private to the Storyteller) and everything a room hands out: rewards, awards, Discovery Cards, handouts, puzzle switches. */
import { MID, tier, tierName, isImagi, story } from "../config.mjs";
import * as R from "../core/race-core.mjs";
import { EXTRAS, GADGETS, KEYS, giveReward } from "../core/gp-content.mjs";
import { ROOMS, CREATURES } from "../core/gp-data.mjs";
import { esc, btn, row, whisper, announce, links, roomText, link } from "./util.mjs";
import { withS, loadS } from "./state.mjs";

/** Puzzle switches the Storyteller flips as the crew works the room (Storyteller Book, part 3). */
export const PUZZLES = {
  G04: { title: "The gear bench", choices: [{ id: "ratio", label: "Gear pair", options: ["12 → 36", "24 → 24", "36 → 12"], answer: "12 → 36", right: "The heavy weight rises slowly: a 3:1 reduction.", wrong: "It jams harmlessly. Nixie resets the bench and hands over the ratio chart." }] },
  G09: { title: "The grease reservoir", switches: [{ id: "basin", label: "Gremlin guided into the sealed basin" }], solved: "The Grease Gremlin is contained: it stops painting the bend.", standDown: ["GG"] },
  G11: { title: "The cooling regulator", switches: [{ id: "fan", label: "Fan turned outward" }, { id: "coolant", label: "Coolant stations opened" }, { id: "filter", label: "Filter cleared and regulator fitted" }],
         solved: "Airflow restored: the Furnace Imps lose their heat and retreat.", standDown: ["FI"], need: ["fan", "coolant"] },
  G12: { title: "The fan consoles", switches: [{ id: "f1", label: "Console F1 to NEUTRAL" }, { id: "f2", label: "Console F2 to NEUTRAL" }, { id: "lever", label: "Release lever pulled", needs: ["f1", "f2"] }],
         solved: "Both consoles neutral: the Gale Rotor loses lift and the gate releases.", standDown: ["GR", "SC"], need: ["f1", "f2", "lever"] },
  G14: { title: "The field plates", choices: ["A", "B", "C"].map((p, i) => ({ id: p, label: `Plate ${p}`, options: ["N", "S"], answer: ["N", "S", "N"][i], right: `Plate ${p} confirmed.`, wrong: `Plate ${p} repels: like marked poles push apart.` })),
         solved: "All three plates match the log (A N, B S, C N): the bridge is stable and the Magnet Munchers stop.", standDown: ["MM"] },
  G15: { title: "The supply bins", switches: [{ id: "bin1", label: "Bin 1 switched to RECYCLE" }, { id: "bin2", label: "Bin 2 switched to RECYCLE" }, { id: "scrap", label: "Approved scrap load offered (sorting mode)" }],
         solved: "Both bins on RECYCLE: the Scrap Titan can no longer regenerate.", standDown: [], need: ["bin1", "bin2"], also: { scrap: "The Titan returns to sorting mode: it and its Scuttlers stand down.", scrapStand: ["ST", "SC"] } },
};
export const puzzleSolved = (C, rid) => {
  const P = PUZZLES[rid], st = C.puzzles?.[rid] ?? {}; if (!P) return false;
  if (P.choices) return P.choices.every(c => st[c.id] === c.answer);
  return (P.need ?? P.switches.map(s => s.id)).every(id => st[id]);
};
export const titanRegenerates = C => !(C.puzzles?.G15?.bin1 && C.puzzles?.G15?.bin2);

function tierLine(rid) {
  const t = tier(), c = ROOMS[rid]?.tiers?.[t - 1]; if (!c) return "";
  const ros = c.roster.length ? c.roster.map(([code, n]) => `${story() ? Math.min(n, 1) : n} ${CREATURES[code].name}`).join(", ") : "no creatures";
  return `<p class="small"><b>${tierName(t)}:</b> ${isImagi() ? `Imagi +${c.imagi}` : `DC ${c.dc}`} · vehicle loss ${story() ? Math.min(1, c.kart) : c.kart} · foot hazard ${story() ? "none (Story Mode)" : isImagi() ? c.hazI : c.hazD} · ${esc(ros)}</p>`;
}
const fold = (title, body, open = false) => `<details class="lom-fold"${open ? " open" : ""}><summary>${esc(title)}</summary>${body}</details>`;
/** The Storyteller's card for a room. */
export async function roomCard(rid, { why = "" } = {}) {
  const S = loadS(), C = S?.C; const T = (await roomText())[rid], L = await links(), ex = EXTRAS[rid] ?? {};
  if (!T) return whisper(rid === "A" ? "Checkpoint A" : rid, `<p>${why}</p>`);
  let h = `<p class="loe-cat">${esc(T.category)} · ${esc(T.where)}</p>${why ? `<p><em>${esc(why)}</em></p>` : ""}`;
  h += `<div class="lom-read"><p>${esc(T.read)}</p></div>${row(btn("Read aloud to the table", "gp.read", { rid }))}`;
  h += `<p><b>Objective.</b> ${esc(T.objective)}</p>${tierLine(rid)}`;
  h += fold("Clues", `<p>${esc(T.clues)}</p>`) + fold("Solutions", `<p>${esc(T.solutions)}</p>`) + fold("Failure and recovery", `<p>${esc(T.failure)}</p>${ex.failure ? row(btn(ex.failure.label, "gp.prep", { delta: ex.failure.prep, rid })) : ""}`);
  h += fold("Progressive links and reward", `<p>${esc(T.links)}</p><p><b>Reward.</b> ${esc(T.reward)}</p><p><b>Adaptive.</b> ${esc(T.adapt)}</p>`);
  if (C) {
    const parts = [];
    for (const rw of ex.rewards ?? []) parts.push(C.done[rw.id] ? `<span class="gp-done">✓ ${esc(rw.label)}</span>` : btn(`Give: ${rw.label}`, "gp.reward", { rid, id: rw.id }));
    for (const a of ex.awards ?? []) parts.push(C.awards[a.id] ? `<span class="gp-done">✓ ${esc(a.label)}</span>` : btn(`${a.label} (${Object.entries(a.tracks).map(([k, v]) => `${k} +${v}`).join(", ")})`, "gp.award", { rid, id: a.id }));
    if (parts.length) h += fold("Rewards and adaptive tracks (each once)", `<div class="loe-row gp-stack">${parts.join("")}</div>`, true);
    const ds = (ex.disc ?? []).map(d => C.discoveries.includes(d) ? `<span class="gp-done">✓ ${d}</span>` : btn(`Discovery ${d}: ${L.discoveries[d]?.name ?? ""}`, "gp.discover", { id: d }));
    if (ds.length) h += fold("Discovery Cards (when the crew engages with the idea)", `<div class="loe-row gp-stack">${ds.join("")}</div>`);
    const hos = (ex.handouts ?? []).map(k => btn(`Share: ${L.handouts[k]?.name ?? k}`, "gp.handout", { key: k }));
    if (hos.length) h += row(...hos);
    if (PUZZLES[rid]) h += puzzleBlock(C, rid);
    if (ex.tactical) h += fold("Tactical map", `<p class="small">Optional foot encounter (+2 ticks once if stopping in a timed lap; never while driving at speed). A printed bypass is always available.</p>${row(btn("Stage the map", "gp.tactical", { rid }), btn("Take the party there", "gp.tactical", { rid, go: true }), btn("Creatures stand down", "gp.standDown", { rid }), btn("Back to the circuit", "gp.toBoard"))}`, true);
    if (ex.roles) h += row(btn("Assign the crew roles", "local.roles"));
    if (ex.workshop) h += row(btn("Open the workshop", "local.workshop"), btn("Buy a gadget", "local.shop"));
    if (ex.hazard === "G05") h += row(btn("Unprotected live test: hazard check", "gp.hazardCheck", { rid: "G05" }));
  }
  h += `<p class="loe-link">${link(L.roomPages?.[rid]?.Overview, "Open the room's journal")} · ${link(L.roomPages?.[rid]?.["Tier Configurations"], "Tier configurations")}</p>`;
  return whisper(`${rid} · ${T.name}`, h, { kind: "room", flags: { room: rid } });
}
function puzzleBlock(C, rid) {
  const P = PUZZLES[rid], st = C.puzzles?.[rid] ?? {}; let h = "";
  for (const s of P.switches ?? []) h += st[s.id] ? `<span class="gp-done">✓ ${esc(s.label)}</span>` : btn(s.label, "gp.switch", { rid, sw: s.id });
  for (const c of P.choices ?? []) h += `<span class="gp-choice">${esc(c.label)}: ${st[c.id] ? `<b>${esc(st[c.id])}</b>` : "—"}</span>${c.options.map(o => btn(o, "gp.switch", { rid, sw: c.id, value: o })).join("")}`;
  return fold(P.title + (puzzleSolved(C, rid) ? " (solved)" : ""), `<div class="loe-row gp-stack">${h}</div>`, true);
}

/* ------------------------------------------------------------------ handlers (leader) */
const KEYNAME = k => `${k} ${KEYS[k]?.name ?? ""}`;
export async function giveRewardH({ rid, id }) {
  const rw = (EXTRAS[rid]?.rewards ?? []).find(x => x.id === id); if (!rw) return;
  let over = false;
  const ok = await withS(async S => { const g = giveReward(S.C, rw); over = S.C.gadgets.length > R.REG.MAX_GADGETS; if (rid === "G02" || rw.flag?.startsWith("dept")) S.C.flags[`dept-${rid}`] = true; return g; });
  if (!ok) return whisper("Already given", `<p>${esc(rw.label)} was already given.</p>`);
  const bits = [...(rw.keys ?? []).map(k => `<b>${esc(KEYNAME(k))}</b>: ${esc(KEYS[k].racing)}`), ...(rw.gadgets ?? []).map(g => `<b>${esc(GADGETS[g].name)}</b>: ${esc(GADGETS[g].text)}`)];
  if (rw.spares) bits.push(`${rw.spares} spare part${rw.spares > 1 ? "s" : ""}`); if (rw.credits) bits.push(`${rw.credits} requisition credit${rw.credits > 1 ? "s" : ""}`);
  if (rw.evidence) bits.push(`Evidence ${rw.evidence} for the crew folder`);
  await announce("The crew receives", `<p>${esc(rw.label)}</p>${bits.length ? `<ul>${bits.map(b => `<li>${b}</li>`).join("")}</ul>` : ""}`);
  const ev = { P1: "contract", P2: "G07", P3: "G12" }[rw.evidence]; if (ev) await revealHandout(ev, { announceIt: false });
  if (over) await gadgetOverflow();
}
export async function gadgetOverflow() {
  const C = loadS().C; if (C.gadgets.length <= R.REG.MAX_GADGETS) return;
  return whisper("Too many gadgets", `<p>The crew can keep two unspent gadgets. Which one goes back?</p>${row(...C.gadgets.map((g, i) => btn(`Return ${GADGETS[g].name}`, "gp.dropGadget", { i })))}`);
}
export async function awardH({ rid, id }) {
  const a = (EXTRAS[rid]?.awards ?? []).find(x => x.id === id); if (!a) return;
  const before = {}; const ok = await withS(async S => { Object.assign(before, S.C.tracks); return R.award(S.C, a); });
  if (!ok) return whisper("Already awarded", `<p>${esc(a.label)} was already counted (each award is once).</p>`);
  const C = loadS().C;
  await announce("The crew's readiness grows", `<p>${esc(a.label)}.</p><p>${Object.keys(a.tracks).map(t => `${R.REG.TRACKS[t].name} ${before[t]} → <b>${C.tracks[t]}</b>`).join(" · ")}</p>`);
}
/** Reveal a Crew Folder page to the players and post it. */
export async function revealHandout(key, { announceIt = true } = {}) {
  const L = await links(), h = L.handouts[key]; if (!h) return;
  const j = game.journal.get(L.crewFolder), p = j?.pages.get(h.page);
  if (p && p.ownership?.default !== -1) await p.update({ "ownership.default": -1 });
  if (loadS()) await withS(async S => { S.revealed ??= {}; S.revealed[key] = true; });
  if (announceIt) await announce(h.name, `${h.html}<p class="loe-link">${link(`JournalEntry.${L.crewFolder}.JournalEntryPage.${h.page}`, "In the Crew Folder")}</p>`, { kind: "handout" });
}
export async function discoverH({ id }) {
  const L = await links(), d = L.discoveries[id]; if (!d) return;
  const fresh = await withS(async S => { if (S.C.discoveries.includes(id)) return false; S.C.discoveries.push(id); return true; });
  const j = game.journal.get(L.crewFolder), p = j?.pages.get(d.page); if (p) await p.update({ "ownership.default": -1 });
  if (fresh) await announce(`Discovery Card ${id}: ${d.name}`, `${d.html}<p class="small">Shared knowledge: it goes into the Grand Prix Engineering Library and stays with the crew. In the finale it adds one step at its station.</p>`, { kind: "handout" });
}
export async function switchH({ rid, sw, value }) {
  const P = PUZZLES[rid]; if (!P) return;
  let wasSolved = false, msg = "", nowSolved = false, extra = null;
  await withS(async S => {
    S.C.puzzles ??= {}; const st = (S.C.puzzles[rid] ??= {}); wasSolved = puzzleSolved(S.C, rid);
    const s = (P.switches ?? []).find(x => x.id === sw);
    if (s) { if (s.needs?.some(n => !st[n])) { msg = `${s.label}: not yet (${s.needs.filter(n => !st[n]).join(", ")} first).`; return; } st[sw] = true; msg = `${s.label}.`; if (P.also?.[sw]) extra = sw; }
    const c = (P.choices ?? []).find(x => x.id === sw); if (c) { st[sw] = value; msg = value === c.answer ? c.right : c.wrong; }
    nowSolved = puzzleSolved(S.C, rid);
    if (rid === "G14" && nowSolved && S.C.race.lap <= 1) S.C.flags.bridgeL1 = true;
  });
  await announce(`${rid}: ${P.title}`, `<p>${esc(msg)}</p>${nowSolved && !wasSolved ? `<p><b>${esc(P.solved)}</b></p>` : ""}${extra ? `<p><b>${esc(P.also[extra])}</b></p>` : ""}`);
  const { standDown } = await import("./tactical.mjs");
  if (nowSolved && !wasSolved && P.standDown?.length) await standDown(rid, P.standDown, { quiet: true });
  if (extra && P.also?.scrapStand) await standDown(rid, P.also.scrapStand, { quiet: true });
  await roomCard(rid, { why: "Updated." });
}
