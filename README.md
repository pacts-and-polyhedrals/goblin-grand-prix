# Amazing Mazes AM-025: The Goblin Grand Prix

A Foundry VTT v14 module that runs *The Goblin Grand Prix* as a self-building racing labyrinth, in **Imagi-Nations** (the book's primary system) or **5e** (its 5e-compatible statistics). It is built on the Labyrinth engine from *Labyrinth of Madness 5e* 1.6.0 and *Labyrinth of Oblivion's End* (maze-core, the leader-GM socket, the chat cards, the roll requests and the foe AI), with three new engines on top: the Amazing Mazes **race engine**, the **garage** and the **Interplanar Racing Federation league**.

Requires Foundry VTT v14, and Imagi-Nations 1.26.1+ or dnd5e 4.0+. Trap Forge is optional.

## What it installs
- **The books as journals**: the Storyteller Book (with a *Running it in Foundry* page), the Racing Handbook (players can read it; with each vehicle class's catalogue and the garage rules), the Bestiary & Tier Tables, and the Discovery Handbook.
- **Locations G01–G18**: a journal for each location, with the overview and read-aloud, running the room, rewards and progress, the four tier configurations (linked to the actors), and a player handout.
- **A History of the Goblin Grand Prix** (for the players): the Spanner Wars, the Rattleback Run, the Treaty of the Chequered Flag, the dispute lap, the GAQE, how the dwarves, the wizards and the planes joined in, the Interplanar Racing Federation, the Planar Championship, and who's who on every grid.
- **The Crew Folder** (for the players): the contract, the job board and the workshop and festival handouts, the evidence and the priority strips, plus all 18 Discovery Cards. Each page appears only when the crew finds it. It is also the Grand Prix Engineering Library.
- **Actors for your system**: the seven creature families at all four tiers (28), the festival cast and rival captains (16), the crew's vehicle, and twenty rival vehicles.
- **Six tactical maps** (G09, G11, G12, G14, G15, G18), drawn from the book's tactical sheets, with walls, openings and journal pins.
- Two macros: **Grand Prix Panel** and **Grand Prix League Tables**.

## The board
*The Circuit* scene follows the book's race mat on the Labyrinth tile grid (6 × 6 squares a tile). Reception (G01) sits along the front, the five departments (G02–G06) behind it, and the pit lane (G07) behind them as the return loop. Then G08 → Sector A → Checkpoint A → Sector B → G12 → Sector C → G17, with two branch slots in each sector. G15 is in Sector C's infield, off G14, and G18 lies behind G17's STOP TEST door. The paddock and pits are laid at the start. Each sector's branch faces, its infield and the node beyond are laid when the crew reaches its fork, or when a hero opens its gate on foot. Each branch tile shows this lap's surface, with a sign and its printed numbers. Between laps the faces change, and each sector's branches may swap slots, turning half round as they go. Tokens on a tile ride it, and a tile with someone on it never moves.

## The race
The race engine runs the Racing Handbook: six crew roles (NPC defaults for any not taken), pace and the effective safe pace, the handling test only above it (bonuses capped at +2), heat and overheating, integrity, breakdowns, boosts (by Power), the discounts cap, spares, gadgets, keystones K1–K6, the checkpoints (the Wind Tunnel bypass, the Final Gate's stamps), the G16 service lane, foot stops and the G15 detour, the pits, the rivals' printed timetable, the red flag after lap 3 Sector A, the emergency inspection, and the recertified restart on the repaired lap-1 faces. Rolls go to the players' own sheets (Imagi-Nations challenge prompts; 5e roll buttons), and every request also lets the Storyteller record a roll made at the table.

## The finale
The Overdrive Engine runs as the book sets it out: four stations at 0/2 (keys, checks, Discovery Cards once a station, the staff override after two failures, the Reputation NPC), STOP (K3, or two checks), the priority console (one valid order; a wrong order flashes the broken pair), three phases, the safety clock, closing lanes, thermal pulses (heroes within 2 squares are asked for their saves), Furnace Imps, the Engine down, and the round-8 retreat. The end of each combat round runs itself on the G18 map, or use *End the round*.

## Garage, career, classes and league (this module's additions)
- **The garage**: the crew's vehicle keeps its damage, chassis wear, owned parts, spares, gadgets and up to six credits from race to race. It is repaired and overhauled with credits or spares. The garage is stored on the actor *The Crew's Vehicle*, so exporting that actor takes the crew to another world or venue.
- **The career**: prestige and racing licences (Novice to Grand), each adding a requisition credit.
- **Vehicle classes, one per tier**: Goblin Karts (Bronze: the book's parts and its five teams), Steam Buggies (Silver), Rune Racers (Gold) and Sky Skimmers (Platinum). Each has its own parts and its own five rival teams with their own vehicles. When the party moves up a tier, the garage is promoted. The other classes reuse the book's tested numbers under new designs.
- **The league**: every settled race scores the Interplanar Racing Federation's seven championships for every entrant. The top eight qualify for the Grand Concordance. The planar venues from *The Planar Championship* are registered as the road map, and each future venue module registers itself through `game.modules.get("goblin-grand-prix").api.engine`.
- **Replay**: switch off *Rivals keep the printed timetable* to deal the timetables, and who stalls under the red flag, afresh each race. The branch swaps also fall differently every time.

## Solo play (5e)
The Labyrinth of Madness foe AI runs hostile creatures in dnd5e worlds (*Solo play: foes act on their own*). Creatures that have stood down (their room's objective met) never act.

## Install
Manifest: `https://github.com/pacts-and-polyhedrals/goblin-grand-prix/releases/latest/download/module.json`

## Credits
Original Amazing Mazes adventure design for Pacts & Polyhedrals / Dracouroboros: Asmo, Pacts & Polyhedrals (Ben Vale). All art in this module is original and drawn for it. All numbers are the package's playtest parameters.
