/**
 * Rolls, in either system. The module asks a named character (or anyone) to roll; the roll is made by the system on that
 * player's own client; the result comes back to the leading Storyteller, who resolves what it was for (a crew role in a
 * sector, a finale station, a hazard). Every request also offers the Storyteller Success / Failure buttons, for rolls made
 * at the table.
 *  - Imagi-Nations: the system's own challenge prompt (1d6 + stat against the Storyteller's 1d6 + the room's modifier;
 *    ties to the hero). The room's modifier is taken off the hero's roll against an Easy (+0) Storyteller die, which is
 *    the same contest.
 *  - dnd5e: the engine's roll buttons (from the Labyrinth of Madness), against the room's DC.
 */
import { MID, isImagi } from "../config.mjs";
import { esc, btn, whisper, row, gmIds } from "./util.mjs";
import { request, isLeader } from "./net.mjs";

export const SKILLS = { acr: "Acrobatics", ani: "Animal Handling", arc: "Arcana", ath: "Athletics", dec: "Deception", his: "History", ins: "Insight",
  itm: "Intimidation", inv: "Investigation", med: "Medicine", nat: "Nature", prc: "Perception", prf: "Performance", per: "Persuasion", rel: "Religion",
  slt: "Sleight of Hand", ste: "Stealth", sur: "Survival" };
export const ABILITIES = { str: "Strength", dex: "Dexterity", con: "Constitution", int: "Intelligence", wis: "Wisdom", cha: "Charisma" };
const STAT = { muscle: "Muscle", skill: "Skill", tough: "Tough", smarts: "Smarts", senses: "Senses", charm: "Charm" };
const sysMajor = () => Number(String(game.system?.version ?? "0").split(".")[0]) || 0;

/** Roll a skill, ability check or save for an actor through dnd5e. Returns the total or null. (Also used by the foe AI.) */
export async function rollFor(actor, kind, key, dc, { advantage = false } = {}) {
  let r = null;
  try {
    if (sysMajor() >= 4) {
      const cfg = kind === "skill" ? { skill: key, target: dc } : { ability: key, target: dc };
      if (advantage) cfg.advantage = true;
      if (kind === "skill") r = await actor.rollSkill(cfg, { configure: true }, { create: true });
      else if (kind === "save") r = await (actor.rollSavingThrow ? actor.rollSavingThrow(cfg, { configure: true }, { create: true }) : actor.rollAbilitySave(key, { targetValue: dc }));
      else r = await (actor.rollAbilityCheck ? actor.rollAbilityCheck(cfg, { configure: true }, { create: true }) : actor.rollAbilityTest(key, { targetValue: dc }));
    } else {
      if (kind === "skill") r = await actor.rollSkill(key, { targetValue: dc, advantage });
      else if (kind === "save") r = await actor.rollAbilitySave(key, { targetValue: dc });
      else r = await actor.rollAbilityTest(key, { targetValue: dc });
    }
  } catch (e) { console.error(`${MID} | roll failed`, e); ui.notifications.error("The roll could not be made; see the console."); }
  const roll = Array.isArray(r) ? r[0] : r;
  return roll?.total ?? null;
}
const dndLabel = o => (o.kind === "skill" ? SKILLS[o.key] : o.kind === "save" ? `${ABILITIES[o.key]} save` : `${ABILITIES[o.key]} check`);
/** The better of the named Imagi stats for this actor. */
function bestStat(actor, stats) {
  const v = k => Number(actor?.statValue?.(k) ?? actor?.system?.stats?.capability?.[k] ?? actor?.system?.[k] ?? 0) || 0;
  return [...stats].sort((a, b) => v(b) - v(a))[0] ?? stats[0];
}

/**
 * Ask for one roll. opts: { title, text, actorId|null, imagi: {stats:[...], mod, bonus}, dnd: {options:[{kind,key}], dc, bonus},
 *   purpose: {type, ...}, hideDC }. Returns the message.
 */
