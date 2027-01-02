# SP8c, part 1: effects and ambience (Design)

Date: 2027-01-01
Status: **Built on its branch, 2027-01-02, not merged** (§16). **Approved by the user, 2027-01-01** ("Apruebo el diseño con las opciones recomendadas"): §13's three questions are answered a, a, a. The sounds, the approach and the scope are the user's decisions too (§2); the calls made here are in §14, told to the user with no objection.
Size: L, 25 tasks (§10), one merge. Branch `sp8c1/sound`, from `main` after SP8b1's merge. The generated world, the saves and `GENERATOR_VERSION` do not change.
Parent: the master, `2026-09-26-architecture-design.md` ("M:n" is its line n at e59d2622), D10, §4.18 and the SP8c entry.
Code read at e59d2622; SP8b1's later changes to `src/`, all in edits, at 408d21b0 (§5.1), and its CI table at 90c830a5 (§9).
Inputs, untracked, in the main checkout's `.superpowers/sp8c1/`: `notes.md` (the user's words), `layers.md`, `seams.md`, `browser.md` (the trials, with their conditions). The chosen recipes are outside the repository, in `wiv-sp8c1-samples/samples`.
Labels: **[m]** measured in a trial, **[r]** read in the code or a document, **[e]** estimated or scaled from a measure, **[g]** a guess that waits for the user's ear.

## 1. Intent
Today the game is silent. The user (2026-12-30): "El mundo presentaría sonidos ambientales tenues característicos de cada tipo de bioma [...] para que no distraigan mucho respecto a la música de fondo ni a los sonidos de las interacciones". And: "cada tipo de sonido sería configurable por el jugador, un volumen master junto a otros".

- G1. Breaking, placing, walking and water sound as the user chose by ear.
- G2. Each biome and kind of cave has its own faint ambience. It changes smoothly, and nobody hears it come round.
- G3. Caves and closed rooms have a soft echo. Narrow and wide places differ.
- G4. A volume for all, one for effects, one for ambience, and a mute key.
- G5. The player side takes a sound by its key. It does not know whether the samples came from our code or from a file.
- G6. Sound never delays the load, drops a frame, ends a world or stops one from opening.

**Non-goals:** sounds from a place in the world (SP8c2, next); music and sound packs (SP8c3); animals, which will be entities with sounds of their own; weather; HRTF (SP11).

**It is a failure if** an ambience no longer sounds like the one the user chose, has an animal in it, or covers a footstep; if one hears a loop, a beat, a click or an old-game bleep; if the abyss stops being "oscuro y silencioso"; or if a bed goes on playing with no game behind it.

## 2. What the user decided
- **Character:** natural. "No retro" in sounds. Softer wind and rarer creaks, but for the high mountain, whose strong wind comes and goes. **Level:** faint, option b: the ambience 12 dB under the loudest moment of a step on grass [r].
- **Blocks:** "piedra 2, hierba 1, arena 3, madera 2, nieve 2, cristal 3, agua 1, eco 3".
- **Ambiences:** the 16 of §5.4. No animals: "que se escuchen gaviotas en la playa solo si hay gaviotas realmente". Insects stay in the night wood, the jungle and the savanna.
- **"1a y 2a" (2027-01-01):** ambiences by layers, with a page to compare; and this part is blocks, steps, water, ambiences, echo and volumes.
- **Told, with no objection:** menus and map keep a lower ambience; another tab stops the sound; refused actions are silent; undo and redo sound; a large paste is a few sounds together; a mute key.
- **Real files later:** "quiero reservarme la posibilidad de introducir assets reales al proyecto". Hence G5. None is added here.

