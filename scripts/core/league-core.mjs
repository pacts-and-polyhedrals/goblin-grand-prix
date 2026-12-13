/**
 * The Interplanar Racing Federation: the championship season that every Grand Prix venue feeds (pure data).
 *
 * The Goblin Grand Prix on the Material Plane is the qualifying event. Each planar expansion registers itself as a VENUE
 * (catalogue number, plane, cup, recommended tier) and, when its race is settled, every entrant scores league points:
 * the crew, that venue's local teams and the returning competitors. Seven championships run side by side (Racing,
 * Constructors', Cartographers', Crew, Sportsmanship, Discovery and the Amazing Mazes QA Award) so that a crew can
 * become champions through its own strengths. The top of the Racing table qualifies for the Grand Concordance.
 * Discovery Cards go into the Grand Prix Engineering Library and stay with the crew between venues.
 */
export const POINTS = [10, 8, 6, 5, 4, 3, 2, 1];
export const FINALISTS = 8;
export const CHAMPIONSHIPS = {
  racing: { name: "Racing Championship", how: "League points for officially completed races (10, 8, 6, 5, 4, 3, 2, 1; half points for provisional standings)" },
  constructors: { name: "Constructors' Championship", how: "Engineering, testing and innovation: the Engineering track, plus 2 for resolving the defect" },
  cartographers: { name: "Cartographers' Championship", how: "Routes discovered and documented: one point per route run, one for each hidden detour found" },
  crew: { name: "Crew Championship", how: "Cooperation: the Cohesion track, plus one point for each crew role a player took" },
  sportsmanship: { name: "Sportsmanship Award", how: "Three points for each rival rescued or helped" },
  discovery: { name: "Discovery Championship", how: "One point for each new Discovery Card, two for each one applied in a finale" },
  qa: { name: "Amazing Mazes Quality Assurance Award", how: "Five for identifying and correcting the design defect, three for protecting the people, plus the Safety track" },
};

/** Venues of the championship. Expansions add themselves with registerVenue; `planned` entries are the road map. */
export const VENUES = {};
export function registerVenue(v) { VENUES[v.id] = { cup: "Material", planned: false, ...v }; return VENUES[v.id]; }
const plan = (id, cat, title, plane, cup, tier, level, mechanic) => registerVenue({ id, catalogue: cat, title, plane, cup, tier, level, mechanic, planned: true });
// the catalogue from "Goblin Grand Prix: The Planar Championship" (development proposals; each becomes its own module)
plan("ggp-p01", "GGP-P01", "Highway to Hell", "Nine Hells — Avernus", "Infernal Cup", 2, 7, "Infernal heat, contracts, linked runes");
plan("ggp-p02", "GGP-P02", "The War Machine Rally", "Acheron", "Infernal Cup", 2, 8, "Rotating iron cubes, tactical formations");
plan("ggp-p03", "GGP-P03", "The Price of Progress", "Gehenna", "Infernal Cup", 2, 9, "Volcanic slopes, mercenary services, resource costs");
plan("ggp-p04", "GGP-P04", "The Long Grey Road", "Hades", "Infernal Cup", 3, 11, "Resolve, resource attrition, colourless navigation");
plan("ggp-p05", "GGP-P05", "Escape Velocity", "Carceri", "Infernal Cup", 3, 12, "Nested prison worlds, one-way routes, locked exits");
plan("ggp-p06", "GGP-P06", "The Race into Madness", "Pandemonium", "Infernal Cup", 3, 13, "Extreme winds, darkness and acoustics");
plan("ggp-p07", "GGP-P07", "The Road to Ruin", "The Abyss", "Infernal Cup", 3, 16, "Corruption, unstable terrain, demonic interference");
plan("ggp-p08", "GGP-P08", "Order of the Road", "Arcadia", "Celestial Cup", 1, 4, "Scheduled weather, geometric roads, coordinated traffic");
plan("ggp-p09", "GGP-P09", "The Seven Summits", "Mount Celestia", "Celestial Cup", 2, 8, "Ascending circuits and cooperative trials");
plan("ggp-p10", "GGP-P10", "Upside Down and Round Again", "Bytopia", "Celestial Cup", 2, 6, "Opposing gravity and twin-layer workshops");
plan("ggp-p11", "GGP-P11", "Against the Current", "Elysium", "Celestial Cup", 1, 3, "River navigation, rescue and restorative routes");
plan("ggp-p12", "GGP-P12", "The Wild Hunt Rally", "Beastlands", "Celestial Cup", 2, 5, "Migration, biome terrain and adaptation");
plan("ggp-p13", "GGP-P13", "The Festival of Freedom", "Arborea", "Celestial Cup", 2, 6, "Musical racing, expression, unpredictable weather");
plan("ggp-p14", "GGP-P14", "The Valhalla Grand Challenge", "Ysgard", "Celestial Cup", 3, 11, "Floating landmasses and aerial jumps");
plan("ggp-p15", "GGP-P15", "A Race Against Time", "Mechanus", "Neutral Championship", 2, 5, "Clockwork, temporal gates, deterministic systems");
plan("ggp-p16", "GGP-P16", "The Improbability Circuit", "Limbo", "Neutral Championship", 3, 14, "Thought-shaped terrain, mutable physics, wild magic");
plan("ggp-p17", "GGP-P17", "The Grand Concordance", "Outlands", "Grand Final", 4, 17, "Combined planar mechanics: the championship final", { final: true });
VENUES["ggp-p17"].final = true;