export async function askRoll({ title, text = "", actorId = null, imagi = null, dnd = null, purpose, hideDC = false }) {
  const actor = actorId ? game.actors.get(actorId) : null;
  const gmFallback = () => whisper(`${title}: at the table`, `<p>${actor ? `${esc(actor.name)} rolls` : "A hero rolls"} ${isImagi() ? `against the room (Storyteller 1d6 + ${imagi?.mod ?? 0})` : `against DC ${dnd?.dc}`}. If it is rolled at the table, record it:</p>${row(btn("Success", "gp.rollManual", { purpose, ok: true }), btn("Failure", "gp.rollManual", { purpose, ok: false }))}`);
  if (isImagi()) {
    const stats = imagi?.stats ?? ["skill"], mod = Number(imagi?.mod ?? 0), bonus = Number(imagi?.bonus ?? 0);
    const prompt = game.imagi?.rolls?.prompt ?? game.system?.api?.rolls?.prompt;
    if (actor && prompt) {
      const stat = bestStat(actor, stats);
      const msg = await prompt.call(game.imagi?.rolls ?? game.system.api.rolls, {
        kind: "challenge", stat, label: title, difficulty: "easy", modifier: bonus - mod, showTarget: true,
        flavourText: `${text ? text + " " : ""}${actor.name} rolls ${STAT[stat]} (${stats.map(s => STAT[s]).join(" or ")}, whichever is better). Room difficulty +${mod}${bonus ? `, crew bonus +${bonus}` : ""}: taken off the roll, against the Storyteller's 1d6.`,
        roster: [{ actorUuid: actor.uuid, actorId: actor.id, name: actor.name, img: actor.img, playerNames: game.users.filter(u => actor.testUserPermission(u, "OWNER") && !u.isGM).map(u => u.name).join(", ") }]
      });
      if (msg) { await msg.setFlag(MID, "purpose", { ...purpose, resolved: false }); return msg; }
      return gmFallback();
    }
    return gmFallback();
  }
  // dnd5e
  const opts = (dnd?.options ?? [{ kind: "check", key: "dex" }]).map(o => ({ ...o, actor: actorId }));
  const dc = Math.max(1, Number(dnd?.dc ?? 10) - Number(dnd?.bonus ?? 0));
  const who = actor ? `<p class="small">${esc(actor.name)} rolls.</p>` : "";
  const buttons = opts.map((o, i) => `<button type="button" class="loe-btn loe-roll" data-loe-roll="${i}">${esc(dndLabel(o))}${hideDC ? "" : ` · DC ${dc}`}</button>`).join("");
  const msg = await ChatMessage.create({ speaker: { alias: "The Grand Prix" },
    content: `<div class="loe-card loe-request gp-card"><header>${esc(title)}</header>${text ? `<p>${esc(text)}</p>` : ""}${dnd?.bonus ? `<p class="small">Crew bonus +${dnd.bonus} (already in the DC).</p>` : ""}${who}<div class="loe-row">${buttons}</div>${row(btn("Rolled at the table: success", "gp.rollManual", { purpose, ok: true }), btn("Failure", "gp.rollManual", { purpose, ok: false }))}<div class="loe-result"></div></div>`,
    flags: { [MID]: { request: { options: opts, dc, purpose, first: true, hideOutcome: hideDC, results: [] } } } });
  return msg;
}
/** Wire the roll buttons of a rendered 5e request card. */
export function wireRollButtons(message, root) {
  const req = message.getFlag(MID, "request"); if (!req) return;
  const done = req.first && req.results?.length;
  root.querySelectorAll("[data-loe-roll]").forEach(el => {
    if (done) { el.disabled = true; return; }
    el.addEventListener("click", async ev => {
      ev.preventDefault(); el.disabled = true;
      const o = req.options[Number(el.dataset.loeRoll)];
      let actor = o.actor ? game.actors.get(o.actor) : (game.user.character ?? canvas.tokens?.controlled?.[0]?.actor);
      if (actor && !actor.isOwner) actor = null;
      if (!actor) { ui.notifications.warn(o.actor ? `That roll is for ${game.actors.get(o.actor)?.name ?? "another character"}.` : "Select your character's token (or assign a character) to roll."); el.disabled = false; return; }
      const total = await rollFor(actor, o.kind, o.key, req.dc);
      if (total == null) { el.disabled = false; return; }
      await request("gp.rollResult", { messageId: message.id, actorId: actor.id, total });
    });
  });
  const res = root.querySelector(".loe-result");
  if (res && req.results?.length) res.innerHTML = req.results.map(r => `<p><strong>${esc(r.name)}</strong>: ${r.total}${req.hideOutcome ? "" : ` — ${r.total >= req.dc ? "success" : "failure"}`}</p>`).join("");
}
/** Leader: a 5e roll came back. Returns {purpose, ok} or null. */
export async function onRollResult({ messageId, actorId, total }) {
  const msg = game.messages.get(messageId), req = msg?.getFlag(MID, "request"); if (!req || (req.first && req.results?.length)) return null;
  const ok = total >= req.dc;
  await msg.setFlag(MID, "request", { ...req, results: [...(req.results ?? []), { actor: actorId, name: game.actors.get(actorId)?.name ?? "?", total, ok }] });
  return { purpose: req.purpose, ok, actorId };
}
/** Leader: an Imagi prompt was answered. Returns {purpose, ok} or null. */
export async function onImagiPrompt(message) {
  const p = message.getFlag(MID, "purpose"); if (!p || p.resolved) return null;
  const sysId = game.system?.id, entry = message.flags?.[sysId]?.roster?.[0];
  if (!entry || !["success", "failure"].includes(entry.status)) return null;
  await message.setFlag(MID, "purpose", { ...p, resolved: true });
  const { resolved, ...purpose } = p;
  return { purpose, ok: entry.status === "success", actorId: entry.actorId };
}
export { gmIds };