## 3. Approaches
| | **A. Layers (the user's)** | B. As heard | C. Live synthesis |
|---|---|---|---|
| What | short beds in a loop, and loose sounds at random moments | the 40 s laps of the pages | filters and noise running all the time |
| To make / memory, all 16 | 0.43 to 0.6 s / 24 MB [m] | 128 to 133 s / 232 MB [m] | nothing / nearly none |
| Repeats | never in time [m] | each 40 s | never |
| Price | very like what was heard, not identical | ten times the budget; the jungle alone takes 26 s | cost on the audio thread all the time, every recipe written again, no fingerprint to test [e] |

## 4. Making the sounds
### 4.1 Keys and modules
**The keys,** which SP8c3's packs will use too; variants are numbered:
- `block.<set>.<step|break|place>`, 12 sets: the `SOUND` groups stone, grass, sand, wood, snow, glass, dirt, gravel, abyss and wool, and two of our own, `mud` and `ash`. The group `leaves` takes grass; `metal`, which no block uses, stone. The master's `hit` is left out: nothing in the game makes it.
- `fluid.<water|lava>.<splash|stroke>`; `echo.<tunnel|cave|air>`.
- `ambient.<place>.<layer>`: meadow, forest, forest-night, jungle, swamp, savanna, desert, snow, mountain, coast, river, volcano, cave, lush-cave, dripstone-cave, abyss; the layers of `layers.md` §1.

**The modules:** `src/audio/synth/`: pure recipes that return `Float32Array`. `src/audio/model/`: pure decisions (§5, §6). `src/sound/`: the only WebAudio. `src/engine/soundClient.ts` and `src/workers/sounds.worker.ts`: the worker. `src/ui/sounds/`: the page of §7.3.

**What a key gives:** a bed is `{samples, rate, level, width, movement, depth, hop}`; a loose sound is `{variants, perMinute, minGap, level, pan, echo, run}`. A file would fill `samples` and nothing else would change.

### 4.2 The recipes
- The chosen recipes are ported, not invented again. What makes them fast [m]: short filter warm-ups, filter coefficients each 16 samples, small sounds taken from a bank of 16 to 64, and no loudness measured while making.
- **Beds:** laps of 3 to 7 s (0.6 times the trial's), each layer of a place with its own length, closed on themselves. A bed holds nothing one could recognise; such things are loose sounds.
- **Movement** slower than about 0.5 Hz is done by the player (§5.3); faster is inside the loop.
- **Blocks:** 4 steps, 2 breaks and 2 places for each of the 12 sets, plus 6 of water and 3 of lava: 105 sounds [e]. Mono, 48 kHz, cut where they have fallen 50 dB; the six that a low-pass of 2,400 Hz or less closes (dirt, mud, ash, abyss, wool, lava) are made so too, then brought to 24 kHz, their treble raised first by what the straight line of §4.3 takes: as played, each third up to 10 kHz that is under 40 dB below the loudest stays within 1 dB [m]. A step keeps its two contacts, heel and toe, as chosen.

**Levels** are constants in the recipes, written by a tool; a test measures them again. Each target is the level the user heard [r]:
- **Places:** −20 LUFS over the whole clip, so the mountain's calm and its strong wind count together; caves −22, −22 and dripstone −23; the abyss as its recipe leaves it, −34 with its loudest moment at −27. **One** constant, −19.5 dB, takes them all to the game: a place at −20 then lies 12 dB under a step on grass (−27.5), and caves and abyss stay as far below it as in the clips.
- **Blocks:** the loudest 0.4 s, by the recipes' own tables: step −26, break −23, place −25, splash −23, stroke −27, less 0 to 1.5 by material. A relative takes its parent's level; plants and torches 6 dB less, wool 3 [g].

### 4.3 Sample rates
Chrome draws a straight line between samples when it changes the rate [m]. That dulls the treble and adds false tones. So each layer takes the lowest rate that does it no harm: with content up to 300 Hz, 1 kHz or 2.5 kHz, 8, 12 or 16 kHz; the rest 24 kHz, snow's two veils and the lush cave's leaves among them (§8.2); and the five bright ones (grass, crowns, sand, dry blades, small leaves) **48 kHz**. Beds play at their own pitch, where a 48 kHz copy is exact. At the trial's 32 kHz the grass loses 4 dB at 8 kHz, at 48 kHz 0.8 [m]. Blocks play at 0.94 to 1.06, where Chrome leaves a false tone 29 dB down at 8 kHz [m]: accepted.

### 4.4 The worker, and the order
- One worker of its own, which **stays alive**, asleep: unlike the textures' one, it makes places on arrival. The generation workers are not used. The page keeps the queue and asks for one sound at a time, so an urgent one never waits for more than one.
- **While the loading screen is up:** the three echoes alone. Giving them to the browser blocks the page for about 3, 4 and 9 ms [e]. The load does not wait for them: if it ends first, they go one a frame right after the reveal, 9 ms once.
- **After the first reveal, in this order:** the place where the player stands (0.13 s at most [m]); the blocks, steps first (about 1.4 s in all [e]); then places ahead of need: those within 64 blocks and the plain cave. Others on arrival.
- Samples are transferred, then copied to the browser's buffers in slices of at most 1 MB a frame (0.42 ms at most [m]).

### 4.5 Memory
| Part | MB |
|---|---|
| Blocks, water, lava: 105 sounds / three stereo echoes, 0.5, 1.0 and 2.2 s | 6.3 / 1.4 [m] |
| Places kept, **at most** | 8.0 |
| **This part** | **15.7** |
| Left for music and placed sounds, of the master's 24 | 8.3 |

- Measured again with the laps and rates above: all 16 take 25.2 MB, which are never held at once; the three dearest, jungle 2.5, savanna 2.3 and river 2.3, take 7.1 [m]. So three always fit, which is also the most that sound at once (§5.3), with the high wind's 0.2 beside them.
- **Dropping:** a place that sounds, fades or is needed now is never dropped. To make one that is needed, the one unheard for longest goes, and one that the director wishes for ahead of need only after all the others. A place ahead of need is made only if it fits with nothing dropped, so a border cannot make and drop places without end.

## 5. What sounds, and when
### 5.1 Blocks
The table is keyed by the block's `SOUND` group, with a few exceptions by block. A test walks the whole registry, so a new block cannot be left without a sound.

| Blocks | Set | |
|---|---|---|
| stone group, 14 ores, obsidian, rock left by lava; grass block, moss; the two sands; planks, log; snow block; glass | stone; grass; sand; wood; snow; glass | sure |
| oak leaves; short grass, fern, flowers (break and place only) | grass; the same, short and quiet | near sure |
| torches (break and place only); ladder | wood, quiet; climbing is its step, soft | near sure |
| dirt, coarse dirt, podzol / mud, clay | dirt: grass, duller / mud: the same, lower | [g] |
| gravel / abyss ash | gravel: sand, coarser and lower / ash: sand, lower | [g] |
| abyss stone, veined, cracked, shale | abyss rock: stone, lower and duller | [g] |
| ice, packed ice / the 16 wools | glass, its step softer / wool: snow, quieter | [g] |
| lava: bucket, falling in | water, lower and thicker (§13) | [g] |

**Edits.** One wrap round the edit path's `post`, put where the path is made, gives the sound the edits and the reply. Clicks, held buttons, buckets, tools, undo and redo all pass there. The bench makes a path of its own (`worldPage.ts:5362`, the game's at `:5887`): with `&sound=1` the same wrap goes there too.

| Case | Sound |
|---|---|
| a block gone / a block put, by undo and redo too | `break` of the old one / `place` of the new one |
| generated ice broken **by a click** | `break` of glass, then a small splash [g]: the sim leaves water there |
| generated ice taken **by a tool** (cut, clear, paste of air, a move's source) | `break` of glass alone: the sim leaves dry air |
| bucket filled, also from the sea (which answers "refused"); bucket poured; the same block with another fluid, as when a bucket is undone | water, or lava |
| a bucket's take undone or redone, with the voxels it gathered: at most 8 edits, all of them one fluid's splashes | one splash |
| any other 3 edits or more at once | 3 or 4 sounds of the commonest materials in 0.15 s, from at most 256 cells looked at |
| refused, or nothing changed (a pour that added nothing) | none |

- Old and new block come from one pure function. Reading the edit's fields directly is wrong in three cases, each with a test: `generatedExpect`; `revert`, where a tool's (`still`) over generated ice gives air and not the ice; and a click's break of generated ice, which gives water [r, 408d21b0].
- The sound waits for the sim's reply, as the picture does. Never the same variant twice running; pitch 0.94 to 1.06 and ±2 dB at random. Blocks sound in the centre: left and right come with SP8c2.

### 5.2 Steps and water
- A pure tracker in `audio/model/` is fed once a frame: feet, `onGround`, the highest y since leaving the ground, and two new fields of `WalkState`: `medium` (none, water, lava, ladder) and `placed`, a count that rises whenever the feet are put somewhere and not walked there. One frame can run 5 ticks, so the tracker uses the highest y and not the speed.
- **A step** each 1.6 blocks walked, only while a movement key is held (a current pushes the body without legs). That is about 2.8 a second, 3.6 running [e].
- **The ground** is the block half a block under the feet's centre; if it does not collide, the nearest other one under the body. **Landing** from over one block: a step, up to 6 dB louder with the height [g]. A jump is silent.
- **Water:** a splash on entering by speed, a small one on leaving through the air, strokes while swimming. At least 0.4 s between splashes, so that a shallow edge does not chatter. **The one on leaving waits until the body has left:** over 0.5 block up or down from where it came out, in the air. Back in the same fluid before that, it had not left: no splash either way, and the strokes go on. **Out onto the ground there is no splash** (the user, 2027-01-02): the first time the feet are on the ground and dry, the block under them sounds, once, as a step, or as a landing from over one block; on a ladder, its soft step. So too after a splash in the air on the way, when wading out, and when the water goes away from a body that stands in it. The next step comes 1.6 blocks on. A body that comes down through the air by a block or less is heard one tick of the walk later, as only then the walk tells whether the ground there is under water. All this is right from 20 frames a second up, where no frame holds two ticks; below, a body that touches the ground and jumps again within one frame may get the small splash or nothing in place of the block, and at 4 frames a second the block may sound where there was no dry ground. **A stroke** each 1.8 blocks swum while a movement key is held, the jump key and Shift among them; up and down within one block is no swimming. So a body afloat with the jump key held alone, which bobs out and in each 0.85 s and is in the water over 0.9 block of height [m], is silent; swimming on, it is heard by the strokes of its way forward, 55 to 58 a minute in water [m]. It follows the water one sees, not the water still hidden by the reveal.
- **Not a step:** teleport, F, the late snap, the unstuck scan. All four raise `placed`, in `setFeet`, the snap and `unstuck`; the tracker starts afresh when it changes, and holds while `snapPending`. It never judges by distance: a fall passes 1.5 blocks a tick after about 20 blocks [e], and a long fall must land loudest.
- **Flying** has no steps and no splashes, in or out of water; the low-pass of §5.5 alone.

### 5.3 The ambience
- **Beds.** Each bed is one mono buffer played twice, from different points, one voice to each side. Each voice plays a piece of 5 to 9 s from a random point, then crosses in 1.5 s to another. Likeness of the level with itself later: 0.08 to 0.10, against 0.78 for a plain loop of the furnace; chance alone gives 0.16 [m]. Read again in 60 s with these shorter laps, in four places: 0.13 to 0.20 at most, and not at a lap's own length [m]. A file has `hop` off and loops plainly. Each piece goes on until the next is scheduled, so a stall lengthens it and never leaves a hole.
- **Slow movement,** one gain a layer: `drift` (most beds), `press` (the furnace: one drift for all its layers), `spell` (the mountain: strong wind, then calm), `wave` (the coast: surf in three colours led by one wave).

**Loose sounds** (creaks, drops, embers, bubbles, falling leaves, snow falls):
- The next one comes after a fixed least gap plus a random wait, at most three times the mean. It is never within 15 % of the gap before, so it keeps no beat and never piles up.
- Where several belong together (embers, jungle drops, swamp bubbles), the group is one event. 4 to 8 variants, never the same twice running; pitch, level and side at random.
- **Open air:** the chosen creaks, falling leaves, snow falls, jungle drops and swamp bubbles carry a soft echo of 1 s, each with its own share of it [r]. They send to `echo.air` (§6), so they stay as far away as they were heard.
- They are put on the audio clock at least 0.3 s ahead, and then do not move even if the page stalls for 250 ms [m]. No `setTimeout`: the smoke's leak check counts timers.

**The director** (pure, on an injected clock) turns the listener's answer (§6) into a weight for each place:
1. **Land:** the share of each biome within 16 blocks, so a ragged border gives a mix and not a flicker.
2. **Night:** `1 - dayFactor(t)`, in the woods alone.
3. **High ground:** the mountain's wind takes the biome's place as the **natural ground** under the eye goes from y 110 to 150 [g]; a tower or a bridge over a plain is none. On land only; the eye's own height does not count, so flying over a plain brings no storm.
4. **Sea and river:** by the straight distance, height included, to the nearest open water: 0 at 64 blocks and full at 8 [g]. The sea takes the land's place; the river adds to it. The deep ocean falls 4 dB as the nearest land goes from 32 to 64 blocks away.
5. **Flying high** (§13, answer 1a): from 24 to 96 blocks above the natural ground or the water, the place below fades out and a soft, steady wind takes over, the mountain's lowest wind loop, 4 dB fainter [g].
6. **Roof:** the outdoor beds fall gradually with the light and the walls, to 15 dB less in a closed house [g] and to nothing in a cave, whose own bed rises. **Under water** the last place goes on, muffled (§5.5).
7. At most three places sound at once; the weakest is left out.

Weights move with equal power over 3 to 4 s. A teleport takes 1 s. A place is asked for once it has been wanted for 0.5 s, and dropped from the queue when it no longer is: at full speed one flies 384 blocks a second. **If a place is not made yet,** the old one stays for at most 3 s and then fades to silence, so the forest can never follow one into the abyss. The same after a jump to where the land is not loaded: the old place for at most 3 s, its fade, then silence until the new one is known.

### 5.4 Which place for each biome
Share: of the ground, 6 × 6 km, seed 42 [m].

| Biome | Share % | Place | |
|---|---|---|---|
| ocean, warm ocean; beach, stony shore | 25.0 | coast | sure near land |
| deep ocean | 14.6 | coast, 4 dB fainter far from land | [g]: surf in the open sea |
| frozen ocean, frozen river, snowy beach | 5.5 | snow, and the coast only by open water | [g] |
| desert / badlands | 11.6 / 6.7 | desert | sure / [g] |
| snowy taiga, snowy plains / snowy slopes | 10.2 / 2.3 | snow / snow, mountain on high ground | sure / [g] |
| plains, meadow | 4.1 | meadow | day sure, night the same [g] |
| forest, birch forest, dark forest | 2.7 | forest; at night the night wood | sure |
| taiga | 4.6 | the same, **its night without crickets** | [g] |
| windswept hills, stony, jagged and frozen peaks / volcano | 3.3 / 1.9 | mountain / the furnace, `horno-a` | sure |
| jungle / savanna / swamp | 4.6 / 1.8 / 0.2 | jungle / savanna with insects / swamp, each alike day and night | sure, night [g] |
| river | 1.2 | river, over the land beside it | sure |
| caves: plain, lush, dripstone / abyss | – | cave, lush cave, dripstone cave / **abyss: no bed at all,** a far drop or knock about each 11 s | sure |

"Near open water" means a sea or river biome **and** water at y 63, so a frozen, drained or covered one has no waves [m]. **Ice at y 63 over any sea or river biome sounds like the frozen ones, snow;** a drained or covered one is silent, but for a frozen ocean's or frozen river's dry ground, which is snow too. **A hole in the ice is not a sea:** an open point that would be the nearest water, with ice at one of its 4 neighbours at y 63, counts as ice.

### 5.5 Under water
With the eye in a fluid, the steps, blocks and ambience pass a low-pass at about 500 Hz and the ambience falls 4 dB [g]. It follows `eyeFluid`, which the frame already has. A world that opens under open water has the open's ambience, with neither the roof's drop nor a cave's echo: the water's own dimming is no roof.

### 5.6 How often the ambience sounds
The user on 2027-01-02: between always and never "faltan algunas opciones intermedias". Four settings, in `audio/model/turns.ts`, pure and on an injected clock; each stretch is drawn anew, evenly from its range.

| Setting | Sound | Silence |
|---|---|---|
| always | without end | – |
| frequent (to start with) | 60 to 90 s | 15 to 30 s |
| standard | 30 to 60 s | 60 to 90 s |
| never | – | without end |

- **The turn:** a stretch of sound, a fade out of 8 s, a silence, a fade in of 5 s, and again. The fades are outside the two stretches, flat at both ends, and make no step of gain over 0.0183 in 10 ms. A world opens sounding; with `never` it opens silent.
- **The place entered is heard.** The place is the strongest of the director's weights, before the turn's gain: the river is left out, and the forest and its night are one, with the power of both. Another one for 2 s on end, in a silence or a fade out, starts a new stretch of sound, from where the gain is. In a stretch of sound or a fade in it changes nothing but which place is the last: the director crosses them. The 2 s may begin before the fade out does. A jump counts as entering at once, also into the same place. Nothing heard at all is no place, and the last one stands.
- **The setting changed:** to `always` it fades in and stays; to `never` it fades out and stays; from `never` a new stretch begins, and from `always` one is drawn from then on; between `frequent` and `standard` what is left of a stretch is cut to the new one's longest, and a fade goes on.
- **What it leaves alone:** the echoes' sends, the warm nights, and what is wanted, so that a silent place stays made. Only with `never`, once silent, is nothing wanted.
- **In the game:** the setting `ambienceTurns`, "Ambience plays" in the Audio tab (§7.2). `worldSound` puts the turns between the director and all that reads the scene, so beds and loose sounds fall silent together and a silence has no bed playing at 0; blocks, steps, water and the echoes go on.
- **Always, where a silence would be measured:** the bench (`&sound=1`) and the smoke's steps that wait for a bed. AU1, AU2, the mixer and `/?sounds` go by no turns: they make the sounds or run the engine without `worldSound`.

## 6. Where the listener is
- `listen(...)` in `audio/model/`: pure, whole numbers, writes into a given array. It runs in the frame's second read section, two rays and one row of the biome grid a frame, two rows until the first grid is whole: **about 3 µs a frame** and no allocation of its own [m, Node, memory not shared]; on shared memory 4 to 9, and 8 to 17 while the first grid is read [m, Node]. **It reads:** 14 fixed rays of 24 blocks; light, fluid and cave byte at the eye; the height of the ground below; a grid of 33 × 33 points, 4 blocks apart. A full answer takes 7 frames, the first grid 17 (0.57 s at 30 a second), each later one 33.
- The store gains two point reads, `caveAt` and `surfaceBiomeAt`, about 6 lines each. Today's ways build a view at each call. **`lightAt` throws outside y −64 to 319** and flight reaches 400, so y is held in range first, as `eyeSkyLight` does, and `caveAt` answers "none" there.

**The answer, in this order:** the column is not loaded, keep the last answer; the eye is in a fluid; **abyss,** if the cave byte says so, or if it is dark and over half of the rays end on abyss rock (a tunnel dug there); **shut in,** with sky light 11 or less and at least 0.7 of the rays blocked: below the natural ground it is a cave, at or above it a room; else **open.** The kind of cave is the cave byte's; in a tunnel the player dug, which has none, the last kind stays, else plain. It leaves "shut in" at sky light 14, or under 0.5 blocked. Two thresholds lower the changes near the abyss from 3.4 to 2.6 a minute [m]; the slow fades cover the rest.

**The echo**
- **How much:** (1 − sky / 15) × the share of rays blocked, smoothed over 0.7 s. At full, both sizes lie 13 dB under the dry sound, eco-3's level [r]: the tunnel was heard at 8, before the user asked for less. The reference is stone's break, the sound eco-3 was chosen on: its loudest 0.4 s, the mean of its two variants. An open field gives 0, a house with its door open 0.25, a hall 0.74, a deep cave 1 [m]. Torches and night do not change it.
- **How large:** the mean length of the rays. Two echoes cross on it: the narrow tunnel the user heard (0.5 s) at 2 blocks or less, and eco-3's cave (2.2 s) at 8 or more. The great cavern's own, 4 s, is left out (§13, answer 2a). **The blend itself has not been heard.**
- **What goes in:** blocks, steps and loose cave sounds, dry. Not the beds. The abyss's far sounds and the furnace's bounces carry their own echo in the samples. The lush cave's drops had a duller echo (1,600 Hz against 3,800); the drops themselves are already dulled from 1,500 Hz, so the shared one should add little [e].
- **`echo.air`** is a third, for §5.3's outdoor loose sounds alone; blocks outdoors stay dry. In the samples it would take 3 MB [e], as an echo 0.4.

## 7. The player
### 7.1 The engine
```
effects (blocks, steps, water) ─┬──────────────┬─► low-pass (under water) ─► master ─► limiter ─► out
ambience: loose sounds ─────────┤              │
ambience: beds ─────────────────┼──────────────┤
effects and loose, sends ───────┴─► 3 echoes ──┘   (each send is taken after its own volume)
```
- One `AudioContext` at **48,000 Hz**, so that the echoes always fit. Made while the world loads: the first one blocks the page for 25 ms [m].
- **Voices:** 24 at Medium (M:1324; `audioVoices` in `core/params/graphicsPresets.ts`) for effects and loose sounds; beds are outside the count, as AU2 says. Over 24 the oldest loose sound goes first, then the oldest effect. At most 3 equal sounds in 50 ms.
- **No clicks:** each voice has a second gain only for fades, set to 0 when made, started 20 ms ahead, 10 ms long. Without the 20 ms, a stall of 10 ms loses the fade in 40 of 40 tries [m].
- Volumes move with `setTargetAtTime`, never by `.value`. **Limiter:** the browser's compressor at −3 dB, ratio 20, and a fixed −1.7 dB after it. Levels are set so that it rarely acts.
- **Silent echoes cost nothing** once their tail is over and their send is exactly 0: with two beds 27 ms of audio thread a second in place of 69 to 88 [m]. `setTargetAtTime` never reaches 0, so a send under −80 dB is set to 0.

### 7.2 Settings, first click, menus, ends
- **A third tab, Audio:** Master, Effects ("Blocks, steps and water"), Ambience, "Ambience plays" (Always, Frequent, Standard, Never; §5.6), and Mute. The volumes come from one table of kinds, so weather and creatures get a slider the day they exist. No dead rows for them or for music. Stored in `wi.world.settings`; old settings take the defaults. A slider counts squared. Master and Effects start at 100. **Ambience starts at 50,** the faint level chosen; 100 is 12 dB more.
- **One rule for start and stop:** the context runs only if the sound is not muted, the tab is visible and a click or key has been given. One function reads the three at every change, and again when a fade ends, so a late fade cannot suspend a tab that came back, nor a click wake a muted game. **Mute is the key K** (free, with J, O and U) and saves the setting, as L does for night vision.
- **First click.** Chrome keeps the menu's click and can sound from the first frame. Firefox does not [m]. So `resume()` is tried at once and again at each click or key until the state is `running`. Until then, and only if not muted, a small sign says "Click to turn the sound on".
- **Menus and map:** the ambience goes on, 6 dB lower [g]; the player stops, so steps stop. **Hidden tab:** a fade of 50 ms, then `suspend()`, called from the end of a silent source (a timer takes 1,000 ms there [m]). Loose sounds already scheduled are dropped first.
- **Four ends, one `stop()`** that may be called twice: `dispose`; a failure **before** the reveal (`failBeforeReveal`'s list, as the worker and the context are made during the load); one after it; and a lost WebGL context, which releases nothing today. The listeners are added before the smoke's baseline and kept until `dispose`, or its leak check fails.

### 7.3 The page `/?sounds`
A route beside `/?textures`, with a link on the start screen, in the inventory and in the help. Public, in English. It makes its own sounds with the game's recipes and plays them with the game's engine, so it cannot differ. It says whether every fingerprint matches the recorded one, and names those that do not: this is the check for Firefox. One that does not match is a bug to mend before the exit: some function outside `detMath` has slipped in.
- A card for each set of blocks (step, break, place, a walk at real pace) and each place (play, its layers one by one, day or night). Switches for echo size and amount, and for under water.
- **Compare with a file:** the user picks a clip or the folder of approved clips from their disk; the page matches it to the place, or asks for the card when it does not know the name, sets both to one loudness and switches between them. No audio file enters the repository or the site. It also proves G5.
- **For the phone:** the mixer's tool (§8.2) writes clips of the layered places to a folder outside the repository, and refuses one inside it. A private page, as in the earlier rounds, sets them beside the approved ones.

### 7.4 When something fails
- **Nothing in the sound may reach the frame's own guard,** which ends the world with a failure panel. So listener, director, tracker, edits and engine run inside one guard of their own: whatever throws turns the sound off, with one line in the notice row. From then on K shows that line in place of "Sound on"; the setting is saved all the same.
- **A worker that dies** is started once more. If it dies again, the same line, and the game goes on with the sounds it has; a place that never comes ends in silence (§5.3). One that never answers counts as dead after 15 s of frames, each at most 0.25 s, here and on `/?sounds`; no timer. With no AudioContext, the line and silence.
- **Nothing old after a mute or a hidden tab.** Sounds missed while suspended are dropped, never played in a burst. At the fade's end, before `suspend()`, every voice and bed is ended; back within the fade, nothing is lost. What the echoes still hold is frozen and heard after the resume, at most 2.2 s: accepted, as emptying a convolver means giving it its buffer again, which blocks the page.
- **A failure after the reveal** stops the sound with the frames, not after the last save's wait (up to 1 s).

## 8. Determinism, tests, metrics
### 8.1 The same sounds everywhere
- `audio/` joins the determinism rules (`DET_DIRS`). With plain `Math` the river gave other bytes in Node than in Chrome; with `detMath` the four places tried gave the same [m].
- `core/detMath` gains `log`, `pow`, `tan` and `tanh`, with tests. Making takes 6 % longer [m]. Core's `Xoshiro128` replaces the kit's generator. So the random draws change: same recipe, other samples than the ones heard. Seeds come from a fixed `AUDIO_SEED` and the key, never from the world; random moments in play use a generator given by `sound/`.
- **`test/sounds.lock.json`** holds a fingerprint for each key and variant, with a command `test:accept-sounds`. It touches `LOCKS`, `NO_ROW_PATHS`, `DATA_EDGES` and `TEST_IMPORT_EXCEPTIONS`, as the textures' did.

### 8.2 Testing without ears
1. **Fingerprints** of the whole bank, made once in order; ten keys again in another order.
2. **Each sound:** finite, peak at most −7 dBFS, its own level within 0.2 dB, no constant offset, silent ends; on the dull beds, where it can be seen, the step at the loop's seam against the largest inside. **Still what was chosen:** below.
3. **The director** on a false clock, 10 simulated hours: the right number of loose sounds, none under the least gap, no beat; weights that add up; never more than three places. Canned scenes: a flight at 384 blocks a second, a climb to y 400, a worker that dies between two places.
4. **The engine** on a false AudioContext: voices, stealing, resume, mute, hide, a context that throws, the four ends, no voice left.
5. **Tables:** every block state, biome and cave biome has a row. **Edits:** each row of §5.1 and the three exceptions. **Steps:** walks, 5 ticks in a frame, a fall of 60 blocks, teleports, edges, ladders, currents. **The listener** at y 400 and −64.
6. **In the browser** (smoke): `__wiTest` gives the live voices, sources, contexts and workers. They return to the baseline, and read 0 after each end, a failed load among them.

**Still what was chosen: the rule.** The reference is a table of numbers, not audio. A tool outside the repository takes it once from the chosen recipes run again at 48 kHz, not from the MP3s. Only the thirds of an octave within 20 dB of the loudest one count, from 63 Hz to 5 kHz: the rest is not heard at this level [g].
- **Places:** 120 s mixed in Node (beds, pieces, movements, loose sounds, echoes, Chrome's straight line between samples), always the same random moments. Each third that counts within **3 dB**; loose sounds a minute and their loudest moment as chosen. Mountain and coast are averaged over calm and wind, trough and wave, and their moving colour is held to 1.5 dB an octave against the moving filter, as in the trial [m].
- **Blocks and loose sounds:** the **average** of the game's variants against the average of the approved ones, from 100 Hz: 2 dB in the mean and 5 at most. A tool picks the seeds: of 16 draws, the set whose average is nearest; of 32 for the glass's break, where the best of 16 miss the 5 dB by 0.6 at 3,150 Hz [m]. Tried on the six chosen materials, that leaves 0.3 to 1.3 dB in the mean and 3.6 at most [m]. Draws not picked differ by 0.6 to 2.3 dB in the mean and 2.3 to 6.0 at most, and one approved step on grass by 10 from the average of its three [m].
- **A miss** is retuned. If it stays, it is written down with its reason and told at midway, where the user's ear decides.
- **What is known:** furnace 0.6, jungle 0.8, river 1.9 [m]. Snow misses by 6 dB at 4 kHz, and not for its loose sounds, which add nothing there: at 24 kHz by 4, so its low-pass is opened too. The lush cave's leaves go from 5 dB to 3 at 5 kHz with 24 kHz. The dripstone cave is within 2 [m].

### 8.3 Metrics
| | Here | Later |
|---|---|---|
| AU1 | whole: the same bytes, no NaN, no clipping | |
| AU2 | at most 24 voices in the busiest hour of edits, steps and loose sounds: it reads 15, so the cap itself is held by `soundEngine.test.ts` and `soundBeds.test.ts` | waterfalls, lava and clusters: SP8c2 |
| AU3 | whole: 95 % right at 2,000 places in three windows, **with a new label** | |
| AU4 | the sound under the feet for every state: 100 % | the music's gaps: SP8c3 |

AU3's label for a cave becomes "sky light 0 under the surface", and cave mouths are left out. The master's "not connected to the sky" is wrong in the abyss, where 70 % of the places connect somewhere and are caves to the ear [m].

## 9. Bounds, measurements and CI
| | Bound | Expected |
|---|---|---|
| Sound's share of a frame on the main thread, p95 / worst | 0.3 / 3 ms (mine) | listener 0.003, a new voice 0.02 to 0.04, a slice of samples up to 0.42 ms [m] |
| Frames over 33 ms with the sound on | 0 | 0 |
| Allocation at rest | the bound of `zeroAlloc` as it is | none of its own |
| Audio thread, Chrome | 160 ms a second (mine) | outdoors about 50; at worst, a jungle cave's mouth with all three echoes, 110 to 140 [e] from 69 to 88 with two beds and two echoes [m] |
| Samples in memory | 17 MB | 15.7 (§4.5) |
| First ambience / all blocks, after the reveal | 1 s / 3 s (mine) | 0.2 / 1.6 s [e] |
| World revealed, 4 workers | 7,000 ms, the gate of today | unchanged: before the reveal only the echoes are made |

**Measuring.** The bench is silent by default and gains `&sound=1`: the streaming unit (L0 to L6) and the edit legs, muted in the browser, with and without it. Its edits sound through the wrap of §5.1, and as it flies, it throws a scripted step each 0.35 s. **Its figure of the sound's time leaves the edits out:** it is `listen`, `frame` and `play`, not the reply's handler. In Node, a full paste of 32,768 cells, with a `generated` that costs nothing, takes 3.0 ms the first time, about 1.1 the next ones and 0.2 once warm [m]: about the bound of 3 ms, once a session. **`load.revealMs` says nothing of the sound either,** as the bench makes it after the reveal: the exit times the loads by itself (the plan's Task 25). **It reports the voices it played;** a run with fewer than its script asks for does not count. Each run is a few minutes, after the clock check and with the user's yes to the window. Firefox is checked by hand on `/?sounds`.

**CI wall time is an exit criterion: 360 s on two full passes, 20 jobs as now, every job under 5:00.** The last two whole runs read 5:46 and 5:33 [r]. Each new file is named in its job's table: unplaced, a metric file falls into `rest`, projected at 4:57. "There" is a slow machine (EPYC 7763); work takes about 1.6 times as long there as here [r].

| New test | Goes to |
|---|---|
| The bank's fingerprints and §8.2's 2 (about 4 s here [e]) | `heavy-c`: 4:48 and 4:27 read in the last two whole runs, projected 4:35 there [r] |
| The other unit files | `liveness`: 4:05 read, projected 4:36 there [r] |
| `sound.metric.ts` (AU1, AU2, AU4; about 5 s here) and `listen.metric.ts` (AU3; about 8 s, one core) [e] | `terrain-surface-large-slice-1`, whole. SP8b1 puts `editSession` there: projected 4:12, 4:25 at worst, of its 4:40. These two add about 6 s: 4:31 at worst [e]. Task 18 reads SP8b1's table as merged; if the job has filled, they go to `region-params` (3:30 read). On `fast`, `sound.metric.ts` alone, in its `rest` |

Two jobs have no room:
- **`caves-biomes-edit`** read 5:09; SP8b1 projects 5:02 after taking `editSession` out. B5's lake windows, 33 s there, use none of the job's regions. SP8b1 is putting them in a file of their own, in `waterfalls-caves-slice-1` (3:13 read): seen in its working tree, not committed. If it merges without that, task 1 does it: about 4:30 to 4:50 [e].
- **`check`** read 4:50. It gains no sound test, but it types, builds and runs the arch rules over the new code: a few seconds [g]. Over 4:55, `apply.test.ts`, 224 of its 259 s of tests, is split in two.
- All sound unit tests stay under 20 s together here, in waiting time with six workers: the user's rulings of 2027-01-02, in place of 10 (Task 24i). Read that day, alone on the machine: 11.5 to 12 s; the sum of the tests' own seconds with one worker, 23.4 to 24.4 s (`soundPlaces` 10.9, `soundsPage` 3.4, `soundRules` 2.8). Task 15c's 20 s reads 19.4 the same way; `soundsPage` did not exist then. Task 2 edits `core/detMath`, and task 4 `impactMap.ts` and `package.json`, so nearly the whole suite runs on those two pushes.

## 10. Tasks
Target 25 to 30 minutes each. Every push runs GitHub's tests; the laptop runs what the task touches. **Battery** = all fast tests, build and arch. Lane: tasks of different letters can go side by side, one heavy command at a time. The trials' scripts (`layers-pOQP`, `audiolab.lzxo`) are kept outside the repository, in `wiv-sp8c1-samples/trials/`.

| # | Lane | Task | Proved by |
|---|---|---|---|
| 1 | – | The master's lines (§12), ids SP8c1 to SP8c3, `sp.ts`, the pins; `caves-biomes-edit` if still over 5:00 (§9) | `masterSpec`, `sp` |
| 2 | A | `log`, `pow`, `tan`, `tanh` in `detMath`; `audio/` under the determinism rules | error bounds; a planted `Math.sin` is refused |
| 3 | A | The synthesis core: noise, filters, ringing bodies, small sounds, drifts, closed loops | seams; the same bytes twice |
| 4 | A | Keys, lock file (with the impact map), accept command, level tool | a changed sample fails; levels measured again |
| 5 | A | The tool of chosen figures and seeds (§8.2); blocks: stone, wood, glass, water | the figures |
| 6 | A | Blocks: grass, sand, snow, and the six relatives and lava. **Battery** | figures; order of brightness |
| 7 | B | Worker, protocol, client, queue, memory rules (§4.5) | a false worker: order, failure, restart, late reply; a border makes no place twice |
| 8 | B | The engine: context, buses, limiter, voices, fades, stealing; the three echoes and their sends | the false context; 13 dB under; sends at 0 |
| 9 | A | Beds and loose sounds as pure rules: pieces, movements, moments | 10 simulated hours |
| 10 | A | **The mixer in Node** and its clips tool, on the cave | the cave's figures; no file inside the repository |
| 11 | A | Places: lush cave, dripstone cave, abyss | figures against the chosen |
| 12 | A | Places: meadow, forest, night wood, with creaks and leaves | the same |
| 13 | A | Places: desert, snow, savanna | the same |
| 14 | A | Places: jungle, swamp, river | the same |
| 15 | A | Places: coast, mountain, volcano. **Battery** | the same; the moving colour |
| 16 | B | `/?sounds`: cards, switches, fingerprints, compare with a file | smoke; no file in the build |
| 17 | – | **Midway: the clips and the private page, and the user listens.** What they change; the long metrics once | the user |
| 18 | C | `caveAt`, `surfaceBiomeAt`, `listen`; AU3, its label and its place in CI | hand-made rooms; y 400; allocation; 95 % |
| 19 | C | The director and the biome table | every biome has a row; canned scenes |
| 20 | C | The block table, edits, buckets, tools, undo | §5.1's rows. AU4 |
| 21 | C | Steps, landing, water, ladder; `medium`, `placed`. **Battery** | scripted walks, the long fall; the walk allocates nothing |
| 22 | B | Settings tab, K, the sign, the rule of start and stop, hidden tab, menus | old settings load; smoke |
| 23 | – | In the world: order of making, the four ends, the guard, failures | smoke's counts at 0; a planted throw leaves the world running |
| 24 | – | Bench with sound; review links; the reviews' minors in one batch | §9's bounds; voices played |
| 25 | – | Exit: two CI passes, full metrics, documents, the user's walk. **Battery** | §11 |

- **If the user rejects a place at 17,** it goes round again: tuned, then with longer laps within the 8 MB, then back to the user. Lane C does not wait: it needs no recipe. Tasks 15, 18 and 23 are the likeliest to overrun: mountain and coast were never built whole in the trial. 17, 24 and 25 may pass the target by their readings.
- **If it runs over, drop in this order:** the mountain's horn that slides in pitch (a fixed one stays); recipes of their own for the six relatives (the parent's sound at another pitch stays); making places ahead of need. The second cave echo only if the user says so. The chosen blocks, the 16 places, the echo and the volumes are not dropped.

## 11. What the user checks at the end
1. **At midway,** on the phone and on `/?sounds`: the 16 places beside the chosen ones. First the jungle (its drops may stand out more), the furnace (it trembles a little less) and the coast. Then the high wind, the lava and the [g] rows of §5.1, most of all dirt, the first thing one digs.
2. **A walk by links:** a beach into a forest at dusk; a river; a frozen sea; the high mountain in wind and in calm; the volcano; open sea; a climb in flight; a house with its door open and shut; a narrow tunnel into a great cave; the abyss; under water.
3. Break, place, undo, a large paste, a bucket in the sea, ice broken by hand and cut with the tool. The volumes, K, another tab and back, the map open. In Firefox: silence and the sign until the first click, then sound; and `/?sounds` says that all matches.

## 12. The master's amendments, and what goes on
| Lines | Change |
|---|---|
| M:416, M:2123-2134, M:2217 | SP8c becomes SP8c1 (this), SP8c2 (small: placed sounds, needs SP8c1) and SP8c3 (music and packs, needs SP8c1, after SP8c2); every "Received from" line shared out, none dropped |
| M:1018-1058, M:1352 | no `AUDIO_SYNTH` in the pool for effects and ambience; a worker of its own; places made on arrival; rates by content |
| M:1350-1364 | layers and loose sounds (§5.3, §6); no birds, no abyss drone, no rumbles; three echoes of 0.5, 1.0 (open air) and 2.2 s |
| M:492, M:1366 | sources found by reading the store round the listener, not by mesh jobs (SP8c2) |
| M:1370 | the keys of §4.1 |
| M:1331, M:1407, M:1550; M:1636-1639; M:1793 | the voices' row (`audioVoices`; spatialisation and reverb stay with SP11) and the tab of §7.2; §8.3; §4.5 |
| M:254-262 (Banned APIs) | `audio/` under the determinism rules |
| D10; the Audio tab's two lines | the ambience has the music's four steps, in numbers of its own (§5.6) |

The pins in `masterSpec.test.ts` that read these lines change with them, in the same commit. What goes on:
- **To SP8c2:** waterfalls and lava falls, near lava, currents; a short capped list of hardened lava from the sim; sounds muffled by rock; left and right for blocks; a fall heard as it is revealed; AU2's scene. Creatures will own a source of the same kind.
- **To SP8c3:** the music's bus, volume and frequency; packs and their store; files in place of any key; AU4's gaps; about 8.3 MB less what SP8c2 takes. **To SP8d:** the ground under slabs and stairs. **To SP8b2:** try the "shut in" rule under a dense wood, which may read as a roof.

## 13. The user's answers (2027-01-01): 1a, 2a, 3a
1. **Flying high, what do you want to hear?** (a) The biome below fades with height and a soft wind takes its place; (b) the biome sounds the same at any height; (c) it fades almost to silence. The sea goes the same way. **Answer: a,** as §5.3 has it.
2. **A third echo for huge caves?** You heard the narrow tunnel and the great cavern (4 s) apart. The design has the tunnel and the cave you chose, eco 3 (2.2 s), which also serves the largest caves. Adding the cavern costs 1.5 MB, leaving 6.8 for music and placed sounds (the master asks 6 for music alone), and some processor. **Answer: two sizes,** judged on the walk.
3. **Lava, when you fall in or fill a bucket:** (a) made from the water you chose, lower and thicker, and judged by ear at midway; (b) a sound of its own, nearer to your volcano. The risk of (a) is the "retro" bubble you disliked. **Answer: a,** and b if it fails the user's ear.

## 14. Calls made here, for the user to check
1. **The layered places will not be identical** to the clips (§8.1). You compare them midway.
2. **Blocks with no sound of their own** take the nearest chosen one: dirt a duller grass, gravel a coarser sand, abyss rock a lower stone, wool a quieter snow, ice glass; leaves and plants grass, torches and ladders wood (§5.1).
3. **The sea is heard a lot:** about 37 % of the ground is open sea, and it sounds like the coast. Only the deep part, 15 %, is fainter.
4. **Frozen seas and rivers** sound like snow, without waves; **badlands** like the desert. **Only the woods change at night,** and the taiga's night has no crickets, because of the cold.
5. **Storm wind is for high ground,** not for flying high over a plain.
6. **Each place is as loud against the others** as in the clips: caves a little lower, the abyss far lower.
7. **Inside a house** the outside is still heard, much fainter. A cellar counts as a cave. **Under water** everything is muffled.
8. **Three volumes today:** Master, Effects (blocks, steps and water together) and Ambience. Weather and creatures get theirs when they exist. Ambience starts at 50 of 100, so you can also raise it. **The mute key is K.**
9. **With a menu or the map open,** the ambience goes on, a step quieter.
10. **Jumping makes no sound;** landing does, louder from higher. Flying into water makes no splash.
11. **Ice broken by hand** gives glass and a small splash; taken with the tool, glass alone, as it leaves no water.
12. **In Firefox** the game is silent until your first click or key: the browser's rule. A small sign says so.
13. **The sounds page is public,** at `/?sounds`, like the textures' one.
14. **How often the ambience sounds:** you said that between always and never "faltan algunas opciones intermedias", and chose, on 2027-01-02, the music's four steps, that a place you enter is heard, "Frequent" to start with, and shorter stretches than first proposed (§5.6); then, having walked with 2 to 3 min of sound and 30 to 60 s of silence, both about halved. Made here: the fades of 8 and 5 s, the 2 s before a place counts as entered, and the words of the tab.

## 15. Not established
- **Nobody has listened to a layered place.** All likeness is figures. Mountain and coast were not built whole, nor the creaks, leaves, snow falls and the abyss's sounds.
- The blend of the two echoes, and every [g]. The same bytes in Firefox: it did not answer in the trial. The sound together with the running game: no trial had both. Nor a slow computer, a 44.1 kHz output, a phone or Safari.
- The cost of three echoes at once, and of the listener on shared memory in a browser. The sizes and times of the 105 block sounds are scaled from 34.
- The rule for "shut in" comes from three windows of one seed and hand-made rooms. Lakes have no biome of their own and stay silent. How often a walk crosses biome borders, and whether three places at once are enough there. Every time given for CI after this part is a projection.

## 16. As built
Written on 2027-01-02. **Built on its branch, not merged:** the merge needs the user's word. Figures are of 74486f86 unless a row says another commit; between faae8ab1 and it only the turns' seconds, their hint and two tests changed.

**The smokes, headless Chrome on the same card:** the review links of SP7e, SP8a, SP8b1 and SP8c1 pass (L7, 3,056 s), and the whole smoke too (FP7, 459 s). **Firefox:** `/?sounds` makes the 222 sounds in 1.5 s and says "All sounds match the record" (the user, 2027-01-02, on faae8ab1, whose recipes are these). **Still open:** the user's walk (§16.5) and the merge.

### 16.1 What was made
- 105 sounds of blocks, steps, water and lava, the 16 places, the high wind and three echoes: 222 sounds with a fingerprint each, no audio file. All 222 are the same bytes in V8, SpiderMonkey and JavaScriptCore, run outside browsers.
- The listener, the director, steps, edits and the turns of §5.6; the Audio tab, the key K and the sign; `/?sounds`; the bench with `&sound=1`; ten review links (`--links sp8c1`).
- The generated world, the saves and `GENERATOR_VERSION` are as they were.

### 16.2 The bounds of §9
The laptop (i7-12700H, Iris Xe). "Bench": Chrome in a window, 1920 × 1080 at 240 Hz, 6 workers, RD 12, the drive kept awake; its records are in `assets/sp8c1/`. "Headless": the production build in headless Chrome on the same card.

| | Bound | Read | Where |
|---|---|---|---|
| Sound's share of a frame, p95 / worst, streaming | 0.3 / 3 ms | 0.085 / 1.725 ms (185 of 185 sounds played) | bench |
| The same, live edits | 0.3 / 3 ms | 0.065 / 0.515 ms (120 of 120) | bench |
| Frames over 33 ms with the sound | 0 | 0 in the gated legs; one of 45.8 ms in the wait before L7, which no gate counts. The silent run has one there too, 41.7 | bench, the second runs |
| Allocation at rest | `zeroAlloc` as it is | holds; the sound's own 3.3 B a frame, of 8 | Node |
| Audio thread | 160 ms a second | 67 to 74: the jungle, echoes up, steps, 20 s | headless, `/?sounds` |
| The same at its worst, a jungle cave's mouth | 160 ms a second | **not read:** no page plays it | – |
| Samples in memory | 17 MB | 14.79; 15.03 with the high wind; 15.74 with the fullest stock | Node |
| First ambience after the reveal | 1 s | 0.40 s at 60 frames a second, 0.70 at 30 | headless |
| All blocks after the reveal | 3 s | 0.81 to 0.87 s | headless |
| World revealed, 4 workers | 7,000 ms | 6,713 ms with the sound, 6,810 without (medians of three): no cost that can be told from the noise | headless; the gate's own cell stays SP8b1's, 6,460 |
| Sound unit files | 20 s of waiting | 11.5 to 12 s with six workers; 23.4 to 24.4 s added up with one | Node |
| CI, two cold full passes | 360 s, 20 jobs, each under 5:00 | 317 s (53305090159) and 311 s (53305713505), 20 jobs, the longest 289 s | GitHub, faae8ab1 |

- **With and without the sound** the bench reads the same frames (p95 4.165 ms), GPU time (2.49 and 2.48 ms at p95) and GPU memory (144.67 and 144.78 MB). The main thread's p95 goes from 2.66 to 2.78 ms streaming and from 3.70 to 3.91 in the live edits.
- **The first runs,** which are not the kept ones, had a frame of 33.3 ms on L14 with the sound, L0's usual hover frame (70.8 ms with it, 50.0 without) and the one in the wait before L7 (41.7 and 37.5). An earlier pair, on f98af4df with the drive not kept awake, had two frames of 150 and 154 ms in the run **without** sound, with 1.2 to 1.5 ms of main thread: the length of the drive's waking (`docs/backlog.md`).
- **The sentinel bands** for GPU memory are overrun in every run, with sound and without. They are older than SP8a's textures; the gate of 150 MB holds. Nothing was restated (backlog).
- **Two main-thread bands of the caves** are overrun as well, by the kept run with the sound most of all. It looks like noise, as the first runs go the other way or stay inside; two runs of each do not prove it. The gate on `cullMainMaxMs`, 1.5 ms, holds.

| ms | Band | With sound, first / kept | Without, first / kept |
|---|---|---|---|
| `caveMainP95` | 1.215 to 1.605 | 1.405 / **1.76** | **1.63** / 1.465 |
| `cullMainMaxMs` | 0.545 to 0.595 | 0.575 / **0.83** | 0.545 / **0.61** |

- **The silent record** says `dirty: true`; its fingerprint of the code is the other record's.
- **Metrics:** AU1 0 and 0, AU2 15 voices of 24, AU4 100 % (fast tier, faae8ab1). AU3 read 100 % when it was made (5c3e8604) and holds its 95 % in both cold passes, whose figure was not kept.
- **Battery** on faae8ab1: 11,176 passed, 1 expected fail, 32 skipped. On 74486f86: typecheck, arch and the files touched, and a green push run (53306945132).

### 16.3 The [g] and the [e]
- **Heard at midway (the user, 2027-01-02): all 35 sounds "vale".** That settles the guesses of §5.1 on dirt, gravel, ash, mud, wool, ice, abyss rock and lava, the high wind of §5.3, and the 16 places by layers. Stone and wood were heard with their echo, and so was a fall into shallow water. Two were skipped, swimming upwards and undoing a bucket; both have changed since (Task 24g).
- **Still guesses:** plants and torches 6 dB down (§4.2), the small splash after ice broken by a click (§5.1), a landing up to 6 dB louder with the height (§5.2), and the figures of §5.3 to §7.2 that only a walk shows (heights, distances, the closed house, under water, the menus). The user has walked the world with them and named two things, both done (§16.4); they were not asked about one by one. Wool's 3 dB (§4.2) are no guess now: its midway clip had them, beside snow's.
- **Estimates now read:** the first ambience (0.2 s expected, 0.40 read), the blocks (1.6 s, 0.81 to 0.87), the memory (15.7 MB, 15.74) and the 105 sounds. The worst case of the audio thread, 110 to 140, stays an estimate.

### 16.4 What differs from the design
| Where | Designed | Built, and why |
|---|---|---|
| §5.6, the Audio tab | the ambience without end | Four settings, Frequent to start with: the user's wish on the walk, halved after another |
| §5.2 leaving water | a small splash | The block, where the body comes out on the ground: the user's finding |
| §5.3 beds | one channel each | Two channels for the river's three beds and one of the swamp's, whose small bubbles got lost: the user's ear, on the river |
| §6 the echo, 13 dB under | measured on a noise at first | On stone's break, the sound it was chosen on; real sounds had it 0 to 7 dB under |
| §6 the first grid | one row a frame | Two, so that the first second holds at 30 frames a second too (1.2 s before) |
| §9 the unit tests | under 10 s together | 20 s, as waiting time: the user's rulings |
| The plan's movers | no step over 0.1 dB in 10 ms | No step of gain of 0.0183: the user's ruling; no curve changed |
| The plan's sixteen places | 24.5 MB added up | 25.5; they take 25.19, never held at once |
| §9 the tests' homes | `liveness`, `terrain-surface-large-slice-1` | `heavy-b` and `heavy-c`; `waterfalls-light-slice-0` |

**Dropped:** nothing of §10's list.

**The late tasks,** not in the plan as approved (715d587e):
- **6b:** six dull sets at 24 kHz, as the 105 sounds passed 7.5 MB.
- **10b:** the echo's 13 dB taken on stone's break, not on a noise.
- **15c:** the sound tests' seconds, and the jungle under its 2.5 MB.
- **23c:** the whole walking frame with the sound under its 256 bytes.
- **24d:** `surfaceFuzz.test.ts` in two, as its CI job read 297 s of 300.
- **24e:** ice on any sea sounds like snow, and a world that opens under water is no cave.
- **24f:** nothing old is heard after a mute, and a worker that never answers counts as dead.
- **24g:** no splash at each bob, storm wind by the natural ground, and a faster first ambience.
- **24h:** the cap of voices in the graphics presets, and the cards of `/?sounds` for a screen reader.
- **24i:** the two bounds as the user ruled them, the movers' step and the tests' seconds.
- **24j:** the first worker has 30 s to arrive in place of 5, in the whole game.
- **24k:** landing after a swim plays the block.
- **24l:** how often the ambience sounds, the rule.
- **24m:** the same in the Audio tab and in the world.

**What midway changed:** no sound. It gave 24k, 24l and 24m, and the ruling on the tests' seconds.

### 16.5 Not established
- The audio thread at a jungle cave's mouth, and the time to the world with the sound in the gate's own window.
- A slow computer, a 44.1 kHz output, a phone and Safari.
- Below 20 frames a second a landing may miss its block (§5.2); a world opened under an ice sheet may sound like a cave.
- How often a walk crosses biome borders, and whether three places at once are enough there. Lakes are silent.
- The rule for "shut in" still rests on three windows of one seed and hand-made rooms; AU3 reads those windows and leaves the mouths of caves out.
- The blend of the two echoes, in spaces between the tunnel's size and the cave's: at midway each was heard alone, and on the walk nobody asked about it.
- The user's check of §11, by links, and a house built by hand, which no link holds.

## Threshold log
One line per change of `test/thresholds.lock.json`, naming TIGHTEN or LOOSEN.
- 2027-01-02 — SP8c1 Task 21b: 'SP8c1' joins `STARTED_SPS`, so AU1 to AU4 gate from here (TIGHTEN, §8.3); no bound changes. `CURRENT_SP` stays SP8b1, as SP8b2 has not started.