export function createSeason({ name = "The Interplanar Season" } = {}) {
  return { version: 1, name, races: [], table: {}, library: [], qualified: null };
}
const row = (S, id, team, extra = {}) => (S.table[id] ??= { id, team, crew: false, points: 0, wins: 0, podiums: 0, starts: 0,
  constructors: 0, cartographers: 0, crew_: 0, sportsmanship: 0, discovery: 0, qa: 0, ...extra });

/**
 * Score one settled race. result: { venue, title, classId, standings (race-core), crew: {id, team, stats}, provisional }
 * crew.stats: { engineering, cohesion, safety, routes, detours, rolesPlayed, sportsmanship, newDiscoveries, appliedDiscoveries, defect, people }
 */
export function scoreRace(S, result) {
  const half = !!result.provisional, entry = { venue: result.venue, title: result.title, classId: result.classId, provisional: half, results: [] };
  for (const r of result.standings.rows) {
    const id = r.crew ? result.crew.id : r.id, R = row(S, id, r.crew ? result.crew.team : r.team, r.crew ? { crew: true } : { captain: r.captain });
    R.starts++;
    let pts = 0;
    if (r.status !== "dnf" && r.place) { pts = POINTS[r.place - 1] ?? 0; if (half) pts = Math.floor(pts / 2); }
    if (!half && r.place === 1) R.wins++;
    if (!half && r.place && r.place <= 3) R.podiums++;
    R.points += pts;
    entry.results.push({ id, team: R.team, place: r.place ?? null, time: r.time, status: r.status, points: pts, crew: !!r.crew });
  }
  if (result.crew) {
    const c = result.crew.stats, R = row(S, result.crew.id, result.crew.team, { crew: true });
    R.constructors += (c.engineering ?? 0) + (c.defect ? 2 : 0);
    R.cartographers += (c.routes ?? 0) + (c.detours ?? 0);
    R.crew_ += (c.cohesion ?? 0) + (c.rolesPlayed ?? 0);
    R.sportsmanship += 3 * (c.sportsmanship ?? 0);
    R.discovery += (c.newDiscoveries ?? 0) + 2 * (c.appliedDiscoveries ?? 0);
    R.qa += (c.defect ? 5 : 0) + (c.people ? 3 : 0) + (c.safety ?? 0);
    entry.crewStats = c;
  }
  S.races.push(entry);
  return entry;
}
/** The table for one championship, best first; ties share a place. */
export function table(S, champ = "racing") {
  const key = champ === "racing" ? "points" : champ === "crew" ? "crew_" : champ;
  const rows = Object.values(S.table).filter(r => champ === "racing" || r.crew).map(r => ({ ...r, score: r[key] ?? 0 }));
  rows.sort((a, b) => b.score - a.score || b.wins - a.wins || a.team.localeCompare(b.team));
  let place = 0, last = null; rows.forEach((r, i) => { if (r.score !== last) { place = i + 1; last = r.score; } r.place = place; });
  return rows;
}
/** The Grand Concordance field: the top of the Racing table (ties at the cut all go through). */
export function qualifiers(S, n = FINALISTS) {
  const t = table(S, "racing"); if (!t.length) return [];
  const cut = t[Math.min(n, t.length) - 1].score;
  return t.filter(r => r.score >= cut && r.score > 0);
}
/** Knowledge is kept between venues: add Discovery Cards to the Engineering Library. Returns the new ones. */
export function shelve(S, discoveries = [], venue = "") {
  const fresh = discoveries.filter(d => !S.library.some(x => x.id === d));
  for (const d of fresh) S.library.push({ id: d, venue });
  return fresh;
}
