import { MID, isImagi } from "../config.mjs";
export const esc = v => foundry.utils.escapeHTML(String(v ?? ""));
export const gmIds = () => game.users.filter(u => u.isGM).map(u => u.id);
let LINKS = null, ROOMS = null, TAC = null;
export async function links() { LINKS ??= await (await fetch(`modules/${MID}/data/links.json`)).json(); return LINKS; }
export async function roomText() { ROOMS ??= await (await fetch(`modules/${MID}/data/rooms.json`)).json(); return ROOMS; }
export async function tacticalData() { TAC ??= await (await fetch(`modules/${MID}/data/tactical.json`)).json(); return TAC; }
export function link(uuid, label) { return uuid ? `@UUID[${uuid}]{${label}}` : esc(label); }
/** A button inside a chat card or the panel. Clicking it runs `action` on the leader GM with `args` (Storyteller only). */
export function btn(label, action, args = {}, cls = "") {
  return `<button type="button" class="loe-btn ${cls}" data-loe-action="${esc(action)}" data-loe-args='${esc(JSON.stringify(args))}'>${esc(label)}</button>`;
}
export const row = (...b) => `<div class="loe-row">${b.filter(Boolean).join("")}</div>`;
const SPEAKER = { alias: "The Grand Prix" };
/** A card whispered to every Storyteller. */
export async function whisper(title, body, { flags = {}, kind = "gm" } = {}) {
  return ChatMessage.create({ speaker: SPEAKER, whisper: gmIds(),
    content: `<div class="loe-card loe-${kind} gp-card"><header>${esc(title)}<span class="loe-private">Storyteller only</span></header>${body}</div>`, flags: { [MID]: flags } });
}
/** A card the whole table sees. Never put Storyteller information in one of these. */
export async function announce(title, body, { kind = "public", flags = {} } = {}) {
  return ChatMessage.create({ speaker: SPEAKER, content: `<div class="loe-card loe-${kind} gp-card"><header>${esc(title)}</header>${body}</div>`, flags: { [MID]: { ...flags, public: true } } });
}
export const centre = t => [t.x + (t.width * t.parent.grid.size) / 2, t.y + (t.height * t.parent.grid.size) / 2];
export const isHero = t => t?.actor?.type === "character" || (t?.actor?.hasPlayerOwner && !t?.actor?.getFlag?.(MID, "vehicle"));
export const partyTokens = scene => (scene?.tokens ?? []).filter(isHero);
/** The party: player-owned characters (any system). */
export function partyActors() {
  const own = game.actors.filter(a => a.type === "character" && a.hasPlayerOwner);
  return own.length ? own : game.actors.filter(a => a.type === "character").slice(0, 6);
}
export async function actorByKey(key) { return game.actors.find(a => a.getFlag(MID, "key") === key) ?? null; }
export const sleep = ms => new Promise(r => setTimeout(r, ms));
/** v14 keeps a scene's art and its documents on Levels: the level to put new tokens, notes and tiles on. */
export const levelOf = scene => scene?.initialLevel?.id ?? scene?.levels?.contents?.[0]?.id ?? null;
export const onLevel = (scene, d, many = false) => { const l = levelOf(scene); if (!l) return d; return many ? { ...d, levels: [l] } : { ...d, level: l }; };
/** Token data for a module actor, centred on (x, y) in pixels. */
export async function tokenData(scene, key, x, y, extra = {}) {
  const a = await actorByKey(key); if (!a) { console.warn(`${MID} | missing actor ${key}; install the content.`); return null; }
  const size = a.prototypeToken.width || 1, g = scene.grid.size;
  const td = await a.getTokenDocument({ x: Math.round(x - size * g / 2), y: Math.round(y - size * g / 2), ...extra });
  return onLevel(scene, td.toObject());
}
export function noteData(scene, uuid, x, y, text, flags = {}) {
  const m = /^JournalEntry\.([^.]+)(?:\.JournalEntryPage\.([^.]+))?/.exec(uuid ?? ""); if (!m) return null;
  return onLevel(scene, { entryId: m[1], pageId: m[2] ?? null, x: Math.round(x), y: Math.round(y), text, fontSize: 24, iconSize: 48,
           texture: { src: "icons/svg/book.svg", tint: "#c9a227" }, textAnchor: CONST.TEXT_ANCHOR_POINTS.BOTTOM, global: false, flags: { [MID]: flags } }, true);
}
/** Actor health, either system. */
export function hp(actor) {
  if (isImagi()) return { value: Number(actor?.system?.health?.value) || 0, max: Number(actor?.system?.health?.max) || 1 };
  const h = actor?.system?.attributes?.hp ?? {}; return { value: Number(h.value) || 0, max: Number(h.max) || 1 };
}
/** Damage a character (either system). The dnd5e sheet applies resistances itself. */
export async function hurt(actor, n) {
  if (!actor || !(n > 0)) return;
  if (!isImagi() && typeof actor.applyDamage === "function") return actor.applyDamage(n);
  if (isImagi()) return actor.update({ "system.health.value": Math.max(0, hp(actor).value - n) });
  return actor.update({ "system.attributes.hp.value": Math.max(0, hp(actor).value - n) });
}
export async function heal(actor, n) {
  if (!actor || !(n > 0)) return;
  const h = hp(actor), v = Math.min(h.max, h.value + n);
  return actor.update(isImagi() ? { "system.health.value": v } : { "system.attributes.hp.value": v });
}
export const plural = (n, w, p = w + "s") => `${n} ${n === 1 ? w : p}`;
