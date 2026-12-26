# SP7c — The water moves when you touch it (Design)

Date: 2026-12-04
Status: **Complete (2026-12-13)**, after CI, the production check in Chrome and Firefox and the user's check, which passed with observations and nothing fixed in SP7c (the user's choice): the lake that falls when moved water reaches it and the large drains, with the bucket's leftover water, go to SP7d as its first design point, and the resting water that is not quite level goes to the backlog (`GENERATOR_VERSION` 10, 68 goldens unchanged; Exit evidence, "The user's check (Task 51)"). **Implemented and merged to `main` (5c7547c, 2026-12-11); CI and the production check done (2026-12-13; Exit evidence, "The production check (Task 50)").** Approved by the user on 2026-12-05 ("Aprobado, escribe el plan con los carriles"), after four spec reviews (builder, obligations, technical, user fidelity), revised 2026-12-05; the three questions answered by the user on 2026-12-05 ("1a, 2b, 3a") and applied; approvals I-IV given on 2026-12-05 ("Sí, apruébalas las cuatro") (below, "Points the user decided"). Size: **L+** (about 50 plan tasks, realistic ceiling 57; §18). Branch `sp7c/water-sim`, from `main` 393fbdd ("docs: SP7b complete").

This spec turns the user's SP7c decisions (`.superpowers/sp7c/decisions.md`, 2026-12-04, binding) and the decisions SP7b recorded for SP7c (the SP7b spec's "What was agreed" item 7, S7b:205; the brief, `.superpowers/sp7b/design-brief.md:43-55`) into rules, values and tests. Items quoted as the user's words or choices are agreed. Every other decision is marked **controller's call** with its reason, or was put to the user in "Points the user decided" (the three questions answered and the four approvals given, 2026-12-05). The user's decisions in force here:
- **The split** ("La A, en dos partes", 2026-12-04): SP7c is the water core. A new **SP7e** takes lava and its reactions, the selection tool's fluid ticks, the ghost drawing fluids, a pasted generated waterfall flowing, the current's push and the "lagos como Minecraft" option (to the backlog if SP7e grows). SP7d keeps its name.
- **Rivers** ("La (a), ríos permanentes como el mar", 2026-12-04).
- **The playback** ("Todo cuadra, sigue adelante", 2026-12-04).
- **The approach** ("Vamos con la A", 2026-12-04): local per-voxel rules.
- **The spec's three questions** ("1a, 2b, 3a", 2026-12-05): lakes drain down to the gap; sea-connected flooded caves are found by a connection search; F2 measures the heaviest flood within 4 ms.

Parent: master spec `2026-09-26-architecture-design.md`. The sections involved:
- §10's SP7c entry (M:2009-2017), with its "Received from SP5c", "Received from SP7a" and "Received from SP7b" lines (M:2012-2014); SP7d's entry (M:2019-2022); the split paragraphs (M:1936-1938); the Default receivers (M:1844); SP12's received line (M:2101); the critical path, parallelism and visible-value lines (M:2108-2112).
- D18 (M:40); §1's module layout (M:158); §2.2's fluid byte (M:328-337); §2.5's `SubProjectId` (M:407); §2.7's `ColumnDiffV1` trailer (M:506-513); §3.14's rules (M:944-952); §4.8 (M:1175); §4.11 (M:1212-1234); §4.12 step 2 (M:1254); the bench route (M:1453); the unit-test list (M:1511).
- §6.4: A2 (M:1562), DT1 (M:1579), R5 (M:1586), F1-F3 (M:1591-1593), P1 (M:1605), G1 (M:1606).
- §8 risks 9, 10, 11 and 15 (M:1796-1798, M:1802).

Previous SP: `2026-11-28-sp7b-water-reveal-design.md` (complete, `GENERATOR_VERSION` 10, 68 goldens). **Received:** master §10's SP7c entry with its three "Received from" lines, SP7b's §17 SP7c notes (S7b:726) and the user's observation (1) at SP7b's check (S7b:1822-1840). §20 says where each item lands; nothing is dropped.

**Text this spec replaces** (each amendment is listed in §16 and pinned):
- master §10's SP7c entry, which becomes two entries (SP7c, SP7e);
- the MVP line (M:2017), which moves to SP7e;
- §4.11's heap key "(dueTick, packedPos)" (M:1216), which becomes (dueTick, cz, cx, voxel index); its rules (M:1218-1223), worded as built: permanent and finite water, and "a new source between two sources **of the generated world still standing**"; its limits (M:1229-1234), worded as built;
- §2.2's bit 7 "reserved" (M:336), which becomes the finite flag;
- §2.5's `SubProjectId` (M:407), which gains 'SP7e';
- §2.7's trailer (M:506-513), whose ticks are written from SP7c;
- §4.8's "SP7c checks that a tick's 3 × 3 stays Published at the RD ring" (M:1175);
- §4.12 steps 2-3 (M:1254);
- F1's "1 source" (M:1591), by approval I; F2's "worst-case flood" scenario (M:1592), by Point 3 (a); F3's "within that front's connected fluid" (M:1593), by approval II;
- A2's "(`A2.contacts`, SP7c's reactions)" (M:1562) and §3.14's "kept `unsettled` for SP7c's reactions" (M:952), which become SP7e;
- D18 (M:40), which gains the sim's diffs and ticks;
- risk 9 (M:1796) and risk 15's "After SP7c" (M:1802);
- the Default receivers' "SP7c extra lava reactions → SP12" (M:1844) and SP12's "(via SP7c)" (M:2101), which become SP7e;
- §10's critical path, parallelism and visible-value lines (M:2108-2112);
- §1's module layout (M:158) and the bench route (M:1453);
- the unit-test list's "infinite source" (M:1511).

References: "M:n" is the master spec's line n, "S7a:n" the SP7a spec's, "S7b:n" the SP7b spec's. A bare "§x" or "Dn" is this document. "The brief" is `.superpowers/sp7b/design-brief.md`. "The decisions" is `.superpowers/sp7c/decisions.md`. "The recon" is `.superpowers/sp7c/recon-wf_891163c9-679.json`: its `maps` (five readers), `syn` (the synthesis) and `crit` (the critic, whose corrections override the synthesis). Code is cited at `main` 393fbdd: `GENERATOR_VERSION` 10; `CURRENT_SP` 'SP7b', `src/core/ids.ts:29`; `STARTED_SPS` ending 'SP7b', `test/harness/sp.ts:41`; 68 goldens. Nothing was run for this spec. A figure marked **estimate** is not measured; each names the task that measures it. "MC" marks recalled Minecraft behaviour.

## Points the user decided

This spec put three questions and four approvals (I-IV; not to be confused with the master's row A2) to the user. A question changed what gets built or what a gate measures, where no decision of the user's covered it. An approval is one line: it asks you to accept a change to a gate or to the plan of SPs that this spec cannot make alone.

**Your answer to the three questions, 2026-12-05: "1a, 2b, 3a"** (the decisions, 2026-12-05; "What was agreed", item 14). The rest of the spec is written to these answers. **The four approvals were given on 2026-12-05: "Sí, apruébalas las cuatro"** (the decisions, 2026-12-05).

Approving the spec also approves its **size**, L+ with about 50 plan tasks and a realistic ceiling of 57 (§18; the brief gave XL, 50-60, for the SP7c before the split), and its **cut line**, two items the controller may drop whole (§18). The lanes you asked about are expected to save about 20-30 % of wall time, not to triple the speed, because heavy runs stay one at a time (§21.1).

Not a question, a process step (§13.2): once lakes drain in-world, and before any tuning of the drain, the controller sends you a review link to a lake draining through a broken rim. You judge the pace, the ripple and how the lake ends, and only then is the drain tuned (D20). This is your "lakes drain as a slow ripple from the hole; a review link for the pace before tuning" (the decisions, 2026-12-04).

### The answers

1. **1a: a drained lake empties down to the gap (D1, D20, §3.4).** With local rules alone, water passed in eighths rests where neighbours differ by 1/8, so a lake broken at its rim would drain only about 8 blocks around the hole and keep a tilted surface beyond. Under 1a, finite water also passes single eighths downhill toward the opening along a **drain map**: per layer of water, the distance from each opening through the connected water, read from the world as it stands at each step's start (§4.3: the tick that opened the step), each opening's map bounded to its own column's 3 × 3 (48 × 48 blocks; when you break a rim, the touched column). The lake's water at or above the gap then drains, as a ripple spreading back from the hole, until what is left lies below the gap. Beyond the gap column's 3 × 3 a 1/8-per-block tilt stays. The rule is built to come to rest, never to slosh (§3.4), and a fixture checks rest on every scenario. A block taken from a lake by the bucket still leaves a shallow dent (D6), because the map follows openings only. *You notice:* break a rim and the whole lake within reach sinks to the gap, slowly. Cost: +3 tasks, and the map's time inside each tick (`sim.tick`). It set D1, D20, §3.4, the lake-rim fixture's end state, `drainSeconds` and `drainResidue`, the `lakeRim` link, §13.2 and §18.
2. **2b: sea-connected flooded caves are found by a connection search (D4, D17, §2.3).** The generator has no notion of "connected". Under 2b, at a column's first touch the sim searches the cave water of that column's 3 × 3 for open sea or river water. Cave water joined to them inside the window is permanent; the rest is finite, so a cave joined to the sea only beyond that window drains. The search reads only generated data, and each column is searched over its own window, so a voxel's class never depends on which column was touched first (§2.3). Option (a)'s rule, "permanent when filled to the sea's level 63", is not built. *You notice:* a flooded cave open to the sea nearby never drains; one whose only link to the sea lies beyond its column's 3 × 3 drains like a closed cave. Cost: +2 tasks, and each first touch's search inside the tick (`sim.tick`, `sim.classify`). It set D4, D9, D14, D17, §2.3, §5.2, §7, §10, §12.1's permanence parts and §13.1's links.
3. **3a: F2 measures the heaviest flood, within 4 ms (D21, D30, D39).** Sea water entering a dry cave keeps its 12-block reach and does not fill it (D5), so the master's ocean wall alone never loads the sim, while finite water has no reach limit. F2's flood is therefore the heavier of a large lake or closed flooded cave breached into a cave net of at least 100k voxels and the ocean wall. Its busy-tick p95 must be ≤ 4 ms on the reference laptop, read from the committed bench row `sim.tick`. If a tick costs more, the per-tick update cap is lowered by measurement until it fits; the gate is not loosened. **Where F2 runs (rulings R29, the user's choice of 2026-12-08):** the worst flood's run to rest takes about 5.5 min on the laptop (about 8 min on CI) and fits no CI job, so the quick tier (CI) runs F2 on the heaviest scanned flood whose run to rest fits a metrics-quick job (projected ≤ 5:20, its region's generation included), and the full tier (local) runs the worst flood to rest, its region widened until nothing parks at an edge. The bounds `updatesOverCap` 0, `diffBytesPerVoxel` ≤ 5.25 (rulings R32, D35) and `remeshHz` ≤ 10 are the same on both tiers, and the SP7c exit checks them on the worst flood. *You notice:* the biggest floods move slower than 4 blocks/s at their far fronts, and the HUD shows "+n deferred". It set §12.1's F2 rows, §12.3's `sim.tick` and L15's second leg, D21, D30, D39 and §16 item 9, and it takes the HUD's "+n deferred" off the cut line (§18).

### Approvals given (2026-12-05, "Sí, apruébalas las cuatro")

- **Approval I. F1 is measured from a spring (D34).** You agreed in the playback that F1 is re-measured from a spring. A spring as the generator makes it has three solid sides, so its flow fans out as half a diamond (49 voxels). F1 therefore measures both a real spring and a lone permanent source with four open sides, which makes the master's full radius-7 diamond (113 voxels). Each must settle within 40 ticks (35 by the rules), with tick logs identical over two runs. Two stricter checks are added: no finite water is lost or created, and a waterfall blocked and then unblocked ends exactly as generated. *Not taken:* measuring a bucket block (a new bound with nothing to base it on), or moving F1's diamond to SP7e's "lagos como Minecraft" mode.
- **Approval II. F3's "connected fluid" (D36).** F3 checks that one edit beside a stopped front wakes only that water. A spring's front wakes and stays where it is, so it keeps the exact rule: ticks only in the front's water, the edited block's six neighbours and the six neighbours of each block the front's run changes. A lake spill's front, once touched, runs on until its water is spent, as you accepted, so it wets new ground by design. For it, F3 counts ticks outside the water connected to the front as it ends, plus a one-block shell around it, the edited block's six neighbours and the six neighbours of each block the spill's run changes. Both counts stay 0. (Widened on 2026-12-07 by the user's two choices: "Añadir esas vecinas", rulings R22, gave the spring the neighbours of the blocks its run changes and the spill the edited block's neighbours; "Misma regla que el manantial", rulings R23, gave the spill the spring's rule too, once F3's spill edit really woke the spill. The added blocks are the ones the engine's own scheduling rules tick, §3.3 rule 4 and §6.1; every other scheduled tick still counts, dry or not; D36.)
- **Approval III. F1-F3 switch on as their measurements land (D33).** SP7c's first commit marks SP7c started, which would switch on all of F1-F3 at once, while the sim they measure lands around Task 22. They are switched on one by one as their measurements land, and every one must pass at SP7c's exit. SP7b did the same with R5, with your approval.
- **Approval IV. SP5c's paste obligation and the MVP line move to SP7e.** SP5c's paste, cut and move obligation and the MVP line move to SP7e, and SP7c no longer depends on SP5c. The decisions marked both moves "to confirm in the playback", and the playback's summary did not list them (§16 items 3 and 22).

## Goal

**Break a lake rim and watch it drain. Block a waterfall and it pulls back; unblock it and it falls again.** The first half is the master's deliverable (M:2011). The second is the user's observation (1) at SP7b's check (S7b:1836): "a block placed across a fall and then removed leaves the gap".

In SP7c water stops being frozen once you touch it. Lakes and closed flooded caves hold a finite volume. When you open them, the volume runs out through the gap as a ripple spreading back from the hole until what is left lies below the gap (Point 1, "1a"); a cave joined to the sea within its column's 3 × 3 counts as the sea (Point 2, "2b"); the water that left falls, spreads and settles into thin layers down to 1/8 of a block, and those layers stay. The sea, rivers, sea-connected flooded caves and springs never run out. A spring's flow keeps the reach it was generated with. It piles up nothing, pulls back if you cut it, and flows again when you unblock it, ending exactly as generated. A bucket takes or places one full block. Undo does not rewind water that has moved, and says so. Water only moves inside the simulation distance: beyond it, it pauses, and it resumes when you come back. Nothing moves until you touch it: the generated world, the goldens and old saves open unchanged, and from SP7c saves carry the moved water and the pending ticks. Water surfaces are drawn exactly as today.

Underneath, a tick engine runs in the sim worker at 20 TPS on the generator's own rules (`fluidRules.ts`), within the gates F1, F2 on the heaviest flood (Point 3, "3a"), F3, DT1 with the sim's diffs, P1's tick p95 ≤ 4 ms and the bench's flood leg L15. The biggest floods slow down rather than stutter, and the HUD says so ("+n deferred"). At SP7c's start, CI comes back under 6 min 0 s (the user's ruling R46).

## Non-goals

- **SP7e** (the user's split): the lava sim (one sixth of water's speed); the reactions (obsidian, cobblestone, stone; `obsidian` appended to `test/stateIds.lock.json`; generated contacts at depth); the selection tool's fluid ticks (paste, cut and move, the maximum paste under the 8k cap; SP5c's "Received" obligation, M:2012); the ghost drawing fluids (`src/render/ghost.ts:19`); a pasted generated waterfall flowing; the current's push; the "lagos como Minecraft" option (to the backlog if SP7e grows, the user's fallback, brief:45); the evaporation of resting thin water (1/8-2/8), counted as evaporated (the user's choice at the drain-pace review, 2026-12-09, §17). In SP7c lava stays still and water meeting lava stops at it (D11). Pasted water stays still until an edit touches it (D12).
- **SP7d** (unchanged): the generated water fronts, wallFront5, `C7.waterWall`'s final definition and bound, the coast's fill, the reset of the horizontal distance after a fall (the cap-12 staircase), and a `GENERATOR_VERSION` bump.
- **Approach B**, the lake as one body (communicating vessels). The user rejected it with "Vamos con la A" for four reasons: two systems, determinism, the brief's earlier rejection of a continuous-volume pressure sim (brief:39), and +8-10 tasks. **Approach C**, Minecraft's infinite sources where the lake never empties, was dropped because it has no conserved volume.
- **Natural ticks and a lineage bit** (master D18, M:40, and its rejected alternative, M:1820): only edits activate the sim. Policy B (§8 risk 10) is not needed, since A2 passed (M:1797).
- **Any change to the generated world:** `GENERATOR_VERSION` stays 10, the 68 goldens are unchanged, and so is the settle.
- **Multiplayer** (M:61).
- **Opening an SP7c save in an older build** (D38): not supported. An SP7b build refuses finite water in a save and would skip those columns.

## What was agreed

**From the SP7c conversation** (the decisions, dated; the Spanish quotes are verbatim, the rest follows the decisions' wording closely):
1. **The split** (2026-12-04): "La A, en dos partes." SP7c = the water core (draining lakes, spring flows that pull back and return, bucket, undo notice, sim distance, saves/ticks, F1-F3/DT1/P1/L15, CI reduction first). SP7e (new) = lava and reactions, selection-tool fluid ticks (8k cap), ghost drawing fluids, pasted waterfalls, the current's push, "lagos como Minecraft" (backlog if SP7e grows). SP7d keeps its name. The decisions record what this implies: the MVP line moves to after SP7e, and SP5c's "Received" obligation moves to SP7e, "to confirm in the playback". The playback was then accepted ("Todo cuadra"), but its recorded summary does not list either move, so they are put to the user as approval IV.
2. **Lanes** (2026-12-04): the user asked whether parallel lanes, like SP7a's M/L lanes, can be reused to speed up implementation. The answer was yes, planned at plan time (§21.1).
3. **Rivers** (2026-12-04): "La (a), ríos permanentes como el mar". Permanent: the sea, rivers, sea-connected flooded caves, springs and their flows (fixed reach, per "Elijo la B"). Finite: lakes, flooded caves not open to the sea, their spills, and bucket water.
4. **The playback** (2026-12-04): "Todo cuadra, sigue adelante". Accepted:
   - the permanence classes;
   - spring flows keep a fixed reach, and the cap-12 spring cut stays until SP7d;
   - finite spills run until their volume is spent;
   - outside the sim distance water pauses;
   - nothing moves until touched, old saves too, and dry pockets stay dry until touched;
   - old saves open unchanged, and from SP7c saves carry moved water and pending ticks;
   - on-screen water heights are unchanged: volume in eighths, drawn as today, R5 untouched;
   - F1 is re-measured from a spring (a Point for the user in the spec: approval I).
5. **The approach** (2026-12-04): "Vamos con la A". Local per-voxel rules: fall first, then share volume in eighths with lower neighbours; empty → air; permanent water replenishes. They run in the sim worker at 20 TPS, the generator's rules extended. Lakes drain as a slow ripple from the hole, with a review link for the pace before tuning. B (the lake as one body, communicating vessels) was rejected: two systems, determinism, the brief's earlier rejection, +8-10 tasks. C (Minecraft's infinite sources, the lake vanishes) was dropped: no conserved volume.

**From SP7b** (S7b:205, brief:43-55, carried by M:2014):
6. Finite water by default: "me gusta la idea de que se pueda vaciar, así que aquí tenemos una personalidad diferente de Minecraft donde ya no tendríamos los bloques de "fuente permanente". Es la regla que me gustaría tener por defecto. […] Si tener la doble opción es muy caro, lo pasamos al backlog para más adelante y de primeras intentaremos tener lagos que se vacíen, sin la otra opción."
7. "Capas finas que se conservan; mar y manantiales permanentes, sí".
8. "Elijo la B": a spring's flow keeps a fixed reach, accumulates nothing and recedes if cut. A drained pond under a waterfall gets a Minecraft-like spread, not a refill to the brim, and the world stays as generated until touched.
9. Accepted with "Todo ok":
   - lava follows the same model and is slower (now SP7e);
   - the bucket takes one full block of standing water, so the lake drops a little, and places the same amount; from the sea or a spring it refills without lowering them;
   - the thinnest layer is 1/8 block;
   - the "lagos como Minecraft" option is set at world creation, off by default and not changeable within a world (now SP7e);
   - speeds are Minecraft's: water about 4 blocks/s;
   - undo reverts the user's edit but does not rewind moved water, and Ctrl+Z refuses with a notice where water now occupies the voxel;
   - permanence is derived from what the generator already knows, so the generated world is unchanged.
10. The simulation distance (S7b:202): a user setting from 2 up to the render distance, default 6; in SP7c it also bounds the sim.
11. What the user cares about (S7b:206): no stutter, especially while flying, on the Iris Xe and the RTX; a gate is never loosened without the user; the user checks in-world in Firefox while Chrome is run by the agent; CI wall time is watched; waterfalls visible but not everywhere; abrupt waterfall cuts minimised.
12. The process (S7b:207): spec with reviews, Points, approval, plan, subagent-driven execution, merge after the go-ahead, production check, the user's check, "docs: SPx complete".
13. The CI ruling R46 (S7b:1754): SP7b's exit read cold 6:36 and 6:00, accepted as met at the line. SP7c brings CI back under 6 min 0 s with 20 jobs and no sample reduction (Task 35d's 21st job queued behind GitHub's Free-plan limit of 20 jobs at once; back to 20, the user's choice of 2026-12-08, rulings R30); its first candidate is U2 split by leaf range, otherwise a structural cut.

**From this spec's Points** (the decisions, 2026-12-05):
14. **"1a, 2b, 3a"**:
    - **1a:** lakes drain down to the gap: finite water also passes single eighths downhill along a per-layer drain map from the openings, bounded to the touched 3 × 3 (about +3 tasks).
    - **2b:** sea-connected flooded caves are decided by a real connection search within the touched column's 3 × 3 at first touch (about +2 tasks); caves joined to the sea farther away drain (finite).
    - **3a:** F2 measures the heavier of a large lake or closed flooded cave breached into a ≥ 100k-voxel cave net and the ocean wall; tick p95 ≤ 4 ms (the committed `sim.tick` row); the per-tick cap is lowered by measurement until it fits; big floods move slower than 4 blocks/s and the HUD shows "+n deferred".
    - Approvals I-IV: "Sí, apruébalas las cuatro" (2026-12-05).

## Decisions

Each decision names its source: "the user's" with the item above; or **controller's call**, with its reason and the alternative not taken.

### Decisions with a visible effect

- **D1 Lakes and closed flooded caves drain down to the gap** (§3.4; the user's, items 1, 3, 5 and 14 (1a)). *You notice:* break a lake's rim and the water next to the gap runs into it and falls. The lake's surface then sinks from the hole outward, as a ripple, until what is left lies below the gap, inside the 3 × 3 of the gap's column (48 × 48 blocks: 16 to 32 blocks from the hole on each side, by where the hole lies in its column). Beyond that a 1/8-per-block tilt stays (the drain map's bound, §3.4), and on the gap's own layer thin films may stay where the drained water left them cut off from the opening (D2). Only the layers at or above the gap leave: a rim broken at the surface drains one layer, a channel dug deeper drains more. At a 1-block hole, a lake of 1,000 blocks of volume takes about 4-8 minutes (**estimate**: about 4-8 eighths of a block cross the hole per water step, §3.4). The pace is judged in the review link before any tuning (§13.2).
  - *You also notice:* touching the end of a lake's overflow stream can empty the lake. The generator stopped that stream at its 12-block reach; touched, it runs on, since finite water has no reach limit, and it keeps drawing on the lake until the lake's top lies below where the stream leaves it (the playback: "finite spills run until their volume is spent"). A touched spill that runs down a stair or over a ledge onto open ground does the same (§3.4, "At rest").
- **D2 Thin layers stay** (§3.4; the user's, items 7 and 9). Water that runs out spreads into layers down to 1/8 of a block of volume and stays there; it does not evaporate. *You notice:* one bucket poured on flat ground becomes a thin puddle of about 6-8 cells, 1/8 or 2/8 deep, not Minecraft's 7-block stream. The thinnest layer is drawn as today's thinnest flowing water (1/9 of a block, D15). **D2, amended by SP7e** (its spec §7): a layer of 1/8 or 2/8 left at rest for about 30 s dries, one eighth at a time, and is counted as evaporated. Water at 3/8 or more stays.
- **D3 Spring flows keep their reach; cut, they pull back; uncut, they return** (§3.3; the user's, items 3, 4 and 8, and observation 1). *You notice:* place a block across a waterfall and the water below it pulls back, one block every quarter second, down to where it lands. Break the block and the fall comes back at the same pace and ends exactly as generated. A spring flow that the generator stopped at its cap (the cap-12 staircase) stops there again when woken, until SP7d (the playback).
  - **Controller's call:** the same holds for the flows of the sea and of rivers (a river's spill down a bank, the sea entering a cave). *Reason:* you made them permanent like springs (item 3), and a permanent flow follows one rule whatever its source. *Alternative:* finite spills from the sea, which would drain an endless source.
- **D4 What is permanent and what is finite** (§2; the user's, items 3, 6-9 and 14 (2b)).
  - **Permanent:** the sea, rivers, sea-connected flooded caves, springs and their flows. Permanent water never drops.
  - **Finite:** lakes, closed flooded caves, their spills, and water from the bucket.
  - **"Sea-connected"** (2b; §2.3): a flooded cave's water is permanent where it joins open sea or river water inside its column's 3 × 3, through cave water, and finite otherwise. *You notice:* a flooded cave open to the sea nearby never drains. One whose only link to the sea lies farther away drains like a closed cave, and so does the far end of a long flooded tunnel whose near end joins the sea: where the drained part reaches the sea-joined part, the sea's water then flows in with its 12-block reach (D5) rather than refilling it; where it does not, the sea's water does not enter (§3.8).
  - **Where they meet** (controller's call): finite water that falls into permanent water joins it and is gone. A permanent flow that reaches finite water takes its place when the flow is at least as full by the generator's order (a source, then a fall, then flowing levels 1 to 7). Finite water never spreads sideways into permanent water. *Reason:* the permanent body is endless, so adding to it changes nothing, and a lake beside a stream that feeds it must not drain into the stream. A spring falling into a half-drained lake then spreads over what is left, as "Elijo la B" says (a Minecraft-like spread, not a refill to the brim).
  - *Alternative:* finite water stacks on permanent water. Not taken: the sea would grow puddles above sea level.
- **D5 The sea into a dry cave flows; it does not fill** (§3.3; it follows from approach A, the controller's statement). *You notice:* break the sea or a river into a dry cave and the water pours in as Minecraft's does. It runs, falls and spreads up to 7 blocks on each floor, with the generator's reach cap, and it does not fill the cave to sea level. Filling to sea level is approach B, which the user rejected. A channel dug from the sea fills only where a voxel has two untouched sea sources beside it, as the generator's rule says (§3.6); elsewhere it holds flowing water.
- **D6 The bucket** (§6.4).
  - **The user's** (item 9): the water bucket places one full block of finite water, which then flows (it falls, spreads and thins out). The empty bucket on the sea, a river, a sea-connected cave or a spring takes nothing from it: the water stays as it was.
  - **Controller's call:** the empty bucket takes the aimed finite voxel's water whatever its volume, thin layers included, as today's bucket clears any fluid voxel (`src/player/interaction.ts:198-205`). *Reason:* refusing thin layers would leave them impossible to clear by bucket. *Alternative:* take only full voxels (Minecraft's source-only rule).
  - *You notice:* a block taken from a lake leaves a shallow dent a few blocks across, about 2/8 of a block deep at its centre, not an even drop of the whole lake. Local rules level a dent only to within 1/8 per block; an even drop is the lake as one body, approach B.
  - The lava bucket places still lava, as today (SP7e).
- **D7 Undo refuses where water has moved** (§6.5; the user's, item 9). Ctrl+Z and Ctrl+Y refuse a step when one of its voxels no longer holds what the step left there, and drop the step, as today's "changed" refusal does (`src/ui/world/blockHistory.ts:124-145`). When the difference is water, the notice reads **"Can't undo there: the water has moved"** (controller's wording). The sim's own changes never enter the history. *Example:* break a lake's rim, let water run through, and Ctrl+Z cannot put the rim back; place a block instead.
  - **Controller's call:** this refuses slightly more often than "where water now occupies the voxel" (the user's words): it also refuses when water has left a voxel the step filled, such as an undo of a bucket placement after the water spread away. *Reason:* undo checks each voxel exactly, and putting back a block of water that has since spread would create water. *Alternative:* allow undo where water has only left, which would duplicate the water.
- **D8 A click is never refused because water moved** (§6.2; controller's call). Breaking, placing and the buckets are checked against the voxel's block state only, not its fluid byte. *Reason:* a click reads the voxel about one frame before the sim worker applies it, and moving water changes the fluid byte every quarter second. Exact checking would make editing in moving water fail at random. Undo and redo keep exact checking, which is what D7 relies on. *Alternative:* exact checking everywhere.
- **D9 The simulation distance bounds the water** (§7; the user's, items 4 and 10). Water moves only in columns inside the simulation distance (2 up to the render distance, default 6). *You notice:* a lake draining across that edge stops halfway at it and resumes when you come back. With the simulation distance set to the render distance or one below it, water in the disc's outer one or two rings can also wait until you come a column or two closer, because classifying the water a tick reads can need generated data up to three columns beyond the ticking column, and the drain map current data up to two (§2.3, §3.4). The default simulation distance 6 with the default render distance 8 or 12 is clear of this; a render distance of 6 (a software renderer or a small memory reservation) is not.
- **D10 Nothing moves until you touch it** (§8; the user's, item 4). Opening any world, old or new, starts nothing. A pocket dug beside water before SP7c stays dry until an edit touches it, for example a block broken beside it. A world saved from SP7c on reopens with its moved water, and its pending ticks resume when their columns come within the simulation distance. *You also notice:* in a world saved before SP7c, water you placed with the bucket or pasted is finite from SP7c on, so once touched it spreads out or drains instead of staying as a block (§8.2).
- **D11 Lava stays still until SP7e** (§3.7; it follows from the split, the controller's statement). Lava does not flow. Water treats lava as rock: it stops against it, never replaces it and does not react. The water/lava contacts the generator left (lava with `unsettled`) stay as they are. *You notice:* pouring water on lava does nothing yet.
- **D12 Pasted, cut and moved water stays still until touched** (§6.3; controller's call). A paste writes water as copied, finite, and schedules no tick (paste ticks are SP7e's). When a later edit touches that water, it flows as finite water. *Reason:* SP7e owns paste ticks, and every water a user writes is finite (D16), so no paste can create a permanent source.
- **D13 The HUD shows the sim** (§12.4; SP7b's O44). A line "sim 20.0 TPS · tick p95 1.2 ms · 340 upd" sits beside "edit p95" (`src/ui/hud.ts:144`), with "+n deferred" when the per-tick cap holds work back. The "+n deferred" part is the user's (item 14, 3a) and is not on the cut line (§18).
- **D14 Review links** (§13.1): a lake rim to break, a waterfall to block and unblock, a flooded cave to open (the larger example SP7a owed, unless `floodedCeiling` serves), the sea broken into a dry cave, a bucket on flat ground, and two flooded caves for Point 2: one joined to the sea nearby, which stays, and one joined to it only farther away, which drains.
- **D39 Big floods slow down rather than stutter** (§4.2; the user's, item 14 (3a)). The sim does at most a fixed number of voxel updates per tick and defers the rest to the next tick. *You notice:* a very large flood, such as a big lake breached into a cave network, advances slower than 4 blocks/s at its far fronts, and the HUD shows "+n deferred". A slow machine does not change this: the cap counts updates, not time (§4.2).
- **D40 A terrain Apply stops moving water** (§8.3; controller's call). Applying a terrain change drops every pending tick, so water that was draining or flowing stops where it is until an edit touches it again. *Reason:* the terrain under those ticks changed, and the water's next step must be computed against the new terrain from an edit. SP7d's generator change will do the same to saved ticks (§17) (amended by SP7f, its spec §9: a generator change keeps the saved ticks on every open; only a terrain Apply drops them). *Alternative:* keep the ticks, which would move water against terrain they were not computed for.

### Technical decisions (no visible effect)

- **D15 Volume in eighths, in the level bits** (§2.1; the user's approach A and the playback: "volume in eighths, drawn as today, R5 untouched"). A finite voxel holding n eighths (1 … 8) stores level 8 − n. A full block is level 0, the source byte, and the thinnest is level 7. `surfaceHeight` is unchanged ((8 − level)/9, or 1 under the same fluid or when falling; `src/world/blocks/fluidRules.ts:77-86`), so n eighths are drawn n/9 high and every generated surface draws as today. **Finite water's tops are flat** (rulings R55, the user's B1 trial of 2026-12-10, "Formas raras: probaremos B1", after Task 45d's F2; Task 45f): a finite voxel (bit 7) that is not falling, has no water above and is not a source under an occluder draws a flat top at its own n/9 on all four corners, whatever its neighbours hold, and where two water neighbours' tops differ on their shared edge the higher one draws a side strip down to the lower one there, so a draining body draws stepped layers, one step per level, without the corner rule's wedges and triangles. Finite falling water, finite water with water above and all generated water draw as before (generated water still counts a finite neighbour by its `surfaceHeight` in its corners; beside a flat top it draws the strip down to it where its own corner is higher), so every generated surface, R5's population and the goldens are unchanged (§12.2). The user judged the trial in-world and kept it (2026-12-10, "De momento me quedo con B1, ahora está mejor, aunque no descarto seguir iterando en un futuro", rulings R59); a later iteration is SP7d's or SP7e's to propose.
- **D16 Bit 7 is the finite flag on written water** (§2.2; controller's call). The flag is 1 on every water byte the sim or a user edit writes as finite, and generated bytes never set it. Every reader except the sim masks it (the mesher's finite tops excepted since Task 45f, D15). A sim write removes the voxel's DiffStore entry when the value equals the generated value, with bit 7 ignored only where the generated voxel classifies finite.
  - *Changed 2026-12-23 (the water-motion batch, after SP7f):* the mesher reads the bit for the depth of a run of water too (§2.2).
  - *Reason:* a sim-written finite layer must be told apart from a permanent flow of the same level. A permanent flow without support vanishes, while a finite layer stays (D2, D3). The byte has one free bit (M:336), and a flag only on written values changes no generated byte, so no golden and no `GENERATOR_VERSION` change.
  - *Accepted edge:* a permanent value that equals a generated finite byte (a lake source the new-source rule re-forms beside an untouched lake) leaves no entry and reads as the lake's own water again. Cut its feed and it stays as lake water instead of receding. The byte has no room to say otherwise.
  - *Alternatives:* a side table per column, which a save would not carry; or a "permanent" flag, which every untouched sea voxel would lack.
- **D17 Permanence derived at first touch from the generator's own data** (§2.3; the user's "derived from what the generator already knows", item 9, and the connection search, item 14 (2b); the rest of the mechanism is a controller's call). Nothing new is stored in the generated world. The sim classifies an untouched water voxel from:
  - the proto's cave byte;
  - the surface water level at the quart corner the generator itself filled the voxel from (sea or river against a lake; `src/gen/fluids/aquifer.ts:20-21`, `columnPoint.ts:53-56`);
  - for cave (aquifer) water, a **connection search** through the generated cave water of its column's 3 × 3 for open sea or river water (2b);
  - SP7b's spring predicate;
  - for a voxel that is not proto water, which permanent sources reproduce its generated byte (§2.3 rule 2).

  The result is cached per column for the column's life and is not saved.
  - **Each column is searched over its own window** (controller's call, to meet 2b's "the touched column's 3 × 3" deterministically): a voxel's class depends only on generated data, at most its own column's 5 × 5 (its column's window, and its neighbours' windows for the tagged sources rule 2 reads, §2.3), never on which column was touched first. *Reason:* the same voxel then gets the same class after any touch order, an unload or a reload, so nothing has to stick or be saved and DT1 stays exact. *Accepted edge:* one cave body can be permanent in the columns whose window reaches the sea and finite farther in (D4). *Alternative:* search from the first touched column and keep that answer for every column it reached, saved with the world. Not taken: it needs a new saved table, and a body's class would depend on where it was first touched.
  - *Alternative not taken* (the user chose 2b): option (a), permanent when the generator filled the cave to the sea's level 63, which would have kept deep inland caves flooded to 63 from ever draining.
- **D18 The runtime reader and the new-source rule** (§3.1; controller's call; resolves the owed "a reader serving current world fluid as proto", "new sources from non-proto sources" and the M:950/M:1221 conflict, S7b:705).
  - `ruleOffers` is used unchanged, through a reader whose "proto" is **the generated proto as it still stands**: a proto fluid voxel that still holds its generated byte answers that byte; every other water answers none, as the settle's proto does for its own flows.
  - So sources the sim or a user makes never count as sources for the rules: no chain of new sources across a floor, and no water a user makes ever becomes endless.
  - So an untouched world reads exactly as the settle read it, and a woken permanent flow ends at exactly the settle's fixed point for the sources still standing. Finite water may end elsewhere, which is its purpose.
- **D19 Permanent flows are re-derived, not stored; cap 12 kept** (§3.3; the playback's "cap-12 spring cut stays until SP7d"; the mechanism is a controller's call).
  - Each tick, the permanent water around the voxels being evaluated is re-derived as the settle derives it: from the standing permanent sources, over the current blocks, keeping per voxel the settle's set of (value, least horizontal distance) pairs (S7a:242-243; `src/gen/fluids/settle.ts:463-475`), with cap 12. The derivation passes only through voxels already holding permanent or untouched generated water (§3.3).
  - A voxel takes the least offer that derivation makes it. With none, it recedes to air.
  - *Reason:* the byte has no room for a distance, and a derived state is the same after a reload, which keeps DT1 exact. Keeping the settle's pairs, not one distance, is what makes a woken front near the cap end in the generated bytes.
  - *Alternative:* a distance side table, which is lost at unload and would make a reload change the result.
- **D20 Finite water: fall first, then share in eighths, then follow the drain map** (§3.4; the user's approach A, and the drain map by item 14 (1a); the share rule and the map's details are controller's calls, tuned only after the drain-pace review, §13.2). The share alone would leave a drained lake tilted at 1/8 per block from about 8 blocks out; the map carries single eighths on toward the opening, so the lake drains down to the gap within its bound, the opening column's 3 × 3. *Controller's calls in the map:* it is a function of the world at the step's start alone (§4.3), never of which voxels a step pops, and each opening's map spreads over its own column's 3 × 3. *Reason:* a map that changed with the popped set could send an eighth back and forth forever; this one lets the rest argument hold (§3.4). *Alternative:* the map over the popped columns' 3 × 3s, not taken for that reason.
- **D21 The tick engine** (§4; controller's call):
  - a heap keyed (dueTick, cz, cx, voxel index), deduplicated with a Map;
  - every popped voxel, wet or dry, first takes the permanent derivation's offer, then acts by its class;
  - permanent derivations and the drain map read the world as it was at the step's start (the tick that opened the step, §4.2-§4.3); finite transfers and the replacement of finite water read current values;
  - a per-tick update cap, a count with the rest deferred, so determinism holds whatever the machine's speed. It starts at 8,192 (M:1231) and is set by measurement so the worst flood's tick p95 stays ≤ 4 ms (item 14 (3a));
  - *Changed 2026-12-23 (the water-motion batch, after SP7f):* what waits longest is evaluated first (§4.2, "The queue"); the heap's key, the cap and the saved format are as they were;
  - the engine is a pure module, ticked by the sim worker's timer, or by `tick()` in tests and metrics.
- **D22 One section writer, relight per tick** (§5.6; controller's call). Ticks write through `applyEdits`' section writer (`createSectionWriter`, `src/sim/edits.ts`, shared since Task 21). The tick's writes are coalesced per (column, section) and relit together; one (column, section) group holds at most 4,096 voxels, which is the relight's seed capacity (`src/light/relight.ts:105`). The relight counts in the tick's time.
- **D23 Messages** (§5.1; controller's call):
  - `view`/`viewed`: the camera column, the sim distance and a sequence number;
  - `simPause`/`simResume` around a terrain Apply, `simResume` carrying the seed text and the new params; the page also posts the first `simResume` once at the first entry's reveal on every route with a sim, right after the coordinator leaves strict mode, since the sim has no seed or params at open (`load` carries the genKey only), and no tick runs before it, so none runs while the load is strict (SP4b D12; Spec correction 3, rulings R63);
  - an unsolicited `ticked` from the sim, at most every 100 ms, carrying the dirty columns, `entryAdded`/`entryRemoved` and the sim's figures. A pending `ticked` is always posted before any reply, so the page applies entry changes in the order the sim made them;
  - `simClient` gains a path for `ticked`, its own branch calling an `onTicked` callback (before SP7c any message answering no pending request was fatal).
- **D24 A residency hold, separate from the edit pin** (§5.2; controller's call). The page holds the 3 × 3 of every column in the sim disc with a new `simHolds` count. `freeable` also needs it at 0, but a hold never drops a MESH result. *Reason:* `simPins` ≠ 0 drops every MESH result as an "edit drop" (`src/engine/coordinator.ts:1322`), so pinning the whole disc with it would stop meshing there.
- **D25 Sim remeshes: whole columns, throttled** (§5.3; controller's call).
  - A sim-dirty column is remeshed at most once per 100 ms, from a sim ring served after the edit ring, with a cap on sim meshes in flight. That throttle meets "≤ 10 Hz per section" (M:1234), since a column remesh covers its sections.
  - The sim's MESH is staged again at the same epoch as the reveal's static remesh is (a `simWanted` flag beside `remeshWanted`), and `meshSeq` is bumped when the sim MESH is issued, not on every `ticked`, so a MESH in flight is not superseded by the next post.
  - Section-granular remeshing is a lever, measured by L15, not built.
- **D26 Autosave and flush** (§5.5; controller's call). `ticked` marks the autosave changed. The cadence stays 2,000 ms (`src/ui/world/autosave.ts`, `AUTOSAVE_MS`). A flush encodes every column that has entries or ticks, so a column holding only pending or parked ticks is saved too. Firefox's 160 ms commit is asynchronous to the tick loop (`docs/backlog.md:41`); L15's Firefox run records it.
- **D27 The trailer** (§8.1; controller's call):
  - `packedPos` is the column-local voxel index, 17 bits;
  - `dueOffset` is a pending tick's due tick counted from the last grid tick at encoding (rulings R56's R-b: a reload keeps water's 5-tick phase), a parked tick's delay frozen while it is parked; a deferred tick is re-keyed to the next tick when it is deferred (since 2026-12-23, at a step's last tick, to the first step with room, §4.2), so a reload keeps its order;
  - a column's ticks are kept on every open, whatever its saved genKey (amended by SP7f, its spec §9: SP7c dropped them at an older-generator open; a tick only asks for a voxel to be looked at again, so an old one cannot write anything wrong), and every tick is dropped after a terrain Apply, with the columns rewritten. DiffStore entries stay (D14 of SP5b).
- **D28 The reveal and the sim** (§9; continues SP7b's D7; controller's call). `ticked`'s dirty columns go through `reveal.markEdited`, as an edit's do (`src/ui/world/editPath.ts:161-162`), so a reveal the sim reaches is finished and the sim continues from what is shown.
- **D29 The sim worker builds a generator context** (§2.3; controller's call). It builds one from the seed text and params of `simResume`, which the page posts at the first entry's reveal (the world record's) and after each Apply (the applied ones), for the column point (the quart corners' surface water levels), with an import rule from `sim/` to those point functions pinned in arch (Spec correction 3: the sim receives no world record at open). Its build time and memory are measured in the classifier's task (`sim.classify`). *Alternative:* D writes the classes into the column record's unassigned int 15 (`src/world/store/columnTable.ts:9-14`), as SP7b's reveal table did with int 14. That is the fallback if `sim.classify` (§12.3) breaks the tick budget or the context's memory is too large.
- **D30 F2's tick p95 is read from the reference machine's run** (§12.1; the user's Point 3 (a), item 14). `F2.tickP95Ms` reads the committed `sim.tick` row recorded on the reference laptop, as G1 reads committed bench JSON (`test/metrics/g1.metric.ts:10-26`). *Reason:* CI's runners are not the reference machine (D16, M:38), and P1's own rows are read there.
- **D31 The CI reduction comes first** (§1; the user's ruling R46).
- **D32 The D31 spill note passes to SP11** (§17; controller's call; SP7b §17 left the pick to SP7c). SP7c's classification runs in the sim worker at first touch. Animating spills needs D-time arrival tables and chained slots (S7b:1612-1642), so nothing is shared.
- **D33 The first commit** (§15.1; approval III).
- **D34 F1 from a spring** (§12.1; approval I).
- **D35 What F2's "diff ≤ 5 B per changed voxel" counts** (§12.1; controller's call; the bound 5.25 by rulings R32, the user's LOOSEN of 2026-12-08). The flood's encoded column records, whole (header, sections, entries and trailer), in bytes per changed voxel, read once the flood has settled, against a bound of **≤ 5.25**. Settled, no tick is pending, so the trailer is empty. The trailer's peak during the flood is recorded apart (`trailerBytesPeak`, `pendingTicksPeak`). *Reason:* the master's "diff" is the saved column diff (M:506-513), so the whole record is counted, not the entries alone. A sparse entry is exactly 5 B (M:509-510; a section is dense only from 2,560 entries), so a flood writing sparse sections reads 5 B per changed voxel plus its column headers (12 B) and section headers (4 B), and the master's 5 could never pass with any header (both F2 floods read 5.045, Exit evidence). The user chose on 2026-12-08 (rulings R32) to keep the whole-record count and allow headers and sections at most 5 % over the sparse entries: ≤ 5.25, which still fails a flood whose records carry many columns or sections for few changed voxels (the ocean wall read 7.86 at rest, rulings R26). *Alternatives:* count entries alone, which could never fail; count whole records against 5, which could never pass.
- **D36 F3 for a front that runs on** (§12.1; approval II). Widened twice on 2026-12-07, each time by the user's choice. (1) Rulings R22, "Añadir esas vecinas": measured at Task 37, the literal sets read 8, every one a voxel the engine's own scheduling rules tick and none written (the spring front's 6 neighbours, scheduled by §3.3 rule 4 when the stone clears its bit 6; the edited voxel's far neighbours beside the spill, scheduled by §6.1 whatever they hold). So the spring's set gains the 6 neighbours of each voxel the run changes, and the spill's set the edited voxel's 6 neighbours. (2) Rulings R23, "Misma regla que el manantial": Task 37's review found that the spill's edit, stone ahead of its front, left the front without room (5 ticks, nothing written), so the cascade §3.4 says F3 checks never ran. The edit became the corridor's wall beside the front broken (a click), which wakes it: 705 ticks, 90 voxels changed, 40 corridor voxels wetted, the lake's top layer drawn down. Its water ends as thin, disconnected 1/8 films (§3.4 step 4), so the end water's shell (12 voxels with the edit's) misses the cascade's path and read 335, every one a 6-neighbour of a voxel the run changed. So the spill's set also gains the 6 neighbours of each voxel the run changes, as the spring's. Every other scheduled tick still counts, dry or not, and the bound stays 0 (exact); a mutation check (a tick two voxels from anything changed) reads outside on both fronts. *What this leaves to other parts:* with the changed voxels' neighbours allowed, F3 checks that an edit and the run it wakes schedule nothing beyond what they touch, not where the run's writes go; a spring front that spread would still read 0, so the containment of a woken spring front now rests also on F1.returnMismatch (its woken capped spring front changes 0 voxels); a woken spill's path is by design (§3.4: it runs on until its volume is spent) and is not gated. *Alternatives the user did not choose:* an engine that never schedules a solid voxel holding no fluid (changes §3.3 rule 4 and §6.1, and the spill would still read 1); counting only outside ticks that write; for the spill, keeping the blocking edit with §3.4's "F3 checks such a cascade" reworded (a trivial 0), or stone above the front (it cuts the front off from the lake, so the lake is not drawn down; 82 outside under R22's sets).
- **D37 Bit 7 is accepted where today's code refuses it** (§2.2; controller's call). Five sites refuse bit 7 today, and each would lose data or fail the sim once finite water exists. The first four accept bit 7 on a water byte (and still refuse it on any other fluid type); the clipboard clears it:
  - the column codec's decode (`src/persist/diffCodec.ts:318`), which otherwise skips the column at load (`simHandler.ts:211-215`) and deletes it on a state-table remap (:224-228);
  - the edit messages (`src/workers/protocol.ts:935`, used at :939 and :953), which otherwise refuse a click or an undo over moved water and latch the handler;
  - the `copied` reply (`protocol.ts:1061`), which otherwise fails the sim on a copy of moved water;
  - the saved history (`src/persist/saves.ts:394`), which otherwise drops steps holding finite water at load;
  - the clipboard (`src/persist/clipboard.ts:92`): the clipboard clears bit 7 at encode and its decode keeps refusing it. It stores water with bit 7 cleared (a paste writes it finite again, §6.3), so its format is unchanged and an SP7c clipboard stays readable by an SP7b build.
  - *Reason:* masking the class out of every saved and sent byte would lose it at reload. *Alternative:* keep the class out of the byte, in a side table, which no save carries (D16).
- **D38 Old saves are told apart by the world record** (§8.2; controller's call). `WorldRecord` gains an optional `fluidSim: 1`, written by SP7c's first flush of a world. At open, a world without it is a save from before SP7c: every water entry without bit 7 gains bit 7 once, in memory, and the next flush writes them with the field. A world with it is taken as it is. *Reason:* the column codec has no marker of its own, and an SP7c column with no pending ticks has an empty trailer like an old one, so the trailer cannot tell them apart. *Alternative:* a codec version bump, which refuses every column of an old save in the current decoder.
  - An SP7b build opening an SP7c save is not supported: its decode refuses bit 7, so it skips those columns and would delete them on a remap. Only a rollback of the deployed app can run it, and §10 names it.

## Module layout after SP7c

```
src/core/ids.ts                           SubProjectId gains 'SP7e' after 'SP7d'; CURRENT_SP 'SP7c' (§15.1)
src/core/constants.ts                     SIM_MAX_UPDATES 256 (8192 to start, set by measurement: the Threshold log), SIM_POST_MS 100, SIM_REMESH_MS 100, SIM_CATCHUP_TICKS 2 (§4-§5); SIM_TPS, REVEAL_TICKS_WATER kept (:298-300)
src/core/coords.ts                        inSimDisc, the simulation disc shared by the reveal's start test and the sim's parking (§7)
src/world/blocks/fluid.ts                 FLUID_FINITE (bit 7), volumeOf/withVolume, fluidFinite; every accessor masks bit 7 (§2.1-§2.2)
src/world/blocks/fluidRules.ts            unchanged rules; the share (`shareEighths`) and the room search (`nearestRoomDirs`) beside them; the fall is the stepper's (§3.4)
src/sim/fluidSim.ts                       the tick engine: heap, dedup, the step per class, the update cap, parking, stats (§4)
src/sim/permanentFlow.ts                  the permanent derivation: the settle's pairs over the standing permanent sources (§3.3)
src/sim/drainMap.ts                       the per-layer drain map (§3.4; Point 1 (a))
src/sim/permanence.ts                     the classifier, its connection search and its per-column cache (§2.3; Point 2 (b))
src/sim/simReader.ts                      the runtime FluidRuleReader over the final sets (§3.1)
src/sim/edits.ts                          the shared section writer; 6-neighbour scheduling; fluid-loose clicks; user water finite (§5.6, §6)
src/sim/simAccess.ts                      the store-backed StepWorld: staged tick writes, the commit through the shared writer, entries by entryFor (§4.2, §5.6)
src/sim/diffStore.ts                      unchanged (the entry rule lives where entries are recorded: `edits.ts`' `entryFor`, used by edits and ticks)
src/persist/diffCodec.ts                  encodeColumnSections(col, genKey, ticks); decode accepts bit 7 on water (§8.1, D37)
src/persist/saves.ts clipboard.ts         WorldRecord.fluidSim; history and clipboard accept or clear bit 7 (D37, D38)
src/workers/protocol.ts simHandler.ts sim.worker.ts   view/viewed, simPause/simResume, ticked; validators accept bit 7 on water; the tick loop; flush with ticks; the old-save migration (§5.1, §8, D37)
src/engine/simClient.ts                   the unsolicited `ticked` path; view sequencing (§5.1)
src/engine/coordinator.ts workerPool.ts   simHolds; markSimEdited, the sim ring, its throttle and in-flight cap (§5.2-§5.3)
src/engine/simRing.ts                     the sim's remesh ring: the columns the sim changed, each issued at most every SIM_REMESH_MS, the in-flight cap (§5.3, D25)
src/ui/world/worldPage.ts editPath.ts     the sim disc's holds and `view`; routing `ticked` (reveal, coordinator, entries, autosave) (§5)
src/ui/world/autosave.ts                  sim changes mark "changed" (§5.5)
src/ui/world/blockHistory.ts              the water notice (§6.5)
src/player/interaction.ts                 bucket semantics (§6.4)
src/ui/hud.ts                             the sim line (§12.4)
src/ui/world/bench.ts                     leg L15 (§12.3)
test/metrics/fluidSim.metric.ts           F1, F2, F3 (§12.1)
test/metrics/dt1Sim.metric.ts             DT1.simDiffs (§12.1; split off region.metric.ts by Task 41b)
test/harness/simScenarios.ts              the fixtures: lone source and spring planes, lake rim, bucket, lake and ocean wall into a cave net (§12.1)
test/harness/simWorld.ts                  the array test world: proto, generated and current values, the classifier's inputs, finiteEighths, the round driver, lakeRimWorld (§3.8, §12.5)
test/harness/permanenceRef.ts             the permanence reference, independent of src/sim/permanence.ts, for permanenceMismatch (§2.3, §12.1)
test/harness/settledView.ts               the classifier's generated input over a caves region, for the reference's runs (§2.3, §12.1)
test/bench/gates.ts                       BENCH_ROWS sim.tick, sim.classify (§12.3)
src/metrics/liveness.ts test/metrics/params.metric.ts .github/scripts/*   U2 by leaf range (§1)
```

## 1. The CI reduction (the first work item; D31)

**Where CI stands** (S7b:1707-1754). There are 20 test jobs: `check` 1, `unit` 4, `metrics-fast` 4, `metrics-quick` 11 (`.github/workflows/ci.yml:46-189`); Task 35d's fifth unit shard (21 jobs, rulings R27) is folded back by Task 35e, the user's choice of 2026-12-08 (rulings R30). SP7b's exit read cold 6:36, bound by `metrics-quick (region-params)` at 5:32 (`params.metric.ts` 288 s beside `region.metric.ts` 250 s), and 6:00, bound by `terrain-large-waterfalls-slice-0` at 5:15. A 6:00 wall needs every quick job ≤ about 5:20 (vitest ≤ about 295 s), because `metrics-merge` follows them, and every other job ≤ about 5:38 (S7b:361). The worst readings across the exit's five attempts: `unit (heavy-a)` 5:46, `unit (liveness)` 5:34, `region-params` 5:32, `check` 5:26, `unit (rest)` 5:25.

**The target** (R46): CI under 6 min 0 s on two cold runs, with 20 jobs (GitHub's Free plan runs 20 at once: Task 35d's 21st queued, so back to 20, the user's choice of 2026-12-08, rulings R30), no sample reduction and no gate loosened. It is recorded before any sim metric lands (Task 2-4), and again at the exit with the sim metrics in place (§14).

**Lever 1: U2 by leaf range. This is new work.** `u2(seedText = '42')` takes no range today. It runs one shared setup, then decides each of `u2Leaves()`' 213 leaves on one thread (`src/metrics/liveness.ts:2244-2268`; the critic's correction).
- `u2()` gains a part `k/n`. The leaves are split into ranges balanced by measured cost, not by count: the about 38 witness-search leaves and the island leaves dominate. The islands base is built only in the part that holds island leaves.
- `params.metric.ts` keeps exactly one `metricTest('U2', ['value'])` and runs in two **existing** quick shards whose env partitions it, `METRICS_U2_PART` 0/2 and 1/2 (`.github/scripts/shardLib.mjs:5-6`, :44-56): `region-params` and the quick shard with the most measured room. No job is added, so CI keeps 20 jobs (R46; rulings R30). Not `METRICS_SLICE`, whose merge rules do not apply (`shardLib.mjs:89-140`).
- The file's other test, U4 (`params.metric.ts:17`), runs only in part 0, so both parts never write it twice; each part writes its own leaves file (`U2.leaves.0.json`, `U2.leaves.1.json`). A run with no env (local, full tier) runs every leaf in one part, as today.
- No merge job is needed. The gate is min 1 (every leaf live, `test/thresholds.ts:66-69`), so each part's verdict implies the whole's.
- A unit test asserts the parts cover `u2Leaves()` exactly once, as `test/unit/shards.test.ts` does for files. So the sample is not reduced.
- Edits: `liveness.ts`, `params.metric.ts`, `metricShards.mjs` and its comment, `test/unit/shards.test.ts:72-123`, `test/harness/fileCost.ts:26` (keyed per file), `ci.yml:167`'s cache condition, and the comment at `thresholds.ts:66-68`.

**The catch, measured locally first.** Each part repeats `u2()`'s setup (a 200,000-point stream scan, the cave and island scans), and that time is unmeasured. The unit file `livenessSp7aLava`, with a similar setup, has a 53.6 s contended median (`fileCost.ts:40`). No quick shard had room for the whole U2: SP7b's 8a measured +27-41 % on `render`, `caves` and `caves-biomes-persist` (S7b:1747). So the split is first simulated locally, one cold simulation on the 4-CPU set as 8a was (under `systemd-run --scope -p MemoryMax=6G`, one heavy command at a time). Only then is it pushed.

**Fallbacks, in order:**
- **Lever 2:** worker threads inside `u2()` over leaf ranges, with one shared setup. This keeps one shard but is still bound to its 4 CPUs.
- **Lever 3:** if the next pole is `terrain-large-waterfalls-slice-0` (cold #4's 5:15), re-slice the terrain-large-waterfalls pair by measured cost. These are merge slices, so the sample is unchanged.
- **Lever 4, a structural cut:** the `unit (liveness)` shard recomputes per-leaf verdicts on the same setup as quick's U2 (`.github/scripts/unitShards.mjs:61-62`; `test/unit/fixtures/liveness.ts:188`). Sharing or deriving them cuts duplicated work, but removing a test reduces coverage, so it goes to the user before it is taken.

**Also at the line:** `unit (heavy-a)` read 5:46 and `check` 5:26 at SP7b's exit, at or over their 5:38 line, and SP7c adds unit tests and a few seconds of `check`. The levers above shorten U2 and terrain-large, not those. So SP7c's own unit files go to the unit shard with the most measured room, never `heavy-a` (§12.5), its integration cases stay a few seconds, and the two cold runs of the reduction read heavy-a and check too. If heavy-a is itself the pole, its files are re-placed by measured cost among the four unit shards (no job added).

If none brings the wall under 6:00, the controller stops for the user before any sim metric lands.

## 2. The fluid byte and the two classes

### 2.1 Volume (D15)

The byte stays §2.2's (`src/world/blocks/fluid.ts:1-27`): bits 0-2 level, bit 3 falling, bits 4-5 type, bit 6 `unsettled`, bit 7 (§2.2). For finite water the level encodes volume: **n eighths = level 8 − n**, n ∈ 1 … 8. A falling finite voxel keeps its volume in the level bits, with bit 3 set, and is drawn full height as every falling voxel is (`fluidRules.ts:77-86`).
- Generated bytes read as volumes are already consistent: a lake source is 8/8, and a generated flowing level k is (8 − k)/8.
- Generated **permanent** flows keep Minecraft's meaning: level k is k steps from the source (§3.3).
- Generated water draws as before, so R5's population is unchanged (§12.2). A finite surface voxel draws a flat top at its n/9, one step per level, its steps closed by side strips (D15 as amended, rulings R55; Task 45f); a falling finite voxel is drawn full height as above.

### 2.2 The finite flag (D16, D37, D38)

- **Bit 7 = 1:** finite water written by the sim or by a user edit (bucket, paste, move). `packFluid` gains the flag. Generated bytes never set it (the proto, D's settle and the generated-fluid layer are unchanged).
- **Readers:** every reader except the sim masks bit 7: the mesher's keys and faces, light, the walk, the eye, aim, the X-ray and the reveal, with one exception: since Task 45f the mesher reads it for one thing (D15 as amended, rulings R55, the user's B1 trial): a finite voxel not drawn full draws a flat top at its own height, and its steps' side strips. Unit pins assert that a byte with bit 7 lights and collides exactly as the same byte without it, and meshes so wherever the voxel is drawn full (falling, water above, or a source under an occluder). The plan's first fluid task grepped every `fluid` read to confirm the masking; the user kept B1 (2026-12-10, "De momento me quedo con B1, ahora está mejor", rulings R59), so M:336 and §16 item 8 name the mesher's finite tops (Task 47).
  - *Changed 2026-12-23 (the water-motion batch, after SP7f):* the mesher reads it for two things. The second is depth, and so colour: a run of standing water with bit 7 in every voxel, right over falling water or over a dry voxel water can fall into, takes the falling depth, 5, not its own length (`fluidDepths`, `src/mesh/fluid.ts`). So water drawn full no longer always meshes the same with and without the bit; light and collision still ignore it. Pasted, cut or moved water that hangs over air (D12) has that colour until something moves it. By reading only: a small lake's voxel that drains and fills again loses its entry (below), so where it stands right over a fall its colour can change after a reload. Rule, figures and limits: the SP7f spec §17, "After SP7f: the water-motion batch", part 3.
- **Since SP7e** (its spec §8, §9.5) bit 7 is legal on lava, where it means small lava: a bucket's, a paste's, or a small pool's once the sim wrote it. The walk is one more reader: it needs the bit to tell which steps in the water make a current.
- **Validators** (D37): the codec's decode, the edit and `copied` messages and the saved history accept bit 7 on a water byte. The clipboard stores water with bit 7 cleared. Each site gets a unit case.
- **DiffStore** (`entryFor`, `src/sim/edits.ts`, used where entries are recorded: by edits and by the tick commit, `src/sim/simAccess.ts`; `src/sim/diffStore.ts` only stores): a sim write removes the entry when the value equals the generated value, with bit 7 ignored only where the generated voxel classifies finite (§2.3). So a lake voxel drained and refilled to 8/8 leaves no entry, and a spring flow that returns leaves none either (its bytes have bit 7 clear and equal the generated ones). Bit 6 on finite water is always written clear (finite water has no cap, so it is never "unsettled"), and the comparison is on the whole byte otherwise.
- **A voxel's class** reads its fluid byte, not its DiffStore entry (`voxelClass`, `src/sim/fluidSim.ts`):
  - bit 7 set → **finite**;
  - else, the fluid byte equal to the generated fluid byte → **classified** (§2.3);
  - else → **permanent**: a permanent flow, or a source re-formed by the new-source rule (§3.6).

  User edits write the water they introduce with bit 7 (§6.3), and an edit that keeps a voxel's fluid keeps its byte, and so its class: a waterlogging block placed in an untouched lake has an entry but keeps the lake's fluid byte, so it stays finite (read from the entry, it would read permanent and recede, against §12.5's "edits that keep a voxel's fluid keep its class"), and one placed in the sea stays permanent. So the third case comes only from the sim's permanent rules or from a user's edit that kept a permanent voxel's water after the sim changed it.
- **Old saves** (D38): their water entries are user edits from before SP7c, a bucket's sources or pasted bytes, with bit 7 clear. By the rule above they would read as permanent. So at the open of a world whose record lacks `fluidSim`, every water entry without bit 7 gains it once (§8.2). The rule then holds for every save.

### 2.3 The classifier (D17, D29; Point 2 (b))

`src/sim/permanence.ts` classifies an **untouched** generated water voxel v (its fluid byte the generated one, bit 7 clear; §2.2) the first time the sim reads it. The result is cached per column for the column's life and dropped with it, with every cache after a terrain Apply. The classifier is a pure function of the seed, the params and v's position: it reads only generated data, never the current world, and v's class depends only on the generated data of v's column's 5 × 5 at most (rule 1 reads its column's window; rule 2 also reads its neighbours' windows, for their tagged sources). So a reload, an unload or another touch order re-derives the same classes, and nothing is saved.

1. **v is a proto fluid voxel** (every proto fluid voxel is a source, `src/gen/fluids/settle.ts:335-341`):
   - **A spring**, by SP7b's predicate `springOutlet(src: SettleSource, x, y, z, modes?)` (`src/gen/fluids/reveal.ts:65-80`; SP7b D18; `F4.springFalseHits` 0), which the classifier calls through a `SettleSource` over the retained protos of v's column's 3 × 3: an AIR voxel with cave byte 0 holding exactly a water or lava source (`WATER_SOURCE` or `LAVA_SOURCE`; the classifier asks it for water only, since lava is finite first, D11), the voxels above and below not passable, exactly three horizontal sides not passable and the fourth (the outlet) passable with no proto fluid (the voxels T's `accepts` guarantees, `src/gen/fluids/springs.ts`). **Permanent.**
   - **Untagged** (cave byte 0): surface water. The generator filled it from the surface water level at the nearest quart corner (`aquifer.ts:20-21`, :583), so the classifier reads that same corner's column sample, not the block column's: **permanent** when the corner's level is the sea's or a river's (not a lake, `lakeMask` ≠ 1, `columnPoint.ts:53-56`), **finite** under a lake. These permanent voxels are **open water**, the targets of the search below.
   - **Tagged** (cave byte set: aquifer water), Point 2 (b): **permanent** when the connection search of v's column joins v to open water, **finite** otherwise, whatever level the generator filled it to.
2. **v is not a proto fluid voxel** (a settled flow, a fall, a rule-made source): **permanent** when the permanent derivation (§3.3) over the generated world, from the permanent proto sources alone, gives v exactly its generated byte. **Finite** otherwise: its byte came from a lake's or a closed cave's sources, alone or fuller than the permanent sources make it.
   - The derivation for a column is run once, at its first touch, over the column's 3 × 3 (cap 12 plus the search's 4 ≤ 16 blocks, S7a:244). Its result is the column's class map. A tagged source in a neighbour column takes that column's own class, from that column's own connection search (below).
   - **A mixed voxel**, fed both by a spring's flow and by a lake's spill, is permanent when the spring's derivation alone gives its byte, finite when only the spill makes it that full. Touching it changes nothing either way: permanent, it is re-derived to the same byte; finite, it is at rest (§3.4), and the weaker permanent offer does not replace it (§3.5).
   - **A fast path:** a voxel listed in its column's reveal table (SP7b's phase 2, `REC_REVEAL`) was dry without the springs, so only spring derivations reach it, and it is permanent. A unit case checks that the fast path and the derivation agree on the spring fixtures.

**The connection search** (Point 2 (b); its window rule is D17's controller's call). Run at most once per column C in C's life, the first time a classification needs it (C's own first touch, or rule 2 of a neighbour reading C's tagged sources), before rule 2's derivation:
- **Window:** C's 3 × 3, 48 × 48 blocks over the full height. It is the **bound**: the search never reads outside it.
- **What it searches:** a breadth-first search over 6-neighbours, starting from every tagged proto water voxel of C and passing only through tagged proto water inside the window, as generated (edits are not read). A component **joins open water** when one of its voxels is a 6-neighbour of an open-water voxel (rule 1). Every tagged voxel of C in a component that joins open water is permanent; the rest of C's tagged water is finite. Sea or river water is a target, never a path, so a cave joined to the sea only through a lake or through flowing water is finite.
- **At most** the tagged water of the window, each voxel visited once per search: 9 × 98,304 voxels in principle, in practice the flooded caves within 16 blocks of C. A component that reaches the window's edge still unjoined is a **bound hit**: it is classified finite and counted (`connectSearchAtBound`, §12.1), since it may join the sea farther away. That is 2b's accepted consequence: "caves joined to the sea farther away drain".
- **The same voxel gets the same class whatever column is touched first.** Only C's own voxels take their class from C's search. A neighbour column's voxels that C's search passes through are not classified by it: they take their class from their own column's search, over their own window. So a class is a function of the voxel's column and the generated data alone. One cave body can be permanent in the columns whose window reaches the sea and finite farther in (D4); where those parts meet, they meet as §3.5 says. A unit case touches a flooded cave spanning four columns in every order and asserts identical classes; DT1's `simDiffs` (orders, threads, a mid-run reload) checks it in the regions.
- **Where it is stored:** in C's class cache, a bitset over C's 98,304 voxels (12 KB) shared with rule 2's class map, created at C's first touch and dropped with C or at a terrain Apply. It is not saved: a reload re-derives it (D17).
- **The data it needs:** the retained protos (`store.generated`) of the window. Rule 2's derivation needs the classes of tagged sources in C's neighbours, hence their searches, so classifying C reads the retained protos of C's 5 × 5. A tick that pops a voxel of column P reads the classes of the water in P's 3 × 3 (the permanent derivation, the transfers and the room search, §3.3-§3.4), so it can read the retained protos of P's 7 × 7. Where one it needs is missing, P's ticks are parked as for a dropped proto (below) and resume when it is back; the count is recorded as `classifyParked`. The L set reaches RD + 1 (S7b:523), so with the simulation distance at most RD − 2 every disc column's 7 × 7 is in it; at RD − 1 and RD, the disc's outer one or two rings can park near water until you come closer, as a drain pauses at the disc's edge (D9).
- **Its cost in the tick budget:** the search runs inside the tick that first pops a voxel of C, so its time counts in that tick's p95 and in `sim.tick`; F2's worst flood, a closed flooded cave breached into a cave net, includes such first touches. `sim.classify` records each search's time and visited voxels (p95 and max) beside the derivation's. **Estimate:** about 20-50 ns per visited voxel, so about 2-5 ms for a 100k-voxel flooded cave inside one window, enough to break the 4 ms tick on its own. One tick can need many searches: the first tick near a large flooded cave classifies the columns of P's 3 × 3, which needs the searches of up to the 25 columns of P's 5 × 5, each over its own window, so such a tick can cost tens of milliseconds; a full window of tagged water (9 × 98,304 voxels) bounds each search at about 18-44 ms. **The levers**, in order: (1) **a held tick**: the searches are made resumable, each wall tick spends at most a fixed count of visits on them (a count, so determinism holds), and while a needed search is incomplete `simTick` does not advance and nothing else ticks, so every result is the one an instant search gives, a reload included (an interrupted search restarts, and the tick is still held). All moving water pauses for those wall ticks, and the HUD's TPS shows it. Deferring only the waiting column's voxels was not taken: the in-memory progress of a search is not saved, so a reload would shift those voxels' ticks and break DT1's reload leg. (2) D29's fallback below. Each is taken only if `sim.classify` shows the tick's p95 broken.

**Cost.** One column-point sample per quart corner touched, one connection search per column (and per neighbour whose tagged sources a derivation needs), and one derivation per column at its first touch. It is measured as `sim.classify` (§12.3, recorded) and inside `sim.tick`. If first touches break the tick's p95 after the search's own lever, D29's fallback applies: D writes a per-column class map into record int 15 at generation, by the same rules and windows, and the classifier reads it. That map needs the protos of the column's 5 × 5 when D writes it, a generation-order dependency the fallback's task must solve without breaking DT1's order parts. A dropped proto (`noProto`) leaves v unclassified; the sim then treats v's column as not Published and parks its ticks (§7) until D's proto is back.

**Checked** by `permanenceMismatch` (§12.1): on the caves regions, the runtime classes against a harness reference computed from the same quart-corner samples, the same per-column window searches written independently over the region's arrays, a global permanent-only settle (the settle with every finite proto source withheld, as SP7b's phase 1 withholds the springs) and a global flood of each body, recorded per class. Gated 0 for the spring, sea, river and tagged (cave) classes, whose reference is exact; the flow classes of rule 2 are recorded. Two figures are recorded for Point 2: `connectSearchAtBound`, how often a search hits its bound, and `farSeaCaveShare`, the share of tagged water classified finite that the global flood joins to open water (the caves 2b lets drain).

## 3. The rules (approach A)

All rules run per voxel, in the sim's tick (§4), on water only in SP7c. A voxel acts every 5 ticks (`REVEAL_TICKS_WATER` 5, `SIM_TPS` 20, `src/core/constants.ts:298-300`; M:1214). Every popped voxel, whatever it holds, is first offered the permanent derivation's pull (§3.3), then acts by its class:
- **lava:** unchanged; water never writes it (D11);
- **permanent water:** re-derived (§3.3);
- **dry:** takes the pull, if any (§3.3);
- **finite water:** replaced by the pull when the pull is at least as full (§3.5), else the finite step (§3.4).

### 3.1 The runtime reader (D18)

`src/sim/simReader.ts` implements `FluidRuleReader` over the store's final sets (the current world). `ruleOffers` (`fluidRules.ts:265-320`) and `nearestDropDirsFor` (:157-253) are used unchanged: "its single step is the SP7a spec §4.1's" (M:2013). `passable` reads the current blocks. The reader's `protoFluid(x)`, read by the rules' source tests, the fall test, "below holds the type", the search's source skip and the new-source count (:147-176, :285-318), answers **the generated proto as it still stands**:
- **the proto byte** where x is a proto fluid voxel whose current fluid byte, bit 7 masked, is still its generated fluid byte (a lake voxel refilled to 8/8 holds 144 with its entry removed, D16, and 16 after a reload: both read as its source; a waterlogging block placed in the sea keeps its source standing): a source of water, or lava (which water reads as `block`, the settle's convention, :9-10, :147-150; D11);
- **none** for every other voxel: flows, falls, sources the settle or the sim formed, user water, proto water that has drained or changed, and lava flows. This is what the settle's proto answers for its own flows (`settle.ts:205`; S7a:239, "a stream reaching water the settle itself placed falls into it").

So an untouched world reads exactly as the settle read it. A spring falling onto an untouched lake spreads over it as generated. Once the lake below has drained, even in part, its voxels no longer hold their generated bytes, and the fall continues into the basin and spreads there (item 8: "a Minecraft-like spread, not a refill to the brim"). No water the sim or a user makes is ever a source for the rules.

### 3.2 Permanent sources

A standing permanent proto source (classified permanent and still holding its generated byte) never changes its own volume. It seeds the permanent derivation (§3.3). It is never drained, taken by the bucket (D6) or absorbed. A block placed in one removes it as any edit does (an edit, not the sim). Breaking that block back is a click (`looseFluid`, §6.2), whose loose rule would leave dry air: when it would, on a voxel whose generated value is air holding a standing water source (level 0, not falling) that the classifier calls permanent, the break writes the generated value instead and its DiffStore entry is removed, so it is a standing source again (Spec correction 1). A finite (lake) source is not reverted: that would create water. The class is asked at the break: where the classifier lacks its data then (the column's 5 × 5 not all loaded, near the loaded edge, `CLASS_MISSING`), the source is not known permanent and the break leaves dry air, as for a finite source; the spring stays dry until a block placed there and broken again finds its class. It is rare, since the classifier's reach lies inside the loaded area around the player (D9).

**The rule since SP7e** (its spec §6.4; it replaces "the break writes the generated value"): permanent fluid comes back in the break only at a spring's own voxel, or where one of the 6 neighbours holds a standing permanent source of the same kind. Else the voxel is left dry, so a closed room under the sea stays dry. The rule covers lava too. A spring's own voxel needs no class. Where a lava pool's class is unknown the edit is refused as `'regenerating'`, since no tick can bring a lava source back.

### 3.3 Permanent flows: derive, recede, return (D3, D5, D19)

**The derivation** (`src/sim/permanentFlow.ts`). Once per step (§4.2: its spillover ticks share it), over the union of the 3 × 3s of the columns whose voxels are popped, the engine runs the settle's worklist (S7a §4.1-§4.2; the Pareto loop of `settle.ts:440-490`, whose acceptance it reuses; the rules are `ruleOffers`, never a copy) over the world **as it was at the step's start** (§4.3), through §3.1's reader, with three differences:
- **Seeds:** the standing permanent proto sources. A standing finite proto source (a lake's) is touched as (source, 0) but never pushed, as SP7b's phase 1 withholds the springs. A source whose passable neighbours are all sources is not pushed either: no offer beats (source, 0).
- **Propagation:** an offer into a voxel that held permanent water or untouched generated water at the step's start is accepted and pushed as the settle accepts it; every voxel that does not hold permanent water also keeps the least offer it receives as its **pull**, by the settle's order. So the derivation passes through all generated water, as rule 2 does (§2.3), a lake spill's fuller voxels included, and permanent flow beyond them does not recede at its first touch. An offer into any other voxel (dry, or water the sim or a user wrote as finite) is kept only as its pull and is not pushed. An offer into lava is dropped.
- **State:** per voxel the settle's pairs (value code → least horizontal distance, S7a:242-243), not one distance, so a woken front near the cap ends where the settle ended it.

The result is kept per column window across ticks and recomputed only where a block or a permanent voxel changed since, within the cap plus the search (16 blocks). Its cost is inside `sim.tick` (§12.3); if it dominates, the lever is to recompute only downstream of a change.

**The step for a permanent voxel p:**
1. p's new value is its lowest derived pair, with bit 6 set exactly as the settle sets it (at the cap with a passable target).
2. With no derived pair, p **recedes**: it becomes air (fluid 0).
3. A dry voxel with a pull takes the pull's value, with bit 7 clear: it becomes permanent water. This is how a flow advances.
4. When a voxel changes, it and its 6 neighbours are scheduled at the next water step (the next grid tick, §3.4 step 5). A popped voxel that does not change schedules each 6-neighbour whose own step would change it there too: a dry voxel with a pull, permanent water whose derived pair or recede differs from its value, or finite water its pull would replace (§3.5). A change can move the derivation away from the voxels it changed: a block across a fall leaves the voxel above it falling but gives that voxel's sides a pull, and a hole dug beside a flow leaves the voxel above the hole as it was but takes the pairs of the flow beyond it. (The derivation's result covers the column and a one-voxel rim, so every neighbour has one.)

**Recede and return.** A block across a fall removes the derivation below it. The voxel just under the block is scheduled by the edit (§6.1), finds no pair and recedes; its change schedules the next, and so on, one block per water step (4 blocks/s). That is the fall pulling back. Breaking the block lets the derivation reach below again: the voxel under it takes its pull, and the fall advances one block per step. It converges to the settle's least fixed point for the same standing sources. That point is unique whatever the order (`settle.ts:20-21`; S7a:242), so the flow ends **exactly** in its generated bytes, its DiffStore entries vanish (§2.2), and F1's `returnMismatch` checks it.

**No count-to-infinity.** The derivation starts only from standing sources, so two flows that feed each other with no source behind them get no pair and recede at their next tick.

**The cap-12 staircase** (the playback; SP7d's note): a woken spring flow stops where the settle stopped it, because the derivation is the settle's. The reset after a fall is SP7d's change to `fluidRules.ts`. It will change the settle and this rule together, since both call the same function.

### 3.4 Finite water: fall first, share, then drain (D1, D2, D20; Point 1 (a))

A finite voxel p holding n eighths (bit 7 set, or classified finite), when the pull did not replace it, does the following at its tick, reading **current** values (§4.3). Finite water is never written with bit 6.
1. **Fall first.** Let b be the voxel below. If b is passable and dry, or holds finite water of volume m < 8, p moves min(n, 8 − m) eighths into b. If b holds permanent water, all of p's volume moves into it and is gone (absorbed, D4). b's falling bit is set while the voxel below b has **room**, and cleared when b lands. A voxel has room when it is passable and dry, holds finite water below 8/8, or holds permanent water (which absorbs what falls into it).
2. **Then share sideways** with what is left (n' eighths; skipped when n' ≤ 1):
   - The candidates are the horizontal sides that are passable and dry or hold finite water, never permanent water or lava.
   - If `nearestRoomDirs` finds a voxel with room below within 4 blocks, only the sides toward the nearest one are candidates. It is the rules' search (`fluidRules.ts:157-253`) with one change: a "drop" is a searched voxel whose voxel below has room (step 1), not merely passable, so water below a full lake is not a drop (inside a lake every side would otherwise read as one). The search passes only through passable voxels that hold no lava, lava being `block` for water's rules (the settle's convention, §3.7).
   - p hands out one eighth at a time, each to the candidate holding the least, ties in the side order −x, +x, −z, +z, while that candidate holds at most p's current volume − 2. Volume is conserved exactly, p never ends below a receiver, and an evaluation hands out at most 8 eighths.
3. **Then the drain map** (Point 1 (a)). If p still holds water and has a finite distance on its layer's drain map, it passes one eighth to the side with the least map distance among the sides whose distance is below p's and that hold less than p and at most 6 eighths (ties in side order); the conditions filter the sides first, so a full side tied at the least distance does not stop a move to another that fits.
   - **The map** (`src/sim/drainMap.ts`): for a layer y, a voxel's distance is the least, over the **openings** O at y (voxels that are passable, dry or finite, and have room below), of the breadth-first distance from O through voxels at y that hold finite water, inside **O's column's 3 × 3**. It is read from the world as at the step's start, as the permanent derivation is (§4.3), built for a layer at the first evaluation in a step that needs it and kept for the rest of the step, its spillover ticks included. So it is a function of the world alone, never of which voxels the step pops.
   - **Classes on the map** (controller's call): the map reads water as permanent only when it is permanent **at a glance**: a sim-written entry without bit 7, or untouched open water (rule 1's untagged sea or river water, §2.3, which needs only the column's own proto and the generator context). All other water counts as finite on the map, and room below is judged the same way. *Reason:* the exact class of every water voxel in a 5 × 5 would need the protos of a 9 × 9. Permanent water the map reads as finite (sea-connected cave water, a spring's flow) can only misdirect an eighth beside it, never receive one: the transfers use exact classes (§3.5). And room judged at a glance is always real room, which the rest argument below needs.
   - **Its data and cost:** a voxel of column P can be reached only from openings in P's 3 × 3, so its map reads the current world and the retained protos of P's 5 × 5; a tick that needs a column of it that is not Published parks P's ticks (§4.2, §7). One opening column's map is at most 48 × 48 cells per layer, so a layer costs at most nine such searches per popped column's neighbourhood, inside `sim.tick` (**estimate**: well under 1 ms per layer). If it dominates in F2's flood, the lever is to keep each map across ticks and update it only where an opening or a wet voxel changed.
   - **It comes to rest.** Without an edit the permanent water only grows (its sources stand and its offers only improve, §3.3) and its reach is bounded, so it stops changing after finitely many ticks. From then on every finite transfer lowers, in this order of priority, (1) the finite volume (an absorption), (2) the finite water's total height (a fall), (3) its sum of squared volumes (a share, or a map move to a neighbour at least 2 eighths lower; a map move to a neighbour exactly one eighth lower leaves it unchanged), and none raises a quantity of higher priority. These are whole numbers bounded below, so after finitely many transfers only map moves to a neighbour holding exactly one eighth less are left. None of them can empty its giver: that needs a receiver dry at the step's start, which on the map is an opening, and it would fall at its next tick (a map move never fills its receiver, so the room below it stays). So no wet voxel disappears and no opening closes, the maps only shorten, and each move lowers (4) the total map distance of the finite eighths. So no sequence of transfers repeats, and the water stops. The rules task writes the argument out, and a fixture asserts rest on every scenario of §3.8.
   - **What it gives** (the user's 1a): inside the 3 × 3 of the opening's column, the lake's water on the gap's layer and above it drains to the gap, as a ripple spreading back from the hole, until what is left lies below the gap. Beyond that 3 × 3 the share's 1/8-per-block tilt stays. On the gap's layer, thin films may stay where the water around them has drained and left them off the map (step 4). The lake-rim fixture (§3.8) checks this end state.
4. **Empty → air.** A voxel left with 0 eighths becomes air (fluid 0). **Thin layers stay:** a voxel of 1/8 never shares (step 2 needs n' ≥ 2). It moves only by the map, toward an opening, where it falls. Away from any opening, a step of 1/8 between neighbours is at rest. Thin layers dry since SP7e (its spec §7): 1/8 or 2/8 at rest starts a timer and dries.
5. **Scheduling.** Every voxel whose value changed, the givers and the receivers, is scheduled with its 6 neighbours at the next water step: the next tick on the fixed **5-tick grid** (simTick ≡ 0 mod 5) after the tick that evaluated it, now + 5 from a grid tick (`waterStepDelay`; rulings R55, R59, the user's "A1" and "O2"). An edit's first evaluation lands there too (§6.1). So whatever the cap defers (§4.2), every water evaluation starts on the grid, and water moves in whole steps of 5 ticks.

**At rest.** A generated lake is at rest under these rules: equal 8/8 neighbours, full water or rock below, and no opening on its layers (a generated fall is full, 8/8). So touching its surface far from any opening moves nothing. A generated spill whose levels fall by one per block over flat ground, or between walls down a stair or over a ledge, is at rest too: neighbours differ by 1/8, its flowing voxels rest on rock or on full water, and no voxel of it has a dry side to share into. A **touched** spill that runs down a stair or over a ledge onto open ground does not stay at rest (the user's playback, "Al tocarlo seguirá bajando escalones hasta que se le acabe el agua, y la cueva bajará un poco"). Where the settle left a voxel over falling water with a dry side that has room below (a fall landing on open ground), or a flow heading for a generated fall with dry sides beside it (a generated fall is full, 8/8, so the room search does not count it as a drop), that voxel shares on (step 2). The spill then continues and draws the lake's top layer down to the spill's lip, with the drain map (step 3), until rest. The other exception is a capped front, where the generator stopped a spill at its reach with a level above 7 left: touched, it shares on, since finite water has no cap, and it draws the lake down through the spill until the lake's surface lies below where the spill leaves it (the playback: "finite spills run until their volume is spent"; D1). F3 checks such a cascade (approval II).

**Pace.** Through a 1-block opening, about 4-8 eighths cross per water step (**estimate**: the share hands the gap at most half its feeder's lead, the map adds an eighth per feeder), at 4 steps a second. So a lake of 1,000 blocks of volume takes about 4-8 minutes to pass a 1-block hole (**estimate**, measured as `drainSeconds`: the simulated time from the break until the lake-rim fixture is at rest, its water inside the gap column's 3 × 3 below the gap). The review link (§13.2) shows it to the user before any tuning. The levers then are the share's threshold, the search's reach and the map's step (how many eighths a map move passes; a move of k eighths still goes only to a neighbour holding at least k less and never fills it, so the rest argument holds), never a change of model, and never the map's bound, which is the user's "bounded to the touched 3 × 3" (1a).

### 3.5 Where permanent and finite water meet (D4)

- Finite water falling into permanent water is absorbed (§3.4 step 1). Finite water never shares or moves by the map into permanent water.
- A permanent pull into a finite voxel replaces it when the pull is at least as full by the settle's order: a source (code 0), then a fall (1), then flowing level k (1 + k). A finite voxel's code is 0 for 8/8 standing, 1 when falling, else 1 + (8 − n). The comparison and the absorbed volume use the finite voxel's **current** value, so a share into it earlier in the same tick is counted, and `volumeDrift` balances the absorption exactly.
- Otherwise the finite voxel stays. For the rules it reads as none (§3.1), unless it is untouched generated proto water, which reads as a source, so a permanent flow spreads over a full untouched lake as generated.
- **Held finite water:** untouched generated water that is not a proto fluid voxel and to which the derivation gives exactly its generated byte, bit 6 included (§2.3 rule 2's permanent condition read over the current world, such as a lake spill's capped voxel beside a permanent flow), stays as it is, as permanent water re-derived to its own byte does: no pull replaces it and it takes no finite step. Otherwise it would flip every water step (replaced, re-derived to its generated byte, finite again with its eighths). A permanent write that lands on a finite-classified voxel's generated byte (a dry or permanent voxel re-derived to it) makes it read finite again (§2.2), so the absorbed volume counts its eighths negative: `absorbed` is net, and finite eighths plus `absorbed` stay exact.

### 3.6 New sources (D18)

The rule (`fluidRules.ts:308-318`) applies at runtime as written, over §3.1's reader, inside the permanent derivation. So a dry voxel becomes a source only between ≥ 2 sources of the generated world still standing, offered by a standing permanent source, over rock or a standing source. A lake's untouched sources count, as they do in the settle, but a lake never offers (its sources are withheld, §3.3). A source the sim re-forms this way is a permanent flow at value source, re-derived each tick: it never counts as a source itself.
- So no chain of sources crosses a floor, and lakes and bucket water never make permanent water: "ya no tendríamos los bloques de 'fuente permanente'".
- A channel dug from the sea holds sources only where a voxel has two untouched sea sources beside it, in practice at its mouth; further in it holds flowing water, as the generated coast does (D5).
- The master's two wordings are reconciled: generation keeps "proto sources" (M:950), and the runtime reads "sources of the generated world still standing" (§16 item 7). For permanent water a woken fixed point equals the settle's for the sources still standing. For finite water it may differ, by design. That answers the owed "whether a woken generated fixed point may differ from settle's" (S7b:726).

### 3.7 Lava in SP7c (D11)

**Superseded by SP7e** (its spec §9, §10): lava moves by a rule of its own, with no cap, and reacts with water. The text below is SP7c's.

No lava voxel is scheduled or written by the sim, and an offer into a voxel holding lava is dropped. The water rules read standing proto lava as `block`, the settle's convention. Water/lava contacts (lava with `unsettled`, S7a:238) stay as generated. `A2.contacts` stays recorded. The lava sim, its cap 14 at runtime, the contact step and the reactions are SP7e's (§17).

### 3.8 Worked examples (each a unit fixture, §12.5)

- **A lone permanent source on a plane:** the radius-7 diamond, 113 voxels (the source and 112 flows, level k at Manhattan distance k), in 35 ticks.
- **A spring on a plane,** by SP7b's predicate (three solid sides): the half diamond, 49 voxels in front of its open side, in 35 ticks.
- **A lake rim broken** above a valley, the lake inside the gap column's 3 × 3 (the map's bound): the gap voxel receives volume and falls; the lake's edge voxels level toward it; the surface sinks as a ripple until what is left lies below the gap (Point 1 (a)); the valley gets a stream that thins to layers. Volume is conserved (`volumeDrift` 0) and the end state comes to rest. **The end state asserted:** no water above the gap's layer, and on the gap's layer at most 1/8 per voxel on average (the thin films of step 4), recorded as `drainResidue`; the time to it is `drainSeconds`. A second, wider lake records the tilt beyond that 3 × 3.
- **A spring's fall blocked and unblocked:** it recedes to the block, then returns to its generated bytes, with no entries left beyond the edit's own (`returnMismatch` 0).
- **A woken capped spring front:** touched, it changes nothing.
- **A bucket on flat ground:** 8/8 spreads to a resting puddle of about 6-8 cells, neighbours differing by ≤ 1/8, 8 eighths in all.
- **A block taken from a lake by the bucket:** a dent of about 2/8 at its centre, at rest, the lake's volume less 8 eighths.
- **A sea wall broken into a dry cave:** permanent flows with levels, falls and the cap; nothing fills to the brim.
- **A spring falling into a lake that is then drained:** the fall continues into the basin and spreads there, Minecraft-like.
- **Two flows feeding each other, their source cut:** both recede at their next tick.
- **A flooded cave spanning four columns, joined to the sea inside one column's window only** (Point 2 (b)): the same classes whichever column is touched first. Opened at its far end, the far part inside the opening column's 3 × 3 drains (the drain map's bound, §3.4); where the drained part reaches the permanent part's edge, the sea's flow follows it in with its 12-block reach (D5); beyond that 3 × 3 the finite part keeps the share's 1/8-per-block tilt, full beside the permanent part, so when the opening's 3 × 3 does not reach that edge the sea's flow does not enter (a permanent flow replaces finite water only when at least as full, §3.5).

## 4. The tick engine (D21)

### 4.1 Schedule

`src/sim/fluidSim.ts` keeps a binary heap of pending voxel ticks keyed **(dueTick, cz, cx, voxel index)**. The voxel index is the column-local `(y + 64)·256 + lz·16 + lx`, 17 bits. A Map keyed `colKey·98304 + index` deduplicates, applyEdits' key form (`src/sim/edits.ts:334-352`): scheduling an already pending voxel keeps the earlier dueTick. The full key order makes ties between columns deterministic, so F1's tick log is identical across runs (the owed "cross-column tiebreak", S7b:726). This replaces §4.11's "(dueTick, packedPos)" (§16 item 7). The coordinator's per-stage heaps are the pattern (`src/engine/coordinator.ts:565-567`).

*Changed 2026-12-23 (the water-motion batch, after SP7f):* the key and its order stand, but work that asks for the next water step gets that step only while it has room, else the first later one with room (§4.2, "The queue"). So the dueTick itself holds who asked first, and (cz, cx, index) only orders the work of one step.

*Changed by SP7e* (its spec §9.7): the key is **(dueTick, asked step, cz, cx, voxel index)**. The asked step is the step an entry first asked for before a full step put it off; the oldest goes first, and an entry never put off goes after those that were. So a flood that never ends starves no voxel. The age is saved with the tick (§8.1).

### 4.2 A tick

1. `simTick` += 1. A tick with no step open **opens a step** (normally a grid tick, §3.4 step 5): its start view begins (§4.3). A tick while one is open continues it: the step's **spillover**.
2. Pop entries with dueTick ≤ simTick in key order, at most **`SIM_MAX_UPDATES`** (8,192 to start, M:1231; set by measurement, below). The rest are **deferred**: re-keyed to dueTick simTick + 1 at once, so their order after a save and reload is the same as without one, and they run in the step's next tick. An entry whose column is outside the sim disc, or whose 3 × 3 is not all Published, or that needs a column the classifier or the drain map reads and does not have (§2.3, §3.4), is parked instead (§7).
3. Evaluate each popped voxel (§3). Permanent derivations and the drain map read the step's start; finite transfers read and write the staged values at once (§4.3).
4. **Commit the step** once, at the end of the tick that leaves none of its due entries deferred, or at the latest at the end of its last tick before the next grid tick (an **over-full step**, more than its 5 ticks at the cap can take: its rest, deferred to the grid tick, joins the next step). Until then its writes are staged (`simAccess.ts`). The commit goes through the shared section writer: coalesced per (column, section), relit together, DiffStore entries updated, one `publish()` per writer (§5.6). So the store, the DiffStore and the page see whole steps, and while every step fits in its ticks a capped run equals the uncapped one step for step (rulings R59, the user's "O2": "Vamos a probar con 02"); the one exception is a message that cannot wait, below, which commits the step it finds open.
5. Add the touched columns to the pending `ticked` post (§5.1), at the commit.

*Changed by SP7e* (its spec §9.6): "once" in 4 holds for every step but one of lava's (every sixth) that writes lava. A step of lava's with entries of lava's turn due is spread over its 5 ticks: each takes an equal part of what is due, not under 32 (`LAVA_TICK_MIN`). A tick of a lava step that wrote lava commits all that is staged, water's writes too. So the store, the DiffStore and the page can get such a step in up to 5 parts. It is still one step: its evaluations read the start it opened at, it ends as if committed at once, and what waits below for "the step's commit" waits for its end. A commit refused re-schedules what was written since the last one, and ends the step.

**The queue.** *Changed 2026-12-23 (the water-motion batch, after SP7f):* what waits longest is evaluated first. *The fault:* an over-full step's rest joined the next step under one dueTick, where the key's (cz, cx, index) chose. So the northern chunks went first every time and the southern ones could wait for more than a minute with water in mid-air: 91 s at the floating-islands break of SP7f's check, 48 s at amplified's.
- *The rule now:* a step has **room** for its 5 ticks at the cap (1,280 evaluations at 256). What asks for the next water step takes it while it has room, else the first later step with room, and keeps that place. First asked, first served; later work never passes in front of what waits. While every step fits, nothing changes: with no cap, the old and the new order give the same end file, ticks and updates at both breaks.
- *What can still over-fill a step:* ticks that name their own delay (parked entries that resume, a refused commit's retry, a load) are due when they say, and ticks with the store full take nothing. The rest of such a step goes, in key order, to the first steps with room, behind what waits. So step 4's "its rest, deferred to the grid tick, joins the next step" is now "joins the next steps with room".
- *Lava's places since SP7e* (its spec §9.7): a full step of lava's still takes up to 160 entries of lava's turn (`LAVA_STEP_PLACES`), and those go before the water that waits. The water left without a place moves on as any step's rest. Nothing is held empty: the places lava leaves are water's.
- *Two other orders were tried and dropped:* the longest waiting first, by an age (longest hang 1.5 s), and a turn by simTick (1.75 s at the floating-islands break, 12.5 s at amplified's). Each would also need something the save does not hold. The order chosen lives in the dueTicks, which the trailer already saves (§8.1).
- *The figures,* its cost included, are in the SP7f spec §17, "After SP7f: the water-motion batch".

**A step open when something else must touch the world.** No save and no disc change may meet a step's staged writes. Messages that can wait **wait for the step's commit** (at most the step's ticks, ≤ 200 ms), in arrival order, and run right after it: the autosave timer's flush (`flush {atStepEnd: true}`, §5.5), a backup, a `view` (its re-park and `viewed`, so the step's writes land while the old disc's holds keep their columns, §5.2, §7), and a `record` arriving behind one of them. So a draining flood's periodic saves and the camera's column crossings never split a step, and the run does not depend on when they arrive (Task 45h's review I1, measured: on `farSeaCave` at cap 256, a flush every 40 ticks and a `view` every 80 committed early 17 of 90 times, 16 steps split with 45-76 of the box's voxels landing up to two ticks before the rest of their step, and the run left the uninterrupted one at the first split, equal at 198 of 502 step ends; no voxel's state got shorter: 2.2 % of states under a step against 2.7 %, none inside a step). A step still open after 5 loop ticks since the first waiting message (held ticks, §2.3, or ticks of a full store keep it open) is committed then, so no wait is longer. Messages that cannot wait are committed first and end the step (`closeStep`): an edit batch (so no later commit overwrites the edit, and its reply is not delayed), a flush without `atStepEnd` (hide, close and leave, which the page may not wait for), and a `simPause` (so an Apply's refill never meets staged writes, §8.3); the waiting messages run before them, in order, and the step's rest of due entries then opens the next step at the next tick. Only these split a step, the page then drawing its first part up to 4 ticks before the rest. Reads (`diff`, `copy`) and `simResume` neither wait nor commit. After a latch (§4.5) the waiting messages are answered at once and nothing is committed: a flush or backup INTERNAL, a `view` `viewed` with the disc unchanged. A tick that cannot write (a full store, below) leaves an open step open; a reserved tick finding one still open after a grid tick passed commits it before the new step opens. A commit refused re-schedules every voxel the **step** wrote, over all its ticks, with its 6 neighbours (below). `stop()` (the worker's end) commits nothing: the store and the DiffStore stay at the last commit, so they agree. `TickReport.changed` counts a step's voxels at its commit and `staged` those an open step wrote so far (in a lava step committed in parts, SP7e spec §9.6, both count from its last part), and `ticked`'s `updates` and `deferred` are the most of a tick since the last post, the step's peak (a post follows a commit, whose own tick may defer nothing), so the HUD never reads a 0 that looks like rest while a step is open. A quiet tick (nothing evaluated or deferred, no step open) or a tick that leaves nothing due ends that window, the values shown kept until the next run tick replaces them, so a post never shows a peak from before a quiet spell (rulings R62: L12's no-op backlog read as L15's `deferredMax`).

An "update" is one popped evaluation. The cap is a count, never a time, so the result depends on tick counts only, whatever the machine's speed. `F2.updatesOverCap` is 0 by construction; `deferredMax`, the most updates deferred in one tick, is the informative figure and is recorded (since 2026-12-23 it counts all that waits its turn, §12.4).

**The cost per update** (**estimate**, measured by `sim.tick`): a finite step is a few array reads and at most one room search (a breadth-first search of up to 41 cells, `fluidRules.ts:179-231`), about 1-3 µs; a permanent step reads its derivation, whose recomputation is shared by the tick's voxels and done only where something changed; the relight runs once per touched (column, section) group, about 24 µs for an edit-sized group (`test/baselines.json`, `kernels.relight.edit`) and more for a large one. Together, about 5-30 µs per update in a large flood, so 8,192 updates could take 40-250 ms, well past the 4 ms the master pairs with 8k (M:1231). A flood's voxels start on one tick modulo 5 by construction: every evaluation schedules at the next grid tick (§3.4 step 5), the cap's spillover included, so the grid ticks carry it and the spillover ticks finish their step. Before rulings R59 a deferred entry scheduled itself 5 ticks after its own evaluation, so its phase shifted by one, and at the shipped cap a large flood's voxels soon acted on several of the 5 phases, the page drawing states that lasted a single tick (Task 45d's finding, rulings R51: short-lived water pixels 2,599 per frame at cap 256 against 16 at 8,192 on `farSeaCave`); the grid alone left 26 % of states shorter than a step (Task 45e), the grid with the step's single commit none at the step's end (Task 45g's prototype, 26-29 short-lived pixels per frame headless against 20-30 at cap 8,192). The user chose the grid and the step's commit (2026-12-10: "Parpadeos: A1"; "Vamos a probar con 02"). A column's first touch adds its connection search and derivation (§2.3) to the tick that pops it; F2's worst flood first-touches every column it reaches, so `sim.tick` counts them, and `sim.classify` measures them apart.
- **The cap is set by measurement** (Point 3 (a)): the worst flood (§12.1) is run in the Node bench, and `SIM_MAX_UPDATES` is lowered to the largest power of two whose busy-tick p95 is ≤ 4 ms on the reference laptop. The cap counts updates, not search visits: if first-touch searches alone break the p95, their own lever applies (§2.3), not a lower cap. Each change is a constant, recorded in the Threshold log as a §4.11 amendment; the gate is not changed. A lower cap slows the largest floods (D39).
- The tick p95 is taken over ticks that ran at least one update, so idle ticks do not dilute it.

**Store limits.** A tick reserves the section writer's headroom before it writes, as edits do (`src/sim/edits.ts:41-60`). If the store lacks room, the tick writes nothing, defers every popped entry to the next tick and records `storeFullDefers`; it is not a sim failure. The engine reads the final sets at read depth 0 and releases each read section before writing, as `applyEdits` does (`edits.ts:28-31`).

### 4.3 What a voxel reads

- **Permanent derivations** read the world **as at the step's start** (§4.2: the tick that opened the step; a tick's when nothing spills over). A voxel changed earlier in the same step answers its before-value, from a per-step map of before-values kept over the step's spillover ticks. *Reason:* a front then advances exactly one block per water step whatever the pop order and whatever the cap defers, like the reveal's synchronous rounds. So F1's arrival matches SP7b's replay reference, `referenceReveal`, round × 5 ticks (`test/harness/refs.ts:1019-1069`; §12.1).
- **The drain map** (§3.4) also reads the world as at the step's start, so it does not depend on the pop order or on which voxels are popped, which the rest argument needs.
- **Finite transfers,** and a pull's replacement of finite water (§3.5), read **current** values, so two givers never overfill one receiver, an absorption counts what is there, and volume is conserved exactly.

### 4.4 The loop

- The sim worker runs the engine from a drift-corrected 50 ms timer.
- If the worker fell behind (a flush's synchronous encode, a long tick), it runs at most `SIM_CATCHUP_TICKS` = 2 ticks per wake and then drops the backlog. Sim time slows down rather than bursting. The HUD shows the effective TPS.
- An edit message is applied between ticks, never inside one.
- While the heap is empty, the timer stops. It restarts when a tick is scheduled, when a `view` brings parked ticks into the disc, or when a column with parked ticks inside the disc is Published (§7). Ticks parked outside the disc cost nothing. An idle world costs no tick (F3).
- The engine is a pure module over a store and a DiffStore. Tests, metrics and the Node bench call `tick()` directly.

### 4.5 Failure

An exception in a tick is a sim failure, as any handler error is today: the worker latches, the page disables editing and shows the notice (`src/workers/simHandler.ts:241-260`; `src/ui/world/worldPage.ts:1605-1626`). A full store is not an exception (§4.2). The engine checks each popped voxel's 3 × 3, and the farther columns its classification and drain map read (§2.3, §3.4), through `publishedAt` before reading them; a column that is not Published is parked, not read (§7).

## 5. The plumbing the recon found missing

### 5.1 Messages (D23)

- **ToSim `view {seq, cx, cz, simDistance}`** is posted when the camera column or the effective sim distance changes (`effectiveSimDistance`, `src/engine/renderDistance.ts:20-22`), after the page has taken the holds of §5.2. **FromSim `viewed {seq}`** answers once the sim has re-parked by the new disc; a `view` arriving while a step is open waits for the step's commit first (§4.2), at most the step's ticks. Only then does the page release the holds the new disc no longer needs.
- **ToSim `simPause` / `simResume {seedText, params}`** (no reply): see §8.3. The sim has no seed or params at open (`load` carries the genKey only), so the page posts the first `simResume` once at the first entry's reveal on every route with a sim, right after `setStrict(false)`, with the world record's seed text and params, and one after each Apply with the applied params; the sim builds its generator context from them (D29), checking the params as a pool's `configure` (refused: a BAD_PARAMS `error`, the sim's failure). No tick runs before the first `simResume`, so none runs before the world is shown: while the first entry's load is strict any dropped result is fatal (SP4b D12, unchanged), and a tick writing a column whose stream MESH is in flight would drop it (Task 48's `select` reload; rulings R63). A `load` and edits still apply and schedule before it, since the engine exists from `attach`; a reopened world's saved ticks run from the reveal, which the person cannot tell from water that was moving all along (Spec correction 3).
- **FromSim `ticked`** is **unsolicited** and has no id. It is posted at most every `SIM_POST_MS` = 100 ms, only when something changed, and carries:
  - `dirty`, a Float64Array of colKeys;
  - `entryAdded` and `entryRemoved`, as `edited` carries them (`src/workers/protocol.ts:875-879`);
  - the figures: ticks run, the tick p95 over the last 2 s, updates, deferred, parked.
- **Order** (D23): the sim posts any pending `ticked` immediately before any reply (`edited`, `copied`, a diff), and the page applies `entryAdded`/`entryRemoved` in message order. Otherwise a `ticked` held for up to 100 ms could remove a column from the entry set after an `edited` reply had added it back, and D would then skip that column's overlay at its next load, the user's edit included. An in-process case on the real handler and client (§12.5) drives that sequence (a tick empties column C, an edit refills it) and asserts C stays in the set (Spec correction 11).
- **`simClient`** handles `ticked` before matching replies to requests. Before SP7c any message with no pending request was fatal; `ticked` gains its own branch and calls an `onTicked` callback. Parsers: `parseFromSim` and `parseToSim` (protocol.ts:1023, :1080) gain the new types, each with a unit test.

### 5.2 Columns the sim may touch (D24)

`applyEdits` throws when a 3 × 3 column's final data is missing (`src/sim/edits.ts:185-186`). Today safety rests on the page's `simPin` of an edit's 3 × 3 until its reply (`coordinator.ts:120-122`, :1003). Ticks have no reply. So:
- The coordinator gains a second count, **`simHolds`**. `freeable` also needs it at 0. Unlike `simPins`, a hold never makes a MESH an edit drop (`coordinator.ts:1322`).
- The page holds the 3 × 3 of every column in the sim disc, taking new holds before `view` and releasing old ones after `viewed`.
- With the sim distance ≤ RD, every disc column is in the MESH set and its 3 × 3 in the L set (SP7b §8, S7b:516-523), so the holds never keep a column the coordinator would otherwise free in view. They matter when RD drops, on a teleport and during an Apply (§8.3). During an Apply they must not keep the stale columns the refill frees: right after `simPause` the page posts a `view` of the same disc, and at its `viewed` (the worker answers in order, so no tick is in flight) it lifts every hold; a held stale column keeps the coordinator's `regenerating` set until then, so the resume cannot come first; the disc is held and viewed again right before `simResume` (found by Task 45's smoke: holding them left every Apply's refill undone). This is SP7c's check of §4.8's "a tick's 3 × 3 stays Published at the RD ring" (M:1175), which §16 item 11 rewords as the page's holds. The render distance never goes below 4 (`RD_MIN`, `src/engine/renderDistance.ts:9`) and an RD 16 fill does not fit a handler case, so it is asserted by coordinator cases on the fake pool at RD 4 (sim 2 and 4) and RD 16 (sim 16), where every held column is in the L set and is not freed when RD drops or the camera jumps, and the old set stays held until `viewed`; and by an in-process handler case on the real handler and client (§12.5) at RD 4, sim 2, where a draining pool's ticks write only into Published columns of the disc's 3 × 3 (Spec correction 4).
- **The classifier and the drain map read farther than the holds:** a tick popping a voxel of P can need the retained protos of P's 7 × 7 (§2.3) and the current world of P's 5 × 5 (§3.4). The holds stay on the disc's 3 × 3; a column whose tick lacks one of them parks (§7) and resumes when it is back.
- `SIM_MIN` 2 (`renderDistance.ts:12`) is re-checked for the sim: the disc of radius 2 holds the player's 3 × 3 and every click's reach (6 walking, 10 flying, both < 32). It is kept.

### 5.3 Remeshing (D25)

`coordinator.markSimEdited(keys)` is new. It sets a per-slot **`simWanted`** flag, not `editSeq`, since a sim change is not an edit in flight, and puts the slot on a **sim ring**: deduplicated, served after the edit ring, its MESH on the aux lane at a priority after the edit's −1000 (`src/engine/workerPool.ts:41-42`, :415-416). A slot is issued again only once `SIM_REMESH_MS` = 100 ms have passed since its last sim MESH, and at most 2 sim MESH jobs are in flight (**estimate**, set by L15). The unit stays the whole column (`src/mesh/column.ts:639-664`).
- **Staging** (D25): `meshSeq` is bumped when the sim MESH is issued, as `requestRemesh` does for the reveal (`coordinator.ts:1667-1678`), not when `ticked` arrives, so a MESH in flight longer than 100 ms is not superseded by the next post. Intake stages a sim MESH again at the same epoch when the slot's MESH was issued by the sim ring (`simIssued`; `simWanted` itself is cleared at the issue), beside the `edited || remeshWanted` exception (`coordinator.ts:1356-1360`), which would otherwise throw "staged over a pending payload". A sim change arriving while a sim MESH is in flight sets `simWanted` again, and the slot is reissued after it. So does a sim MESH that fails, is cancelled (a worker's death included), returns no payload or is dropped by the version check: the slot is wanted again and marked on the ring once the flight settles, as `rejected` requeues any other job. Nor is a slot issued while the section renderer still uploads its column's last payload (`uploading`, the staged payload not yet shown): it stays on the ring and is issued at a frame's pump after the swap. A payload staged over one still uploading restarts the upload, and the pump serves the nearest column first within its row budget, so a column the sim changes every tick and that is not the nearest would never show again (found by Task 45b: `springFall`'s fall was back in the store but never drawn).
  - *Changed 2026-12-23 (the water-motion batch, after SP7f):* a redraw could be lost. A sim MESH dropped at intake because an edit in the same or a neighbouring column still waited for its answer was not asked for again, so the column's water stayed drawn as it was until something changed it. Now **every** MESH, an edit's included, takes the slot's `simWanted` at its issue and gives it back unless it is staged: an edit drop, an Apply that drops the staged payload, a failure and a cancellation all leave the slot wanted and on the ring. A slot that an edit pins waits on the ring instead of being issued, and a wanted slot that left the ring is marked again. A column freed with its mesh kept keeps the want. The throttle and the 2 in flight are as they were. In 1,500 random runs of edits, the old code left 1,934 columns with a change not drawn and the new one 0; it was shown on the coordinator with stand-in workers, not in the page.
- **"≤ 10 Hz per section" holds by construction:** a section is remeshed at most when its column is, at most every 100 ms. F2's `remeshHz` measures it.
- **The lever if L15 stutters on the Iris Xe** (`docs/backlog.md:42`): a section mask on the sim's MESH, so the payload replaces only the dirty sections. It is measured, not built.

A MESH that reads a column the sim publishes during the job is caught by the version check at intake and requeued, as today. The count is recorded as `simDropped` (§12.3).

### 5.4 The entry set and D's read-through

`ticked`'s `entryAdded` and `entryRemoved` update `simClient`'s set of columns with entries (`simClient.ts:158-194`). The coordinator's D asks the sim for a column's diff only when that set holds it (`coordinator.ts:429-441`), so a column whose only entries came from the sim still gets its overlay after an unload and reload. The reveal's `setEdited` reads the same set (`worldPage.ts:4512`).

### 5.5 Autosave and the flush (D26)

- The page counts `ticked` posts with changes as the autosave's "changed", as `countAccepted` does for edit replies (`worldPage.ts:3709-3722`).
- The cadence is unchanged: a 2,000 ms timer plus hide, close and leave (`autosave.ts`). A draining lake thus flushes at most every 2 s.
- Every save lies between whole steps (§4.2; rulings R59): its records and its ticks agree, conservation holds across it, and a reload resumes on the grid's phase (§8.1). The timer's flush is posted with `atStepEnd` and a backup always waits: while a step is open they wait for its commit (at most the step's ticks), so the 2 s autosave never splits a step (Task 45h's review I1). The hide, close and leave flushes (and `flushNow`) cannot wait: they commit an open step first.
- `flushSyncPart` (`simHandler.ts:135-150`) encodes each dirty column with its pending and parked ticks (§8.1). A column whose ticks changed is marked dirty for that reason; an edit's scheduling marks its column and the neighbour columns its ticks land in at once, not at the next tick, so a backup's copy taken between ticks (before the first `simResume`, or while paused) writes the same tick-only columns as the flush. Today it writes a column only when it has entries and deletes its key otherwise (:141-146); from SP7c it writes every column with entries **or** ticks, with zero sections when it has only ticks, and deletes the key only when it has neither. The backup's copy (`backupCopyOps`, :157-160) walks the same union. The encode is synchronous on the sim worker and delays the next tick (§4.4).
- **The flush's budget under ticks:** P1's `persist.flush` p99 ≤ 2 ms (`test/bench/gates.ts:66`, :110) is also measured with the worst flood's state at its peak, trailers included (a `persist.flush.flood` bench row, gated as `persist.flush`). If it fails, the lever is to encode only the columns whose ticks changed since the last flush, which this design already does, then to cap the trailer per flush.
- Firefox's about-160 ms IndexedDB commit (`docs/backlog.md:41`) is asynchronous and does not stop ticks. L15's Firefox run records the tick p95 and frame times across flushes.
- `beforeLeave`'s wait is unchanged.

### 5.6 Writing and relighting (D22)

`applyEdits`' section writer (`createSectionWriter`, `src/sim/edits.ts`; at f0806aa2 `edits.ts:505-586`) becomes a shared internal entry point. It writes a group of voxels of one section, patches heightmaps and runs one `relightMany` over the 3 × 3; it records no DiffStore entry: its callers do, `applyEdits` after its writes and the tick commit (`src/sim/simAccess.ts`) through the shared `entryFor` (Spec correction 6). `applyEdits` calls it after validation, and the tick engine calls it with no `expect`, once per step (§4.2; a step of lava's in up to 5 parts since SP7e): a step's writes, staged over its ticks, are committed together, and a commit into a column no longer Published is refused whole (a guard: the page's holds keep a step's columns, §5.2), the step's writes then re-scheduled as a full store's are.
- **Relight budget:** water's opacity is 1 (M:338), so every fluid change seeds light. One relight call holds at most 4,096 seeds in a 3 × 3 window (`src/light/relight.ts:105`, :415), which is exactly one (column, section) group's size, so a group never needs splitting.
- The relight's time counts in the tick's time. P1's `sim.tick` and F2's `tickP95Ms` include it.
- If the worst-case flood's p95 passes 4 ms, the lever is a lower `SIM_MAX_UPDATES` (§4.2; Point 3 (a)), a constant, so determinism is kept. Each step of it is recorded in the Threshold log as a §4.11 amendment, never as a change to the gate.
- `relight.edit`'s p95 ≤ 3 ms and edit → visible ≤ 50 ms p95 (M:1259) are unchanged for user edits. Ticks share the sim worker with edits, and an edit waits for the tick in progress (§4.4), so edit → visible is also measured during a flood: L15's `floodEditVisibleP95`, gated ≤ 50 ms (§12.3).

## 6. Edits, the bucket and undo

### 6.1 Every edit schedules its neighbours

§4.12 step 2 (M:1254): after an accepted edit's writes, `applyEdits` schedules each edited voxel and its 6 neighbours at the next grid tick (§3.4 step 5, `waterStepDelay`), whatever they hold. The edited voxel is always scheduled: a block broken between the sea and a dry cave leaves air there, which only its own tick can fill (§3, the pull). Activation stays edit-only (D18). An edit that changes nothing schedules nothing. Paste, cut and move (`src/ui/world/pasteBatch.ts`) schedule nothing in SP7c (their edits carry `still`; D12; SP7e).

**Since SP7e** (its spec §6.1, §6.2) paste, cut and move wake fluid as a click does; `still` only says that the fluid they write is small. And no edit wakes anything where no fluid is near: an edited voxel schedules its 7 voxels only where water or lava lies within 2 steps, now or before the edit (`src/sim/wake.ts`), which replaces "whatever they hold" and "always scheduled" above.

### 6.2 Fluid-loose clicks (D8)

Break, place and both buckets send a per-edit flag **`looseFluid`**. Validation then compares the block state (`value >>> 8`) with `expect`'s, and the write keeps or clears the current fluid by the placed state's `FLUID_MODE`. The reply's `prev` is the voxel's actual previous value, so the history records what was really there. Undo, redo, paste, cut and move keep exact validation.

### 6.3 User water is finite

`applyEdits` sets bit 7 on the water a user edit introduces: the bucket, paste and move. Two exceptions keep the byte as it is: a revert to the generated value, which writes the generated byte, and an edit that keeps the voxel's current fluid (a block placed or broken in water by its `FLUID_MODE`, `interaction.ts:93`, :168), which keeps the voxel's class. So a block placed in the sea leaves sea water around it, not a finite voxel that would fall into the sea, and no user action makes a permanent source (D12, D16). Whether a pasted spring should stay a spring is SP7e's question (§17).

**Lava since SP7e** (its spec §9.1, §12.3): the lava a user edit introduces gains bit 7 in the same way, with the same two exceptions. A pasted spring or fall, of water or lava, is small fluid. The lava entries of a world without `lavaSim` gain the bit once, at its open or import.

### 6.4 The bucket (D6)

- **Water bucket** (`interaction.ts:157-163`): it writes 8/8 finite water (`WATER_SOURCE | FLUID_FINITE`) into air or a `hold` state, as today, and §6.1 schedules it, so it flows ("buckets placing flowing water", M:2013).
- **Empty bucket** (`interaction.ts:198-205`), on the first fluid voxel on the ray. The page cannot tell a sea voxel from a lake voxel (both are generated bytes with bit 7 clear, and the classifier lives in the sim worker, D29), so the **sim decides**: the edit carries a `bucket: 'take'` flag, and the sim answers by the voxel's class:
  - finite water: removes it, whatever its volume, and the voxel and its neighbours are scheduled, so the lake around fills the hole by sharing, leaving a shallow dent ("the lake drops a little"; D6);
  - permanent water: nothing is written, and the reply's refusal `permanent` adds no history step and shows no notice ("refills without lowering them");
  - lava: as today.
- **Lava bucket:** unchanged.

**The bucket since SP7e** (its spec §7.6, §7.7): the lava bucket writes 8/8 of small lava, and it flows. A full bucket's ray also stops at the first lava voxel, so it pours on top of a pool. The take works on lava as on water, by class. A take that gathers 8 eighths fills the bucket, and so does one on permanent water or lava, which still writes nothing (`permanent`); with fewer the bucket stays empty. A bucket filled in the world is empty again once poured.

### 6.5 Undo (D7)

The sim's writes never enter block history; history is fed only by `actionPost` (`blockHistory.ts:217-229`). Undo and redo post their steps with exact `expect`. When the refusal is `changed` and every differing voxel differs in its fluid byte only, or the current value holds water the step did not write, the notice reads "Can't undo there: the water has moved". Otherwise it keeps today's text. The step is dropped either way (`blockHistory.ts:124-145`). This is the user's "refuses with a notice" (item 9), refusing also where water has left (D7). Undo refuses more often near water, which matches the decision.

**A tool's step since SP7e** (its spec §6.3): the undo and the redo of a paste, a cut or a move accept a cell where a fluid came, went or changed level, a torch was washed away or a reaction made rock, and write the stored values back; a block changed by hand refuses the whole step (but for stone, cobblestone or obsidian put by hand where the step left air or fluid, which reads as a reaction's). A click's step keeps the exact rule above, with two more notices: "the lava has moved" and "it turned to rock". An edit that changed nothing is left out of the step, a click's too, and an action that changed nothing records no step.

An old save's migration (D38) gives its water entries bit 7. It applies the same change to the water values of the saved history's steps, so an old step that placed water still matches the world and undoes as before.

## 7. The simulation distance (D9)

- **The disc** is the reveal's: a column is inside when its distance from the camera column is within `simDistance` + 0.5 (`src/render/reveal.ts:815-818`), with `simDistance` = `effectiveSimDistance(stored, RD)`.
- **Parking.** A tick popped for a voxel whose column is outside the disc is moved to that column's **parked list** with its remaining delay (dueTick − simTick, ≥ 0). Writes from a tick inside the disc may still land in a neighbour column outside it, which is held and Published (§5.2), and that column's own ticks then park. A parked column's list is saved in its trailer (§8.1).
- **Resuming.** When a column enters the disc (`view`), or a disc column whose 3 × 3 was not all Published becomes so, or whose tick lacked a column the classifier or the drain map reads (§2.3, §3.4) gets it back (the engine keeps the set of parked columns inside the disc and re-checks it each tick), its parked ticks re-enter the heap at simTick + their remaining delay. A column entering the disc that may not tick yet puts its ticks with a remaining delay into the heap too: they run down there and park at their pop with 0, as every tick inside the disc does, so a parked tick inside the disc holds 0 and a reload stays exact (§8.1). A draining lake crossing the disc's edge therefore stops at the edge and resumes on approach (the playback).
- **Edits are always inside the disc:** its radius is at least 2 columns plus a half (40 blocks), beyond a click's reach of 6 walking and 10 flying.

## 8. Saves, ticks and old worlds

### 8.1 The trailer (D27)

`encodeColumnSections(col, genKey, ticks)` gains a `ticks` parameter (it writes none today, `src/persist/diffCodec.ts:186-192`). A column's ticks are its pending heap entries and its parked list:
- `packedPos` = the 17-bit voxel index (u32 field, M:511);
- `dueOffset` = for a pending tick, the tick it runs at (its dueTick; the next tick for one re-queued since the last) counted from the **last grid tick** (simTick − simTick mod 5) at encoding, and for a parked tick its frozen delay, clamped to 0 … 65,535 (rulings R56's R-b: the same bytes, a new meaning); a deferred tick already sits at simTick + 1 (§4.2), so its offset is simTick mod 5 + 1, below every tick due later, and a reload keeps its order;
  - *Changed 2026-12-23 (the water-motion batch, after SP7f):* the bytes and the meaning are unchanged, but a tick that waits its turn sits at the step it was given (§4.2, "The queue"), so its offset can be well over 5, and a tick deferred inside its step sits at simTick + 1. A reload counts the room of the steps to come from the ticks it loads, so it goes on in the same order.
- sorted by `packedPos`, canonical (M:513);
- at most 65,535 per column, the u16 count (`diffCodec.ts:120`, which throws beyond it). A column holding more keeps the first 65,535 by `packedPos`; the rest are dropped, their water stays still until touched, and `trailerDropped` is recorded. A column has 98,304 voxels, so this needs a flood filling two thirds of one column at once.

At load (`simHandler.ts:200`, which drops ticks today), a column keeps its ticks on every open, whatever its header genKey (amended by SP7f, its spec §9; SP7c kept them only under the world's current genKey), parked until the column enters the disc: the first `view`'s disc leaves those outside it parked with their offsets, and inside it a tick with an offset ≥ 1 (pending at the save) runs down in the heap again from the engine's last grid tick, whether or not the column may tick yet, while an offset 0 (parked at the save) waits until the column may tick. A reloaded engine's simTick 0 is a grid tick, so it stands for the save's last grid tick: it first replays the save's simTick mod 5 ticks since then, in which nothing is due, and then runs on as the uninterrupted world, on the same 5-tick phase (§10). A save lies between whole steps (§5.5), so nothing staged is lost or doubled. An entry re-queued since the last tick (a `view` or a Publish between that tick and the save) reloads due at the next tick, in that tick's key order where it ran first. A column with ticks and no entries loads its ticks alone. A column under another genKey (an older-generator open, §2.7) keeps them too since SP7f (SP7c dropped them), and its entries stay (they apply under any generator, M:507). `.wiworld` import (`src/persist/wiworld.ts:116-132`) carries the decoded ticks through its re-encode, kept on every open since SP7f (SP7c applied the same genKey rule), and the bench's encoder passes none (`bench.ts:4724`).

**The trailer since SP7e** (its spec §7.4, §9.2, §9.7), the record's 6 bytes unchanged:
- Offsets are counted from the last multiple of 30, not of 5, so lava's turn keeps its phase too. Older offsets stay valid.
- A drying timer is a record with bit 17 of `packedPos`; bits 18-30 hold the age of a tick that a full step put off, bit 31 lava's turn. All are 0 in older records.
- Records are sorted by the whole `packedPos`, so timers come after the ticks with neither an age nor lava's turn, and before those with one. Past 65,535 records the timers are the ones left out.
- After a load the clock moves forward to the last multiple of 5 before the first thing due, where nothing parked inside the disc waits with offset 0.

### 8.2 Old saves and dry pockets (D10)

A save from before SP7c has empty trailers and no bit 7, and its world record lacks `fluidSim` (D38). Loading it schedules nothing. At its open, before any edit, every water entry without bit 7, all user edits, gains bit 7, and so do the water values of its saved history (§6.5); the world record gains `fluidSim: 1`, written with the next flush. So a pasted or bucket source in an old save is finite water once touched (D10). A world opened with `fluidSim` is never migrated again, so a permanent entry the sim wrote (a sea flow into a cave) stays permanent across reloads. An in-process case on the real handler and client (§12.5) saves an SP7c world whose sea flow has settled (empty trailers), reloads it, and asserts the flow still recedes when cut. A pocket dug beside water before SP7c stays dry with still water around it until an edit touches it (`test/integration/caveSavedWorld.test.ts:23`, :469, whose "no sim until SP7c" comment becomes "dry until touched"). A new in-process case (§12.5) breaks a block beside the pocket and asserts that the water flows in.

### 8.3 A terrain Apply

- When the page starts an Apply that regenerates columns (`editState` 2), it posts `simPause`. The sim stops ticking and keeps its heap.
- When the Apply completes (its refill done: the coordinator's `regenerating` false), the page posts `simResume` with the applied seed text and params. The sim rebuilds its generator context from them (D29), drops every pending and parked tick (the terrain changed under them) and every permanence cache and derivation, and marks every column that held ticks dirty, so the next flush rewrites it without them. DiffStore entries stay at their coordinates (D14 of SP5b; `src/sim/diffStore.ts:5-6`).
- So restoring the old params later (the old genKey again) cannot bring dropped ticks back from a column the flush did not rewrite.
- Nothing moves until the next edit, as after a load (D40).

**The Apply since SP7e** (its spec §12.4): ticks, drying timers and classes are dropped at the `simPause`, not at the resume, and the columns that held any are marked dirty then. Until the resume every class answers "unknown". The resume builds the new sampler and keeps the ticks there by then, since they come from edits made on the new terrain.

## 9. How the reveal and the sim meet (D28)

- SP7b's rule stands (S7b §5.5, D7): an edit finishes the reveals it touches, and the sim continues from what is shown.
- The sim reads the final sets, where a revealing flow is already complete. `ticked`'s dirty columns go to `reveal.markEdited` before `coordinator.markSimEdited`, in `editPath`'s order (`src/ui/world/editPath.ts:161-162`). So any column the sim writes has its reveals finished, within ≤ 100 ms of the write. For that long the player may see a reveal still running beside a sim change, which is accepted.
- The masked readers (the walk, the eye and aim read what is shown; SP7b §7) need no change.

## 10. Failure modes and review focus

- **Lost sim changes:** a column whose only entries came from ticks loses its overlay after a reload, or is never remeshed. This is covered by `ticked`'s entries and dirty lists (§5.1, §5.4) and an in-process case on the real handler and client (§12.5): tick, unload, reload, compare.
- **Freed columns mid-tick:** covered by the holds (§5.2) and the engine's `publishedAt` check (§4.5).
- **Remeshes starving streaming or user edits:** the sim ring is served after the edit ring, with its in-flight cap. L15 and G1 measure it.
- **Nondeterminism:** a time-based cutoff, a read order that leaks into permanent flows, a Map iteration order. These are covered by the count cap, start-of-tick reads, the sorted heap, DT1's `simDiffs` and F1's `tickLogDiffs`.
- **Volume drift:** a rounding leak in the share rule, absorption miscounted. Covered by F1's `volumeDrift` and the unit fixtures.
- **Loops of permanent flows** with no source (§3.3): they recede at once, since the derivation starts only from standing sources. A unit fixture asserts it.
- **Finite water that never rests** (§3.4): ruled out by the rest argument; a fixture asserts rest on every scenario, and F3's idle parts catch a residue.
- **Ticks lost at a save:** columns with ticks and no entries are saved (§5.5); deferred ticks keep their order across a reload, and every tick its countdown and its 5-tick phase (R-b), in a disc column that cannot tick at the save too (§7, §8.1); a save while a step is open waits for its commit (the autosave's timer flush, a backup) or commits it first (the hide, close and leave flushes), so the save holds whole steps (§4.2); DT1's `simDiffs` reload leg checks both, and unit reload cases check the column that cannot tick (DT1's region holds none) and a save at each phase of the grid with a step open.
- **States shorter than a step** (Task 45d's flicker, rulings R51, R59): the cap's spillover once mixed the 5 phases, and the page drew single-tick states. The 5-tick grid and the step's single commit (§4.2) leave the store changing only at a step's commit, once per step, each state a whole step's (but for a step of lava's since SP7e, committed in up to 5 parts, §4.2); a unit property checks that a capped run equals the uncapped one at every step's end while every step fits in its ticks. The autosave's flushes, backups and `view`s wait for the step's commit, so they split no step (a handler case: an autosave flush and a `view` after every tick leave the run as without them, tick by tick); an edit batch, a hide, close or leave flush and a `simPause` commit an open step first, the page then drawing its first part up to 4 ticks before the rest (no voxel's state shorter for it, §4.2's measure).
- **The entry set racing:** a `ticked` posted after an `edited` reply would undo its entry change; posts are ordered (§5.1).
- **A woken front that differs from the generated one:** for permanent water this is a bug, caught by `returnMismatch` and a fixture of a woken capped front that changes nothing. For finite water it is the design.
- **A lake resting on permanent water:** where the generator left a lake's bottom directly on sea-connected cave water (no barrier rock between), the touched lake falls into it and drains. The aquifer's barriers make this rare; `F3.restChanges` and the `lakeBySea` link show it. The connection search does not change it: the lake's water is classified by its surface level, not searched.
- **Misclassification** (§2.3): `permanenceMismatch`. A lake classified as sea never drains; a sea voxel classified as lake drains the coast. Both are visible, and the review links cover a lake beside the sea.
- **A cave whose class depends on the touch order** (§2.3): ruled out by each column's own window; the four-column unit case and DT1's `simDiffs` check it. **A cave body split by the windows** (permanent near the sea, finite farther in) is by design (D4): its finite part inside an opening column's 3 × 3 drains; where the drained part reaches the permanent part's edge, the sea's flow follows with its reach; beyond that 3 × 3 the finite part keeps the share's tilt, and the sea's flow does not enter (§3.8). `connectSearchAtBound` and `farSeaCaveShare` show how often caves joined to the sea farther away drain.
- **A first touch too slow:** a connection search over a large flooded cave inside one tick (§2.3). `sim.classify` measures it; the levers are a held tick with a resumable search counted per tick (reload-exact, §2.3), then D29's fallback.
- **Bit 7 leaking into a reader:** a mesh seam or a light difference. Covered by the invariance pins.
- **Undo refusing too often:** by design near moving water (D7). Clicks never are (D8).
- **Old saves:** dry pockets stay dry (by design); a pre-SP7c user source becomes finite (§8.2); the migration runs once, keyed by the world record (D38).
- **Bit 7 refused by an old validator:** a skipped or deleted column at load, a latched handler at a click, a failed copy. Each of D37's sites has a unit case.
- **A rollback of the deployed app to an SP7b build** (D38): it would skip every column holding finite water and delete them on a state-table remap. Not supported; named here so a rollback is never done on a world with SP7c saves without a backup (`.wiworld` export).

## 11. What is kept

`GENERATOR_VERSION` 10 and the 68 goldens. The settle, the reveal table and F4. Every generated byte. `surfaceHeight` and every mesh and shader path. The save format's version (`wi10`, ColumnDiffV1 with the trailer it always had; the world record gains one optional field, D38). The block history's and the clipboard's formats. `applyEdits`' validation for undo, redo and the selection tool. SP7b's simulation-distance setting. Every active threshold part.

## 12. Metrics, gates and tests

### 12.1 The F rows, DT1 and the new parts

| row.part | measures | bound | tier, file | status |
|---|---|---|---|---|
| F1.convergeTicks | the larger of two fixtures' ticks to converge: a lone permanent source on a flat plane (the radius-7 diamond, 113 voxels) and a spring by SP7b's predicate (the half diamond, 49 flowing voxels) (approval I) | ≤ 40 | fast, quick: `fluidSim.metric.ts` | gated from its commit (D33) |
| F1.tickLogDiffs | the tick log (tick, voxel, before, after) of the two source fixtures, the lake-rim and the bucket fixtures over 2 runs | 0 | fast, quick | gated |
| F1.volumeDrift (new) | finite eighths before vs after, plus absorbed, minus edits, on the lake-rim, bucket, lake-dent and flooded-cave fixtures | 0 | fast, quick | gated, a TIGHTEN |
| F1.returnMismatch (new) | a spring fall cut by a placed block, settled, the block broken, settled: voxels whose byte ≠ generated, plus fluid entries left; and a woken capped front: voxels changed | 0 | fast, quick | gated, a TIGHTEN |
| F1.revealArrivalMismatch (new) | the spring fixture's first-arrival tick per voxel vs 5 × `referenceReveal`'s hop | — | fast, quick | recorded |
| F1.restTicks (new) | on every §3.8 fixture, ticks until no tick is pending; a fixture that does not come to rest within 20,000 ticks fails | finite | fast, quick | gated, a TIGHTEN |
| F2.updatesOverCap | updates per tick above `SIM_MAX_UPDATES` in the worst flood: the heavier, by updates to rest, of a large lake or closed flooded cave breached into a ≥ 100k-voxel cave net and an ocean wall broken into it, from the caves regions (Point 3 (a); the larger busy p95 would pick the ocean wall on its one first-touch tick, Measurements, F2); on quick the heaviest scanned flood whose run to rest fits a metrics-quick job, on full the worst flood itself (rulings R29, the user's choice of 2026-12-08; Measurements, F2) | 0 | quick: `fluidSim.metric.ts` in quick `rest`, its region generated cold; full: the worst flood | gated |
| F2.diffBytesPerVoxel | the flood's encoded column records, whole, in bytes per changed voxel, read once settled (D35) | ≤ 5.25 (rulings R32, the user's LOOSEN) | quick, full (R29) | gated |
| F2.remeshHz | sim MESH issues per column per second, max over columns (bounding the rate per section: a column remesh covers its sections, D25) | ≤ 10 | quick, full (R29; the throttle in Node) | gated |
| F2.tickP95Ms | the worst flood's busy-tick p95, read from the committed `sim.tick` row of the reference laptop (D30) | ≤ 4 | `fluidSim.metric.ts` reading `assets/sp7c/` | gated |
| F2.trailerBytesPeak, pendingTicksPeak, deferredMax, storeFullDefers, trailerDropped, drainSeconds, drainResidue (new) | the flood's trailer at its peak; the most deferred updates; the store-full deferrals; the ticks dropped past a column's 65,535; the lake-rim fixture's simulated time from the break to rest, its water inside the gap column's 3 × 3 below the gap (Point 1 (a)); the eighths it leaves on the gap's layer, per voxel of that layer (§3.8) | — | quick | recorded |
| F3.idleTicks, idleDiffEntries, idleUnsettledChanged | a caves region loaded with no pending ticks, 2,000 ticks, no edits | 0 / 0 / 0 | fast, quick | gated |
| F3.ticksOutsideFront | one edit beside an unsettled front (approval II, widened by rulings R22-R23, the user's choices of 2026-12-07; D36): for a capped spring front, ticks scheduled outside the front's connected fluid, the edited voxel's 6 neighbours and the 6 neighbours of each voxel the run changes; for a capped lake spill woken so it runs on, ticks outside the fluid connected to the front as it ends, a one-voxel shell around it, the edited voxel's 6 neighbours and the 6 neighbours of each voxel the run changes; any other scheduled tick counts, dry or not | 0 (exact) | fast, quick | gated |
| F3.restChanges (new) | one edit inside a resting lake, away from its rim and spills: voxels changed beyond the edit | — | fast, quick | recorded (gated later only by amendment) |
| DT1.simDiffs (new) | a scripted edit list plus 400 ticks on regions generated spiral vs shuffled, 1 vs 4 threads, cold vs warm, and across a save and reload at tick 200 (deferred and tick-only columns included): hashes of the DiffStore and the pending ticks that differ | 0 | quick: `region.metric.ts` (`dt1Sim.metric.ts` since Task 41b) | gated from its commit, a TIGHTEN |
| permanenceMismatch (new, under A2): four parts, `permanenceSpring`, `permanenceSea`, `permanenceRiver`, `permanenceTagged` (a part has one bound per class) | runtime classes vs the harness reference, per class (§2.3): springs whose runtime class is not permanent; untagged non-spring proto water at sea or lake corners (lake corners counted under `permanenceSea`: the sea/lake boundary, §10), at river corners; tagged (cave) proto water; each whose runtime class differs | 0 each; the flow classes recorded | quick: caves (the parts carry no `tiers`, so they gate on every tier the caves metric runs, fast and full included: stricter than this cell, Task 23) | gated / recorded, a TIGHTEN |
| connectSearchAtBound (new, under A2) | the share of the connection searches' components that reach their window's edge unjoined, classified finite (Point 2 (b): how often a search hits its bound) | — | quick: caves | recorded |
| farSeaCaveShare (new, under A2) | the share of tagged water classified finite that a global flood joins to open water: the caves 2b lets drain | — | quick: caves | recorded |
| classifyParked (new, under A2) | ticks parked because a column the classifier or the drain map reads was missing (§2.3, §3.4), in the DT1 run; its region holds every column the disc's columns read (Task 41), so it reads 0 by construction there, a guard that the region stays whole rather than a measure of edge parking | — | quick | recorded |

Each new part is added with `npm run test:accept-thresholds` and a Threshold-log line (§15.2). The fixtures live in `test/harness/simScenarios.ts`: a lone permanent source and a spring on planes; a lake rim over a valley; a bucket on a plane; a block taken from a lake; a flooded cave; a lake and an ocean wall each over a cave net from the caves regions; a woken capped front; two flows feeding each other; a lake beside the sea; and a flooded cave spanning four columns, joined to the sea inside one column's window only (Point 2 (b)).

### 12.2 R5

`surfaceHeight` and the fluid shaders keep their bytes. Since Task 45f the mesher's fluid path reads bit 7 for finite water's flat tops (D15 as amended, rulings R55; §2.2); generated water carries no bit 7 and draws as before (a hash pin of R1's scene and a flooded section meshed at d8f45c1), so R5's population, generated water tops only, is unchanged. R5 was re-read in Task 45f, on quick and full: **quick 0.2643 (12,704 top quads over 48,059 faces), full 0.2880 (18,216 over 63,259)**, both as before against the 0.30 bound (the margin before: full 0.2880, quick 0.2643, S7b:1850). Any later task that touches `src/mesh/fluid.ts`, `surfaceHeight` or the fluid shaders re-reads R5 on quick and full in that task. The invariance pins in §12.5 are the guard.

*Changed 2026-12-23 (the water-motion batch, after SP7f):* the mesher now also reads bit 7 for depth (§2.2). R5 read again on c37fb736, the batch's complete change: **quick 0.2804 (14,234 quads over 50,758 faces), full 0.2942 (20,315 over 69,044)**, limit 0.30.

### 12.3 P1, the bench and L15

- **BENCH_ROWS** (`test/bench/gates.ts:185-192`) gains:
  - **`sim.tick`**: the F2 worst flood in Node (Point 3 (a)), busy-tick p95 ≤ 4 ms. It follows the `reveal.frame` pattern: `SIM_TICK_P95_MAX_MS` = 4 beside `REVEAL_FRAME_P95_MAX_MS` (:64), a field in `AbsoluteLatencies` (:360), its check with p99 as the p95's upper bound (:401). This is M:2015's "P1 tick p95 ≤ 4 ms".
  - **`sim.classify`**: one first touch per column (§2.3): the connection search's time and visited voxels (p95 and max, on the worst flood's closed flooded cave among others), the derivation's time, the class cache's memory, and the generator context's build time and size, recorded.
  - **`persist.flush.flood`**: `persist.flush`'s run with the worst flood's state at its peak, trailers included, p99 ≤ 2 ms as `persist.flush` (§5.5).
  - `test/baselines.json` gains the three rows (§15.2).
- **L15** (M:1453; `src/ui/world/bench.ts:143`, after LR): a fixed pose at a lake or closed flooded cave whose rim borders a cave net, on the bench seed (on seed '42' no lake borders a dry cave net in the scanned regions, so the pose is the flooded cave def110k, rulings R42). The leg breaks the rim (and, second, a lake or flooded cave into a cave net if the first is not the heavier, Point 3 (a)) through the edit path and flies a short loop for 20 s while the water moves. It records:
  - `floodP95`, `floodOver33`, `floodMainP95`: frame times;
  - `floodTickP95`: the sim's own figure, from `ticked`: the nearest-rank p95 of the flood's busy ticks (updates > 0, or held: the search's time counts, §2.3), each one's duration carried by `ticked` (`busyMs`, `busyHeld`) with its age at the post (`busyAgoMs`): the page stamps each on its clock and L15 keeps those that ran from the flood's start, since a post can carry busy ticks from long before it (rulings R62: L12's 106 cheap ones in L15's first post). This is the user's reading (c) of 2026-12-10 ("Tick: c", rulings R52-R55). The plan's first reading, the largest p95 of any post's last 2 s, reads one tick: a 2 s window early in a flood holds 12-25 busy ticks, so its p95 is its longest, the flood's first-touch derivation tick (Task 44b: 8.6-9.6 ms against 2.95 ms over the whole flood). It is recorded beside the gated figure as `floodTickWindowP95Max`, with the busy and held ticks counted (`floodBusyTicks`, `floodHeldTicks`), not gated;
  - `floodRemeshHzMax`, `simDropped`;
  - `floodEditVisibleP95`: a scripted click during the flood.

  G1 gains `floodP95` ≤ 16.7, `floodOver33` 0, `floodMainP95` ≤ 6 and `floodTickP95` ≤ 4 on the Iris Xe at Medium in Chrome, the values of LR's parts (S7b §13.4), and `floodEditVisibleP95` ≤ 50, G2's edit → visible bound (M:1259) held during a flood. These are new gates, so not a loosening, and the rest is recorded. The Iris Xe's remesh load (whole-column sim MESHes at up to 10 Hz for every column a drain spans, plus their relight neighbours, and the drops from concurrent sim publishes) is what `floodMainP95` and `simDropped` show. Firefox is recorded by the user, as with LR. The leg costs Chrome bench time, not CI time (G1 reads committed JSON).

### 12.4 The HUD (SP7b-O44, here O45; D13)

`src/ui/hud.ts:144` gains the sim line, built from `ticked`'s figures: TPS, tick p95, updates, and "+n deferred" when n > 0. It allocates nothing per frame (SP4b D25). If cut-line item 1 is taken (§18), the line shows only "+n deferred", which the user's 3a requires.

*Changed 2026-12-23 (the water-motion batch, after SP7f):* "+n deferred" counts all that waits its turn: the due entries the cap left in this tick, and those placed in a later step than the one they asked for, once that one has come. A reload does not know what its ticks asked for, so it counts them only when they are due. The number stays near 3,000 at the floating-islands break (3,149 at most, 3,462 before): it is about 0.6 s of work, and was never the fault; the order was.

### 12.5 Unit tests (SP7b-O43, here O44) and locks

New unit test files go to the unit shard with the most measured room, never `rest` or `liveness`. `heavy-a` read 5:46 at SP7b's exit, so it is not assumed to have room (§14). The tests:
- the rules: the reader (standing proto only), derive and recede, a dry voxel taking its pull, return to the fixed point, the settle's pairs near the cap, loops receding, fall-first, the eighth-by-eighth share and conservation, the room search, the drain map (the same map whatever voxels a tick pops) and rest, thin layers at rest, absorb and replace by code, the new-source rule (standing sources only, no chains), lava never written;
- the classifier's cases (§2.3), mixed voxels, the reveal fast path against the derivation; the connection search: a cave joined to the sea, one unjoined, a bound hit, sea water as a target never a path, every touch order of the four-column cave giving identical classes, and parking when a window's proto is missing;
- bit-7 invariance for light, the walk, the X-ray and the mesher wherever the voxel is drawn full (*since 2026-12-23* all but the mesher's depth, §2.2); finite water's flat tops, their steps' strips and their seams against finite, generated, falling water, air and stone, with no crack (D15 as amended, rulings R55); bit 7 accepted by the codec, the edit and `copied` messages and the history, and cleared by the clipboard (D37);
- heap order and dedup, the update cap and deferral re-keying, start-of-tick reads, the store-full deferral;
- the trailer's encode and decode with ticks, `dueOffset`, the 65,535 limit, tick-only columns, park and resume; the old-save migration and `fluidSim` (D38);
- `ticked`'s parsing and routing;
- `looseFluid`; edits that keep a voxel's fluid keep its class; the bucket and the `permanent` refusal; the undo notice;
- the coordinator's sim staging (`simWanted`) and the `ticked`-before-reply order.

M:1511's list ("diamond of radius 7; fall; infinite source; drain; reactions; the settle distance cap") is amended: "permanent source; finite volume and thin layers; drain and recede" for SP7c, with reactions moved to SP7e (§16 item 13).

**Integration, in process** (Spec correction 11): the end-to-end cases §5.1, §5.2, §8.2 and §10 name (the entry-set order, the RD ring's handler case at RD 4, the settled-world reload and "dry until touched", the reload; the RD ring's other cases, at RD 4 and RD 16, are coordinator cases on the fake pool, §5.2, Spec correction 4) run on the real handler and client in process (`inProcessSimWorker`) on the fake clock, in `test/unit/simHandler.test.ts`; `test/integration/*` gains no sim case (`caveSavedWorld`'s comment alone changes, §8.2). No live-worker sim test is added to `check` (5:11-5:26), and `test/integration/*` runs in `check`. The worker path is covered by the smoke (`node test/tools/uiSmoke.ts`, a new "sim" step: break, wait for `ticked`, read the HUD line) and by the production check.

## 13. Review links and the user's check

### 13.1 Links

Each link opens a fresh world on the review seed at a pose. The plan's search picks the poses on the caves regions with a scratch scan, as SP7b did for `riverMouth`:
- `lakeRim`: a lake whose rim borders a drop, with the block to break named, its far shore inside the gap column's 3 × 3 (the drain map's bound), so it drains down to the gap (Point 1 (a));
- `springFall`: a mountain spring's fall, with a stone placed across it and then broken (observation 1);
- `floodedCave`: a closed flooded cave (joined to no open water inside its columns' windows, §2.3) larger than `floodedUnderSea`'s, or SP7b's `floodedCeiling` if it serves (S7b §17);
- `seaIntoCave`: a sea wall beside a dry cave;
- `bucketPlain`: flat ground, and a lake to take a block from (the dent, D6);
- `seaCave` and `farSeaCave` (Point 2 (b)): a flooded cave joined to the sea inside its column's 3 × 3, opened, which stays full; and one joined to the sea only beyond that window (a bound hit, §2.3), opened, which drains. Both are sent to the user with the drain-pace review (§13.2), the first moment water moves in-world, so 2b's consequence is seen before any tuning;
- `lakeBySea`: a lake beside the sea, for the classification.

The shots go to `docs/superpowers/specs/assets/sp7c/`.

### 13.2 The drain-pace review (a process step, the user's)

Once D1 works in-world (after the engine, the plumbing and the remesh land), the controller sends the user the `lakeRim` link and a short shot sequence, with the `seaCave` and `farSeaCave` links (Point 2 (b)), and asks whether the pace, the ripple and the way the lake ends (down to the gap, with any thin films left on its floor) read well. Tuning (D20's share threshold, search reach and map step; the map's 3 × 3 bound is the user's 1a and stays) happens only after that answer, and each change is re-shown. It is not a gate.

### 13.3 The user's check

At the end, in Firefox:
- a lake drained through a broken rim, down to the gap (Point 1 (a));
- a waterfall blocked, pulling back, and unblocked, falling again;
- a closed flooded cave drained, a sea-connected one that stays full, and one joined to the sea only farther away that drains (Point 2 (b));
- the sea broken into a dry cave (it flows, it does not fill);
- a bucket placed and taken, a block taken from a lake, and the empty bucket on the sea;
- undo near moved water, with its notice;
- the simulation distance pausing a drain at its edge;
- an old saved world, unchanged until touched;
- the HUD's sim line, and "+n deferred" on a large flood (Point 3 (a)).

## 14. CI impact

**Today:** SP7b's exit read cold 6:36 and 6:00 (R46). 20 jobs (Task 35d's 21st folded back by Task 35e, rulings R30).

| addition | where | wall effect (estimate) |
|---|---|---|
| the reduction (§1) | `region-params` and one more existing quick shard (U2's two parts, no job added); possibly the terrain-large-waterfalls slices or a re-placement among the unit shards | the long poles under about 5:20 (quick) and 5:38 (others); measured locally first, then two cold runs |
| `fluidSim.metric.ts` (F1-F3) | fast `rest` and quick `rest` catch-alls (`fastShards.mjs:45`, `metricShards.mjs:100`), with a `FILE_COST` entry from its first commit so it is not started last (`fileCost.ts:1-6`) | F1 and F3 fixtures a few seconds; F2's flood on cached caves regions +20-60 s on quick `rest` (3:13-4:04 at the exit), placed by measured cost. Measured (Task 38, rulings R29): the quick tier's flood with its region generated cold, `fluidSim.metric.ts` 127.3 s beside noise's 158.4 s in a cold local `rest`, projected 4:53 |
| DT1.simDiffs | quick `region-params`, `region.metric.ts`; since Task 41b `dt1Sim.metric.ts` in quick `rest` and fast `caves-clipboard-dt1` | +10-30 s on a job the reduction just shortened; measured with it (Task 41b: 44.1 s on quick, 63.0 s on fast, in CI run 48134738565) |
| permanence parts (with the reference's window searches and global flood, Point 2 (b)) | the caves shards' region workers | +10-30 s |
| unit tests (§12.5) | the unit shard with the most room, not assumed `heavy-a` | +15-40 s |
| arch pins, invariance pins | `check` | a few seconds |
| in-process integration cases (§12.5) | the unit shard holding `simHandler.test.ts` | +2-5 s (no live-worker test) |
| `sim.tick`, `sim.classify`, `persist.flush.flood`, L15 | the local bench and Chrome | 0 |
| liveness | none: no new schema leaf (the sim's constants are not params; the Minecraft option is SP7e's) | 0 |

**Budget:** ≤ 6 min 0 s on the last two cold runs before the exit commit (docs-only, so its CI skips the metrics jobs), 20 jobs (the user's choice of 2026-12-08, rulings R30), no sample reduction, no gate loosened. **If missed:** §1's levers in order, then the placement of SP7c's own files by measured cost, then the user.

**At the line already:** `unit (heavy-a)` 5:46 and `check` 5:26 at SP7b's exit (§1). SP7c adds nothing to heavy-a and a few seconds to check; both are read in the reduction's cold runs.

**The statement each SP spec carries:** SP7c adds one metric file, two parts in existing files, unit tests and three bench rows. It costs about +1 min of total CI work (**estimate**), placed so that no job passes its line, and it removes U2's pole first.

## 15. Governance

### 15.1 The first commit (D33)

In one commit, with this spec and its `## Threshold log` in the same push (`test/harness/governance.ts:54-55`):
- **Ids** (`src/core/ids.ts`):
  - the union gains `'SP7e'` after `'SP7d'` (:11-14); `SUB_PROJECTS` 28 → 29 (:17-20);
  - `CURRENT_SP` 'SP7c', which must equal `currentSpOf(STARTED_SPS)`;
  - the header gains "SP7c was split on 2026-12-04 into SP7c (the water moves when you touch it) and SP7e (lava and the tools meet the water)".
- **`test/harness/sp.ts`:**
  - `SP_DEPS`: SP7c `['SP7b']`, SP7d `['SP7c']` (unchanged: it needs SP7c's wake-on-edit), SP7e `['SP7c', 'SP5c']`. **Controller's call:** SP7c's `SP5c` dependency was for the paste ticks, which move to SP7e with SP5c's obligation. SP5c is complete, so nothing changes in practice.
  - `STARTED_SPS` appends 'SP7c'.
  - `SP_ORDER` places SP7e after SP7d, following §10's order. SP7d and SP7e both follow SP7c, in either order, and the user picks the next SP at SP7c's exit.
- **What goes red when 'SP7c' is appended:** F1-F3's ten parts, since `test/arch/thresholds.test.ts:29` fails each active part that no `metricTest` covers (`test/harness/metric.ts:154-190`). Approval III: they are parked at 'SP7e', a LOOSEN of when, logged with the user's approval. Each moves back to 'SP7c', a TIGHTEN, with its metric's commit. The literals (`test/arch/sp.test.ts`, the MST pins that assert `STARTED_SPS` not containing 'SP7c', `test/unit/profiles.test.ts`) are updated.
- **The master:** §16 items 1-6, 13 (the renames) and 22, with every MST pin that quotes SP7c's entry: 127 mentions of "SP7c" in `test/arch/masterSpec.test.ts`. Among them, `spEntry('SP7c', 'SP7d')` at :1451, :3542-3551 (the MVP line literal), :3608 and :4230. SP7e's entry sits between SP7d's and SP8a's, so every `spEntry('SP7d', 'SP8a')` becomes `spEntry('SP7d', 'SP7e')` or `spEntry('SP7e', 'SP8a')`.
- **Comments and status lines:** "no sim until SP7c" (`caveSavedWorld.test.ts:23`, :469), `diffCodec.ts:9`, :15, and the `CLAUDE.md` and `README.md` status sentences (`CLAUDE.md:9`).

### 15.2 Locks

The thresholds lock by `npm run test:accept-thresholds` at each part's commit (the new parts of §12.1; the F parts back to 'SP7c'; F2's and F3's redefinitions by Point 3 (a) and approval II), each with a Threshold-log line naming TIGHTEN or LOOSEN and its approval. `test/baselines.json` gains `sim.tick`, `sim.classify` and `persist.flush.flood` with the bench task, with a Threshold-log line. Each change of `SIM_MAX_UPDATES` gets a Threshold-log line as a §4.11 amendment (§4.2). `test/stateIds.lock.json` is unchanged: `obsidian` is SP7e's.

### 15.3 `GENERATOR_VERSION` and goldens

`GENERATOR_VERSION` stays **10**, and `test/goldens.json` keeps its 68 keys unchanged. No generated byte changes. Bit 7 appears only in written values, and the classifier writes nothing. If D29's fallback is taken, the class map in int 15 is gen output hashed by no golden, as `REC_REVEAL` is (S7b D19), and its region-cache format bump is listed then.

### 15.4 Saves

The format keeps its version. From SP7c on, saves write the trailer's ticks, bit 7 on finite water entries and the world record's `fluidSim` (D38). Old saves open as in §8.2. An SP7b build cannot read SP7c saves safely: its decoder refuses bit 7 (`diffCodec.ts:318`), so it skips those columns at load and deletes them on a state-table remap. Opening SP7c saves in an older build is not supported (D38, §10).

## 16. Master-spec amendments made with this spec

Each item lands with the commit that makes it true. The first commit lands items 1-6, 13's renames and 22 (§15.1). The "as built" parts land with their work (items 7-12 and 14-19), and items 20-21 land at the exit. Each is pinned in a new describe, 'master spec amendments (SP7c §16)', in `test/arch/masterSpec.test.ts`, with an `SP7C_MODULES` table checked against the files and a completeness test reading this section between "## 16. Master-spec amendments made with this spec" and "## 17. Notes handed to later SPs" (SP7b's pattern, S7b §16).

1. **§10: the split paragraph** after M:1938: "SP7c was split on 2026-12-04 into SP7c and SP7e (the user: "La A, en dos partes"): SP7c (the water moves when you touch it) and SP7e (lava and the tools meet the water), so the water sim, the riskiest part, lands with its performance gates on its own; SP7c is built by approach A, local per-voxel rules ("Vamos con la A"); each is testable on its own (the SP7c spec's "What was agreed", items 1-5)."
2. **§10: SP7c's entry rewritten** (M:2009-2017): `**SP7c — The water moves when you touch it** (L+; SP7b). Spec: \`2026-12-04-sp7c-water-sim-design.md\`.`
   - **Contents:** at its start, the CI reduction (R46); the runtime water sim in the sim worker at 20 TPS on `fluidRules.ts` (approach A); permanent and finite water (the user's classes) with volume in eighths drawn with today's heights; lakes and closed flooded caves that drain; spring and sea flows that keep their reach, pull back when cut and return when uncut; the bucket's one full block; undo's water notice; the simulation distance bounding the sim; the trailer's ticks; the remesh throttle; the bench's flood scenario (L15); the HUD's sim line.
   - **Deliverable:** "break a lake rim and watch it drain; block a waterfall and it pulls back, unblock it and it falls again".
   - **Received from SP7a (via the SP7b and SP7c splits)** and **Received from SP7b (via the SP7c split):** each item of M:2013-2014 that §20 lands in SP7c, verbatim.
   - **Exit:** "F1, F2, F3; DT1 with the sim's diffs; P1 tick p95 ≤ 4 ms" (M:2015), "as the SP7c spec §19".
   - **Cut line:** §18's.
   - No MVP line.
3. **§10: SP7e's entry, new**, after SP7d's: `**SP7e — Lava and the tools meet the water** (size set by the SP7e spec; SP7c, SP5c)`.
   - **Contents:** the lava sim at about 1/6 of water's speed on SP7c's model (lava springs and abyss falls permanent, lava pools finite); the reactions obsidian, cobblestone and stone, with `obsidian` appended as a state and generated contacts at depth resolved; the selection tool's fluid ticks with the maximum paste under the 8k cap; the ghost drawing fluids; a pasted generated waterfall flowing; the current's push; the "lagos como Minecraft" option (to the backlog if SP7e grows, the user's fallback).
   - **Deliverable:** set by the SP7e spec. The controller's proposal: "pour water on lava and get obsidian; paste water and it flows; a river's current carries you".
   - **Received from SP5c:** M:2012's line, verbatim (item 22).
   - **Received from SP7a (via the SP7b and SP7c splits)** and **Received from SP7b (via the SP7c split):** each item §20 lands in SP7e, verbatim.
   - **Exit:** F1-F3 with lava's cases added (no part moves); `A2.contacts` resolved; as its spec.
   - **Cut line:** M:2016's, "lava reactions beyond obsidian and cobblestone (→ SP12)", moved here.
   - **MVP line:** M:2017's, moved here (approval IV): "after SP7e the app is a complete explorer and editor with caves, entrances and real water".
4. **§10: SP7d's entry:** text unchanged ("SP7c wakes such a front on an edit" stays true). It gains: "SP7c's woken spring fronts keep the settle's reach (the SP7c spec §3.3): the reset after a fall changes `fluidRules.ts` for the settle and SP7c's permanent flows together".
5. **§2.5** (M:407): `'SP7e'` after `'SP7d'`.
6. **§10's critical path, parallelism and visible value** (M:2108-2112):
   - the critical path is unchanged;
   - parallelism: "SP7b, SP7c and SP7d after SP7a, in that order" → "SP7b and SP7c after SP7a, in that order, then SP7d and SP7e after SP7c in either order";
   - SP8a's "(alongside SP4b-SP7d …)" → "SP4b-SP7e";
   - visible value: "… fluids that flow when edited in SP7c, the water fronts in SP7d" → "… lakes that drain and falls that pull back in SP7c, the water fronts in SP7d, lava and the tools meeting the water in SP7e".
7. **§4.11 as built** (M:1212-1234):
   - **Scheduled ticks:** "(dueTick, packedPos)" → "(dueTick, cz, cx, column-local voxel index), a total order, so ties between columns are deterministic".
   - **Rules:** permanent and finite water (the user's classes, derived from the generator at first touch; a flooded cave is sea-connected when a search through cave water inside its column's 3 × 3 reaches the sea or a river); volume in eighths in the level bits; the rules read the generated proto as it still stands; permanent flows re-derived each tick as the settle derives them (its value/distance pairs, cap 12) from the standing permanent sources, receding when underived; finite water falls first, then shares in eighths toward the nearest voxel with room below, then follows the drain map toward the openings, each opening's map bounded to its column's 3 × 3 and read from the step's start, so a lake drains down to the gap (Point 1 (a)), empty → air, layers of 1/8 kept; finite water falling into permanent water is absorbed, and a permanent flow replaces finite water at least as full; "a new source forms between two sources **of the generated world still standing** (generation: proto sources, §3.14)"; reactions → SP7e (lava still in SP7c).
   - **Limits:** "at most 8k updates per tick (about 4 ms)" → "a per-tick update count cap, 8,192 to start, lowered by measurement until the worst flood's tick p95 ≤ 4 ms, with overflow deferred, so the biggest floods move slower than 4 blocks/s and the HUD shows '+n deferred'"; parking and resuming by the disc; `ticked` at ≤ 10 Hz; whole-column sim remeshes ≤ 10 Hz per column (hence per section); the trailer's `dueOffset` counted from the last grid tick (water's 5-tick phase kept across a reload, rulings R59); ticks dropped under another genKey and after an Apply.
8. **§2.2's fluid byte** (M:336): bit 7 "reserved" → "finite (SP7c): set on water the sim or a user edit writes as finite; never set by generation; read by the sim, and by the mesher for finite water's flat tops and for the depth of a run right over a fall or over a dry voxel water falls into (the SP7c spec D15, §2.2); ignored by every other reader" (the mesher's part since the user kept B1, rulings R59; the depth since the water-motion batch, 2026-12-23).
9. **§6.4 rows:**
   - **F1** (M:1591): "a lone permanent source converges to a radius-7 diamond, and a spring to its half diamond / tick log over 2 runs / finite volume / a cut and uncut spring fall / every scenario comes to rest" with bounds "≤ 40 ticks / identical / 0 drift / 0 mismatches / finite" (approval I);
   - **F2** (M:1592): "worst-case flood (the heavier of a finite lake or flooded cave and an ocean wall, each into a 100k-voxel cave net)" (Point 3 (a)); "diff ≤ 5.25 B per changed voxel (the whole encoded records, read once settled)" (D35, rulings R32); "tick p95 ≤ 4 ms over busy ticks, on the reference machine's bench row" (D30);
   - **F3** (M:1593): "a region with no pending ticks"; "within that front's connected fluid" → "for a spring's front, within its connected fluid, the edited voxel's neighbours and the neighbours of each voxel its run changes; for a lake spill's front, within the fluid connected to it as it ends, a one-voxel shell, the edited voxel's neighbours and the neighbours of each voxel its run changes" (approval II, widened by rulings R22-R23, the user's choices of 2026-12-07, D36);
   - **DT1** (M:1579): "SP7c: `simDiffs`, the sim's DiffStore and pending ticks after a scripted edit list, over orders, threads, warmth and a mid-run reload";
   - **A2** (M:1562): "(`A2.contacts`, SP7e's reactions)", plus `permanenceMismatch`, `connectSearchAtBound`, `farSeaCaveShare` and `classifyParked`;
   - **P1** (M:1605): the `sim.tick` and `persist.flush.flood` rows;
   - **G1** (M:1606): L15's flood parts, `floodEditVisibleP95` ≤ 50 ms among them;
   - F1-F3's "(SP7c: … inactive until SP7c starts; amended by SP7a, SP7b)" gains "SP7c".
10. **§4.12** (M:1254): step 2 "schedules fluid ticks for the 6 neighbours (SP7c)" as built, with "clicks validated on the block state (`looseFluid`, SP7c)". Step 3: "and the sim posts `ticked` for its own changes (SP7c)".
11. **§4.8** (M:1175): "SP7c checks that a tick's 3 × 3 stays Published at the RD ring" → "the page holds the sim disc's 3 × 3 (`simHolds`, SP7c)".
12. **§2.7** (M:506-513): "the trailer's ticks are written from SP7c (`dueOffset`: a pending tick's due tick counted from the last grid tick at encoding, a parked tick's frozen delay; dropped under another genKey and after a terrain Apply)".
13. **Renames to SP7e:**
    - §3.14's "kept `unsettled` for SP7c's reactions" (M:952) and A2's "(`A2.contacts`, SP7c's reactions)" (M:1562), and "SP7c's reactions" wherever else it appears;
    - risk 15 (M:1802): "After SP7c" → "After SP7e";
    - the Default receivers (M:1844): "SP7c extra lava reactions → SP12" → "SP7e extra lava reactions → SP12", plus §18's SP7c items worded at the exit;
    - SP12 (M:2101): "(via SP7c)" → "(via SP7e)";
    - the unit-test list (M:1511), as §12.5.
14. **§8 risk 9** (M:1796) gains "SP7c: finite volume, permanent flows capped, the measured update cap, the remesh throttle, F2 and L15". **Risk 10** (M:1797): "policy B needs SP7c (the sim's ticks)" stays, "not needed (A2 met)". A **new risk 19**: "The drain's pace and look (SP7c): local rules drain a lake as a ripple from the hole; the pace is judged by the user before tuning".
15. **D18** (M:40) gains: "Water the sim moves is edit-caused and saved as diffs and pending ticks; a world opens frozen and stays as generated until an edit touches it (SP7c)".
    - **§2.7** also gains the world record's optional `fluidSim` (D38).
16. **§1** (M:158): `sim/fluidSim.ts` "(SP7c)" as built, plus `sim/permanence.ts`, `sim/simReader.ts`, `sim/permanentFlow.ts`, `sim/drainMap.ts` (Point 1 (a)) and `sim/simAccess.ts`, so the sim entry names every module of `src/sim/`; the engine entry gains `engine/simRing.ts`; the test entry gains SP7c's line after SP7b's (the permanence reference in `harness/permanenceRef.ts`; F1-F3 in `metrics/fluidSim.metric.ts`, on `harness/simWorld.ts` and `harness/simScenarios.ts`; DT1.simDiffs in `metrics/dt1Sim.metric.ts`). Checked by `SP7C_MODULES`.
17. **The bench route** (M:1453): "SP7c the flood (L15)" as built.
18. **§7:** a "Measured in SP7c" line, as built: `sim.tick` (Task 39's record and the 5-tick grid's, `assets/sp7c/sim-tick.json`), `sim.classify`, `persist.flush.flood` and L15 (`assets/sp7c/bench-iris-chrome.json`), each with its gate or "recorded", and Firefox's figures recorded by the user at the exit (Task 50).
19. **§4.16:** no change (the sim distance's presets are SP11's).
20. **The later SPs' "Received from SP7c" lines** (at the exit): SP7d, SP7e, SP11 and SP12, from §17. After the production check (Task 50c, rulings R76) and the user's check (Task 51, rulings R77), SP11's line gains Firefox's sim cost and SP7d's line the user's observations at the check (the lake that falls when moved water reaches it and the large drains, to be simplified as SP7d's first design point, with the bucket's leftover water in the same work block).
21. **The exit's wording:** §10 SP7c's Exit "as the SP7c spec §19", worded as built.
22. **SP5c's obligation moved** (approval IV): M:2012's "Received from SP5c" line moves from SP7c's entry to SP7e's, verbatim, with "(moved from SP7c by the SP7c split)". Every item of M:2012-2014 is placed by §20, either in SP7c's rewritten lines or in SP7e's new lines; none is dropped, and the completeness test reads §20.

## 17. Notes handed to later SPs

**What became of these notes (SP7e, its spec; amended by SP7e).** The notes below stay as SP7c wrote them.
- *Lava:* moves, by a rule of its own and not on SP7c's model (§9). The class walks standing lava alone. No cap: SP7f took it away.
- *The reactions:* built, `obsidian` is id 65 (§10, §11). The generated contacts turn from a touch only; `A2.contacts` stays recorded and goes to SP8b.
- *The selection tool's ticks:* built, with the undo that goes with them (§6.1-§6.4). A pasted spring is finite, and so is *a pasted generated waterfall*, which runs until its water is spent.
- *The ghost* draws water and lava (§13).
- *The current's push:* built (§8), 0.014 blocks a tick each tick.
- *"Lagos como Minecraft":* to `docs/backlog.md`.
- *Evaporation:* built (§7).
- *Finite water's look:* unchanged.
- *The scheduling lever:* built, `src/sim/wake.ts` (§6.2).
- *The user's remark:* followed for lava, which has no search and no drain map.
- *The rest:* the lava bucket's ticks are built (§7.6), and the MVP line is SP7e's.
- *SP12:* reactions beyond obsidian, cobblestone and stone.

- **SP7e:**
  - **Lava:** lava on SP7c's model at 30 ticks a step, its springs and abyss falls permanent and its pools finite, through the same classifier (§2.3; its connection search reads water only, so SP7e states whether a lava pool's class follows the same search); cap 14 at runtime, derived as water's cap 12 is (§3.3).
  - **The reactions:** the contact step, with `obsidian` appended (`test/stateIds.lock.json`, `npm run test:accept-state-ids`). The generated contacts at depth (lava with `unsettled`, the C7 rise to 718.9 came from them) resolve under SP7c's update cap with deferral, scoped by F3's connected-front rule, so one edit's burst is bounded per tick. `A2.contacts`. The reaction unit tests (O43's other half).
  - **The selection tool's ticks:** paste, cut and move schedule ticks, with the maximum paste of 32,768 under SP7c's update cap, deferred. SP7c already writes pasted water finite (§6.3). Whether a pasted spring stays a spring is SP7e's question; the recommendation passed on is finite ("you paste a volume of water, not a spring").
  - **The ghost** drawing fluids (`ghost.ts:19`).
  - **A pasted generated waterfall** flowing (S7a:337), under that answer.
  - **The current's push:** a flow vector from neighbour levels for permanent flows and from the share direction for finite water; the walk has none today (`src/player/walk.ts`).
  - **"Lagos como Minecraft":** set at world creation, off by default and not changeable within a world (the user's, S7b item 7). With SP7c's classifier it is one switch (lake → permanent). Its cost is a world-creation option and running F1-F3 and the bench in both modes. Whether the flag is a WorldRecord params key (`src/persist/saves.ts:32-48`, `params: JsonObject`) or a genKey change is open (the critic). To the backlog if SP7e grows (the user's fallback).
  - **Evaporation of resting thin water** (the user's choice at the drain-pace review, 2026-12-09: "Evaporación en SP7e"; Exit evidence, "The drain-pace review (Task 46)"): finite water left resting at 1/8-2/8 of a block of volume (D2's thin layers, D1's films on a drained lake's floor, the residues the user saw after a drain) evaporates, each eighth that goes counted as evaporated, as absorbed eighths are counted today (F1's `volumeDrift`), so the volume's conservation stays exact. SP7c closes with D2 as it is: thin layers stay.
  - **Finite water's look** (the user, keeping B1's trial on 2026-12-10, rulings R59: "De momento me quedo con B1, ahora está mejor, aunque no descarto seguir iterando en un futuro"; Exit evidence, "Finite water's flat tops (Task 45f)"): B1's flat tops ship in SP7c; the look may be iterated later, with R5 re-read on quick and full as §12.2 says.
  - **A scheduling lever** (rulings R62; Exit evidence, "L15 on the Iris Xe in Chrome", Task 44c's `deferredMax`): in the bench's paste leg (L12) the undo and redo keep the sim at its update cap for about 90 s, scheduling ticks for neighbours that hold no fluid (D12, §6.1: every edit wakes its 6 neighbours). Skipping the schedule where no fluid is near would end that backlog; it changes no visible behaviour and is SP7e's with the selection tool's ticks.
  - **The user's remark for the design** (the drain-pace review, 2026-12-09): "Si la física del agua se vuelve demasiado compleja, estoy dispuesto a simplificar un poco, no persigo el máximo realismo." Recorded for SP7e's and SP7d's water design: the user accepts simplifying the water physics if it grows too complex.
  - **The rest:** the MVP line; the lava bucket's ticks; SP7c's cut-line items if taken (§18).
- **SP7d:** SP7c's woken spring fronts keep the settle's reach: cap 12 with distance accumulating across falls (§3.3), so the cap-12 staircase ("Las cascadas a veces se cortan abruptamente") stays until SP7d's reset after a fall. That reset changes `fluidRules.ts`, and with it the settle and SP7c's permanent flows together. Finite spills have no cap at runtime, so a touched lake or cave spill already runs down a staircase until its volume is spent. SP7d's `GENERATOR_VERSION` bump drops saved ticks by genKey (§8.1); the entries stay. The user's remark at the drain-pace review ("no persigo el máximo realismo", SP7e's entry above) holds for SP7d's design too.
  - **The user's observations at SP7c's check on production** (Task 51, rulings R77; Exit evidence, "The user's check (Task 51)"), which the user rates important ("Este problema sí me parece importante"): SP7d's **first design point**, beside the change-based measurement the user set for SP7d's design on 2026-12-11. At `springFall`, more blocks placed near the cut fall can "break" the stream, and water the user moved that reaches the large lake beside it makes the lake itself fall. The drain then runs at the update cap with about +4,000-5,000 deferred (the HUD: 256 updates a tick, tick p95 up to 24.7 ms, edit p95 120 ms). `floodedCave` shows the same when the volume to drain is large. The user's proposal: "Mi propuesta es simplificar estas físicas y desde ahí avanzar con el SP" (simplify this physics and go on from there), with stricter limits or a simpler model ("tendremos que poner algunos límites más estrictos o simplificarlo"). The behaviour the user wants for large volumes is `seaCave`'s, which stays full: "Este es el jsuto comportamiento que me gustaría cuando el volumen de agua que se movería es grande". In the same work block (the user's choice): at `bucketPlain`, placing and taking the bucket leaves strange thin water ("queda el agua extraña al poner y quitar el cubo"). Production keeps SP7c's behaviour until SP7d.
- **SP11:**
  - **The D31 note** (D32): animating falls spilled by lakes and flooded caves at their reveal. It needs D-time arrival tables for phase-1 spills and chained reveal slots, since one column's spills overflow the 1,021-entry slot (`F4.truncatedColumns`; S7b:1612-1642). SP7c's classification is a runtime, first-touch classification in the sim worker and gives neither, so the note passes on with SP7b's levers and its uncommitted patch. After SP7c a touched spill is live water anyway.
  - The section-granular sim remesh lever, if L15 did not need it (§5.3).
  - The presets' simulation distance (S7b §17).
  - **Firefox's sim cost** (the production check, Task 50 Step 3): in the user's Firefox 161 on the Iris Xe, L15's busy-tick p95 reads 7.02 ms (the largest 2 s window 12.82 ms), about 2.2× Chrome's 3.14 ms on the same machine (2.2-2.6× across Task 44e's four Chrome runs, 2.68-3.14 ms), with the same busy and held tick counts. Firefox cells are recorded, not gated (§12.3), so SP7c leaves it as it is; SP11's presets and per-browser budgets may read it (Exit evidence, "The production check (Task 50)").
- **SP12:** extra lava reactions (via SP7e).
- **The backlog** (`docs/backlog.md`, "Water"; the user's word, "Queda anotado en el backlog"): at `lakeRim`, the water left resting after the drain is not quite level ("El agua que se queda estancada no queda completamente nivelada"), a minor issue for now (Task 51, rulings R77).

## 18. Size and cut line

**Size: L+, about 50 plan tasks; realistic ceiling about 57** (past SPs overran by 5-7 tasks: SP6b 55 → 60, SP7a 52 → 58, SP7b 34 → 41). The reviews added 6: the bit-7 sites (D37), the settle-pair derivation (§3.3), the old-save marker (D38) and the drain map (3, kept by the user's 1a). The user's answers added 2 more: the connection search (2b). Answer 3a adds no task: the worst-flood fixture, `sim.tick` and the cap's measurement were already counted. 50 tasks touch the low end of the brief's XL (50-60), which was given for the SP7c before the split; the size stays L+ because the ceiling is under 60. Counted as plan tasks:

| group | tasks |
|---|---|
| the first commit: the split, ids, deps, F rows parked, master pins | 1 |
| the CI reduction: local simulation, U2 by range, placement, two cold runs | 3 |
| the fluid byte: bit 7, the readers' invariance, the five validators (D37) | 2 |
| the classifier with its reference and parts | 3 |
| the connection search (Point 2 (b)): per-column windows, the 7 × 7 data reach and parking, its cost in `sim.tick` and `sim.classify`, the order-independence case, `connectSearchAtBound` and `farSeaCaveShare` | 2 |
| the rules: reader, the permanent derivation with the settle's pairs, recede and advance, finite fall/share with the room search, meeting, new sources | 5 |
| the drain map and the rest argument (Point 1 (a)) | 3 |
| the tick engine: heap, cap, loop, step hook | 2 |
| the shared writer, coalescing, relight per tick | 2 |
| the plumbing: messages, `simClient`, holds, routing, the sim ring and throttle, autosave | 4 |
| edits: neighbour scheduling, `looseFluid`, user water finite, the bucket | 2 |
| undo's notice | 1 |
| the simulation distance: park/resume, RD-ring case | 1 |
| saves: the trailer, tick-only columns, load rules, import, old saves and `fluidSim` (D38) | 3 |
| a terrain Apply: pause, drop, resume | 1 |
| metrics: F1, F2, F3, DT1.simDiffs | 4 |
| P1 rows and baselines | 1 |
| L15 and G1's flood parts | 2 |
| the HUD's sim line, with "+n deferred" | 1 |
| review links, the drain-pace review | 2 |
| master pins, §20's audit | 1 |
| the full-tier run, CI at the exit with the exit, the production check, the user's check | 4 |
| **total** | **50** |

**Cut line.** These may slip, in this order, each named in master §10's Default receivers and worded at the exit by whether it was taken:
1. The HUD's sim figures (TPS, tick p95, updates; O45) → SP7e. The "+n deferred" notice stays: it is the user's 3a.
2. The `floodedCave` review link larger than `floodedCeiling` → SP7e (nothing moves if `floodedCeiling` serves).

Ticks through `.wiworld` import are not on the cut line: they belong to "saves/ticks", which the user's split names as SP7c's.

Each is cut whole, by the controller.

**Not cuttable** (the user's split names them as SP7c's): the CI reduction first; draining lakes; spring and sea flows that pull back and return; the permanence classes; the bucket; undo's notice; the simulation distance with parking; saves with ticks, `.wiworld` import included; F1, F2, F3, DT1 with the sim's diffs, P1's tick p95 and L15. And, by the user's answers: lakes draining down to the gap (1a), the connection search (2b), and F2's heaviest flood with the HUD's "+n deferred" (3a).

## 19. Exit criteria

| criterion | checked by |
|---|---|
| CI under 6 min 0 s on two cold runs before any sim metric (§1), and on the last two cold runs before the exit commit; 20 jobs (the user's choice of 2026-12-08, rulings R30); no sample reduction; no gate loosened; each run's job table recorded | GitHub Actions; Exit evidence |
| F1: `convergeTicks` ≤ 40 (the lone source and the spring, approval I), `tickLogDiffs` 0, `volumeDrift` 0, `returnMismatch` 0, `restTicks` finite | `npm run test:metrics:full`, CI |
| F2 on the worst flood (Point 3 (a)): `updatesOverCap` 0, `diffBytesPerVoxel` ≤ 5.25 (D35, rulings R32), `remeshHz` ≤ 10, `tickP95Ms` ≤ 4 | metrics; `assets/sp7c/` |
| F3: `idleTicks`, `idleDiffEntries`, `idleUnsettledChanged`, `ticksOutsideFront` (approval II) 0 | metrics |
| DT1: `simDiffs` 0, every other DT1 part 0, 68 goldens unchanged, `GENERATOR_VERSION` 10 (Bun, `?selftest=1` in Chrome and Firefox) | metrics; browsers; Bun |
| `permanenceMismatch`'s four parts 0: `permanenceSpring`, `permanenceSea` (sea and lake corners), `permanenceRiver`, `permanenceTagged`; `connectSearchAtBound`, `farSeaCaveShare` and `classifyParked` recorded | metrics |
| P1: `sim.tick` busy-tick p95 ≤ 4 ms; `persist.flush.flood` p99 ≤ 2 ms; every row within its gate and +30 % of the baselines; `sim.classify` recorded | `npm run bench` |
| no stutter: L15's `floodP95` ≤ 16.7, `floodOver33` 0, `floodMainP95` ≤ 6, `floodTickP95` ≤ 4, `floodEditVisibleP95` ≤ 50 on the Iris Xe at Medium in Chrome; every other G1, G1.enter and G2 cell within its gate; Firefox recorded by the user | `g1.metric.ts`; `assets/sp7c/*.json` |
| R5 within its bound, its population unchanged (re-read on quick and full when the surface code changes, §12.2: Task 45f); every other active part within its bounds | metrics; the lock |
| old saves: `caveSavedWorld`'s pocket dry until touched, then flowing; an SP7b-era save opens unchanged and is migrated once (D38); a settled SP7c save reloads with its permanent flows still permanent | in-process cases on the real handler and client (§12.5) |
| the smoke's sim step green; build, tests and full metrics green with SP7c's rows active | `npm run build && npm test && npm run test:metrics:full`; `node test/tools/uiSmoke.ts` |
| the master amendments pinned in 'master spec amendments (SP7c §16)'; every obligation of §20 placed | `npm test` (arch); §20 |
| the drain-pace review answered (§13.2) | Exit evidence |
| the production check, headful: Chrome by the agent under §12.3's conditions with the EC CPU-cap check first; Firefox by the user | Exit evidence |
| **the user's check** (§13.3) | the user's evaluation |

The exit commit says in `CLAUDE.md` and `README.md` that SP7c is implemented and awaits CI, the production check and the user's check. The commit after them sets SP7c complete ("docs: SP7c complete").

## 20. Where every obligation lands

Ids: the O-rows split the master's SP7c entry, M:2010-2017, into items; they are this spec's own ids. SP7b's §20 ids are written "SP7b-O43" and mapped below the table. "→ SP7e" means handed on by the user's split.

| id | obligation (source) | lands |
|---|---|---|
| O1 | the runtime fluid sim, edit-triggered, 20 TPS, rules from `fluidRules.ts` (M:2010, :2013, :2014) | SP7c §3-§4, water. Lava → SP7e |
| O2 | reactions obsidian, cobblestone, stone; `obsidian` appended (M:2010, :2013, :2014) | → SP7e (§16 item 3) |
| O3 | caps (M:2010, :2013) | water's cap 12 and the update cap (8,192 to start, set by measurement): SP7c §3.3, §4.2; lava's 14 → SP7e |
| O4 | sim distance, the SP7b setting (M:2010, :2013); bounding the sim with §4.8's 3 × 3 reason re-argued at RD (M:2014) | SP7c §5.2, §7; §16 item 11 |
| O5 | diffs and the trailer's ticks (M:2010, :2013, :2014) | SP7c §2.2, §8.1 |
| O6 | SP5c's paste, cut and move ticks and the 8k cap (M:2010, :2012, :2013, :2014) | → SP7e (§16 items 3, 22). The update cap itself: SP7c §4.2 |
| O7 | the ghost drawing fluids (M:2010, :2012, :2013, :2014) | → SP7e |
| O8 | the bench's flood scenario L15 (M:2010, :2013, :2014) | SP7c §12.3 |
| O9 | the current's push (M:2010, :2013, :2014) | → SP7e |
| O10 | the deliverable "break a lake rim and watch it drain" (M:2011) | SP7c's, extended (Goal; §16 item 2) |
| O11 | the single step is the SP7a spec §4.1's (M:2013) | SP7c §3.1 (`ruleOffers` unchanged) |
| O12 | drains, unsupported flow (M:2013) | SP7c §3.3 (recede), §3.4 (finite) |
| O13 | coalescing and the remesh throttle (M:2013) | SP7c §4.2, §5.3, §5.6 |
| O14 | F1's tick log, F2, F3 (M:2013, :2014) | SP7c §12.1 |
| O15 | truncated fronts wake only on an edit's update, bit 6 (M:2013, :2014) | SP7c §3.3, §3.4, §6.1; F3. Lava fronts → SP7e |
| O16 | buckets placing flowing water (M:2013) | SP7c §6.4, water. Lava → SP7e |
| O17 | policy B if A2 needed it / if ever needed (M:2013, :2014) | not needed (A2 met, M:1797); §16 item 14 |
| O18 | a pasted generated waterfall then flows (M:2013, :2014) | → SP7e (§17) |
| O19 | a larger flooded-cave review example, unless `floodedCeiling` serves (M:2013) | SP7c §13.1 `floodedCave`; cut-line item 2 |
| O20 | the runtime sim at 20 TPS with the 8k cap (M:2014) | SP7c §4 |
| O21 | permanent and finite water and draining lakes, with the user's decisions as the rules' brief (M:2014) | SP7c §2-§3 (water; caves by the connection search, lakes down to the gap: item 14). "Lava on the same model, slower" → SP7e |
| O22 | "Todo ok": the bucket's one full block (M:2014) | SP7c §6.4 |
| O23 | "Todo ok": thinnest layer 1/8 (M:2014) | SP7c §2.1, §3.4 |
| O24 | "Todo ok": the "lagos como Minecraft" option (M:2014) | → SP7e, to the backlog if SP7e grows (the user's) |
| O25 | "Todo ok": Minecraft's speeds (M:2014) | water: SP7c §3 (5 ticks). Lava (30) → SP7e |
| O26 | "Todo ok": undo that does not rewind moved water (M:2014) | SP7c §6.5 |
| O27 | the bucket, paste, cut and move ticks (M:2014) | bucket: SP7c §6.4; paste, cut, move → SP7e |
| O28 | DT1 with the sim's diffs and P1's tick p95 ≤ 4 ms (M:2014, :2015) | SP7c §12.1, §12.3 |
| O29 | SP7b's `referenceReveal` reusable for F1's tick log (M:2014) | SP7c §4.3, F1's `revealArrivalMismatch` (recorded) |
| O30 | how the reveal and the sim meet (M:2014) | SP7c §9 |
| O31 | owed: a reader serving current world fluid as "proto" (M:2014) | SP7c §3.1 |
| O32 | owed: a contact step (M:2014) | → SP7e; lava as block in SP7c (§3.7) |
| O33 | owed: a drain step (M:2014) | SP7c §3.3-§3.4 |
| O34 | owed: new sources from non-proto sources; a woken fixed point vs the settle's (M:2014; S7b:726) | SP7c §3.6 (identical for permanent water) |
| O35 | owed: caps 12 / 14 at runtime (M:2014) | 12: SP7c §3.3 (derived, kept); 14 → SP7e |
| O36 | owed: the tick encoding: column-local `packedPos`, cross-column tiebreak, `dueOffset` base, flush cadence against Firefox's 160 ms, trailer bytes in F2 (M:2014) | SP7c §4.1, §8.1, §5.5; D35 |
| O37 | owed: ticks and sim-written diffs after a terrain Apply or an older-generator open (M:2014) | SP7c §8.1, §8.3: ticks dropped (and the columns rewritten); sim-written entries stay at their coordinates, as every entry does |
| O38 | owed: relight budgets per tick, with `persist.flush` p99 2 ms on the shared worker (M:2014; SP7b critic B6) | SP7c §5.6, §4.2; `persist.flush.flood` (§5.5, §12.3); `floodEditVisibleP95` gated (§12.3) |
| O39 | owed: remesh granularity (M:2014) | SP7c §5.3 |
| O40 | owed: undo against moving water; whether sim changes enter history (M:2014) | SP7c §6.5 (they do not) |
| O41 | owed: old saves' dry pockets (M:2014) | SP7c §8.2 (dry until touched, the playback) |
| O42 | owed: generated contacts bursting into reactions at depth (M:2014) | → SP7e (§17) |
| O43 | owed: multiplayer stays out (M:2014) | both: Non-goals |
| O44 | SP7b-O43: unit tests for drains and reactions (M:2014) | drains: SP7c §12.5; reactions → SP7e |
| O45 | SP7b-O44: the HUD's sim TPS and tick ms (M:2014) | SP7c §12.4; cut-line item 1 (the figures; "+n deferred" stays, 3a) |
| O46 | R5's margin, re-read on a fluid-surface change (M:2014) | SP7c §12.2 (re-read in Task 45f: finite flat tops) |
| O47 | the CI reduction (M:2014; R46) | SP7c §1, first |
| O48 | the D31 note, spills animated (M:2014) | → SP11 (D32, §17) |
| O49 | the user's observation (1): a fall cut by a block flows again (M:2014) | SP7c §3.3; F1 `returnMismatch`; `springFall` link |
| O50 | the MVP line (M:2017) | → SP7e (§16 item 3) |
| O51 | the cut line: lava reactions beyond obsidian and cobblestone (M:2016) | → SP7e's entry (§16 item 3) |
| O52 | the Exit (M:2015) | SP7c §19 |

**SP7b's §20 rows handed to SP7c**, each to this table: SP7b-O2 (the contents) → O1-O9; SP7b-O3 (the deliverable) → O10; SP7b-O4 (Received from SP5c) → O6, approval IV; SP7b-O5 → O1; SP7b-O6 (drains) → O12, O33; SP7b-O7 (reactions) → O2; SP7b-O8 (caps) → O3, O35; SP7b-O9 (sim distance) → O4; SP7b-O10 (the trailer's ticks) → O5, O36; SP7b-O11 (coalescing, throttle) → O13; SP7b-O12 (paste ticks, 8k cap) → O6; SP7b-O13 (ghost) → O7; SP7b-O14 (L15, F1-F3) → O8, O14; SP7b-O15 (truncated fronts) → O15; SP7b-O16 (the current's push) → O9; SP7b-O17 (buckets) → O16; SP7b-O18 (policy B) → O17; SP7b-O19 (a pasted waterfall) → O18; SP7b-O23 (the larger flooded-cave example) → O19; SP7b-O26 (the cut line, receivers, SP12) → O51, §16 item 13; SP7b-O27 (the MVP line) → O50; SP7b-O28, -O33, -O34 (exit, DT1, P1) → O28, O52; SP7b-O30, -O31, -O32 (§4.11, §4.12, F rows) → §16 items 7, 10, 9; SP7b-O43 → O44; SP7b-O44 → O45; SP7b-O46 (SP7a §20's sim rows O8, O10, O11, O13-O16, O26, O42, O62-O64, O71, O73, O79, O80, O90-O92, as M:2013 carries them) → O1, O3-O6, O8, O11-O19, O21-O27 (O73's "drain and reactions" → O44; O80's policy B → O17; O13's MVP → O50); SP7b-O47 item 3 → O19; SP7b-B1 → O31-O34; SP7b-B2 → O35; SP7b-B4 → O36; SP7b-B5 → O37; SP7b-B6 → O38; SP7b-B7 → O39; SP7b-B9 → O40; SP7b-B10 → O41, O42; SP7b-B13 → O43; SP7b-B14 → O16; SP7b-Q2+ (the D31 stretch's note) → O48. The completeness test (§16) reads this paragraph too.

## 21. Lanes and process

### 21.1 Lanes (the user asked to reuse them, item 2)

The plan splits the work into three lanes, SP7a's pattern (its M and L lanes beside the main sequence):
- **Main lane:** the first commit, the fluid byte, the classifier with its connection search (Point 2 (b)), the rules with the drain map (Point 1 (a)), the tick engine, the shared writer, the plumbing, edits, the bucket, undo, the simulation distance, saves and Apply. This is the critical chain, and it holds every change to `test/thresholds.ts`, the thresholds lock, `STARTED_SPS` and `test/arch/masterSpec.test.ts`.
- **CI lane, from the first day** (after the first commit): §1's reduction. It touches only `liveness.ts`'s `u2()`, `params.metric.ts`, `.github/scripts/*`, `test/unit/shards.test.ts`, `fileCost.ts` and `ci.yml`, none of which the main lane touches. Its cold runs land before any sim metric does.
- **Metrics and HUD lane, once the engine's API is fixed** (after the tick engine's task): the scenario fixtures, `fluidSim.metric.ts`, DT1's part, the bench rows, L15, the HUD line, the review-link scans (`seaCave` and `farSeaCave` included, needed by the drain-pace review, §13.1-§13.2). Its threshold changes are handed to the main lane to land.

**The constraint:** heavy commands stay serialized. One metrics, bench or browser run at a time, under `flock` on the SDD lock and `systemd-run --user --scope -p MemoryMax=6G -p MemorySwapMax=512M`, with ≥ 6 GB free (the laptop's 15.7 GB is shared). Only editing, reading and light unit runs overlap, so the expected gain is about 20-30 % of wall time, not 3×. Lanes merge into `sp7c/water-sim` at checkpoints named in the plan.

### 21.2 Process

1. This spec's reviews, the Points answered by the user ("1a, 2b, 3a", 2026-12-05), approvals I-IV, and the user's approval.
2. The plan (writing-plans), with the lanes.
3. Subagent-driven execution.
4. The drain-pace review (§13.2) mid-SP.
5. The full-tier run, CI at the exit, the exit commit.
6. Merge to `main` after the user's go-ahead.
7. The production check: Chrome by the agent, after the EC CPU-cap check, AC online and the busy-loop clock samples; Firefox by the user.
8. The user's check (§13.3).
9. "docs: SP7c complete".

Every dispatch prompt forbids killing or touching processes the agent did not start.

## Exit evidence

(Filled during and at the exit, each lane inside its own subsection: the CI lane's cold runs and job tables; the main lane's records; the metrics lane's measurements.)

### CI at the start (Tasks 2-4)

**Task 2: U2's profile** (2026-12-05, the laptop pinned to CPUs 0-3 by `taskset -c 0-3`, as SP7b's 8a, under `systemd-run --scope -p MemoryMax=6G`; plain Node, `u2('42', null, onLeaf)` timing each leaf with `performance.now()`). Setup (the default base, the class and cave class columns) 17.9 s; the 213 leaves 126.4 s; the islands base 0.06 s; 144.3 s in all. Four witness searches are 97.4 s of the leaves: `springs.water.tries` 38.5 s, `caves.biomes.abyss.cMin` 32.8 s, `springs.island.tries` 14.7 s, `springs.lava.tries` 11.4 s; then `aquifer.lavaThreshold` 2.0 s, `caves.cheese.maxY` 1.9 s, `springs.lava.minFall` 1.8 s, `caves.noodles.minY` 1.7 s; 134 leaves take under 0.05 s. The five island leaves take 0.05 s together. The per-leaf seconds, rounded to 0.1 s (at least 0.1), are `U2_LEAF_COST` (`src/metrics/u2Costs.ts`); `u2PartLeaves(2)` splits them greedy longest-first into 69.4 s (part 0, 104 leaves) and 69.3 s (part 1, 109 leaves, the island leaves among them), each part paying the 17.9 s setup again.

**Task 2: the cold local simulation** (the same CPU set and scope, metrics-quick tier, `--maxWorkers=3`, `rm -rf test/.cache/regions` before each run, each run alone under the heavy lock). Projected CI job = local vitest × 1.69 (SP7b's local-to-CI factor, S7b:1748) + about 25 s; the line for a quick job is about 5:20 (local about 174 s).

| run | files | env | local vitest | projected job | room to 5:20 |
|---|---|---|---|---|---|
| `region-params`, part 0 | region, params | `METRICS_U2_PART=0/2` | 150.1 s | 4:39 | 41 s |
| `render`, part 1 | render, light, g1, stream, params | `METRICS_U2_PART=1/2` | 166.8 s | 5:07 | 13 s |
| `region` without U2 | region | — | 137.1 s | 4:17 | 63 s |
| `render` without U2 | render, light, g1, stream | — | 123.3 s | 3:53 | 87 s |
| the whole U2 | params | — | 140.7 s | 4:23 | — |

Check: `U2.leaves.0.json` ∪ `U2.leaves.1.json` equals `U2.leaves.json` (213 leaves, the same paths, `live`, `cls` and `via`); each part's U2 value 1 (104 of 104, 109 of 109). U2 adds 13 s to `region` and 44 s to `render`, against the 140.7 s it takes alone. **Decision:** both projected quick jobs are under about 5:20 (local 150.1 s and 166.8 s, under about 174 s), so Task 3 follows, with no Task 4a before the push; `render`'s part 1 has the least room (13 s projected). Task 2 simulated only the two shards that take U2's parts; that `render` is the quick shard with the most room for part 1 rests on SP7b's 8a (S7b:1748: U2 whole added to `render` +27 %, to `caves` +41 %, to `caves-biomes-persist` +36 %; the `surface-large` slices cannot take it, and `terrain-surface-default` and `caves-presets-edit-clipboard` already fill 3 workers with 3 files) (Task 2's review, minor 1; rulings R14).

**Task 3: the two cold runs** (`sp7c/lane-ci` at c7d2c30, `ci(sp7c): U2's two leaf ranges in region-params and render (spec §1)`; run 47483001286, attempts #1 and #2). `params.metric.ts` runs U2's leaf range 0/2 (104 leaves, and U4) in `region-params` and 1/2 (109 leaves, the island leaves among them) in `render`, through `METRICS_U2_PART`; the two env shards partition the file (`node .github/scripts/metricShards.mjs check`), so the job count stays 20 (`check` 1, `unit` 4, `metrics-fast` 4, `metrics-quick` 11; `changes`, `metrics-merge` and `ci-ok` beside). Both attempts were cold: every region-cache step of quick and fast (`region-params`, `render`, the three caves shards, fast `caves-clipboard` and fast `rest`; the other shards save no dump) logged "Cache not found", #1 on the branch's first push and #2 after the branch's seven `regions-*` caches were deleted. Wall = the first job's start to `ci-ok`'s end.

| job | #1 job | #1 vitest | #2 job | #2 vitest |
|---|---|---|---|---|
| `check` | 5:42 | 315 s | 3:59 | 214 s |
| `unit (heavy-a)` | 5:41 | 326 s | 4:32 | 252 s |
| `unit (heavy-b)` | 5:03 | 286 s | 2:58 | 165 s |
| `unit (liveness)` | 4:13 | 234 s | 3:00 | 168 s |
| `unit (rest)` | 5:15 | 298 s | 4:04 | 231 s |
| `metrics-fast (caves-clipboard)` | 3:14 | 176 s | 2:25 | 127 s |
| `metrics-fast (rest)` | 3:12 | 171 s | 3:37 | 202 s |
| `metrics-fast (surface)` | 4:05 | 225 s | 3:05 | 167 s |
| `metrics-fast (terrain)` | 4:17 | 233 s | 4:10 | 235 s |
| `metrics-quick (caves-biomes-persist)` | 4:49 | 263 s | 3:50 | 207 s |
| `metrics-quick (caves-presets-edit-clipboard)` | 3:35 | 191 s | 4:32 | 250 s |
| `metrics-quick (caves)` | 4:38 | 251 s | 3:30 | 192 s |
| `metrics-quick (region-params)` | 3:36 | 192 s | 4:25 | 244 s |
| `metrics-quick (render)` | 3:25 | 177 s | 3:33 | 181 s |
| `metrics-quick (rest)` | 2:14 | 118 s | 2:37 | 140 s |
| `metrics-quick (surface-large-slice-0)` | 3:18 | 177 s | 1:52 | 93 s |
| `metrics-quick (surface-large-slice-1)` | 1:57 | 98 s | 2:02 | 107 s |
| `metrics-quick (terrain-large-waterfalls-slice-0)` | 3:53 | 210 s | 3:20 | 175 s |
| `metrics-quick (terrain-large-waterfalls-slice-1)` | 3:58 | 213 s | 3:26 | 173 s |
| `metrics-quick (terrain-surface-default)` | 3:33 | 187 s | 3:27 | 190 s |
| `metrics-merge` | 0:12 | 2 s | 0:15 | 2 s |
| **wall** | **5:59** | | **5:06** | |

U2's parts: `params.metric.ts` 135.8 s and 172.6 s in `region-params` (part 0), 169.9 s and 174.5 s in `render` (part 1), against 288 s whole at SP7b's exit; `region-params` fell from 5:32 to 3:36 and 4:25, and `render` took part 1 at 3:25 and 3:33. No quick job passed about 5:20 (the longest 4:49 and 4:32). The pole of #1 was `check` (5:42, ending at 5:54) with `unit (heavy-a)` beside it (5:41), both over their about 5:38 line on that run's slow runners (every unit job 1:09-2:05 slower than on #2); #2's were `caves-presets-edit-clipboard` and `unit (heavy-a)` (4:32 each). Both cold walls of run 47483001286 are ≤ 6:00 with 20 jobs; the third cold run (below) is not. `test/harness/fileCost.ts`' metrics-quick `params` entry becomes the larger part's median over #1 and #2 (part 1, 172.2 s; was 198.1 s), and `noise`, quick `rest`'s longest file, is re-read from the same runs (128.7 s; was 177.3 s), so U2 still sorts first among quick `rest`'s files.

**Task 3: the third cold run** (run 47487553128, attempt 1, the push of f8714b4, `docs(sp7c): CI at the start measured (spec §1)`). It is cold too: that commit edits `test/harness/fileCost.ts`, so the region-cache key `hashFiles('src/**', 'test/harness/**', 'package-lock.json')` (`ci.yml:170`) changed (`850387f2…`, was `fe14…`), and all seven region-cache steps (quick `region-params`, `render`, `caves`, `caves-presets-edit-clipboard`, `caves-biomes-persist`; fast `caves-clipboard`, `rest`) logged "Cache not found", then "Cache saved". Its code is #1's and #2's but for the FILE_COST entries, which change no shard's file order. Wall = `changes`' start (06:10:37) to `ci-ok`'s end (06:16:40).

| job | #3 job | #3 vitest |
|---|---|---|
| `check` | 3:04 | 168 s |
| `unit (heavy-a)` | 5:47 | 329 s |
| `unit (heavy-b)` | 3:38 | 202 s |
| `unit (liveness)` | 5:27 | 302 s |
| `unit (rest)` | 3:10 | 175 s |
| `metrics-fast (caves-clipboard)` | 2:37 | 137 s |
| `metrics-fast (rest)` | 4:40 | 260 s |
| `metrics-fast (surface)` | 3:07 | 167 s |
| `metrics-fast (terrain)` | 2:20 | 125 s |
| `metrics-quick (caves-biomes-persist)` | 5:01 | 277 s |
| `metrics-quick (caves-presets-edit-clipboard)` | 4:36 | 252 s |
| `metrics-quick (caves)` | 4:35 | 254 s |
| `metrics-quick (region-params)` | 3:13 | 170 s |
| `metrics-quick (render)` | 3:56 | 212 s |
| `metrics-quick (rest)` | 3:05 | 154 s |
| `metrics-quick (surface-large-slice-0)` | 2:31 | 131 s |
| `metrics-quick (surface-large-slice-1)` | 2:33 | 134 s |
| `metrics-quick (terrain-large-waterfalls-slice-0)` | 3:26 | 180 s |
| `metrics-quick (terrain-large-waterfalls-slice-1)` | 3:04 | 166 s |
| `metrics-quick (terrain-surface-default)` | 4:28 | 248 s |
| `metrics-merge` | 0:26 | 1 s |
| **wall** | **6:03** | |

U2's parts: 116.8 s in `region-params` (beside `region.metric.ts` 168.8 s) and 192.4 s in `render` (beside light 176.3 s, render 174.9 s, stream 34.6 s); quick `rest`'s noise 153.5 s. No quick job passed about 5:20 (the longest `caves-biomes-persist` 5:01; `metrics-merge` ended at 5:37). The pole was `unit (heavy-a)`, 5:47 (vitest 329 s, `surfaceFuzz.test.ts` 265.9 s of it), ending at 5:55, with `unit (liveness)` 5:27 next: heavy-a read 5:41, 4:32 and 5:47 on the three cold runs, beside SP7b's 5:46, at or over its about 5:38 line on two of them. **Decision:** a cold wall past 6:00, so Task 4's trigger is met; the pole is `unit (heavy-a)`, not U2 nor terrain-large, so 4a and 4b do not apply and the lever is 4c (heavy-a's files re-placed by measured cost among the four unit shards, no job added; on `sp7c/water-sim` after MP1). Whether 4c runs now or later is the controller's ruling.

**Task 4c (on `sp7c/water-sim` after MP1, 2026-12-06).** Before it, two pushes of the main lane (e53ffcf, 29daab1) failed `unit (heavy-b)`: three tests on Task 18's lake-rim fixture passed the unit tier's 30 s timeout on the runner. Task 22b (8c32fd8) shrank that fixture to Task 36's 12 × 12 × 3 and shared it; its push ran cold (it changed `test/harness/`) and green, wall 5:29, the pole `unit (rest)` 5:13. 4c placed `relight` (mean 58 s over the four runs) out of `heavy-a`: first into `liveness` (f6034a2; cold run 47644714755 #1 5:27, #2 5:59, `liveness` the pole at 5:02 and 5:43 on a slow runner, `heavy-a` 3:11 and 3:10), then into `heavy-b`, which is bound by `cavesMetric` (49f2420; cold run 47647237074, all seven region caches missed on each attempt):

| job | #1 | #2 |
|---|---|---|
| `check` | 3:16 | 5:30 |
| `unit (heavy-a)` | 3:44 | 3:28 |
| `unit (heavy-b)` | 4:07 | 4:42 |
| `unit (liveness)` | 3:01 | 5:15 |
| `unit (rest)` | 3:12 | 5:18 |
| **wall** | **5:23** | **5:47** |

Both walls ≤ 6:00, so Task 4 ends; `heavy-a` is no longer the pole. On #2's slow runners `check`, `rest` and `liveness` each sit at 5:15-5:30, so Task 35's heavy-b projection and Task 49's exit runs watch them.

### Main lane (Tasks 5-35)

**The reader audit (Task 5, §2.2).** `grep -rn "fluid" src --include=*.ts` outside `src/gen/` and `src/sim/` (758 lines in 76 files, after Task 5's `fluid.ts`), with `grep -rn "& 255\|& 0xFF\|>> 4) & 3\|& 0x30\|& 48"` and `grep -rn "WATER_SOURCE\|LAVA_SOURCE\|NO_FLUID"` over the same tree. Every read that decides on a fluid byte goes through the accessors (`fluidType`, `fluidLevel`, `fluidFalling`, `fluidUnsettled`, `hasFluid`) or through `surfaceHeight`, `effOpacity`, `effEmit` and `fallBlocked`, which use them: the mesher (`src/mesh/fluid.ts`, `greedy.ts`, `boxes.ts`, `column.ts`), the X-ray key (`src/mesh/xray.ts:135`), light (`src/light/initial.ts`, `relight.ts`, `src/world/blocks/light.ts`), the eye (`eyeFluidAt`, `src/ui/world/frameStep.ts:184`), aim (`src/player/raycast.ts:188`), the bucket (`src/player/interaction.ts:171`, `:197`) and the inspector's and cross-section's colours (`src/ui/inspector/sliceModel.ts`, `src/ui/crossSection/voxels.ts`). The raw uses, each reading only bits 0-6 or comparing with 0, which bit 7 (set only on water, D16, D37) never changes:
- `src/player/walk.ts:211`, `:213`: `(f >> 4) & 3`, `fluidType`'s body inlined (pinned by `walk.test.ts`' bit-7 case);
- `src/world/store/section.ts:171`, `:174` (`computeMeta`'s `META_FLUID`): `& FLUID_TYPE_MASK` (0x30), `hasFluid` (pinned by `meshFluid.test.ts`' bit-7 case, whose flooded section is stored uniform);
- `src/light/initial.ts:172` (`anyLava`): bits 4-5 of each byte of a word, `fluidType(b) === FLUID_LAVA` (pinned by `fluidLight.test.ts`' bit-7 case);
- `src/render/reveal.ts:987`: `byte === NO_FLUID`, an early return, `!hasFluid(byte)` on every valid byte; the reveal answers the byte itself or `NO_FLUID`;
- `src/ui/world/bench.ts:627`, `:629`, `:632` (the bench's spot finder): `fluidAt(…) !== 0` and `=== 0`, `hasFluid` and `!hasFluid` on every valid byte.

Carried whole, not read: the edit values and `expect` words (`src/player/interaction.ts:78`, `:93`, `:187`, `src/ui/world/worldPage.ts:446`, `:1470`, `src/persist/saves.ts:288`, `src/ui/world/clipboard.ts:30`), which compare with the store exactly; the slice copies (`src/workers/sliceJob.ts:202`, `src/engine/workerPool.ts:789-846`), read through the accessors; the generated-fluid hashes (`src/metrics/region.ts:115`, `:149`; generation never sets bit 7); the store's channel storage; the spike's fill (`src/workers/protocol.ts:1186`). The refusals of bit 7 (`src/persist/diffCodec.ts:319`, `src/persist/clipboard.ts:92`, the history in `src/persist/saves.ts`, the validators in `src/workers/protocol.ts` and `src/engine/simClient.ts`) are D37's sites (Task 6). No reader needed a fix.

**§3.4 "At rest", reworded (Task 14, rulings R15).** Task 14's share rule (step 2) makes a touched generated spill run on where the settle left a voxel over falling water with a dry side that has room below, or a flow heading for a generated fall with dry sides beside it. Probed with the stepper at 572c5d62: walled flat, stair and ledge channels and a lone source on an open plane stay at rest with 0 writes; an open plateau, a filled shaft on open ground, a cliff onto an open plane and a lake spill down a half-slope staircase run on, with volume conserved. The rule is kept, as the user accepted on 2026-12-04 ("Al tocarlo seguirá bajando escalones hasta que se le acabe el agua"), and "At rest" now states these cases beside the capped front. No model, threshold or code change.

**§3.8's four-column cave and §10's split cave body, reworded (Task 18's review).** Opened at its far end (x 63, column 3, its 3 × 3 x 32 … 79), the cave's finite part drains to films inside that 3 × 3, while column 1 (x 16 … 31) lies beyond it, keeps the share's tilt and stays 8/8 beside the permanent part (x ≤ 15), so no permanent water enters (`fluidStep.test.ts`, "the four-column cave opened at its far end"). Opened at x 31, whose 3 × 3 reaches the permanent part's edge, the finite part drains and the settle's flow from the permanent part enters, levels 1 … 7 at x 16 … 22 ("the four-column cave opened where the drained part reaches the permanent part"). The map's 3 × 3 bound is the user's 1a and stays; §3.8 and §10 now state both cases. No model, threshold or code change.

**A2's permanence parts (Task 23, §2.3, §12.1; Spec correction 10).** The harness reference (`test/harness/permanenceRef.ts`, written without `src/sim/permanence.ts`) against the sim's classifier over each caves region's interior, on quick, one group at a time (`METRICS_CAVE_GROUPS`, `--maxWorkers=2`, 4 region workers), 2026-12-06:

| group | regions | `permanenceSpring` / `Sea` / `River` / `Tagged` | springs, sea + lake, river, tagged voxels | flow classes permanent, finite `[n, mismatch]` | `connectSearchAtBound` | `farSeaCaveShare` | runtime searches, most visits | `ms.permanence` summed ÷ 4 (largest region) | job wall |
|---|---|---|---|---|---|---|---|---|---|
| default | 6 | 0 / 0 / 0 / 0 | 0, 1,262,304, 50,480, 2,930,476 | [12,373, 0], [88,204, 0] | 0.163 | 0.046 | 2,737, 80,519 | 15.9 s (20.1 s) | 109 s |
| presets | 3 | 0 / 0 / 0 / 0 | 21, 931,805, 0, 949,380 | [3,922, 0], [47,413, 0] | 0.163 | 0.006 | 1,018, 73,418 | 7.7 s (14.6 s) | 71 s |
| biomes | 3 | 0 / 0 / 0 / 0 | 5, 5,244, 24,703, 1,221,320 | [4,573, 0], [54,603, 0] | 0.183 | 0 | 1,217, 92,945 | 6.3 s (9.9 s) | 92 s |

Each job's permanence pass is within §14's +10-30 s. The permanent-only settle runs over the sub-view around the permanent proto sources within one chunk of the interior (grown by 2 chunks, clipped to the interior grown by one), exact on the interior's water (checked against the whole-region settle on the three preset regions: 0 differing classes; 1.2-2.8× faster). `farSeaCaveShare` is pooled over each group's finite tagged voxels: default's 0.046 is 131,071 of its 2,853,809, every one of them in seed '1' default (−16, −16), where they are 131,071 of that region's 707,051 (0.185): voxels joined to the sea farther than their column's 3 × 3, the caves 2b lets drain.

**heavy-b's projection (Task 35, §14; rulings R19-R21).** heavy-b's 21 files in one local run on Task 35's tree (`npx vitest run --project unit <files> --maxWorkers=4` under the heavy lock, 2026-12-07, the CPU not capped: 20 threads P 2.5 / E 2.2 GHz at 59 °C, AC online): 124.3 s wall (vitest 123.9 s, 601 tests), × 1.69 → about 3:30 projected, under the 5:20 line, so no file is re-placed before MP3. The last CI reading is from before Task 29b (run 47695557126 on e0c3608: heavy-b 5:36, vitest 317.9 s, cavesMetric.test.ts 292.9 s its floor); the first CI run after Task 29b confirms the projection.

**Task 35c-35e (on `sp7c/water-sim`, 2026-12-08).** Run 47779837453 on 707faa8 read wall 6:37, with `unit (heavy-b)` at 6:21 (cavesMetric.test.ts 333 s of its 1,053 s summed). Locally, cavesMetric.test.ts spends about 78 s of its 101.6 s in its worker-threads describe and 22 s in its caves-biomes describe (the biome-region scan); the other 73 tests take about 3 s. Task 35c moved the caves-biomes describe verbatim to `cavesBiomes.test.ts` (86 tests unchanged, 79 + 7) and re-placed the unit files twice by the measured per-file means, simulated per shard (67db66f, 21e7a25):

| job | 67db66f #1 | #2 | 21e7a25 #1 | #2 |
|---|---|---|---|---|
| `check` | 4:07 | 3:59 | 4:23 | 4:33 |
| `unit (heavy-a)` | 5:22 | 3:45 | 4:08 | 3:09 |
| `unit (heavy-b)` | 2:49 | 4:48 | 5:31 | 5:28 |
| `unit (liveness)` | 4:50 | 3:24 | 3:43 | 6:26 |
| `unit (rest)` | 4:29 | 6:19 | 5:20 | 4:03 |
| **wall** | **6:16** | **6:51** | **5:46** | **6:54** |

The same files ran 1.6-1.8× slower on one attempt's runner than on the other's, and each attempt had one unit job past 5:20 (about 1,000 s summed on its slow runner). heavy-b read slow in 5 of 6 readings (`relight` 100-105 s there, 34-78 s in `liveness`). On slow runners heavy-a is floor-bound by surfaceFuzz.test.ts (278-282 s). The user chose (2026-12-08, rulings R27) a fifth unit shard, so CI runs 21 test jobs (`unit` 5) under the same 6:00 wall, and surfaceFuzz.test.ts split. Task 35d: surfaceFuzz.test.ts is one describe of 12 tests (106 s locally): its four fast-path fuzzes take 14, 29, 38 and 24 s, the other eight tests 0.7 s. The caveBiome and strata fuzz (38 s) moved verbatim to `surfaceFuzzCaves.test.ts` under the same describe title (12 tests unchanged, 11 + 1). The smaller part moved because the cost sequencer starts a file `FILE_COST` does not know after every known one. Each file was placed by its slowest reading over Task 35c's four attempts and runs 47695557126 and 47779837453, each shard simulated as three vitest workers in the sequencer's order plus 40 s setup (`rest` 65 s). The new `heavy-c` takes `sliceJob`, `terrainHeap`, `caveContinuity`, `livenessSp7aLava`, `relight`, `fluidSim`, `cavesBiomes`, `goldens.sp6b` and `surfaceFuzzCaves`; `simHandler` joins `heavy-a` and `goldens.sp7a` joins `liveness`. Projected on the slowest readings: `heavy-a` 5:07, `heavy-b` 5:07, `heavy-c` 5:08, `liveness` 5:06, `rest` 5:02 (3:48, 4:33, 3:52, 3:40, 3:58 on the medians). The slowest readings sum to 3,759 s, so no placement of five shards projects under about 4:56 on them.

Task 35d's two cold runs (run 47910475216 #1 and #2 on 5b5c6d0; the branch's first push, then `gh run rerun` after its seven `regions-*` caches were deleted; every region-cache step logged "Cache not found"):

| job | #1 | #2 |
|---|---|---|
| `check` | 3:14 | 5:32 |
| `unit (heavy-a)` | 5:02 | 4:16 |
| `unit (heavy-b)` | 2:35 | 3:54 |
| `unit (heavy-c)` | 4:48 | 2:43 |
| `unit (liveness)` | 4:38 | 4:37 |
| `unit (rest)` | 2:38 | 3:54 |
| the job that waited for a slot | `metrics-quick (terrain-surface-default)`: queued 156 s, started 2:46, 4:25 long, ended 7:11 | `metrics-fast (caves-clipboard)`: queued 163 s, started 2:51, 3:39 long, ended 6:30 |
| **wall** | **7:30** | **6:35** |

Every unit job read ≤ 5:20 on both runs (summed heavy-a 786 and 657 s, heavy-b 403 and 619 s, heavy-c 678 and 365 s, liveness 751 and 761 s, rest 367 and 544 s). Both walls are over 6:00 for another reason. GitHub's Free plan runs 20 jobs at once, so of the 21 test jobs one waits until the first job ends, about 2:35-2:45 in. In #1 the waiting job was a quick metrics job, and `metrics-merge` waited for it; in #2 it was a fast one. Without the wait, #1's last test job ended at 5:38 and #2's at 5:42 (`check`).

Task 35e (the user's choice of 2026-12-08, rulings R30): back to 20 jobs (four unit shards; Task 35d's fifth folded back, surfaceFuzz.test.ts's split kept), and the heaviest unit files made cheaper with no sample reduction, every case and assertion kept, no timeout raised and no gate changed. The cuts remove repeated work only:
- The liveness files other than `liveness.test.ts` read the two cave class columns as pinned (`pinnedCaves()`, `CAVE_PINS`), which `liveness.test.ts`' "each slot's column" searches (`caveColumn`, about 15 s locally) and now asserts equal to the pins; before, each file searched them again (twice in `livenessBands.test.ts` and `livenessSp6b.test.ts`).
- `src/metrics/liveness.ts` keeps one base hasher per base context (the cave columns' searches, the verdicts and the witness searches of one base share its stage output hashes), and runs a biome, springs, island springs or lava springs witness search once per (base, columns, leaf): a leaf's verdict (`leafLiveness`) and its own witness asked over the same columns read one search (the abyss's cMin 29 s locally, the springs' 2-5 s). Pure memos: the verdicts, the witnesses and their figures are unchanged (G).
- `cavesMetric.test.ts`' 1-worker and 4-worker runs start before its in-process side and measure beside it (the region cache is written atomically).
- `workerPool.test.ts` computes each line's single-worker slice once (4 pool sizes × 3 lines read 3 slices); `goldens.sp6b.test.ts` generates its window once for the mask and the hash and computes each golden once.

| file | local before | local after | ratio | slowest CI reading → projected |
|---|---|---|---|---|
| `cavesMetric` | 101.5 s (alone: 79.5 warm, 82.7 cold) | 87.6 s with the two runs side by side (alone, beside the in-process side: 69.5 warm, 53.6 cold) | 0.76 (the alone mean) | 260 → 198 s |
| `livenessCaveBiomes` | 97.0 | 42.8 | 0.44 | 205 → 91 |
| `livenessSp7aWater` | 71.4 | 48.2 | 0.67 | 148 → 100 |
| `livenessBands` | 53.8 | 15.3 | 0.28 | 115 → 33 |
| `liveness` | 47.9 | 38.8 | 0.81 | 97 → 78 |
| `livenessSp7aLava` | 38.7 | 19.9 | 0.51 | 91 → 47 |
| `livenessSp6b` | 42.2 | 2.6 | 0.06 | 83 → 5 |
| `livenessSp7aIsland` | 39.8 | 22.1 | 0.56 | 80 → 44 |
| `workerPool` | 34.8 | 25.2 | 0.72 | 77 → 56 |
| `livenessSp7a` | 32.4 | 10.9 | 0.34 | 67 → 23 |
| `goldens.sp6b` | 13.6 | 13.1 | 0.96 | 34 → 33 |

(Local: the eleven files in one run under the heavy lock, `--maxWorkers=4`, warm region cache, the tree before and after; 573 → 327 s.) Over the eight runs' slowest readings (47695557126, 47779837453, 47882375392 #1-#2, 47890072359 #1-#2, 47910475216 #1-#2; 35c's and 35d's splits applied to the earlier ones), the changed files scaled by their ratios, the unit files sum 3,301 s against 3,851 s (−14 %; medians 2,513 against 2,962 s, −15 %), short of the brief's −20 %: the other heavy files (surfaceFuzz's and surfaceFuzzCaves' fuzzes, sliceJob's 5,120 refreshed columns, relight's references, treeMutator's fuzz, terrainHeap's 1,000 columns) hold no repeated work. Placed as `unitShards.mjs` describes (each shard simulated as three vitest workers in the sequencer's order, setup 40 s, `rest` 65 s): `surfaceFuzz` to `heavy-b`, `sliceJob` and `terrainHeap` to `liveness`, `cavesBiomes` to `heavy-a`, `simHandler` from `rest` to `liveness`, `livenessBands` to `rest`. Projected on the slowest readings heavy-a 5:29, heavy-b 5:27, liveness 5:32, rest 5:37 (no four-shard placement under about 5:21 on them); on the medians 4:11, 4:28, 4:24, 4:22.

Task 35e's two cold runs (run 47958768427 #1 and #2 on 960545f; before the push the branch's seven `regions-*` caches were deleted, and before `gh run rerun` the seven #1 saved; `metrics-quick (region-params)` logged "Cache not found" on both):

| job | #1 | #2 |
|---|---|---|
| `check` | 3:14 | 4:31 |
| `unit (heavy-a)` | 3:13 | 3:42 |
| `unit (heavy-b)` | 3:58 | 4:19 |
| `unit (liveness)` | 2:17 | 2:20 |
| `unit (rest)` | 4:09 | 4:48 |
| jobs over 5:00 | none (the longest `metrics-quick (terrain-large-waterfalls-slice-0)` 4:51) | `metrics-quick (caves)` 5:13 |
| **wall** | **5:29** | **5:53** |

Both walls are under 6:00 with 20 jobs (none queued: every test job started at 0:11-0:13), and every unit job read ≤ 4:48. The unit files summed 2,105 and 2,329 s (35d's two runs: 2,985 and 2,947 s; heavy-a 496 and 550 s, heavy-b 658 and 718 s with surfaceFuzz 166 and 192 s its longest, liveness 355 and 356 s, rest 596 and 705 s). The changed files read 0.05-0.78 of their earlier median (the liveness files 0.05-0.56, cavesMetric 0.75, workerPool 0.78). #2's wall is set by `metrics-quick (caves)` 5:13 and `metrics-merge` after it, not by a unit job.

**The held tick with a resumable search (Task 40a, §2.3's first lever; rulings R34, R35).** Fired by Task 39 Step 4: `sim.classify` read p95 180 ms at cap 8,192 (57 ms without the bench's getter tracker), its first-touch ticks 94-569 ms. The classifier's connection search and rule 2 are resumable: `Permanence.prepare(cx, cz, budget)` spends at most `budget` visits on a column's search (a scan of its sections first: no tagged water, nothing to search), then its rule 2 (the flows scan and the fast path, the seed scan, the derivation in steps through `PermanentFlow.begin`/`run`, the marking), each neighbour search a tagged seed needs in turn, and keeps where it stopped (one search and one rule 2 in progress); `ready(cx, cz)` reads whether both ended. Each tick of the engine (`createFluidSim`'s `classes` and `searchBudget`, `SIM_SEARCH_VISITS` = 50,000 visits, about 2.2 ms here at 43 ns a visit) first prepares, ascending by colKey, the columns of its evaluated voxels' 3 × 3s (the due entries in key order up to the cap) and stops at the first still not ready: the tick is then **held** (`TickReport.held`), nothing popped or written, `simTick` unchanged, the loop's `effectiveTps` not counting it; the sim worker wires it (`simHandler.ts`, `prepare` in a read section of its own). Speed-ups that keep every class: the window's fluid and cave reads and rule 2's scans read the views' sections instead of the per-voxel store chain (R15's routed lever), and the seed scan's `feedsOut` reads the generated window's sections. Measured on this machine (Node 24, EC healthy, the bench's getter tracker off as R35 (2) rules; probe tree 4c620ec with Task 39's WIP): `sim.classify` per call p50 / p95 9.1 / 58.3 ms before, 4.1 / 10.4 ms after (its searches 2,635 → 377 ms over the 324 calls; the column samples, 1,141 ms, now dominate); the bench's `sim.tick` at cap 256 (1,200 timed calls from the breach, held ticks timed too) p50 / p95 / p99 / max 3.06 / 4.06 / 6.35 / 96.7 ms before (Task 39's tracker-off trial), 3.05 / 4.05 / 5.40 / 71.8 ms after, 44 held ticks (3.7 %, p50 2.3 ms, max 5.5 ms), the ticks without classifier work p99 5.03 ms. The 71.8 ms tick is not the classifier's: it is the stepper's first derivation of the breach's columns (`ensureDerived` → `sourcesOf`, the kept seed answers read through the store), Task 40c's. The tick log of F2's pinned flood (200 ticks from the breach at cap 8,192; 1,300 at cap 256) is identical before, after with the classifier unwired, after at `searchBudget` Infinity and after at 50,000 (sha256 over (simTick, x, y, z, prev, value): 296d4262fe949a53 and 37942b875c9cc550; the final DiffStore and ticks 966644b4ea7374a2 and a9e40d482c1e5a30): a held tick shifts no simTick, so the default budget's log keyed by simTick is the unbounded one's. `sim.tick`'s p99 stays above 4 ms at cap 256 without the classifier's work, the per-update cost Task 40c takes on (R35).

**The per-update cost at a low cap (Task 40c, §4.2, §3.3, §3.4 step 3; rulings R35, the user's "Acelerar el motor").** At cap 256, Task 39's profile of F2's flood put `finiteStep` at 60 % (the drain map's grid builds 30 %), the store reads 24 % and the re-keying of the ~2,700 deferred entries 17 %. Levers, each keeping every result (no rule, constant, cap or gate changed): (1) the deferral re-keys the due entries left at the cap in place (`deferDue`: their slots sifted down deepest first, Floyd's construction), leaving the heap as popping and pushing them again would, and the dedup table holds a handle per entry whose slot an array keeps, so a heap move writes no table; (2) the drain map keeps each voxel's `drainCell` bits per (column, layer) across ticks, read again from the next tick on once a write names the voxel, so a grid built again reads only the voxels written since, and a world staging its writes (the store's) gives a layer's start, generated and proto values at once (`startLayer`, `generatedLayer`, `protoFluidLayer`: the store's final sets without the staged writes are the tick's start, §4.3), the kept grids' lookups through a small direct-mapped cache; (3) the store-backed world stages a tick's writes in per-section arrays its held columns point to (no hashed key per read), the stepper reads the world directly (the engine wraps only its writes), a write's seed answers are found in its column's source list looked up once, a derivation visits only the source words holding a live bit, and a seed's class (a cached answer) is read before `feedsOut` (the same answer, every "no" kept as before); `hasRoom` reads its voxel once, `openWater` keeps its last column, and the parking check finds a proto without a read section of its own. Measured on this machine (Node 24, EC healthy before each trial, the bench's getter tracker off, held ticks timed; probe tree 4c620ec with Task 39's WIP, `src` ported): the bench's `sim.tick` at cap 256 (1,200 timed calls from the breach) p50 / p95 / p99 / max 3.05 / 4.05 / 5.40 / 71.8 and 3.23 / 4.36 / 5.57 / 80.1 ms before (Task 40a's two trials, 12.4 and 13.1 µs per update), 1.35 / 1.88 / 3.05 / 22.0 and 1.36 / 1.96 / 3.16 / 21.7 ms after (5.58 and 5.63 µs per update; ticks without classifier work p99 2.64 and 2.57 ms), under Task 39 Step 4's target 3.6 ms; the breach's first derivation, 72-80 ms before, reads 22 ms. Metrics mode (no profiler, 1,300 ticks from the breach): 13.1 → 5.9 µs per update, busy p50 / p95 / p99 3.24 / 4.26 / 5.33 → 1.39 / 1.71 / 3.23 ms. The tick log (sha256 over (simTick, x, y, z, prev, value)), its order without the simTick, and the final DiffStore and ticks are identical before and after at `searchBudget` Infinity on F2's pinned flood (cap 8,192 and 256, 200 ticks: 296d4262fe949a53 and 02d2543511379142; cap 256, 1,300 ticks: 37942b875c9cc550), its default-profile twin (8,192: 6bc583298a8c3a89; 256: 867586f90a9f80fa), the biomes ocean wall to rest (75 ticks, both caps: c0b4ffbbef2bd748) and the archipelago ocean wall (300 ticks; 8,192: c3a6a687f4d2687c; 256: 3d67590b57a0fd6c). Unit pins: the deferral against a sorted reference over 3,000 random schedules, the grids read through layers and kept bits against fresh voxel-by-voxel builds through 300 random writes, the layer reads against the voxel reads, and the flooded-cave breach over a world staging its writes and reading layers against the voxel-by-voxel run.

**Task 41b (on `sp7c/lane-ci3`, 2026-12-08).** Task 41's push (run 48134738565) read wall 6:13: `metrics-quick (region-params)` 5:20 and `metrics-fast (rest)` 5:53. In that run the 174.2 s test of quick `region.metric.ts` is DT1's mismatches part (SP3a-SP6a; 96.7 s on MP3's run 48106467555), not the sim part. DT1's sim test read 44.1 s on quick and 63.0 s on fast. Every test of the file ran about 1.8× slower than on MP3's run, and region (293.6 s) was the job's pole beside params (177.8 s). Fast `rest` (vitest 334.6 s) was bound by `persist.metric.ts` 264.7 s (170.2 on MP3's run), beside region 129.3, edit 112.0 and `fluidSim.metric.ts` 65.8. Fast fluidSim's FILE_COST 8.5 was Task 38's figure: since Task 39 lowered the cap to 256, F1's fixtures take 27.5 s alone, and the whole file 33.2 s. DT1's sim per run, measured locally on quick (alone, cold, a temporary timing log):

| run | before: total (generation + ticks) | after |
|---|---|---|
| spiral / 1 / cold | 5.45 s (5.04 + 0.41) | 5.50 |
| shuffled / 4 / cold | 2.18 (1.79 + 0.39) | 2.29 |
| shuffled / 4 / cache (a miss, writing the dump) | 2.29 (1.94 + 0.34) | 2.23 |
| spiral / 1 / cache (a hit) | 0.98 (0.61 + 0.37) | 0.91 |
| spiral / 1 / cold, saved and reloaded at tick 200 | 10.54 (5.11 + regeneration 4.97 + 0.46) | 5.32 (flush, regeneration, its ticks) |
| the test | 21.4 | 16.2 |

The flush took 1.3 ms and each `simStateHash` at most 1.2 ms. The changes keep every run, edit, tick, seed and gate, with no `src/` change:
- **The reloaded run shares its first stretch** (`runDt1SimReloaded`). It and spiral / 1 / cold generate the same region the same way (spiral, 1 thread, cold) and run the same edits and ticks up to tick 200. So one engine runs that stretch. It is saved, the region is regenerated with the decoded entries, and a fresh engine loads them and runs ticks 200-400. The first engine also runs its own ticks 200-400. The flush only takes the DiffStore's dirty set, which no tick and no hash reads, and reads the engine's ticks (`indexed()` is a cache), so spiral / 1 / cold is unchanged. It is still compared with the three runs that save nothing. Readings: `simDiffs` 0 on fast and quick, every hash `c958658635727aed`, 327 deferred ticks and 2 tick-only columns at the reload, `classifyParked` 0, all as Task 41 read them.
- **DT1's sim part moved to `test/metrics/dt1Sim.metric.ts`**, so it runs in a vitest worker of its own beside the region hashes. Its three tests are unchanged. It has its own worker bundle directory, `dt1SimWorkerDir`, because two files at once must not empty each other's build. Quick `region.metric.ts` reads 118.3 s locally (140.6 before).
- **Placement** (simulated locally: 4 CPUs (taskset), 3 vitest workers, cold region cache). The quick table is unchanged: `dt1Sim.metric.ts` runs in quick `rest` (160.1 → 174.5 s; slowest CI reading 3:44, projected 4:04), and `region-params` keeps region and params' part 0 (152.0 s; region's slowest reading less its sim test: 249.5 s, so the job projects to 4:34). Fast: `region.metric.ts` and `dt1Sim.metric.ts` join caves and clipboard as `caves-clipboard-dt1` (119.4 → 151.6 s; projected 4:23 by the caves' slowest reading, 190.5 s). `edit.metric.ts` joins terrain as `terrain-edit` (142.0 → 159.8 s; projected 3:08). `rest` keeps persist as its pole (188.2 → 149.6 s, persist 159.9 → 147.3 s; projected 4:26 by persist's slowest reading, 4:44 by the old shard's 1.78 ratio). FILE_COST takes run 48134738565's rows: quick region 249.5 and dt1Sim 44.1; fast persist 264.7, fluidSim 65.8, region 66.3 and dt1Sim 63.0.

Two cold runs, 48163686180 #1 and #2 on 020a8af8. #1 was the branch's first push; before #2's `gh run rerun`, the seven `regions-*` caches #1 saved were deleted, and every region-cache step of #2 logged "Cache not found". Both ran 20 test jobs, none queued:

| job | #1 | #2 |
|---|---|---|
| `metrics-quick (region-params)` | 4:25 | 2:45 |
| `metrics-quick (rest)` | 3:09 | 5:04 (noise 282.0 s, fluidSim 255.1 s, dt1Sim 46.2 s) |
| `metrics-fast (rest)` | 4:25 | 4:20 |
| `metrics-fast (caves-clipboard-dt1)` | 3:17 | 3:25 |
| `metrics-fast (terrain-edit)` | 3:29 | 3:28 |
| jobs over 4:30 | `unit (rest)` 5:16, `terrain-large-waterfalls-slice-1` 5:16 | `metrics-quick (caves)` 5:11, `check` 5:10, quick `rest` 5:04, `caves-presets-edit-clipboard` 5:00, `unit (rest)` 4:55, `render` 4:46 |
| **wall** | **5:48** | **5:51** |

Both walls are under 6:00 and every test job read ≤ 5:16. The DT1 sim test read 33.1 and 46.2 s on quick and 36.0 and 40.7 s on fast, against 44.1 and 63.0 s in Task 41's run.

### Measurements (Tasks 36-46)

**F1 (Task 36, §12.1, §3.8, approval I).** `test/metrics/fluidSim.metric.ts` over `test/harness/simScenarios.ts`' fixtures, each run on the tick engine (`createFluidSim`, the derivation cache on) to rest: the seeds and their 6 neighbours at tick 0, each edit step through `SimWorld.edit` (Task 29's rules) once the step before rests. The fixtures are array worlds, the same on every tier; 2026-12-06 at e0c3608 (`sp7c/lane-metrics`), the five parts parked at 'SP7e' (recorded, the test skipped until S1):

| tier | convergeTicks | tickLogDiffs | volumeDrift | returnMismatch | restTicks | revealArrivalMismatch (recorded) | file |
|---|---|---|---|---|---|---|---|
| fast | 35 | 0 | 0 | 0 | 8,235 | 0 | 10.0 s |
| quick | 35 | 0 | 0 | 0 | 8,235 | 0 | 9.8 s |

Every bound holds: `convergeTicks` 35 ≤ 40 (the lone source's 113 voxels and the spring's 49 each end as generated, their last write at tick 35); `restTicks` 8,235 ≤ 20,000. `volumeDrift` sums the lake rim, the bucket, the lake dent and the flooded cave, and the drained capped voxel (rulings R16: Task 15's edge, a drained finite-classified voxel the derivation gives back its generated byte; its 2 eighths taken, absorbed −2, back to 2). `returnMismatch` is the cut and uncut spring fall (0 voxels ≠ generated, 0 entries) plus the woken capped spring front (0 changed, 2 writes: its bit 6 cleared by the stone and set again by the break). `revealArrivalMismatch` compares with `roundsReplay`'s hops, which the file checks equal to SP7b's `referenceReveal` on the same spring (its proto in a plain store's region view; the 49 voxels of the half diamond, O29).

Per fixture (ticks to rest; finite eighths before → after; absorbed; edits): `loneSourcePlane` 40; `springPlane` 40; `springFallCut` 175; `cappedSpringFront` 20; `cappedLakeSpill` 655 (446 → 446; its front capped as generated, bit 6, stone placed past it and broken: the front shares on at the break's tick and the spill runs down the corridor); `feedingFlows` 15; `lakeRim` 2,880 (3,456 → 3,456); `lakeRimWide` 8,235 (17,280 → 17,280); `bucketPlain` 15 (0 → 8; edits +8); `lakeDent` 15 (1,296 → 1,288; edits −8); `floodedCave` 1,580 (2,048 → 2,048); `fourColumnCave` 1,190 (384 → 384); `lakeBySea` 55 (1,024 → 0; absorbed 1,024); `seaWallCave` 90; `springIntoDrainedLake` 50 (3,808 → 1,904; edits −1,904); `cappedVoxelDrained` 15 (2 → 2; absorbed −2; edits −2). The lake rim, its one rim voxel (30, 32, 24) broken, ends with no water above the gap's layer 32 and 144 eighths on it over the 144 voxels of the lake's footprint (1/8 each, the films of step 4); the wider lake ends with films of 1/8 inside the gap column's 3 × 3 (x ≤ 47) and the tilt 2 … 8 over x 48 … 54 beyond it.

**F3 (Task 37, §12.1, approval II, D36).** `test/metrics/fluidSim.metric.ts` over `test/harness/simScenarios.ts`: the idle parts on `idleStoreWorld`, the tier's first `default` caves region (seed '42', fast (−8, −8) 16 × 16, quick (−16, −16) 32 × 32) generated to 'L' and run on the store-backed engine (`createStoreSimAccess`, `createPermanence` with the generator's column sampler, the disc at the region's centre at simulation distance 4), 2,000 ticks with no edit, the interior being the region less its outer 2 rings of columns; the fronts on Task 36's `cappedSpringFront` and `cappedLakeSpill`, each woken by one click beside its front (`looseFluid`: the spring's by stone placed on its front's dry side, (13, 6, 0); the spill's by the corridor's wall beside its front broken, (12, 6, −1), so the spill runs on, rulings R23) and run until nothing is pending, the pending set read after every tick. 2026-12-07 at 4a7a333 (`sp7c/lane-metrics`, Task 37's fix round), the four parts parked at 'SP7e' (recorded, the test skipped until S1):

| tier | idleTicks | idleDiffEntries | idleUnsettledChanged | ticksOutsideFront | interior: unsettled / water voxels | idleChangedAll (recorded) | file |
|---|---|---|---|---|---|---|---|
| fast | 0 | 0 | 0 | 0 | 10 / 40,574 | 0 | 12.2 s |
| quick | 0 | 0 | 0 | 0 | 770 / 334,084 | 0 | 14.0 s |

Recorded on both tiers: `pendingAtLoad` 0; `restChanges` 0 (`lakeRim` unbroken, stone placed at (23, 32, 23), 6-7 blocks from the rim, at rest in 5 ticks); the coast window (`settleWindowAt` of `SETTLE_WINDOWS[0]`, (112, −182) 10 × 10: the sea, its spills, a spring, a flooded cave's border) 0 / 0 / 0 with `idleChangedAll` 0 over 3 unsettled and 69,720 water voxels of its 6 × 6 interior. The spring front runs 10 ticks (allowed 29 voxels: 25 for the front's water with the edited voxel and its 6 neighbours, plus the 4 of the front's 6 neighbours not among them, which the stone's clearing of the front's bit 6 schedules); the lake spill runs 705 ticks to rest and is the cascade §3.4 describes: 90 voxels changed, 40 corridor voxels past the front wetted, all 20 of the lake's top-layer voxels (x −3 … 0, z −2 … 2) drawn down, its water ending as thin 1/8 films (allowed 347: the end water's 7-voxel shell, the edited voxel's 6 neighbours, and each changed voxel with its 6 neighbours). History: before rulings R22 the literal sets of approval II read 8 (4 + 4), each a voxel the engine's scheduling rules tick (§3.3 rule 4, §6.1), none written; the user chose on 2026-12-07 to add those neighbours. Task 37's review then found the spill's first edit, stone at (13, 6, 0), left its front without room (5 ticks, nothing written, a trivial 0); with the waking edit R22's spill set read 335, every one a 6-neighbour of a voxel the run changed, and the user chose the same day to give the spill the spring's rule (rulings R23, D36). A mutation check in the file (an extra tick scheduled at (12, 6, 2), two voxels from the front across the corridor's wall and from everything either run changes) reads exactly that voxel outside on both fronts; a plain test asserts the spill edit wakes the cascade (more than 100 ticks, corridor wetted, lake drawn down).

**The permanent derivation's cost under a flood (Task 38a, rulings R26; main lane).** F2's pinned flooded cave (biomes `cave_heavy`, region (25, 1) 27 × 19, breach (688, −31, 176)), 200 ticks from the breach at cap 8,192, on this machine (Node 24; the EC not checked, BASE's figures matching Task 38's): at 21e7a25 a busy tick cost 940 ms p50 and 1,191 ms p95, 1,559 µs per update (24,690 updates over 40 busy ticks, 163 derivations), almost all of it in the derivation's seed filter and the drain map's grids reading the store voxel by voxel. After: 8.5 ms p50, 114 ms p95, 30.1 µs per update, with the same tick log and the same final DiffStore and pending ticks (hashed over 200 and 1,000 ticks, and over the default-profile twin and both ocean walls). The levers change no rule, each answer being the one a fresh read gives: (1) each proto source's seed answer (stands, feeds out, classifies permanent) is kept across ticks with the derivation cache and read again only where a write names the source or one of the 5 voxels `feedsOut` reads; (2) the drain map's grids are kept across ticks and built again only when a write changes a `drainCell` bit a grid reads (a path only where its search reaches it); (3) the store-backed world holds each column's sections for one tick's evaluation; (4) `openWater`'s answers are kept per column; (5) the tick's write lookups and the heap's dedup index are open-addressing tables instead of `Map`s keyed by doubles. The window's mean is dominated by three first-touch ticks (176, 112 and 130 ms: the classifier's connection searches and rule-2 derivations of the columns the flood enters, §2.3, which `sim.classify` measures apart); without them it reads 15.1 µs. Over 1,000 ticks it reads 8.6 µs (busy p95 60 ms at about 3,700 updates a tick); at cap 256 over 2,000 ticks, busy p50 3.1 ms, p95 4.3 ms, 13.5 µs per update. Task 39's `sim.tick` row measures the cap.

**F2 (Task 38, §12.1, Point 3 (a), D35, D39; rulings R26-R29).** `test/metrics/fluidSim.metric.ts` over `test/harness/simScenarios.ts`' floods, each on the store-backed engine (`floodRunOf`: the region generated to 'L', the permanence classifier, no disc), broken at its breach by a click and run until nothing is pending (`runFlood`, cap 8,192, at most `f2TickLimit(cap)` = ceil(60,000 · 8,192 / cap) ticks, 60,000 at this cap; rulings R33: the run keeps the shipping cap `SIM_MAX_UPDATES`, and its limit scales so a run at a lowered cap can still reach rest), the remesh throttle in Node (`remeshRing`, a 30 ms simulated MESH) fed every 2 ticks with the commits' dirty columns.

- **The scan** (Step 0, 2026-12-07 at 4a7a333): the quick tier's seed '42' caves regions, one group at a time (default (−16, −16), (16, −16), large_biomes (−16, −16); presets archipelago, amplified, floating_islands; biomes cave_heavy (−16, −16), (16, −16), the biome region), every water voxel classified by `createPermanence`. No lake borders a dry cave net of ≥ 100,000 voxels in any group (the large lakes, amplified 195,014 and floating_islands 121,334 voxels, have no rim voxel beside such a net); a flooded cave does in every group, so the lake-or-flooded-cave kind is a flooded cave, not the brief's spec-gap case. The largest of each kind: the flooded cave of 236,871 voxels in biomes `cave_heavy` (16, −16), broken at (688, −31, 176) into a 280,961-voxel net; the ocean wall at (429, 57, −80) into a 209,243-voxel net, same region (the archipelago's wall into 197,935 voxels next).
- **The pinned floods** (`WORST_FLOODS`), run to rest on 43ff8fd (Task 38a's engine, 098c5e9), 2026-12-08, the EC not capped (20 threads 2.42 GHz at 59 °C, AC online): the flooded cave on cx 25 … 54, cz 1 … 22 (its body's and net's columns plus 4 rings, widened past Task 38a's parked columns (43, 17) and (49, 9)) rests in 33,946 ticks, 38,865,776 updates, busy p50 / p95 / max 16.2 / 60.4 / 190 ms, 331 s alone (379 s inside the full-tier file), 57 columns touched, nothing parked and no touched column's 7 × 7 outside the region; the ocean wall rests in 75 ticks and 90 updates (Task 38a; busy p95 352 ms, its one first-touch tick over 15 busy ticks). **The heavier** is the flooded cave, as rulings R29 names it: the plan's rule, the larger busy p95, would pick the ocean wall on that one tick (`F2_FLOOD` is pinned by kind).
- **The quick tier's flood** (rulings R29, the user's choice of 2026-12-08): 27 further floods screened, each run alone on 4 pinned CPUs with a wall cap of 100-200 s. At rest: the archipelago's 93,806-voxel cave (615 ticks, 22,973 updates, 0.2 s: its breach sits near the top of the body), the archipelago's 89,732 (10,675 ticks, 2.75 M updates, 19.2 s), **the default group's 22,351-voxel cave of (16, −16) broken at (302, 14, 153) into a 262,632-voxel net (22,230 ticks, 7.5 M updates, 48.6 s)**, biomes' 24,982 (34,740 ticks, 16.1 M updates, 134.5 s), large_biomes' 19,518 (1,690 ticks, 77,603 updates), and four breaches above their body's water (5-20 ticks, 7-40 updates). Not at rest within the cap, each past 13 M updates: large_biomes 157,007 and 22,517; biomes 126,151, 97,701, 85,098, 26,643, 22,335, 20,267 and the biome region's 23,102 and 19,093; default 110,540, 84,457 and 21,425; amplified 68,440; floating_islands 65,537 and 46,647; archipelago 33,664; the archipelago's ocean wall (60,000 ticks, 9.9 M updates). The two other floods above 157,007 voxels (default 195,953, the worst flood's default-profile twin; biomes 202,341) were not run: each is larger than floods that did not rest. A cold local run of quick `rest` (its region cache removed, `taskset -c 0-3`, 3 workers; §1's method, local vitest × 1.69 + 25 s) with biomes' 24,982 read 216.2 s, `fluidSim.metric.ts` the pole at 214.8 s: 6:30 projected, past 5:20. With the default group's 22,351 it read 158.7 s, noise the pole at 158.4 s and `fluidSim.metric.ts` 127.3 s: **5:11 projected at × 1.8 plus setup** (rulings R33's provisional rule, the slow runners' reading; 4:53 at §1's × 1.69), so F2 stays in quick `rest` (no shard moved; `FILE_COST` fluidSim 127.3 s quick, 8.5 s fast). That flood is `F2_QUICK_FLOOD`, its region the body's columns plus 6 rings (the net spans the caves region), at rest with nothing parked and no touched column's 7 × 7 outside.

| tier | flood | ticks to rest | updates | updatesOverCap | diffBytesPerVoxel | remeshHz | trailerBytesPeak | pendingTicksPeak | deferredMax | storeFullDefers | trailerDropped | groups peak | file |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| quick | default 22,351 → 262,632 | 22,230 | 7,512,590 | 0 | 5.045 (42,411 B ÷ 8,407 voxels) | 5 | 26,208 | 4,397 | 0 | 0 | 0 | 31 | 127.3 s (cold `rest`) |
| full | biomes 236,871 → 280,961 | 33,946 | 38,865,776 | 0 | 5.045 (122,001 B ÷ 24,181 voxels) | 9 | 102,498 | 17,259 | 509 | 0 | 0 | 47 | 392 s |
| quick, cap 256 (Task 39, R33) | default 22,351 → 262,632 | 37,447 | 8,798,822 | 0 | 5.046 (42,908 B ÷ 8,504 voxels) | 10 | 18,528 | 3,110 | 1,830 | 0 | 0 | 13 | 76.0 s (warm) |
| full, cap 256 (Task 39, R33) | biomes 236,871 → 280,961 | 200,518 | 51,137,851 | 0 | 5.043 (121,058 B ÷ 24,006 voxels) | 10 | 28,602 | 4,839 | 3,559 | 0 | 0 | 18 | 369 s |

Recorded on both tiers: the lake rim drains in `drainSeconds` 144 (2,880 ticks) and leaves `drainResidue` 1 eighth per voxel of the gap's layer. Both breaches of `WORST_FLOODS` read solid, beside the body's water and the net's dry tagged air (full), and the quick flood's (quick). The voxels differing from generated equal the DiffStore's entries on both runs (a soft check in F2's `metricTest`, rulings R33). **`diffBytesPerVoxel` read 5.045 on both tiers, past the 5 first set:** every section the floods write is sparse (5 B per entry, `diffCodec.ts`; a section is dense only from 2,560 entries), so the whole records are 5 B per changed voxel plus their headers (0.9 %), and lower caps read the same (5.044, 5.046 and 5.049 at caps 512, 256 and 128 on the quick flood). Handed to the controller with these figures; the user chose on 2026-12-08 to keep D35's whole-record count and loosen the bound to ≤ 5.25 (rulings R32, the Threshold log), which both floods pass.

**P1: `sim.tick`, `sim.classify`, `persist.flush.flood` and the cap (Task 39, §12.3, §4.2, Point 3 (a); rulings R34-R36).** `test/bench/noise.bench.ts`' three rows, right after `paste.maxLit`, on `worstFlood('heavier')` (`F2_FLOOD`, biomes `cave_heavy`, region (25, 1) 30 × 22, breach (688, −31, 176)) wired as the sim worker wires it (the held tick's `classes`, rulings R36), the bench project with vitest's export-getter tracker off (rulings R35 (2), the Threshold log). `sim.tick` times the first 1,200 busy ticks from the breach (a tick with an update or held, §2.3; idle ticks untimed), first touches included; `persist.flush.flood` flushes the replayed flood at its peak of pending ticks. Every trial on this machine (i7-12700H, Node 24.21), 2026-12-08 over 1bf7c85 (Tasks 40a and 40c merged), each after its own EC check (AC online; 6 threads 4.10 GHz at 88-92 °C from 3 s, falling to 2.9-3.1 GHz at 60-62 °C by 12-15 s in the checks right after a bench, the power limit after the boost window, not the cap; 20 threads 2.30-2.45 GHz at 53-59 °C, as rulings R6's healthy reference) and a 1-minute load ≤ 1.5; every row ran once with its calibrations agreeing (0.637-0.638 ns).

- **The cap by measurement** (`SIM_BENCH_ONLY=1 SIM_MAX_UPDATES_TRY=<cap>`, halving from 8,192): `sim.tick` p50 / p95 / p99 / max in ms, the held ticks of the 1,200, µs per update, groups per commit p95 / peak (rulings R17), `persist.flush.flood` p99:

| cap | p50 | p95 | p99 | max | steady p99 | first-touch / held ticks | at the cap | µs per update | deferred max | groups p95 / peak | flush p99 |
|---|---|---|---|---|---|---|---|---|---|---|---|
| 8,192 | 18.97 | 31.24 | 32.36 | 33.68 | 32.22 | 67 / 81 (6.8 %) | 4.9 % | 3.96 | 509 | 41 / 45 | 1.72 |
| 4,096 | 13.85 | 16.22 | 17.42 | 23.11 | 17.02 | 56 / 73 (6.1 %) | 16.7 % | 4.10 | 412 | 24 / 28 | 1.16 |
| 2,048 | 7.38 | 9.07 | 9.62 | 22.47 | 9.44 | 47 / 63 (5.3 %) | 30.6 % | 4.21 | 516 | 17 / 23 | 1.22 |
| 1,024 | 4.31 | 5.00 | 5.94 | 22.24 | 5.29 | 33 / 49 (4.1 %) | 79.2 % | 4.45 | 3,750 | 14 / 18 | 1.13 |
| 512 | 2.24 | 2.91 | 4.13 | 22.70 | 3.50 | 30 / 48 (4.0 %) | 83.8 % | 4.84 | 3,714 | 10 / 13 | 0.71 |
| 512 (again) | 2.23 | 2.90 | 4.08 | 22.07 | 3.45 | 30 / 48 (4.0 %) | 83.8 % | 4.82 | 3,714 | 10 / 13 | 0.82 |
| **256** | 1.35 | 1.96 | **3.15** | 22.03 | 2.65 | 26 / 44 (3.7 %) | 91.1 % | 5.57 | 2,659 | 8 / 11 | 0.45 |

  512 misses by 0.13 and 0.08 ms (its steady ticks pass; the first touches, 4.1-6.4 ms beside one 22 ms tick, set its p99), so **`SIM_MAX_UPDATES` is 256**, the largest power of two whose p99 is ≤ 4 ms (§4.11 amendment, the Threshold log). The one 22-24 ms tick at every cap is the breach's first touch (the classifier's first searches over the body's columns, inside the held tick's budget); 1,200 calls put it above p99. `sim.classify`'s own p95 (10 ms) is above 4 ms; the plan's classify stop already ran its lever (Task 40a's held tick, rulings R35-R36), which bounds what a first touch adds to a tick (the timed ticks' first touches read 1.6-5.6 ms at 256).
- **The record** (`npm run bench:record`, 15:48, its EC check healthy): `sim.tick` p50 1.386, p95 1.879, p99 2.806, max 23.505 ms over 1,200 busy ticks (to tick 1,242; 26 first-touch ticks, 44 held, 91.1 % at the cap); `persist.flush.flood` p50 0.273, p99 0.497 ms at tick 1,234 (3,939 pending ticks over 9 columns, 8 with entries, 32,628 B encoded); `sim.classify` below. `assets/sp7c/sim-tick.json` holds the `sim.tick` record (cap 256). Every other row re-recorded with the tracker off; the largest moves are the rows whose code reads imported bindings in hot loops (`reveal.frame` ratio × 0.45, `paste.max` × 0.50, `reveal.table` × 0.59, `paste.maxLit` × 0.69).
- **The gated passes** (`npm run bench`, each after its EC check): three consecutive passes in three runs (15:55, 16:00, 16:05): `sim.tick` p99 2.702, 3.001, 3.001 ms (≤ 4), `persist.flush.flood` p99 0.567, 0.473, 0.494 ms (≤ 2), every row within its gate and +30 % of the baselines.
- **`sim.classify`** (324 interior columns holding water, a fresh classifier each, over the record and the passes): p50 3.9-4.0, p95 9.9-10.6, p99 17.3-17.6, max 19.5-20.9 ms; 465 searches, p95 2.7-2.8 ms, max 9.5-9.8 ms, visits p95 43,770, max 83,507; the derivation's pops max 0; the class cache 442,368 B per call at p95 and 565,248 B at most (18-23 column entries of 24,576 B); the generator context and sampler 0.40-0.60 ms and +0.5 MiB of heap. A fresh classifier rebuilds its 3 × 3's column samples on every call, which the worker's long-lived one keeps, so the row overstates a first touch's cost (Task 39's first attempt: samples 18 % of a call).
- **F2 at cap 256** (rulings R33; the table above): both floods rest within `f2TickLimit(256)` = 1,920,000 ticks, `updatesOverCap` 0, `diffBytesPerVoxel` 5.046 and 5.043 (≤ 5.25), `remeshHz` 10 (`SIM_REMESH_MS`' limit), nothing parked, no touched column's 7 × 7 outside. The cap changes the order of the evaluations and so the end state a little (8,504 and 24,006 changed voxels against 8,407 and 24,181). The quick flood rests in 37,447 ticks (31 min simulated) and 36.4 s of wall time (48.6 s at 8,192), its file 76.0 s warm, so its `rest` job's projection falls from 5:11 by about 20 s; MP3's cold CI runs decide (rulings R33). The full flood rests in 200,518 ticks: **2 h 47 min simulated at 20 TPS** (28 min at 8,192), 328 s of wall time; the price of the cap (D39). Busy p95 1.25 ms (quick) and 1.96 ms (full) over every busy tick to rest, held ticks included.
- **F1 and F3 at cap 256** (`npm test`'s fast tier, the quick file): F1 `convergeTicks` 35, `tickLogDiffs` 0, `volumeDrift` 0, `returnMismatch` 0, `restTicks` 8,178 (`lakeRimWide`; `floodedCave` 1,596 ticks, the other fixtures as above); F3 0, 0, 0, 0.
- **The worker's memory** (rulings R28 m4, R36). The drain maps keep their grids (4,608 B each, one per opening column and layer a search built) and voxel-bit rows (256 B per column layer a grid read) until a column is gone: after `sim.tick`'s 1,200 ticks at 256, 386 grids (1.78 MB) and 1,313 rows (0.34 MB); at 8,192, 934 grids (4.30 MB) and 3,213 rows (0.82 MB); F2's full flood at rest 1,303 grids (6.00 MB) and 3,892 rows (1.00 MB), its peak (nothing is freed while the columns stay), the quick flood's 569 grids (2.62 MB) and 1,444 rows (0.37 MB). Bounded by the touched area: about 130 KB per touched column at rest (7.00 MB over 53 columns). Task 39's first attempt read the whole flood to rest at 8,192 (heap 49 → 53 MiB, RSS 463 MiB at rest, flat after tick 6,000). The bench process reads RSS 570-1,210 MiB after its rows: two flood stores alive at once and the bench's other regions.

**DT1's `simDiffs` and `classifyParked` (Task 41, §12.1, §10).** `test/metrics/region.metric.ts`' `metricTest('DT1', ['simDiffs'])` over `runDt1Sim` (`test/harness/simScenarios.ts`): `DT1_SIM_REGION`, the 15 × 15 columns at (111, −183) centred on the coast window's water spring (column (118, −176)), seed '42', the default profile, up to 'L'; the engine as the sim worker wires it at `DT1_SIM_MAX_UPDATES` 64, its disc simulation distance 4 at the spring's column; `DT1_SIM_EDITS` from a scratch scan of the region at 31bcac78: tick 0 a stone rim broken between a closed flooded cave (finite) and a dry drop, tick 20 stone across the spring's outlet, tick 40 a bucket's 8/8 on land, tick 60 a sand block broken beside the sea, tick 120 the tick-20 stone broken, tick 198 stone in a dry voxel at lx 15 of (117, −179), its east neighbour holding no entry; 400 ticks; `simStateHash`. Five runs: spiral / 1 / cold, shuffled / 4 / cold, shuffled / 4 / cache, spiral / 1 / cache (a hit), spiral / 1 / cold saved and reloaded at tick 200 (the flush through a `MemoryKV`, the region regenerated with the decoded entries, a fresh engine loading the decoded ticks). On fast and quick (2026-12-08): `simDiffs` 0, every hash `c958658635727aed`; the reload carried 327 deferred ticks (`dueOffset` 1, due by tick 200 and not run: the cave's drain keeps more than the cap due) and 2 tick-only columns; `classifyParked` 0 (recorded, A2's: every column the disc's columns read is generated); the five runs 19.2-19.5 s locally (spiral / 1 / cold 5.4 s, the reload's 10.3-10.5 s with its regeneration). CI: the quick `region` file gains about 19.5 s locally (its file 130 s locally), ×1.69 about 33 s on `region-params`' 2:38 of cold run 48106467555, about 3:11, under the 5:20 line; `FILE_COST`'s `region` row is not re-measured (a CI median).
- **The region (a plan value changed).** The plan's 6 × 6 (Task 41's brief) was measured first: its tickable 4 × 4 held no sea (no "block broken beside the sea"), and no run was comparable with a cache hit: a region dump holds the region's columns, never the T and D rings a cold run also generates, so on a hit the edge columns' classifier parked (`classifyParked` 35) where a cold run read the rings (hashes `569a27e6eea5254f` against `5e6be1857c1ced51`). The region is therefore the disc with the 3 rings its columns' classifier reads (§2.3's 7 × 7), 15 × 15, generated the same cold and from a dump.
- **Found on the 6 × 6, fixed (Task 41's review, I-1):** its cold run saved and reloaded at tick 200 also differed (`894f2625956de724`): the tick-198 edit's ticks in columns inside the disc that could not tick (their 3 × 3 not ready) count down in the heap and park at their pop with delay 0 in a run that is not reloaded, while a reload parked them at load with their saved `dueOffset` (3), frozen until the column may tick, so the reloaded run resumed them up to their delay later. The 15 × 15 region holds no such column at tick 200. Fixed in `FluidSim` by §8.1's load rule as worded (a tick inside the disc with an offset ≥ 1 runs down in the heap again) and §7's column entering the disc (its ticks with a remaining delay run down, so a parked tick inside the disc holds 0), with two unit reload cases in `test/unit/fluidSim.test.ts`. A scratch DT1 run on a 6 × 6 at (114, −180) (the disc's edge columns unable to tick) read `21ac5054ab441355` uninterrupted and `029b7ab55e556c74` reloaded before the fix, `21ac5054ab441355` for both after it; the 15 × 15's hashes are unchanged (`c958658635727aed`).

**The review links (Task 45, §13.1, D14).** `docs/superpowers/specs/assets/sp7c/water.examples.json` (`SP7C_POSES`, `SP7C_ACTIONS` in `test/tools/uiSmoke.ts`), each pose from a scratch scan at 975000139c (never committed): the caves metric's quick regions of seed '42' (default (−16, −16), (16, −16), large_biomes (−16, −16), archipelago R(1, −2), amplified R(−5, −1), floating_islands R(−2, −1)) and eight more 32 × 32 regions (default (−16, 16), (16, 16), (−48, −16), (48, −16); floating_islands (0, −24), (−32, 8); amplified (−56, 8), (−24, −24)), each generated to 'L' and its water classified by `createPermanence`; per link a candidate voxel and an eye: a dry voxel with its 3 × 3 × 3 dry, seeing the action's voxel (and a second target where the file names one) on a clear line, facing them. Each link opens a fresh world at RD 12 and replays its action through the edit path (`__wiTest.edit`), each edit `afterS` seconds after the first; the cave links' shots use night vision.

| link | profile | link | action | shots |
|---|---|---|---|---|
| `lakeRim` | default | `/?at=-313,-26&y=144.5&yaw=352.9&pitch=-68.0&rd=12#eyJwYXRjaCI6e30sInByb2ZpbGUiOiJkZWZhdWx0Iiwic2VlZCI6IjQyIiwidiI6MSwidmlldyI6eyJicHAiOjY0LCJsYXllciI6ImJpb21lIiwieCI6MCwieiI6MH19` | air at (−313, 131, −27), 0 s | `review-lake-rim-0s.png`, `review-lake-rim-15s.png`, `review-lake-rim-60s.png`, `review-lake-rim-180s.png` |
| `springFall` | amplified | `/?at=-632,-100&y=99.5&yaw=301.4&pitch=-9.5&rd=12#eyJwYXRjaCI6e30sInByb2ZpbGUiOiJhbXBsaWZpZWQiLCJzZWVkIjoiNDIiLCJ2IjoxLCJ2aWV3Ijp7ImJwcCI6NjQsImxheWVyIjoiYmlvbWUiLCJ4IjowLCJ6IjowfX0` | stone at (−653, 105, −113), 0 s; air at (−653, 105, −113), 20 s | `review-spring-fall-5s.png`, `review-spring-fall-25s.png`, `review-spring-fall-45s.png` |
| `floodedCave` | default | `/?at=180,-1&y=-4.5&yaw=75.0&pitch=-8.1&rd=12#eyJwYXRjaCI6e30sInByb2ZpbGUiOiJkZWZhdWx0Iiwic2VlZCI6IjQyIiwidiI6MSwidmlldyI6eyJicHAiOjY0LCJsYXllciI6ImJpb21lIiwieCI6MCwieiI6MH19` | air at (187, −6, −1), 0 s | `review-flooded-cave-0s.png`, `review-flooded-cave-60s.png` |
| `seaIntoCave` | archipelago | `/?at=-23,-494&y=55.5&yaw=56.6&pitch=0.0&rd=12#eyJwYXRjaCI6e30sInByb2ZpbGUiOiJhcmNoaXBlbGFnbyIsInNlZWQiOiI0MiIsInYiOjEsInZpZXciOnsiYnBwIjo2NCwibGF5ZXIiOiJiaW9tZSIsIngiOjAsInoiOjB9fQ` | air at (−17, 55, −496), 0 s | `review-sea-into-cave-0s.png`, `review-sea-into-cave-10s.png` |
| `bucketPlain` | floating_islands | `/?at=-246,33&y=126.5&yaw=151.4&pitch=-41.3&rd=12#eyJwYXRjaCI6e30sInByb2ZpbGUiOiJmbG9hdGluZ19pc2xhbmRzIiwic2VlZCI6IjQyIiwidiI6MSwidmlldyI6eyJicHAiOjY0LCJsYXllciI6ImJpb21lIiwieCI6MCwieiI6MH19` | a full bucket (144) at (−243, 121, 40), 0 s; air at (−243, 120, 37), 0 s | `review-bucket-plain-0s.png`, `review-bucket-plain-10s.png` |
| `seaCave` | default | `/?at=-130,494&y=42.5&yaw=151.6&pitch=-28.0&rd=12#eyJwYXRjaCI6e30sInByb2ZpbGUiOiJkZWZhdWx0Iiwic2VlZCI6IjQyIiwidiI6MSwidmlldyI6eyJicHAiOjY0LCJsYXllciI6ImJpb21lIiwieCI6MCwieiI6MH19` | air at (−130, 42, 504), 0 s | `review-sea-cave-0s.png`, `review-sea-cave-60s.png` |
| `farSeaCave` | default | `/?at=-81,578&y=-39.5&yaw=345.0&pitch=15.9&rd=12#eyJwYXRjaCI6e30sInByb2ZpbGUiOiJkZWZhdWx0Iiwic2VlZCI6IjQyIiwidiI6MSwidmlldyI6eyJicHAiOjY0LCJsYXllciI6ImJpb21lIiwieCI6MCwieiI6MH19` | air at (−81, −38, 571), 0 s | `review-far-sea-cave-0s.png`, `review-far-sea-cave-60s.png` |
| `lakeBySea` | amplified | `/?at=-645,-105&y=99.5&yaw=5.2&pitch=-77.5&rd=12#eyJwYXRjaCI6e30sInByb2ZpbGUiOiJhbXBsaWZpZWQiLCJzZWVkIjoiNDIiLCJ2IjoxLCJ2aWV3Ijp7ImJwcCI6NjQsImxheWVyIjoiYmlvbWUiLCJ4IjowLCJ6IjowfX0` | none | `review-lake-by-sea.png` |

- **How `lakeRim` was chosen.** L15's pose is a flooded cave, not a lake rim (rulings R42: on seed '42' no lake borders a dry cave net), so `lakeRim` is its own scan: a solid voxel with a lake voxel (finite, mostly untagged) on one horizontal side and dry air on another, the whole lake inside that voxel's column's 3 × 3 (Point 1 (a)'s bound, so the lake drains down to the gap), ranked by the lake voxels at or above it. Every lake of 40 … 20,000 voxels in those regions (7,633 down to 66) is sealed by ground at least 2 thick; only two ponds feeding spills down cliffs have a rim with dry air beside it, and the larger (464 voxels) opens only into a cave pocket of 167 voxels. The link is the other: an 89-voxel lake on the default profile, a pond of 38 voxels at y 137 in a cliff's pocket and its spill stepping down the face, broken at (−313, 131, −27) beside the spill, 6 below the pond, with dry air over a drop beyond it (75 of its voxels at or above the gap), seen from above the cliff.
- **`floodedCave`** is L15's flood (rulings R42): the closed flooded cave def110k, 110,540 finite voxels in its region, its rim (187, −6, −1) opened into the dry net of 481,822 voxels, the eye 7.1 blocks away in that net (L15's own eye stands 30 blocks off for its loop).
- **Cut-line item 2: not taken.** Measured at 975000139c: SP7b's `floodedCeiling` voxel (188, 23, −146) lies in a closed flooded body of 11,350 finite voxels (SP7b counted only its 63-voxel open pocket), larger than `floodedUnderSea`'s (SP7a's component of 1,021 voxels; at this head its voxel (189, 38, −134) is permanent cave water, a sea-joined component of 69), so `floodedCeiling` would serve. The larger link exists anyway as L15's flood, at no cost (110,540 voxels, larger than `floodedCeiling`'s 11,350), so `floodedCave` is that flood and nothing moves to SP7e.
- **`springFall`** is SP7b's `waterfall1` at its eye; the stone goes into the outlet (−653, 105, −113) (flowing water beside the spring (−653, 105, −114), the fall under it from y 104 to 85, all permanent at this head), so the whole fall pulls back, and is broken 20 s later.
- **The smoke's `sim` step and the shots' clock** (Task 45's fix round, 2026-12-09, headless SwiftShader, the EC check healthy): the smoke is green (640/640; every terrain Apply settles again since the page lifts the sim disc's holds over the refill, §5.2); at `lakeRim` at RD 4 the rim's break replied `ok`, a `ticked` post with changes followed in 394 ms and the HUD read `sim 2.5 TPS · tick p95 21.6 ms · 7 upd` 0.4 s after the break, a reading that spans the idle time before it: a scratch driver read 20 ticks per second of wall clock (`__wiTest.simTicks()`) for 40 s after the same break in a fresh page at RD 12. The shots are timed on each link's simulated clock (`simSecondsAt`: the sim's ticks at 20 per second, jumping ahead once no tick has come for 20 s, the water at rest), so each name states its simulated time at any pace: `lakeRim` 15 s at 301 ticks, at rest after 1,126 ticks (56 s) for its 60 s and 180 s frames; `springFall` 5, 25 and 45 s at 104, 502 and 904 ticks; `floodedCave` and `farSeaCave` 60 s at 1,205 and 1,200 ticks; `seaIntoCave` and `bucketPlain` at rest after 123 and 63 ticks; `seaCave`'s break moves nothing (0 ticks: beside the rim stands falling water, which does not spread sideways; the first pose, re-scanned by Task 45c, below). The four cave links' yaws are turned 15-30° off the scan's facing: from an eye on a voxel corner an axis-aligned yaw split the frame at its centre line (rock faces in the eye's plane drawn edge-on, or a rock wall beside water seen through to the open sea), not a renderer fault. **`springFall` did not return in the page; resolved by Task 45b** (2026-12-09, headless SwiftShader, the EC check healthy): the page's sim did return it (read from the shared store, the outlet holds its generated 17 and the fall column y 104 … 78 its falling 24 again 140 ticks after the break, as the engine run gives at rest), but the picture never showed it. The spring's column was remeshed about 8 times a second by a flood the cut fall had touched (256 updates a tick, up to ~3,500 deferred), and each sim MESH was staged over the previous payload while that one was still uploading. Every stage restarted the swap's upload, and the upload pump serves the nearest column first within 2 ms or 32 rows a frame, so this column, not the nearest of the flood's columns, finished no upload: in the 29 s after the break its 174 stages were each replaced after about 1 of its 34 rows had uploaded, and it was last shown 13 s after the stone. Since Task 45b a sim MESH waits while its column's last payload still uploads (§5.3). The re-shot `review-spring-fall-45s.png` shows the fall back as generated; at 25 s (100 ticks after the break) the fall is whole in the store but not yet drawn, since on SwiftShader the spring's column, served after the nearer flood columns, was shown again only every few seconds (9 payloads in 37 s, against about 4 a second for the nearer flood column (−41, −7)).
- **`seaCave` re-scanned (Task 45c, rulings R46, the user's "Buscar otra" at the drain-pace review's stop, 2026-12-09).** The first `seaCave` (air at (94, 60, 427)) moved nothing when opened: falling water stood beside its rim, and falling water does not spread sideways. A scratch scan at c883a1ed (never committed) over the default profile's (−16, −16), (16, −16), (−16, 16), (16, 16), (−48, −16) and (48, −16) 32 × 32 regions listed every solid voxel with a resting water source (fluid byte 16: level 0, not falling) on one horizontal side and dry dark air on another side or below: of 10,446 such rims, 61 stand beside cave-tagged water classified permanent by `createPermanence` (and 4 beside untagged permanent water), all in the (−16, 16) region; the other five regions' 8,822 rims all stand beside finite water. Of the 60 of those 61 whose dry air opens into at least 30 dry voxels, 23 kept at least 3 blocks apart were each broken (a click, `looseFluid`) on a fresh store-backed engine (`floodRunOf`, the cap 256) and run until nothing was pending; ranked by the voxels newly wet with the body unchanged, every change inside the rim column's 3 × 3 and an eye framing the rim, the source and the new water, the top three were the rims (−130, 42, 504) (34 voxels newly wet, 226 eighths, at rest 98 ticks after the break, 188 updates), (−127, 43, 504) (18 voxels, 101 eighths, 92 ticks) and (−125, 41, 505) (17 voxels, 90 eighths, 92 ticks), each with no water voxel of the body lost and nothing changed outside the 3 × 3. The link is the first: a stone rim between a resting source (−130, 42, 505) of a flooded cave's water (its tagged body of 5,674 voxels from y 32 to 63, every one permanent, 5,661 of them inside the rim column's 3 × 3, where it touches the sea's untagged water) and the dry cave beside it; opened, the water runs out through the gap and falls 5 blocks down the cave's floor (x −130 … −127, y 37 … 42, z 495 … 504) while the body stays full. The eye stands 10 blocks north in the dry cave at (−129.5, 42.5, 494.5), yaw 151.6 (15° off the scan's facing, Task 45's I-3 lesson), pitch −28, the rim, the source and 31 of the 33 new water voxels it sees in view. In the page (the smoke's `--shots` run, headless SwiftShader, the EC check healthy, 872/872) the break replied `ok` and the water was at rest after 98 ticks, as in the engine run: `review-sea-cave-0s.png` shows the opened gap with the body's water behind it, `review-sea-cave-60s.png` the water run out of the gap and down the cave's floor toward the eye, the body still full behind it.

**The drain-pace review (Task 46).** The user's review of §13.2 (D20; Points 1 (a), 2 (b); rulings R46-R47), 2026-12-09, on the controller's `vite preview` of c883a1e: the links `lakeRim` (the rim block to break named), `seaCave` (opened, stays full) and `farSeaCave` (opened, drains: Point 2 (b)) of "The review links (Task 45)" above, as they stood at c883a1e, `springFall` (the stone placed in the outlet and broken, after Task 45b's fix), `lakeRim`'s shots and these figures. `seaCave` was then the first rim (air at (94, 60, 427)), which moved nothing when opened; the table's `seaCave` row now holds Task 45c's re-scanned rim (c28ea8b), which goes to the user at Task 51 (§13.3).

- **`drainSeconds`** 144 s (2,880 ticks) for the lake-rim fixture's 432 blocks of volume (3,456 eighths), against §3.4's estimate of 4-8 minutes per 1,000 blocks through a 1-block hole, which scales to 1.7-3.5 minutes for 432 blocks (the figure as sent). That scaling overstates what passes the hole: only the layers at or above the gap leave (D1), and the rim is broken on the lake's top layer (y 32, 144 voxels), so after the films about 126 blocks pass it, for which §3.4's estimate gives about 0.5-1 minute; and `drainSeconds` runs to the whole fixture's rest, the valley's settling included. So the measured 2.4 minutes is slower than §3.4's estimate scaled to the gap layer; the user judged the pace in-world (below).
- **`drainResidue`** 1 eighth per voxel of the gap's layer (D2's thin layers, D1's films).
- **`farSeaCaveShare`** 0.046 / 0.006 / 0 and **`connectSearchAtBound`** 0.163 / 0.163 / 0.183 (default / presets / biomes, "A2's permanence parts (Task 23)" above).
- **The page's pond:** `lakeRim` (the 89-voxel pond, rulings R44) at rest after 1,126 ticks (56 s simulated) in the page.
- **Also sent** (the controller's message with the links, 2026-12-09): `springFall`'s cut fall draining its lake at the cap (256 updates a tick, about 3,500 deferred after 2 minutes) and D39's price of the cap (the worst flood rests in 2 h 47 min simulated at 256, against 28 min at 8,192; "+n deferred" on about 91 % of busy ticks at a flood's start; rulings R37); the far column's draw lag (a far flood column is drawn after the nearer ones, seconds late on SwiftShader, Task 45b; measured on the GPU at Task 44); `bucketPlain`'s take written as plain air by the smoke's hook, not through the bucket's take path (D6; Task 45's m-4).
- **The levers** named (none of them moved before the answer): the share's lead 2 (faster or slower spreading), the search's reach 4 (how far water looks for a drop), the map's step `FLUID_MAP_STEP` 1 (the ripple's speed); the 3 × 3 bound is the user's 1a and does not move.

**The first answers (the stop, 2026-12-09).** The pace: "Aún no lo he visto" (the review stayed open, nothing tuned). `lakeRim`: "Vale la charca" (the recommended option: the 89-voxel pond and its spill stay; rulings R44 (4)'s option (a) is final). `seaCave`: "Buscar otra" (the first `seaCave` moved nothing when opened: re-scanned by Task 45c, rulings R49, "`seaCave` re-scanned" above).

**The review (2026-12-09), the user's words verbatim** (the screenshots described in brackets):

> "Parece que a menudo quedan restos de agua tras drenar un depósito o charca, ¿bug o derivado de decisiones tomadas anteriormente? [2 screenshots: lakeRim's terraces with shallow pools]
> Confirmo que los drenajes funcionan, aunque las animaciones parecen glitchearse un poco. [2 screenshots: farSeaCave, HUD sim 19-20 TPS, tick p95 13.0-29.8 ms, 242 upd]
> El ritmo parece correcto. Si pongo un bloque debajo cortando la corriente y luego lo vuelvo a quitar también me parece correcto el comportamiento actual. Si la física del agua se vuelve demasiado compleja, estoy dispuesto a simplificar un poco, no persigo el máximo realismo"

**The follow-up answers (2026-12-09).**

- **The residues after a drain:** by design, D2 ("Thin layers stay") and D1's films on a drained lake's floor, not a bug. The user chose "Evaporación en SP7e" (the recommended option): SP7c closes with D2 as it is, and the evaporation of resting thin water (1/8-2/8), counted as evaporated so conservation stays exact, is handed to SP7e (§17).
- **The glitches in `farSeaCave`:** "Parpadeos o huecos, Formas raras": Task 45d (systematic debugging, after Task 46). The HUD's tick p95 13.0-29.8 ms in the screenshots was read in the user's Firefox while Task 45c's test runs loaded the machine (17 heavy processes): not a measurement; Task 44 measures the flood's frame and tick cost clean.
- **The remark** "no persigo el máximo realismo": recorded for SP7d's and SP7e's design (§17).

**Outcome: no tuning.** "El ritmo parece correcto", and the cut-and-restore behaviour (a block placed under the stream, then removed) "también me parece correcto": the pace reads well, so the share's lead 2, the search's reach 4 and `FLUID_MAP_STEP` 1 stay, §3.4 "Pace" is unchanged, the lake-rim shots stand as taken and the Threshold log gains no line.

**Finite water's flat tops (Task 45f, rulings R55: the user's B1 trial, "Formas raras: probaremos B1", 2026-12-10).** D15 as amended (§2.1, §2.2, §12.2): a finite voxel not drawn full draws a flat top at its own n/9, and the higher of two water neighbours whose tops differ on their shared edge draws a side strip down to the lower one, so a draining body draws stepped layers instead of Task 45d's F2 wedges and triangles. Figures at ab4ac2a:
- **R5** (§12.2): quick 0.2643 (12,704 top quads over 48,059 faces), full 0.2880 (18,216 over 63,259), both as before against the 0.30 bound; generated water carries no bit 7 (a hash pin of R1's scene and a flooded section meshed at d8f45c1). The goldens are unchanged (G, 68 observations, `git diff --exit-code HEAD -- test/goldens.json` empty).
- **Quads on F2's quick flood** (`F2_QUICK_FLOOD` breached, cap 256; the water quads of the columns holding finite water, meshed as they stand against the same store with bit 7 cleared, which is d8f45c1's drawing): tick 200, 6 columns, 423 finite voxels: 722 against 450; tick 1,000, 15 columns, 2,137 voxels: 2,571 against 1,724; tick 3,000, 18 columns, 2,746 voxels: 2,590 against 1,674 (+55 %, +1,832 triangles). The strips of the steps add them (1,051 against 2 at tick 3,000); the flat tops merge more (848 top quads against 978); full sides and down faces are unchanged (663 against 666, 28 and 28).
- **The smoke** with `--shots` (headless SwiftShader, the EC check healthy): 872/872. Against the committed SP7c frames only those where finite water shows changed: `review-flooded-cave-60s.png` (7,979 pixels; the wedge around the fall now steps), `review-lake-rim-15s.png` (1,110), `review-bucket-plain-0s.png` (862), `review-spring-fall-25s.png` (225), `review-lake-rim-60s.png` and `-180s.png` (4 and 6), `review-bucket-plain-10s.png` (9; pixels differing by more than 24 levels); in `farSeaCave`'s, `seaCave`'s, `seaIntoCave`'s and `lakeBySea`'s frames and the other SP7c frames no pixel differs by more than 24 levels. The committed frames are not re-taken while B1 is a trial.
- **The user's judgment** of the trial in-world follows (the controller's preview, with Task 45g's flicker measurements); B1 is kept or reverted on the user's word (its code and tests in one commit, this wording in another). Kept (2026-12-10, rulings R59): "De momento me quedo con B1, ahora está mejor, aunque no descarto seguir iterando en un futuro"; M:336 and §16 item 8 name the mesher's finite tops (Task 47), and the stale SP7c review frames are re-taken with `--shots` (Tasks 48-49).

**The 5-tick grid and the step's single commit (Task 45h, rulings R56, R58, R59: the user's O2, "Vamos a probar con 02", 2026-12-10).** Task 45d's flicker (F1 of its report: the cap's spillover mixed the 5 phases, and the page drew states that lasted a tick) is fixed as Task 45g's prototype "O2-lite" measured it, in production: every water evaluation and every edit schedules at the next grid tick (§3.4 step 5), a step's writes are staged over its spillover ticks and committed once (§4.2), a message that must not meet staged writes waits for the step's commit (the autosave's timer flush, a backup, a `view`; Task 45h's review I1) or closes the step first (an edit batch, a hide, close or leave flush, a `simPause`), and the trailer's `dueOffset` counts from the last grid tick (R-b, §8.1), so a reload resumes on the grid's phase. `SIM_MAX_UPDATES` 256 and every pace constant are unchanged; no gate moved. Figures at the task's HEAD, the EC check healthy before the bench (AC online; 20 threads P 2.36-2.40 / E 2.17-2.20 GHz at 55-56 °C, PL1):
- **P1 `sim.tick`** (`SIM_BENCH_ONLY=1 SIM_TICK_OUT=1 npm run bench`, the record `assets/sp7c/sim-tick.json` rewritten): p50 1.080, p95 1.897, p99 3.130, max 22.632 ms over 1,200 busy ticks (25 first-touch ticks, 43 held, 93.3 % at the cap; steady p95 1.712, p99 2.608 ms; groups per commit p95 12, peak 18), against 1.386, 1.879, 2.806, 23.505 ms (26 first-touch ticks) at 70843bd's record: the gate (p95 ≤ 4 ms, read through p99) holds with 0.87 ms to spare, the step's single commit landing in its closing tick. `persist.flush.flood` p99 0.451 ms (≤ 2 ms).
- **F2** (quick, cap 256, `F2_QUICK_FLOOD`): `updatesOverCap` 0, `diffBytesPerVoxel` 5.044 (42,447 B ÷ 8,415 voxels; ≤ 5.25), `remeshHz` 5 (10 before: a column changes once per step, at most 4 times a second), `tickP95Ms` 1.897 (the record above; ≤ 4). Recorded: rest in 37,136 ticks (37,447 before, −0.8 %; 8,696,012 updates), `deferredMax` 2,870, `pendingTicksPeak` 3,126, `trailerBytesPeak` 18,540, groups peak 19 (13 before: a step's writes commit together), busy p95 1.63 ms over every busy tick to rest; the lake rim's `drainSeconds` 144 and `drainResidue` 1 as before.
- **F1** (quick): `convergeTicks` 35, `tickLogDiffs` 0, `volumeDrift` 0, `returnMismatch` 0, `restTicks` 8,235 (`lakeRimWide`; 8,178 at cap 256 before, 8,235 uncapped: its steps now fit their ticks, so the capped run is the uncapped one); `revealArrivalMismatch` 0 (arrival as `referenceReveal`'s rounds × 5 ticks). F3 0, 0, 0, 0.
- **DT1** (quick): `simDiffs` 0 over the five runs (hash `919912d4e424e033`), the reload at tick 200 carrying 571 deferred ticks and 2 tick-only columns, `classifyParked` 0. The last scripted edit moves from tick 198 to tick 200: an edit at 198 is due at the grid tick 200 and runs before the save, which would leave no tick-only column.
- **The engine measure** (Task 45d's `farSeaCave` box, cap 256, 2,400 ticks; a scratch copy of Task 45g's recorder, not committed): states lasting less than a step 2.7 %, all whole-step states whose commit moved by a tick between two steps; states starting and ending inside a step 0.0 % (37.1 % before, 26.1 % with the grid alone); water held under 5 ticks then air 30 events (1,086 before). The box equals the cap-8,192 run's at all 502 step ends of the run, and Task 45g's O2-lite prototype's at every tick.
- **The smoke** with `--shots` (headless SwiftShader, the EC check healthy before it): 872/872, every sim shot on time (rulings R54's lateness check: at most 1.05 s late, `floodedCave` at 60 s; `lakeRim` at rest after 1,104 ticks). Against Task 45f's frames (the same B1 drawing, before the grid) only frames taken while finite water moves differ, by the grid's timing (an edit's first evaluation waits up to 4 ticks for the grid, and a step shows at its commit): `review-flooded-cave-60s.png` 2,816 pixels (luminance difference over 24), `review-spring-fall-25s.png` 214, `review-lake-rim-15s.png` 147; `farSeaCave`'s 60 s frame and `bucketPlain`'s 0 s frame none. The committed SP7c frames are re-taken at Task 48/49 (rulings R59).

**L15 on the Iris Xe in Chrome; G1's flood parts gated (Task 44, resumed as Tasks 44c and 44e; rulings R52-R55, R59-R60, R62-R67).** Every Chrome cell is re-measured on 2383a76c (Task 44d's flood-start window and Task 48b's first `simResume` at the reveal included, on Task 45h's 5-tick grid and Task 45f's flat finite tops; the build also carries Task 44e's pre-sized `busySince`, its only runtime change) into `assets/sp7c/`, 2026-12-11 15:28-16:33, by `npm run measure:chrome -- … --gpu iris --skip-build` after `npm run build`. The user confirmed the GPU conditions ("Volvemos: dejo la pantalla encendida y sin bloquear. Verifica y sigue con las tareas", rulings R66), and each run re-checked them read-only first: PRIME on-demand, only eDP-1 connected at 1920×1080@240.001, the session unlocked, AC online. Before each run the EC check was healthy: 6 threads at 4.10 GHz at 5, 10 and 14 s; 20 threads at 3.76-3.78 GHz for 10 s, then the PL1 settle of 2.84-2.90 GHz (P 3.0-3.1, E 2.6 GHz) at 57-63 °C. Each run started at a 1-minute load ≤ 1.0 (0.82-1.00) with the package at 38-44 °C (hottest zone 40-45 °C) and nothing else running; the machine had booted at 15:14. Chrome ran native Wayland, fullscreen 1920×1080 @ 1, on Mesa Iris Xe (ADL GT2), with a cold shader cache. Each bench and flight file reads `displayIntervalMs` 4.165; the enter file records the pacing probe only, `paceProbeMs` 4.200, as SP7b's enter file does. The pacing probe's median was 4.200 ms in every run (p5 4.100, p95 4.200-4.300). The load rose to 2.2-3.5 during each bench run, 1.6 during the flight and 4.5 during the enter run, as in every SP7b and Task 44 cell. The runs, in order: bench1 (recorded), bench2, w4 (recorded), flight, enter, then bench3, bench2's repeat under the SP7b rule R12 (below), the committed bench cell (rulings R67). Every run exited 0; its log, exit code, raw file and the runner scripts are kept outside the repository (never committed).

| run (role) | started | load / package / hottest zone at the start | pacing probe median (p5 / p95), ms | `displayIntervalMs` | load after |
|---|---|---|---|---|---|
| bench1 (recorded, file not committed) | 15:30 | 0.85 / 38 °C / 40 °C | 4.200 (4.100 / 4.300) | 4.165 | 3.45 |
| bench2 (recorded, file not committed; repeated as bench3, R12) | 15:44 | 1.00 / 44 °C / 45 °C | 4.200 (4.100 / 4.200) | 4.165 | 3.24 |
| w4 (committed, recorded: never gated) | 15:59 | 0.93 / 43 °C / 42 °C | 4.200 (4.100 / 4.200) | 4.165 | 2.17 |
| flight (committed) | 16:12 | 0.84 / 41 °C / 43 °C | 4.200 (4.100 / 4.200) | 4.165 | 1.55 |
| enter (committed) | 16:17 | 0.82 / 42 °C / 43 °C | 4.200 (4.100 / 4.200) | — (`paceProbeMs` 4.200) | 4.47 |
| bench3 (committed bench cell) | 16:23 | 0.83 / 41 °C / 42 °C | 4.200 (4.100 / 4.300) | 4.165 | 3.10 |

The committed cells against SP7b's:

| part (gate) | `assets/sp7c` | `assets/sp7b` |
|---|---|---|
| G1 mediumStaticP95 (16.7) / DrawCalls (100) / MainP95 (6) | 4.165 / 18 / 1.33 | 4.165 / 18 / 1.345 |
| G1.streaming p95 / over33 (0) / draw / mainP95 / fill4w ms (6,000) / gpuMB (150) | 4.165 / 0 / 16 / 2.755 / 5,457 / 141.4 | 4.165 / 0 / 16 / 2.82 / 5,516 / 141.0 |
| G1.live p95 / over33 / gpuMB | 4.165 / 0 / 117.5 | 4.165 / 0 / 117.0 |
| G1.enter enterRatio (≤ 1.10) | 1.020 | 1.010 |
| G1.caves p95 / over33 / mainP95 | 4.165 / 0 / 1.40 | 4.165 / 0 / 1.58 |
| G1.xray p95 / over33 / mainP95 / gpuMB / draw / toggle | 4.165 / 0 / 1.61 / 131.0 / 8 / 4.165 | 4.165 / 0 / 1.71 / 130.9 / 8 / 4.165 |
| G1.water fancyGpuMs (1.2) / fancyP95 / toggleMax (33) / underP95 | 0.306 / 4.165 / 4.165 / 4.165 | 0.321 / 4.165 / 4.165 / 4.165 |
| G1.reveal p95 / over33 / mainP95 / gpuMB | 4.165 / 0 / 2.77 / 121.9 | 4.165 / 0 / 2.94 / 121.9 |
| G2 editVisibleP95 (50) | 25.4 | 25.3 |
| G2.flush over33Added / p95Added / editVisibleAdded / replyDuringFlushP95 | 0 / 0 / -0.37 / 1.88 | 0 / 0 / -0.51 / 2.99 |
| G2.paste pasteOver33 / sweepOver33 / p95Added / houseVisibleP95 / maxVisibleMax | 0 / 0 / 0 / 146.7 / 397.0 | 0 / 0 / 0 / 140.2 / 396.7 |
| **G1.flood** floodP95 (16.7) / floodOver33 (0) / floodMainP95 (6) / floodTickP95 (4) / floodEditVisibleP95 (50) | **4.165 / 0 / 2.005 / 3.14 / 12.675** | (new) |

- **The idle-main frames and the SP7b rule R12 (rulings R67).** bench2, the run Task 44e's brief named for the cell, has two frames over 33 ms in L4 besides L0's first hover frame (54.1 ms, kept out by the SP7b rulings R12a): frame 15,590, 149.9 ms with the main thread at 2.34 ms (the frame before 2.11 ms), right after a 1.75 MB RegionBatch `create`, and frame 16,451, 154.1 ms with main 1.74 ms (before 1.01 ms). So its `stream.over33` reads 2 and the SP4b-leg structural-frame check fails 10 of g1.metric's 14 tests (`G1.flood` among them, by that shared check). bench1, recorded, has nine frames of 146-162 ms besides L0's 79.1 ms (L1, L4, L7, L11, L12 ×3, L14, L15), each with its own main thread at 0.61-2.59 ms. They are of three kinds: three meet R12's letter below (L12's frames 62,856 and 78,283 and L15's 136,901: main 0.61-1.86 ms, the frame before 1.08-1.41 ms), and L1's and L11's have the same signature with their own main thread just over it (2.41 and 2.04 ms); three follow a 156-161 ms main-thread task in the frame before (L4, L7 and L12's frame 64,743), so they are not R12's signature; and L14's 162.4 ms frame is the X-ray map open (bench1's `xrayMapOpenMaxMs`), as w4's below. The idle-main ones are the frames the SP7b spec records as a sporadic compositor/GPU stall. The controller applies the user's SP7b rule R12 (2) to SP7c's cells, which re-measure the same OS and stream legs: a frame over 33 ms whose main thread is ≤ 2 ms (the frame before ≤ 6 ms) makes the run be repeated once, and it counts as a gate failure only if the repeat shows it again. bench2's frame 16,451 has that signature; frame 15,590's 2.34 ms is just over R12's letter (2 % of a 150 ms frame), the same signature in substance. The repeat, bench3, is clean: L0's 54.1 ms hover frame is its only frame over 33 ms, and g1.metric passes 14 of 14 with it. bench3 is the committed bench cell; bench1 and bench2 are recorded. w4 has L0's 50.0 ms frame and L14's 166.6 ms X-ray map open (the frame before's main thread 165.0 ms; `xrayMapOpenMaxMs`, outside the gated figures). Task 44c's bench1 had five frames over 33 ms besides L0's (146-167 ms in L1, L3, L11 and L12, main 1.28-3.77 ms; 33.3 ms in L14) and its bench2 none.
- **L15, four runs** (bench1 / bench2 / w4 recorded, bench3 committed): `floodTickP95` 3.060 / 2.680 / 3.065 / 3.140 ms over 264 / 264 / 264 / 255 busy ticks counted from the flood's start (each tick's age at its post, `busyAgoMs`, Task 44d), 41 of them held in each. `floodTickWindowP95Max` (recorded) 8.735 / 7.870 / 7.850 / 7.370: the first-touch derivation tick Task 44b named. `floodP95` 4.165 in all four. `floodOver33` 1 / 0 / 0 / 0: bench1's is one 149.9 ms idle-main frame (main 0.61 ms, the frame before 1.08 ms). `floodMainP95` 2.095 / 1.960 / 2.005 / 2.005 ms. `floodEditVisibleP95` 12.71 / 8.635 / 8.70 / 12.675 ms. `floodRemeshHzMax` 6 / 5 / 6 / 6, `simDropped` 0 / 0 / 2 / 0, `posts` 75 / 73 / 76 / 73, `deferredMax` 1,178 / 1,166 / 1,180 / 1,108, `clicksRefused` 1. L15's `trianglesMax` is 448,821 / 450,379 / 448,101 / 452,767, its frame maximum 149.9 / 12.5 / 8.33 / 8.33 ms and its main-thread maximum 8.88 / 8.23 / 6.94 / 7.63 ms.
- **`deferredMax`'s meaning.** It is the most updates one step deferred: a post follows each step's commit and shows that step's peak (rulings R59 (f)), and a quiet or nothing-due tick ends the since-post window, its values kept (rulings R62, R65), so no post carries an earlier leg's backlog. One case reads low: when a post's timer spans two steps (a step closed early by an edit's `closeStep`, its post delayed by the timer), the post shows the later step's peak, not the larger of the two. At `SIM_POST_MS` 100 and the 250 ms grid a post normally follows each commit, so L15's recorded figure is unaffected in practice.
- **The tick reading (c).** Task 44's runs on 70843bd read 8.595-9.635 ms by the largest 2 s window. Task 44b's per-tick data gave 2.95 ms over the whole flood. On 2383a76c the whole flood reads 2.68-3.14 ms, the committed 3.14 with 0.86 ms to spare, and the window figure 7.37-8.74 ms. Task 44c's 2.18-2.66 ms on 3ed46a38 was diluted by 106 of L12's busy ticks (below, rulings R62), which estimated ~3.0-3.1 ms clean.
- **What moved against SP7b** (every move within its gate): `enterRatio` 1.010 → 1.020 (Task 44c: 1.034). `waterFancyGpuMs` 0.321 → 0.306 (0.123 / 0.040 / 0.117 / 0.306 across the four bench-route runs: a GPU-timer spread between runs, under its 1.2 bound either way). G2.flush's recorded `flushCommitP95Ms` 2.20 → 1.89 (2.64 / 3.41 / 2.55 / 1.89 across the four runs; Task 44c: 4.00). G2.paste's `houseVisibleP95` 140.2 → 146.7. The X-ray toggle's longest frame reads 4.165 in all four runs (Task 44c's committed cell 8.33): that figure is one missed vsync (8.33 ms = two 4.165 intervals) from run to run, not an SP7c move; the committed `xray.rd12.toggleMaxMs` reads 8.33 / 8.33 (sp6a, w4), 8.33 / 4.165 (sp6b), 8.33 / 8.33 (sp7a), 4.165 / 4.165 / 4.165 (sp7b, sim-rd), and Task 44c's runs 4.165 / 8.33 / 4.165. `stream.over33` reads 2 / 2 / 0 / 0: bench1's and bench2's idle-main frames (above).
- **L15's flood under the 5-tick grid** (recorded): the grid commits a step once, so the posts fall from 150 to 73-76 (≤ 4 a second), `floodRemeshHzMax` from 10 to 5-6, and `simDropped` from 15-22 to 0-2. The busy ticks from the flood's start are 255-264, against 262 in Task 44's runs. `deferredMax` reads 1,108-1,180, against 77 in Task 44's. Task 44c's replay of the same flood in Node on 3ed46a38 (store-backed engine, 400 ticks, scratch) defers up to 1,166 by its last tick, against 43 before the grid: a step's rest now joins the next step. bench2 reads exactly 1,166.
- **Task 44c's `deferredMax` 83,995 and 370 busy ticks (rulings R62; fixed by Task 44d).** A counting artifact, not an engine defect. 83,995 was L12's (the paste leg's) backlog about 225 s earlier, carried into L15's first post: 45h made `deferred` the most since the last post, and the bench posts no `ticked` between L12 and the flood. The same stale carry put 106 of L12's cheap busy ticks into L15's (370 = 264 + 106), which diluted the gated `floodTickP95` (2.655 recorded). Task 44d ends the since-post window at a quiet or nothing-due tick and gives each busy tick its age at the post (`busyAgoMs`); the page keeps those at or after the flood's start. No drain slowed: 45h's evaluations on the same 400 flood ticks rose 4.9 %, F2's rest moved −0.8 %.
- **History:** Task 44's BLOCKED runs on 70843bd (`floodTickP95` 8.595 / 9.635 / 8.830 by the window reading; every other cell within its gate), Task 44b's instrumented run (whole-flood busy-tick p95 2.95 ms; the 8.845 ms window figure is one first-touch tick) and Task 44c's cells on 3ed46a38, 2026-12-10 (`G1.flood` 4.165 / 0 / 1.985 / 2.655 / 8.79, its tick figure over the 370 busy ticks above; every other cell within its gate, `enterRatio` 1.034, the X-ray toggle 8.33) are superseded by these cells. Task 44's and 44b's files were never committed; Task 44c's were (07613e33), and these replace them.
- **Firefox (Step 3): skipped.** Task 50 Step 3 takes the user's `?bench=medium` Firefox run (`bench-iris-firefox.json`), an exit check in Task 49.

### The obligations audit (Task 47)

Each §20 row and each SP7b row handed to SP7c, with the commits that placed it (`git log --oneline 393fbdd..HEAD`) or the line that receives it. **The commit subjects quoted here, and elsewhere in this Exit evidence, are shortened:** each is quoted whole except for its trailing parenthesis of references (the spec's sections, decisions or rulings, as in `(SP7c §3.3)`), which is left out where the commit has one (Task 47's review, minor 2; rulings R63). "SP7e's entry" is §10's SP7e entry the first commit wrote (904cebdd `chore(sp7c): split SP7c into SP7c and SP7e; start SP7c`), each row by the key phrase `SP7E_PHRASES` pins (MST, "§20 places every obligation"). Two rows land at the exit: O48's SP11 line and O52's Exit wording, both written by Task 49 Step 0 (before it, the SP7c spec §17 holds O48's D31 note); no row has neither, so the audit leaves no blocking finding for Task 48's review.

| id | placed by | received by |
|---|---|---|
| O1 | d6fdec9f `feat(sim): the tick engine's heap, cap and deferral`; 2d1990a8 `feat(sim): parking, the derivation cache, the store-full deferral and the tick loop`; beda8e4d `feat(sim): the sim's tick loop and its messages` | lava: SP7e's entry |
| O2 | — | SP7e's entry (`obsidian`) |
| O3 | aeff553b `feat(sim): the permanent derivation, the settle's pairs from standing sources` (cap 12); d6fdec9f (the update cap); 3da05923 `perf(bench): sim.tick, sim.classify and persist.flush.flood; the update cap measured` | lava's 14: SP7e's entry |
| O4 | 1f83a27f `feat(engine): simHolds and the throttled sim remesh`; bffa704d `feat(world): the page holds the sim disc and routes ticked`; 01a3f879 `feat(sim): the simulation distance bounds the water` (§16 item 11) | — |
| O5 | a5ab8f10 `feat(fluid): bit 7 is the finite flag`; 29daab10 `feat(sim): ticks write through the shared writer; entries modulo bit 7`; 6bca0213 `feat(persist): the flush writes the trailer's ticks`; 98088bd1 `feat(sim): saved ticks resume after a reload` | — |
| O6 | d6fdec9f (the update cap) | paste, cut and move ticks: SP7e's entry (its "Received from SP5c" line, §16 item 22) |
| O7 | — | SP7e's entry (`ghost`) |
| O8 | 33ff6bcc `feat(bench): the flood leg L15`; 97500013 `fix(bench): L15 keeps its edits' outcomes; a refused rim break fails floodFigures`; 3ed46a38 `feat(bench): L15's tick part reads the whole flood's busy ticks`; 07613e33 `perf(bench): L15 on the Iris Xe in Chrome; G1's flood parts` | — |
| O9 | — | SP7e's entry (`current's push`) |
| O10 | 904cebdd (SP7c's entry, the extended deliverable, §16 item 2) | — |
| O11 | 7e1218b8 `feat(sim): the runtime fluid reader` (`ruleOffers` unchanged) | — |
| O12 | ee1629f4 `feat(sim): the stepper, permanent flows derive, recede and return`; 1eaa63fa `feat(sim): finite water falls first, then shares in eighths`; 0d982351 `feat(sim): finite water follows the drain map and comes to rest`; c332ca06 `feat(sim): the drain map's reach; lakes drain down to the gap` | — |
| O13 | bbfe8abe `refactor(sim): the section writer shared by edits and ticks`; 29daab10; 1f83a27f (the throttled remesh); c8a41fdf `feat(sim): water steps on a fixed 5-tick grid, committed whole` | — |
| O14 | efda8d91 `test(metrics): F1, the sim's convergence, logs, volume and return`; 0cbbd1f8 `test(metrics): F3, an idle world and woken fronts`; c07eabdd `test(metrics): F2, the worst flood`; 31bcac78 `chore(sp7c): F2 and P1 switched on (switch-on S2)` (S1 with it) | — |
| O15 | ee1629f4 (bit 6 as the settle sets it); e0c36089 `feat(sim): edits wake their neighbours; clicks ignore moving water`; 0cbbd1f8 (F3) | lava fronts: SP7e's entry |
| O16 | e32f7415 `feat(player): the bucket takes and places one block of finite water` | lava: SP7e's entry |
| O17 | Task 47's commit `test(arch): SP7c's master amendments complete; the obligations audit` (master risk 10: "policy B not needed (A2 met)", §16 item 14) | — |
| O18 | — | SP7e's entry (`pasted generated waterfall`) |
| O19 | 8f6e56f8 `test(tools): SP7c's review poses and the smoke's sim step` (`floodedCave`) | — |
| O20 | d6fdec9f; 2d1990a8; beda8e4d; 3da05923 (the cap set to 256) | — |
| O21 | 10ed3227 `feat(sim): the permanence classifier, rule 1`; a5fd0f31 `feat(sim): the connection search for sea-connected caves`; 20f795e8 `feat(sim): rule 2, permanence of flows by derivation`; 1eaa63fa; 0d982351; c332ca06 | "lava on the same model, slower": SP7e's entry |
| O22 | e32f7415 | — |
| O23 | a5ab8f10 (volume in eighths, D15); 1eaa63fa (thin layers stay) | — |
| O24 | — | SP7e's entry (`lagos como Minecraft`) |
| O25 | d6fdec9f (water's 5 ticks); c8a41fdf (the 5-tick grid) | lava's 30: SP7e's entry |
| O26 | 010dcd3a `feat(world): undo says when the water has moved` | — |
| O27 | e32f7415 (the bucket) | paste, cut and move: SP7e's entry |
| O28 | eaa09297 `test(metrics): DT1 with the sim's diffs and ticks`; 3da05923 (P1's `sim.tick`); 31bcac78 (switched on) | — |
| O29 | efda8d91 (F1's `revealArrivalMismatch`); 66a912bf `test(metrics): F1's capped lake spill keeps its cap; roundsReplay checked against referenceReveal` | — |
| O30 | bffa704d (`ticked` routed to the reveal, the coordinator, the entries and the autosave) | — |
| O31 | 7e1218b8 | — |
| O32 | db770eab `feat(sim): finite and permanent water meet by the settle's order` (lava as block, §3.7) | the contact step: SP7e's entry (`reactions`) |
| O33 | ee1629f4; 0d982351 | — |
| O34 | aeff553b (§3.6) | — |
| O35 | aeff553b (cap 12, derived) | 14: SP7e's entry |
| O36 | d6fdec9f (the heap key, the cross-column tiebreak); 6bca0213 (the trailer, the flush cadence); 98088bd1; c8a41fdf (`dueOffset` from the last grid tick, R-b); c07eabdd (F2's trailer bytes) | — |
| O37 | 98088bd1 (ticks under another genKey dropped); 707faa82 `feat(sim): a terrain Apply stops moving water` | — |
| O38 | bbfe8abe; 29daab10 (relit per group, one publish per writer); 3da05923 (`persist.flush.flood`); 07613e33 (`floodEditVisibleP95` gated) | — |
| O39 | 1f83a27f; e809fad8 `fix(engine): a sim remesh waits until its column's last payload shows, so a fall cut by a block is drawn again` | — |
| O40 | 010dcd3a | — |
| O41 | e3213530 `feat(persist): old saves migrate once to finite water`; 060f4368 `fix(persist): an old save's migrated history is written by the first flush` | — |
| O42 | — | SP7e's entry (`contacts at depth`) |
| O43 | f0806aa2 `docs(sp7c): the water moves when you touch it (design)` (Non-goals) | — |
| O44 | 1eaa63fa; 0d982351; c332ca06 (the drain's unit tests, §12.5) | reactions: SP7e's entry (`unit tests for drains and reactions`) |
| O45 | 9d52abd4 `feat(ui): the HUD's sim line` | — |
| O46 | ab4ac2a6 `feat(mesh): finite water draws flat tops, one step per level`; 33ffab00 `docs(sp7c): finite water's flat tops` (R5 re-read on quick and full) | — |
| O47 | c4ab90b3 `ci(sp7c): U2 by balanced leaf range`; c7d2c303; 960545f7 `ci(sp7c): back to four unit shards, 20 jobs`; c48c9f9d; 6349ee43 `docs(sp7c): Task 41b's exit evidence, two cold runs 5:48 and 5:51` | the exit's two cold runs: Task 49 |
| O48 | — | SP11's "Received from SP7c" line, Task 49 Step 0 (the D31 note in §17 meanwhile) |
| O49 | ee1629f4 (recede and return); efda8d91 (`returnMismatch`); e809fad8; 8f6e56f8 (`springFall`) | — |
| O50 | — | SP7e's entry (`MVP line`) |
| O51 | — | SP7e's entry (its Cut line) |
| O52 | 904cebdd (SP7c's Exit line, §16 item 2) | the Exit's wording "as the SP7c spec §19": Task 49 Step 0 (§16 item 21) |

**SP7b's rows** (§20's paragraph; MST "§20 maps every SP7b row handed to SP7c"): each is placed as the rows it maps to above. SP7b-O2 → O1-O9; -O3 → O10; -O4 → O6; -O5 → O1; -O6 → O12, O33; -O7 → O2; -O8 → O3, O35; -O9 → O4; -O10 → O5, O36; -O11 → O13; -O12 → O6; -O13 → O7; -O14 → O8, O14; -O15 → O15; -O16 → O9; -O17 → O16; -O18 → O17; -O19 → O18; -O23 → O19; -O26 → O51 and §16 item 13 (904cebdd, the renames); -O27 → O50; -O28, -O33, -O34 → O28, O52; -O30 → §16 item 7 (d6fdec9f the heap key, 0d982351 the rules, 707faa82 the limits); -O31 → §16 item 10 (e0c36089); -O32 → §16 item 9 (31bcac78, the F rows switched on); -O43 → O44; -O44 → O45; -O46 → O1, O3-O6, O8, O11-O19, O21-O27, O44, O17, O50; -O47 item 3 → O19; -B1 → O31-O34; -B2 → O35; -B4 → O36; -B5 → O37; -B6 → O38; -B7 → O39; -B9 → O40; -B10 → O41, O42; -B14 → O16; -Q2+ → O48. All 41 are placed or received.

### The whole-branch review (Task 48)

Step 0 over `git diff 393fbdd...2261c566` (106 commits) against this spec, the plan and Review Focus 1-5, on 2026-12-10. The implementer ran it itself (the dispatch forbids subagents) and resolved its own cannot-verify items at HEAD.

- **The generated world.** `git diff --exit-code 393fbdd -- test/goldens.json` is empty; `GENERATOR_VERSION` is 10. `src/gen/fluids/reveal.ts` and `src/core/stage/registry.ts` are unchanged; `src/gen/fluids/settle.ts` differs by one comment word ("SP7e's reactions", rulings R54). `grep -rn FLUID_FINITE src/gen` is empty (Task 40b never ran).
- **R5 (§12.2).** `src/render/materials/glsl/` is unchanged. `src/mesh/fluid.ts` changed only in Task 45f (B1, rulings R57, R59), with R5 re-read there and a hash pin of the generated meshes. `fluidRules.ts` adds `RoomReader`, `nearestRoomDirs` and `shareEighths`; `dropDirs` gained its reach and drop-test arguments, and its two old callers pass `searchOf(type)` and `false`, as before. No rule constant changed. `surfaceHeight` and `ruleOffers` were already there.
- **Determinism.** `grep` finds no `Date.now`, `performance.now`, `Math.random` or `setTimeout` in `src/sim/*.ts`. The Map and Set iterations in `fluidSim.ts`, `simAccess.ts` and `drainMap.ts` were read by hand. Each one sorts before it writes (`requeue`, `resumeInside`, `runDownInside`, the trailer's `packed.sort()`, `columnsWithTicks`), only collects, or only sums (`drainMap`'s memory figures, `endTick`'s all-or-nothing staging check). `permanence.ts` and `permanentFlow.ts` do not iterate a Map or Set. DT1's `simDiffs` and F1's `tickLogDiffs` read 0 on full (below).
- **Layers and formats.** The arch rule gives `engine` `sim` as type-only (`test/arch/rules/imports.ts:28`); `src/engine/` imports nothing from `sim/`. `sim/` value-imports exactly Task 7's gen files. `git diff 393fbdd -- test/stateIds.lock.json test/schema-shape.lock.json` is empty. `wi10`, `ColumnDiffV1`, the history and the clipboard keep their versions. `zeroAlloc.test.ts` is green in H.
- **The five Review Focus pins** exist under their header names: Focus 1 in `fluidStep.test.ts:170` and `simEdits.test.ts:1680`; Focus 2 in `fluidStep.test.ts:1175` (R21 (b)'s 2/8); Focus 3 in `fluidStep.test.ts:1267`; Focus 4 in `fluidStep.test.ts:1445`; Focus 5 in `simHandler.test.ts:2170` and `fluidSim.test.ts:716`.
- **Step 0's other checklist items** (added by Task 48b, rulings R63; each checked at Task 48b's head):
  - *The plumbing.* `ticked` goes before every reply: `simHandler.test.ts:1395` ("a pending ticked is posted before the reply to the next message") and `:1992` (before `viewed`). The page's teardown reaches every listener and holder it adds: it disposes the sim before the coordinator (rulings R42; `worldPage.test.ts:256`); the sim client's `dispose` clears `onmessage`, so no `onTicked` follows, and settles every pending request and `view`; the disc's holds are the coordinator's counts, which its `dispose` drops with the rest. Nothing of the sim ring stays in flight after a world closes: the coordinator's `dispose` stops it and cancels every job in flight (`jobs.cancel`), and a cancelled sim MESH frees its in-flight place (`coordinator.test.ts:3276`). The sim's changes never reach the block history: `simTicked` routes a post only to the reveal, the coordinator and the figures, the history records only `createActionPost`'s accepted batches, and an undo that meets moved water is refused (`blockHistory.test.ts:416`).
  - *§17's hand-offs.* SP7d: the permanent derivation runs `ruleOffers` itself (`permanentFlow.ts`, "never a copy"), with the settle's pairs, the distance carried through falls and the cap 12 (`CAP = capOf(FLUID_WATER)`), so the staircase stays until SP7d's reset after a fall. SP7e: no lava voxel is scheduled into a step or written (`fluidSim.ts`' step returns on lava, its derivation drops offers into lava; §3.7); a `still` edit (paste, cut, move) schedules nothing (`simHandler.ts`' `written` hook); `Edit.bucket` is `'take'` alone, answered by the voxel's class, and only water is ever ticked.
  - *CI time against §14.* §14's budget (≤ 6 min 0 s on the last two cold runs before the exit commit, 20 jobs) is read at Task 49's exit runs. The latest run, 48456530628 on d8f45c1 (rulings R54), read 5:49 with 20 jobs. Task 48b adds one in-process unit case of about 4 s locally to `worldPage.test.ts` (the `rest` unit shard), and nothing to `heavy-a` or `check`.
  - *The pins against §16.* `masterSpec.test.ts`' `expectSectionItemsPinned(…, 'SP7c spec §16', 22)` and the rows' own pins pass in the arch project at Task 48b's head.
  - *The (plan) decisions and Spec corrections.* Spec corrections 1-12 are each worded in this spec (found by their terms: §3.2's generated-value revert, `springOutlet`, the first `simResume`, RD 4, `fluidFinite`, `entryFor` with `diffStore.ts` unchanged, bit 7 masked, the fluid byte's class, rule 2 through untouched generated water, the four permanence parts, the in-process cases, the clipboard's bit 7 cleared). Their (plan) decisions are in the code as written, except Spec correction 3's, which Task 48b changed (rulings R63): D23, D29 and §5.1 say so.
- **The late changes.** B1's flat finite tops (45f), the 5-tick grid with the step-staged commit and `FlushMsg.atStepEnd` (45h, rulings R61), and reading (c) of `floodTickP95` (44c) were re-read across their seams:
  - A waiting autosave flush, backup or `view` cannot hang. `nextDue()` returns `tickN + 1` while a step is open, so the loop keeps ticking. The wait is bounded to `REVEAL_TICKS_WATER` loop ticks, and a latch runs the waiters at once.
  - `simPause`, an edit batch and an urgent flush close the step first.
  - The busy-tick arrays are allocated only on a post with changes, never at rest.
- **Fixed** (test-first, one commit each; no generated output, user decision or gate changed):
  - 73f58614 `fix(sp7c): a failed engine never ticks again`. The `failed` flag was documented "Never cleared", but the next `tick()` cleared it, and that tick would evaluate on, then commit, a half-evaluated step (Task 47's review, minor 1). `tick()` now throws at once after a throw. Test: `fluidSim.test.ts` "after a tick threw (`failed`), a later tick throws without running".
  - 72c13582 `fix(sp7c): the permanence reference classes two-faced springs by their corner` (rulings R20 m3, R54). T's springs with another spring beside them fail `springOutlet` by design, so the runtime classes them by their quart corner. The reference now does the same: they count under `permanenceSea` or `permanenceRiver`, act as search targets, and are withheld under a lake. Before, they were left out of every part, so no part guarded them. The gates are unchanged, and the four parts read 0 on quick (G) and full. Test: `water.test.ts` "SP7c's permanence reference reads Task 23's two side-by-side springs as untagged water by their corner".
- **Accepted as recorded, not changed:**
  - **R20 m2** (no lake population of its own under `permanenceSea`): recorded only (rulings R54).
  - **Task 44c's review, minor 1 and its cannot-verify.** L15's flood window was cut at post boundaries, and a post carries at most its newest 128 busy ticks. `deferredMax` 83,995 and 370 busy ticks against the Node replay's 1,166 and 264 were a counting artifact, not an engine defect (rulings R62): L12's backlog and 106 of its busy ticks, carried into L15's first post because the bench posts no `ticked` between L12 and the flood. Task 44d (2383a76c) fixed the count: a quiet or nothing-due tick ends the since-post window, and the page keeps the busy ticks run at or after the flood's start by their age (`busyAgoMs`). Task 44e's re-measure reads 255-264 busy ticks and `deferredMax` 1,108-1,180 (Measurements, "L15 on the Iris Xe in Chrome").
  - **Task 47's review, minors 2-3** (the audit's shortened subjects; §16 item 18's list): Task 49 Step 0's wording.
  - **Task 48's review, minor 5** (a redo of a paste schedules water ticks, since history steps carry no `still`): a redo is an edit and wakes what it touches (D12, §6.3 as written); the paste tool's ticks are SP7e's (O16, O27) (rulings R63).
- **Found in Step 3, not fixed: a design decision for the user.** The `--shots` smoke on 72c13582 read 831/832. Its one FAIL was `select: the reload: … Streaming stopped: dropped result: MESH at (8, -1)`, and the column's block version moved during the MESH's flight (3 → 4). The diagnosis below is high-confidence, not proven:
  - After the reload, only the sim writes that column during the first entry: it holds the pasted house's ladder water. The coordinator is still strict there (SP4b D12), and in strict mode any dropped result is fatal: a stream MESH's, and a sim remesh's as well, which a versions drop only counts apart (`simDropped`, wanted again) before it drops it (`coordinator.ts:1462-1475`).
  - So a world reopened while its water moves can stop at "Streaming stopped" before its reveal. This is timing-dependent: Tasks 45c and 45h read 872/872.
  - Options: (a) the page posts the first `simResume` after the first entry's reveal, not right after `attach` (Spec correction 3, D23, §5.1 reworded; water starts moving a few seconds later at an open); (b) in strict mode the coordinator requeues a versions drop instead of failing while a sim is attached (D12 narrowed); (c) leave it, recorded.
  - **Resolved by Task 48b** (rulings R63, option (a)): 4419cbe2 `fix(sp7c): the sim's first tick waits for the first entry's reveal`. `startSim` attaches at once and posts the first `simResume` only at the reveal, right after `setStrict(false)`; SP4b D12's strict rule is unchanged. Test-first, in process (`openPersistWorld`: the real coordinator, pool and handler): `worldPage.test.ts` "a reopened world whose saved water has pending ticks: no `ticked` and no sim MESH before the reveal …" read 5 `ticked` posts and 5 sim MESHes before the reveal (RED) and 0 and 0 after the fix, with the water falling from the reveal. Checks on the fix (2026-12-11, H, own temp profiles): `npm run typecheck && npm test` 8,338 passed; G unchanged (68 observations; `caves.metric.ts` SIGKILLed at the cap and re-run alone at 2 workers, R31). The `--shots` smoke (`node test/tools/uiSmoke.ts --skip-build --shots <tmp> --profile-dir <tmp>`) read 872/872 twice (1,689 s each; the `select` reload revealed after 3.1 s both times, the selftest 68/68 and IndexedDB 10/10). One earlier attempt stopped at the reveal shots when the kernel's OOM killer took the renderer inside the run's 6 GiB scope (no check failed before it); the two runs after it were green. The sim review frames were re-taken from the second green run (seventeen changed by pixel noise; one byte-identical).

### The full-tier run (Task 48)

§19's rows on every tier, on 72c13582 (Step 0's fixes), 2026-12-10 22:44 to 2026-12-11 01:04 (CET). Every heavy command ran as `flock .superpowers/sdd/heavy.lock systemd-run --user --scope -q -p MemoryMax=6G -p MemorySwapMax=512M …`, one at a time. Each started with `free -m` ≥ 6,000 MB available (11,978-12,497 MB). The scope's memory peak was sampled every 5 s; a run shorter than that reads 0. `git diff --exit-code 393fbdd -- test/goldens.json` is empty and `GENERATOR_VERSION` is 10.

- **`npm run build && npm test`** (4 workers), on the tree that became 72c13582 (both fixes, nothing changed after): the build exited 0. `npm test` exited 0 in 796 s: 404 files passed and 3 skipped; 8,337 tests passed, 1 expected fail and 19 skipped. The scope's peak was 5.81 GB.
- **G** (rulings R8): the observation pass took 947 s. `caves.metric.ts` was SIGKILLed at the cap, re-run alone at 2 workers into the same directory (R31; 226 s, 45 passed, 2 skipped), and merged: 68 observations, `goldens.json` unchanged.
- **`METRICS_TIMEOUT_SCALE=3 npx vitest run --project metrics-full <file>`, one file at a time.** 4 workers; `caves.metric.ts` ran once per group at 2 workers. All 24 runs exited 0, 182 tests passed and 13 skipped, 3,929 s in all (65.5 minutes).
  - Times in seconds, with the peak in MB: `fluidSim` 280 (1,763); `apply` 51; `biomes` 75; `blocks` 5; `clipboard` 70; `dt1Sim` 20; `edit` 85; `g1` 5; `light` 120; `noise` 226; `params` 140; `persist` 105; `presets` 316 (2,169); `region` 511 (2,032); `relief` 25; `render` 91; `stream` 30; `surface` 356; `terrain` 451 (2,137); `water` 20; `waterfalls` 85.
  - `caves`: default 276 s (5,824 MB), presets 346 s and biomes 240 s, both at the 6 GiB cap itself. Nothing was killed, as SP7b's full presets run.

| §19 row (full unless named) | reading | bound |
|---|---|---|
| F1 `convergeTicks`, `tickLogDiffs`, `volumeDrift`, `returnMismatch`, `restTicks` | 35, 0, 0, 0, 8,235 (`lakeRimWide`) | ≤ 40, 0, 0, 0, ≤ 20,000 |
| F1 recorded `revealArrivalMismatch` | 0 | recorded |
| F2 on the worst flood (biomes `cave_heavy`, seed '42', breach (688, −31, 176), body 236,871, net 280,961; region 30 × 22 chunks at (25, 1)): `updatesOverCap`, `diffBytesPerVoxel`, `remeshHz` | 0; 5.0432 (119,100 B over 23,616 changed voxels, each its entry); 5 | 0; ≤ 5.25 (R32); ≤ 10 |
| F2 `tickP95Ms` (the committed `sim-tick.json`, e92cb06) | 1.897 | ≤ 4 |
| F2's run (recorded) | at rest after 172,852 ticks (limit 1,920,000), 44,069,545 updates, 235 s; busy p50 / p95 / max 1.347 / 1.793 / 24.04 ms over 172,383 busy ticks; 54 columns touched, none outside the region, nothing parked at the end | — |
| F2 recorded `trailerBytesPeak`, `pendingTicksPeak`, `deferredMax`, `storeFullDefers`, `trailerDropped`, `drainSeconds`, `drainResidue` | 30,960; 5,226; 4,917; 0; 0; 144 s; 1 | recorded |
| F3 `idleTicks`, `idleDiffEntries`, `idleUnsettledChanged`, `ticksOutsideFront` (32 × 32 caves region, 334,084 water voxels; the spring front, the woken lake spill) | 0, 0, 0, 0 | 0 |
| F3 recorded `restChanges` | 0 | recorded |
| DT1 `simDiffs` (5 runs: spiral / shuffled, 1 / 4 threads, cold / cached, a reload at tick 200); recorded `classifyParked` | 0; 0 | 0 |
| DT1 `mismatches` (40 regions), `carverCache` (24 runs), `isolated` (128 columns), `settleReference`, `settleIsolated`, `lightMismatches` (48 runs); DT2 every part | 0 each | 0 |
| A2 `permanenceSpring`, `permanenceSea`, `permanenceRiver`, `permanenceTagged` (default / presets / biomes; populations spring 0 / 47 / 5, sea 44,171,726 / 38,572,793 / 25,764,122, river 51,802 / 10,683 / 46,547, tagged 6,040,944 / 5,891,426 / 5,624,186; two-faced springs counted by their corner since 72c13582) | 0 each in every group | 0 |
| A5 recorded `adjacentSprings` beside the A2 row (default / presets / biomes; `A5.<group>.json` of the same full run): the two-faced springs the reference counts by their corner since 72c13582 | 0 / 0 / 0 (of 0 / 90 / 8 springs): none on full, so the corner rule moves no population here | recorded |
| A2 recorded `connectSearchAtBound`; `farSeaCaveShare`; the flow classes (permanent n / mismatch; finite) | 0.1399 / 0.1373 / 0.1674; 0.1976 / 0.3204 / 0.2346; 16,753 / 17, 108,043 / 0 (default), 20,230 / 4, 132,452 / 0 (presets), 24,013 / 7, 110,020 / 0 (biomes) | recorded |
| A2 `unsupported` = `unsettled` (default / presets / biomes); F4 recorded (`tableBytesMax`, `tableColumnsShare`, `crossColumnMeets`, `lavaRevealMaxS`) | 0.0000335 / 0.0000508 / 0.0000593; 0 / 3,000 / 464 B, 0 / 0.0165 / 0.0018, 0 / 47 / 0, 0 / 133.5 / 99 s: exactly SP7b's full-tier readings | ≤ 0.001; recorded |
| R5 `waterQuadsPerFace` | 0.2880 (18,216 / 63,259), as at Task 45f | ≤ 0.30 |
| R1 `hiddenEmitted`, `visibleMissing`, `xray`, `xrayFluid`; R2 `quadsPerFaceAo`, `quadsPerFaceNoAo` | 0, 0, 0, 0; 0.822, 0.519 | 0; ≤ 0.85, ≤ 0.55 |
| L1 `mismatches` (69,206,016 voxels); L3 `mismatches`, `referenceMismatches` (500 edits); E1 round trips (10,000 columns); U2 `value`; M1 | 0; 0, 0; 0; 1; 65 states, 0, 0 | 0; 0; 0; ≥ 1; ≤ 4,096, 0, 0 |
| G1.flood (the committed cells, `assets/sp7c/`): `floodP95`, `floodOver33`, `floodMainP95`, `floodTickP95`, `floodEditVisibleP95`; every other G1, G1.enter, G2 cell | 4.165, 0, 2.005, 3.14, 12.675 (Task 44e's cells on 2383a76c, rulings R67; this run read Task 44c's 4.165, 0, 1.985, 2.655, 8.79, superseded: R62); within its gate (14 tests pass) | 16.7, 0, 6, 4, 50 |

Every other active part on full is within its bound: the 24 runs exit 0, and a gated part out of bounds fails its test.

**The EC check** (rulings R6), right before the bench, at 00:24:38. AC online read 1; the load was 1.55. With six own busy threads, the top 6 cores ran at 4.10 GHz at 5, 10 and 14 s (P mean 3.79 GHz), with the package at 85-89 °C. With twenty own threads, P-cores (cpu0-11) ran at 2.49 / 2.48 / 2.48 GHz and E-cores (cpu12-19) at 2.20 / 2.19 / 2.20 GHz, at 56-58 °C. The threads were stopped by their PIDs. This is healthy, at PL1 (the reference is P 2.3-2.4 / E 2.1-2.2 GHz), with no sign of a cap.

**The bench** (`npm run bench`, 00:25:33-00:27:58, 143.6 s inside vitest): every gate passed, exit 0, kill ratio 0.886. Against the record of 2026-12-08, the 50 rows moved between −21.0 % (`sim.tick`) and +9.5 % (`slice.partWorst`), all inside +30 %. `test/baselines.json` is unchanged.
- `sim.tick` at cap 256: p50 1.097, p95 1.973, p99 2.692, max 22.595 ms over 1,200 busy ticks (25 first touches), within the gate of ≤ 4 ms. The steady ticks read p99 2.337 ms.
- `persist.flush.flood`: p50 0.269, p99 0.461 ms (≤ 2).
- `sim.classify` (recorded): p50 3.883, p95 10.216, p99 17.32 ms.

**The browsers' goldens.** `npx --yes bun@1 test/tools/goldensJsc.ts`: 68/68 on Bun 1.4.5 (JavaScriptCore).

**The smoke** (`node test/tools/uiSmoke.ts --skip-build --shots <tmp> --profile-dir <tmp>`, headless, its own port and profile; 1,674 s): 831/832.
- `sim` was green. `?selftest=1` read "all 68 goldens match" and "IndexedDB contract: 10/10 passed".
- Every sim shot passed its lateness check, which closes R54's cannot-verify.
- The one FAIL is the `select` reload above (Step 0, "Found in Step 3").
- A second run without `--shots` (361 s) read 640/640. Its `select` reload revealed after 3.2 s, and `sim` and the selftest (68/68, 10/10) were green. So the FAIL is timing-dependent; it is recorded, not waived.

The re-taken frames are committed in c142fa15 (fourteen changed; four are byte-identical).

### CI at the exit (Task 49)

**The runs.** Run 48826777703 on 62caba31 (`docs(sp7c): master §10 at the exit; its pins`, Task 49 Step 0: the master and `test/arch/` only), 2026-12-11. #1 is its push run. It was cold too: the region-cache key `hashFiles('src/**', 'test/harness/**', 'package-lock.json')` had moved with 555fa695's `src` edits, so all seven region-cache steps (quick `region-params`, `render`, `caves`, `caves-presets-edit-clipboard`, `caves-biomes-persist`; fast `caves-clipboard-dt1`, `rest`) logged "Cache not found", then saved. Before each of #2-#5 this ref's `regions-*` caches of the current key (`…de96205c…`) were deleted, and then the run was re-run with `gh run rerun`; the deletion before #4 also removed 77 older stale `regions-*` caches of this ref (`refs/heads/sp7c/water-sim` only; no other ref's and no node cache touched). Each of #2-#5 logged "Cache not found" at all seven region-cache steps. #4 and #5 were re-run by the controller (rulings R69). Job = start → completion; v = vitest's Duration in seconds; the wall = `changes`' start → `ci-ok`'s end. Every attempt ran 20 test jobs (23 with `changes`, `metrics-merge` and `ci-ok`), none queued (every test job started at 0:11-0:14), and every job was green. No sample was reduced, no gate loosened and no job added.

| job | push #1 | cold #2 | cold #3 | cold #4 | cold #5 |
|---|---|---|---|---|---|
| **wall** | **5:55** | **6:01** | **5:56** | **5:58** | **5:43** |
| check | 5:33 v309 | **5:44 v312** | 5:40 v316 | **5:38 v313** | 3:15 v177 |
| unit (heavy-a) | 5:37 v319 | 5:27 v314 | 4:21 v239 | 5:31 v311 | 4:14 v239 |
| unit (heavy-b) | 3:32 v184 | 3:08 v176 | 3:09 v176 | 3:37 v187 | 2:58 v163 |
| unit (liveness) | 3:06 v157 | 3:30 v190 | 2:38 v145 | 3:25 v189 | 2:51 v153 |
| unit (rest) | 4:14 v231 | 5:35 v308 | 5:14 v300 | 3:22 v186 | **5:15 v298** |
| metrics-fast (caves-clipboard-dt1) | 3:33 v192 | 3:21 v169 | 3:29 v189 | 4:32 v253 | 2:57 v142 |
| metrics-fast (rest) | 3:54 v217 | 2:28 v134 | 3:10 v160 | 3:01 v159 | 4:01 v221 |
| metrics-fast (surface) | 2:13 v118 | 2:52 v158 | 4:02 v225 | 3:52 v214 | 4:18 v236 |
| metrics-fast (terrain-edit) | 4:34 v258 | 4:28 v251 | 2:55 v162 | 3:07 v163 | 3:40 v196 |
| metrics-quick (caves) | 3:44 v199 | 4:07 v223 | 5:19 v284 | 3:15 v175 | 4:06 v221 |
| metrics-quick (caves-biomes-persist) | 4:51 v270 | 4:54 v275 | 3:10 v172 | 3:30 v185 | 3:04 v167 |
| metrics-quick (caves-presets-edit-clipboard) | 3:24 v176 | 2:54 v153 | 4:54 v262 | 2:54 v155 | 5:00 v267 |
| metrics-quick (region-params) | 2:42 v143 | 4:13 v225 | 2:41 v144 | 3:31 v191 | 4:24 v245 |
| metrics-quick (render) | 4:37 v252 | 4:56 v271 | 5:02 v282 | 4:57 v273 | 3:16 v177 |
| metrics-quick (rest) | 2:51 v153 | 3:50 v199 | 5:03 v282 | 3:55 v209 | 3:09 v177 |
| metrics-quick (surface-large-slice-0) | 1:56 v97 | 3:15 v177 | 2:04 v107 | 2:16 v111 | 3:10 v169 |
| metrics-quick (surface-large-slice-1) | 2:15 v110 | 1:56 v97 | 3:21 v178 | 3:18 v176 | 3:21 v179 |
| metrics-quick (terrain-large-waterfalls-slice-0) | 3:32 v174 | 5:03 v285 | 3:50 v209 | 4:40 v253 | 3:50 v211 |
| metrics-quick (terrain-large-waterfalls-slice-1) | 4:05 v214 | 4:01 v223 | 3:31 v178 | 3:31 v175 | 4:47 v261 |
| metrics-quick (terrain-surface-default) | 3:10 v157 | 2:32 v137 | 3:31 v189 | 2:24 v128 | 2:48 v144 |
| metrics-merge (after metrics-quick) | 0:10 | 0:14 | 0:13 | 0:13 | 0:23 |
| `ci-ok` ends at | 5:55 | 6:01 | 5:56 | 5:58 | 5:43 |

Timestamps (UTC): #1 16:36:05-16:42:00, #2 16:44:54-16:50:55, #3 16:52:37-16:58:33, #4 17:04:28-17:10:26, #5 17:10:48-17:16:31.

**Reading.**
- **#2: 6:01, one second over.** `check` ran 5:44 (v312) and ended at 5:57, and `ci-ok` ended 4 s later. #1 and #3 read 5:55 and 5:56, both bound by `check` too (5:33 and 5:40, ending at 5:45 and 5:51). `check` read 3:24 (v186) on 2383a76c's push at 03:02Z (run 48702811393) and 3:19 (v182) on d8f45c1 (run 48456530628). Today every integration file ran about 1.7× slower: `apply.test.ts` 43.7 → 74.7-75.5 s, `region` 32.0 → 52-54 s, `edit` 29.1 → 49.6-50.7 s, `streaming` 28.1 → 46.9-49.1 s and `caveSavedWorld` 14.8 → 24.3-25.4 s. Nothing that `check` runs changed between those runs: the `src` changes since 2383a76c are a comment in `protocol.ts` and `simHandler.ts` and `busySince` in `bench.ts`, and the rest are docs, the bench JSON files and the MST pins. The controller read it as runner speed by time of day, not the code, as at Task 3 #1 (`check` 5:42), Task 4c #2 (5:30) and Task 35d #2 (5:32). It took the first of Task 49's options (rulings R68): one more cold pair, with no wall raised and no job moved. Task 4's levers do not apply here. 4a (U2's workers) and 4b (the terrain-large slices) do not: U2's jobs ran 2:41-5:02 and the terrain-large slices 3:31-5:03. 4c (heavy-a's files) does not either: `check`, not heavy-a, was the pole.
- **#4 and #5: 5:58 and 5:43, the exit's two cold runs** (rulings R69; §19: CI under 6 min 0 s on the last two cold runs before the exit commit). On #4 `check` ran 5:38 (v313) and ended at 5:51; `ci-ok` ended at 5:58. On #5 `check` ran 3:15 (v177); its last test job was `unit (rest)`, 5:15, ending at 5:27, and its wall was set by `metrics-merge`, which ran after `caves-presets-edit-clipboard` (5:00, ending at 5:12) and ended at 5:38. `ci-ok` ended at 5:43. Both walls are under §14's 6 min 0 s with 20 jobs, no sample reduction and no gate loosened, so §14's budget is met. #1-#3 are recorded with R68's reading.
- **Thin margins.** `check` ran 5:33-5:44 on four of the five attempts. `unit (heavy-a)` read 4:14-5:37 and `unit (rest)` 3:22-5:35. Every metrics job read ≤ 5:19 (the longest was `metrics-quick (caves)` on #3), under the about 5:20 line. The next levers are not taken, and each would need two cold runs:
  - an integration file out of `check` into the unit shard with the most room (`apply.test.ts`, about 75 s on slow runners; `heavy-b` read 2:58-3:37 and `liveness` 2:38-3:30);
  - R31 (b)'s placement lever (`surfaceFuzzCaves` into `liveness`);
  - the `src` costs under test that R31 (e) names (below).
- **The reopen test's cost** (rulings R64). Task 48b's in-process case in `worldPage.test.ts` ("a reopened world whose saved water has pending ticks: no `ticked` and no sim MESH before the reveal …") read 7.3 / 9.0 / 8.2 / 5.6 / 7.7 s on #1-#5. The whole file (295 tests) read 12.8 / 16.0 / 14.7 / 10.8 / 14.6 s. Against §14's 6:00, its shard `unit (rest)` read 4:14 / 5:35 / 5:14 / 3:22 / 5:15, and the case was not the pole on any attempt. Locally it takes about 4 s, as Task 48b estimated.
- **`FILE_COST`'s region rows** (rulings R39 m-5), read on #1 / #2:
  - quick `region.metric.ts`: 141.5 / 223.4 s in `region-params` (FILE_COST 249.5);
  - fast `region.metric.ts`: 74.9 / 64.6 s (66.3);
  - quick `dt1Sim`: 32.7 / 33.4 s (44.1);
  - fast `dt1Sim`: 41.6 / 31.0 s (63.0);
  - quick `fluidSim`: 138.8 / 148.4 s (142.7);
  - fast `persist`: 212.2 / 131.4 s (264.7).

  The table orders the files and stays on the safe side, so it was not re-pinned.
- **After the measured runs.** One small commit, d6cada27 (below, "Exit checks (Task 49)"), takes rulings R14's routed minors: three comments, one guard and one test. Its runtime change is `u2PartLeaves` refusing more parts than units, which U2's two parts never reach. So it changes no job's work, and the exit commit after it is docs-only. Their push's CI run is recorded at Task 50 Step 1.

### The cut line as taken

**Neither of §18's two items was cut. Each shipped in SP7c, so nothing moved.** Master §10's SP7c Cut line and the Default receivers' two SP7c entries read "(delivered in SP7c, so nothing moved)" (62caba31; MST's `CUT_TAKEN` `{ hudFigures: false, floodedCave: false }`).
1. **The HUD's sim figures** (TPS, tick p95, updates, with "+n deferred"): 9d52abd4 `feat(ui): the HUD's sim line` (rulings R41: `SIM_HUD_FIGURES` true, item 1 not taken before Task 42).
2. **The `floodedCave` link larger than `floodedCeiling`**: 8f6e56f8 `test(tools): SP7c's review poses and the smoke's sim step`. `floodedCeiling` would have served, but the larger link, L15's pose, was already built at no cost (rulings R44 (5); Measurements, "Cut-line item 2: not taken").

Nothing else was cut. Item 1's "+n deferred" is the user's 3a and was never on the line.

### Exit checks (Task 49)

Checked on 2026-12-11. The code commit below is the only change since 62caba31, the tree of the exit's CI runs, that is not docs. It changes no measured figure: it touches `src/metrics/` and `test/harness/fileCost.ts` and no file the sim, the bench, the browsers or the goldens read. The exit commit (`docs(sp7c): exit evidence and docs`) is docs-only: this spec, the plan's notes, `CLAUDE.md` and `README.md`. Commands ran as `flock .superpowers/sdd/heavy.lock systemd-run --user --scope -q -p MemoryMax=6G -p MemorySwapMax=512M …`, one at a time, each started with `free -m` ≥ 6,000 MB available.

**The commits after Task 48** (on top of a8367337):
- 4419cbe2: the sim's first tick waits for the first entry's reveal (Task 48b; rulings R63).
- b5ddd6ee: Task 48's minors and the review record's missing Step 0 lines.
- 2383a76c and 555fa695: `ticked`'s figures and L15's busy ticks start with the flood (Task 44d; rulings R62, R65).
- bcda84f8: every Chrome cell on SP7c's final code (Task 44e; rulings R65, R67).
- 62caba31: master §10 at the exit and its pins (Task 49 Step 0).
- d6cada27 `chore(sp7c): the CI lane's review minors`: rulings R14's code minors from Tasks 2-3's reviews. These are `u2PartLeaves` refusing more parts than units (its test), `u2Parts.test.ts`' sums read from the table it pins whole instead of repeating the median rule, `u2Costs.ts`' note on the 0.1 s floor (the table sums to 138.7 s against the 126.4 s measured, about 6 s high per part), `fileCost.ts`' header naming its re-read entries, and `metricShards.mjs`' `render` comment ("the quick shard Task 2 projected with room", citing SP7b's 8a). R14's sixth minor is a docs one: Task 2's decision above now cites SP7b's 8a for `render`'s room.
- The exit commit.

**§19's generated-world row:**
- `GENERATOR_VERSION` is 10: `grep -n "GENERATOR_VERSION = 10" src/core/constants.ts` matches line 2.
- `git diff --exit-code 393fbdd -- test/goldens.json` is empty: 68 keys, every value unchanged.
- G (rulings R8) on the R14 commit's tree. The observation pass took 941 s: 375 of 376 files passed, and `caves.metric.ts` was SIGKILLed at the cap. That file was re-run alone at 2 workers into the same directory (R31; 226 s, 45 passed, 2 skipped) and then merged: 68 observations, and `git diff --exit-code HEAD -- test/goldens.json` is empty.
- Bun read 68/68 and `?selftest=1` in Chrome read 68/68 with IndexedDB 10/10 (Task 48; Task 48b's two `--shots` smokes). Firefox's `?selftest=1` is pending: the user runs it at the production check (Task 50).

**The full run** (the final tree: the R14 commit and this commit's docs) was `npm run typecheck && npm test -- --maxWorkers=4` (18:46-19:00 local, 17:46-18:00Z), exit 0. The typecheck was clean. 404 files passed and 3 were skipped; 8,352 tests passed, 1 was an expected fail and 19 were skipped, in 798 s. Task 34's old-save cases and Task 48b's reopen case are among them, and the arch project, the master pins included, passed.

| §19 row | at the exit | where |
|---|---|---|
| CI under 6 min 0 s on two cold runs before any sim metric and on the last two before the exit commit; 20 jobs; no sample reduction; no gate loosened; every job table recorded | met. At the start, Task 3's 5:59 / 5:06, then a third cold run at 6:03, so Task 4c ran: 5:23 / 5:47. Later pairs: Task 35e 5:29 / 5:53, Task 41b 5:48 / 5:51. At the exit, 5:58 / 5:43 (run 48826777703 #4 and #5; #1-#3 read 5:55 / 6:01 / 5:56, recorded, rulings R68-R69) | "CI at the start (Tasks 2-4)", "Task 4c", "Task 35c-35e", "Task 41b", "CI at the exit (Task 49)" |
| F1: `convergeTicks` ≤ 40, `tickLogDiffs`, `volumeDrift`, `returnMismatch` 0, `restTicks` finite | met: 35, 0, 0, 0, 8,235 on every tier | Tasks 36, 45h, 48 |
| F2 on the worst flood: `updatesOverCap` 0, `diffBytesPerVoxel` ≤ 5.25, `remeshHz` ≤ 10, `tickP95Ms` ≤ 4 | met. Full: 0, 5.0432, 5, 1.897. Quick: 0, 5.044, 5 | Tasks 38, 39, 45h, 48; `assets/sp7c/sim-tick.json` |
| F3's four parts 0 | met: 0, 0, 0, 0 on every tier | Tasks 37, 48 |
| DT1: `simDiffs` and every other DT1 part 0; 68 goldens unchanged; `GENERATOR_VERSION` 10 (Bun, `?selftest=1` in Chrome and Firefox) | met. Firefox's `?selftest=1` is pending (Task 50) | Tasks 41, 48; above |
| `permanenceMismatch`'s four parts 0; `connectSearchAtBound`, `farSeaCaveShare`, `classifyParked` recorded | met: 0 in every group on quick (Task 23) and full (Task 48), with the figures recorded | Tasks 23, 41, 48 |
| P1: `sim.tick` busy p95 ≤ 4 ms; `persist.flush.flood` p99 ≤ 2 ms; every row within its gate and +30 % of the baselines; `sim.classify` recorded | met. The record: `sim.tick` p95 1.897 ms at `SIM_MAX_UPDATES` 256. Task 48's gated bench: p95 1.973 and p99 2.692 ms, `persist.flush.flood` p99 0.461 ms, every row within its gate and between −21.0 % and +9.5 % of the baselines, `sim.classify` p95 10.2 ms | Tasks 39, 45h, 48 |
| no stutter: L15's five flood parts; every other G1, G1.enter and G2 cell within its gate; Firefox recorded by the user | met in Chrome: `floodP95` 4.165, `floodOver33` 0, `floodMainP95` 2.005, `floodTickP95` 3.14, `floodEditVisibleP95` 12.675 (bench3 on 2383a76c, after SP7b's rule R12 repeated bench2: rulings R67), with g1.metric passing 14 of 14. Firefox (Task 44's Step 3) was skipped and is pending at Task 50 Step 3 (`bench-iris-firefox.json`) | Task 44e; `assets/sp7c/` |
| R5 within its bound, its population unchanged, re-read when the surface code changes; every other active part within its bounds | met: quick 0.2643, full 0.2880 (≤ 0.30), re-read at Task 45f (B1); every other active part within bounds on the full tier | Tasks 45f, 48 |
| old saves dry until touched, migrated once; a settled SP7c save reloads with its permanent flows permanent | met: Task 34's in-process cases on the real handler and client (`caveSavedWorld`, the SP7b-era save, the settled reload), green in every `npm test` since, this task's included | Tasks 33-34; the full run above |
| the smoke's sim step; build, tests and full metrics green with SP7c's rows active | met. Task 48: the build, `npm test` and the 24 full-tier runs exited 0. Task 48b: the `--shots` smoke read 872/872 twice, the sim shots on time | Tasks 48, 48b |
| the master amendments pinned; every obligation of §20 placed | met. §16's 22 items are pinned (Task 47's completeness test; Step 0's exit wording, 62caba31). Every §20 row is placed or received, and O47's exit runs, O48's SP11 line and O52's Exit wording landed with Task 49 | Tasks 47, 49 Step 0; "The obligations audit (Task 47)" |
| the drain-pace review answered | met: "El ritmo parece correcto", no tuning (rulings R47) | Task 46; Measurements |
| the production check, headful | pending: Task 50, after the merge, with the user's go-ahead (Chrome by the agent after the EC check; Firefox by the user) | Task 50 |
| the user's check | pending (Task 51) | §13.3 |

**Notes carried to the exit**, each recorded where it belongs:
- **The commit subjects** quoted in this Exit evidence are shortened as "The obligations audit (Task 47)" says: each drops its trailing parenthesis of references (rulings R63).
- **§16 item 18** is worded as built (62caba31).
- **The plan's Tasks 24 and 28** gain "as built" notes for the first `simResume` at the first entry's reveal (rulings R63-R64), in the exit commit.
- **The settle's scratch copy** (rulings R15). `src/sim/permanentFlow.ts` mirrors `gen/fluids/settle.ts`' pair table and Pareto loop and never imports them, so the settle stays untouched. The plan mandates this copy, and it stays until the settle's lock lifts: SP7d's reset after a fall changes `fluidRules.ts` for both.
- **The `src` costs under test** (rulings R31 (e)) are the next CI levers if a later SP's wall passes 6:00:
  - `surfaceFuzz`'s and `surfaceFuzzCaves`' fills;
  - `sliceJob`'s 5,120 refreshed columns;
  - `relight`'s references;
  - `treeMutator`'s fuzz;
  - `terrainHeap`'s 1,000 columns.

  None holds repeated work that Task 35e could remove.
- **The `--shots` smoke runs at the 6 GiB cap.** One of Task 48b's attempts was OOM-killed inside its own scope (peak 6,144 MB) before its reveal shots, and the two runs after it were green (rulings R64). If it recurs, the smoke is re-run once; the cap is never raised without the user.
- **L15 and F2 breach the flood at different rim voxels.** L15 breaks the body of the flooded cave def110k at the rim voxel (187, −6, −1), not F2's timed breach (203, 2, 16). So "the heavier flood" holds for the body, not for this breach's load (rulings R42 m-3). Task 44e's figures read it: 255-264 busy ticks, `deferredMax` 1,108-1,180.
- **SP7b's rule R12** was applied to Task 44e's bench runs (rulings R67). bench2's two idle-main frames made the run be repeated, and the repeat, bench3, is the committed cell (Measurements, "The idle-main frames and the SP7b rule R12").
- **SP7e's hand-offs from this SP's reviews** are in §17 and the master's SP7e "Received from SP7c" line (62caba31):
  - evaporation of resting thin water, 1/8-2/8, counted as evaporated (the user's "Evaporación en SP7e", rulings R47);
  - finite water's look, which the user may iterate after B1 (rulings R59);
  - L12's undo/redo no-op scheduling lever (rulings R62).
- **Cut-line item 2** was not taken ("The cut line as taken").
- **Firefox:** Task 44's Step 3 (L15 in Firefox) was skipped and goes to Task 50 Step 3, the user's, with Firefox's `?selftest=1`.

### The production check (Task 50)

On production (https://world-imaginer-voxel.vercel.app/), §19 and §21.2 items 6-7; recorded in `assets/sp7c/production-check.json` (task, date, url, gitHead, merge, the bundle compare, ci, ecChecks, conditions, step0, chrome, firefox, script, in SP7b's form), with one or two shots per link and check in `assets/sp7c/production/`. The user's go-ahead for the merge and the GPU conditions came on 2026-12-11 at 21:00: "Fusiona, voy a dejar el portátil ya con las condiciones" (rulings R71). Each run verified them read-only before its EC check and again before Chrome: PRIME on-demand, AC online, eDP-1 the only monitor at 1920 × 1080 @ 240.001 Hz and primary, the session unlocked. Times are local (UTC+1) unless marked Z.

- **Step 0, before the merge** (2026-12-11 21:13; production still served 393fbdd's `index-qNEpFsnx.js`, SP7b's production build by its sha256).
  - The EC check was healthy: 6 threads at 4.10 GHz at every sample; 20 threads at 3.78 GHz, then 2.89 GHz at PL1; 60-79 °C. Before Chrome the load read 0.81 and the hottest zone 41 °C.
  - The agent's headful Chrome 158.0.8127.107 ran on a fresh `mktemp -d` profile, with `MESA_SHADER_CACHE_DISABLE=true` in its env only; its rAF pacing read 4.165 ms (eDP-1's 240 Hz).
  - It made "SP7c step 0 world" (default, seed '42', id `4442ab62-b2e5-4bfa-9110-71f4c4094a0c`) at `lakeRim`'s pose and read the rim's 3 × 3 × 3: the rim block is gravel, and five cells hold water (24, 24, 17, 24, 17), all with bit 7 clear.
  - It placed one water bucket at (−320, 126, −24), 7 columns from the rim's column: value 16, bit 7 clear. It went through the page's edit path (`__wiTest.edit`, the edit SP7b's water bucket makes into air; one history step), not a pointer-locked click.
  - The saved world record holds 1 entry and no `fluidSim`: an SP7b-era save.
- **Step 1: the merge** (the controller). `main` fast-forwarded 393fbdd → 5c7547c and was pushed (2026-12-11 20:16Z), with no merge commit.
  - Main's run 48867130507 was green with 20 test jobs (23 with `changes`, `metrics-merge` and `ci-ok`) in **5:38**, under §14's 6 min 0 s. Its longest test job was `metrics-quick (render)`, 5:06.
  - The exit commit's push run on `sp7c/water-sim`, 48842602922, read 5:53 green. It was cold, because d6cada27 moved the region-cache key (rulings R70).
  - The production check's own commit, a904210 (Task 50c, on `main`), has push run 49115561049: green in **6:14** wall, its longest job `check` at 5:55. It is a docs-only push read on a slow runner, not one of §19's measured pairs, so the exit pair stays 5:58 / 5:43 and main's merge run 5:38. The reading is rulings R68's and R70's: the runner's speed by time of day, not the code (rulings R76).
  - Vercel's production deployment 8482115935 succeeded. Production served `index-anHXbHVz.js`, and all 51 files were byte-identical to a local `vite build` of `main` (`sameBuild` true).
- **Step 2, Chrome by the agent** (2026-12-11 21:51-22:07, RegionBatch, Step 0's profile, removed after the run).
  - The EC check was healthy again: 6 threads at 4.10 GHz; 20 threads at 3.77 GHz, then 2.90 GHz. Before Chrome the load read 0.99 and the hottest zone 43 °C. The pacing read 4.165 ms at the start and the end.
  - Every criterion of the step was met:
    - **Step 0's world** opened on SP7c with no tick and no voxel changed for 10 s. The check read the rim's states, light and fluid bytes, the stored diffs and heightAt over 25 × 25. D38's migration then wrote `fluidSim: 1` and bit 7 on the entry (16 → 144). With the rim broken, the first ticked post with changes came 158 ms later and the water moved within 10 s.
    - **`lakeRim`**: the pond drained toward the gap (shots at 0, 30 and 120 s) and came to rest at about 55.5 s of ticks (the smoke's 1,126 ticks). "+n deferred" read up to +613. The HUD's first sim line read "sim 2.5 TPS · tick p95 11.2 ms · 7 upd", because the HUD's window spans the idle time before the first tick, as in the smoke at Task 45; it reached 20 TPS within about 4 s.
    - **`springFall`** pulled back at 5 s, ran again at 25 s and stood whole from its outlet to its pool at 45 s.
      - The agent also checked heightAt over the outlet's 25 × 25 against its values before the stone, beyond the brief. It did not return within 225 s: 66-68 columns stayed raised while the sim ran at its cap (+4,515 deferred), because the cut fall was still draining its lake at the cap.
      - This is D39's price, which the user was told at Task 46 ("The drain-pace review (Task 46)"). It is recorded as informational (rulings R73).
    - **`floodedCave`** and **`farSeaCave`** drained, busy at the cap for 60 s. **`seaCave`** stayed full; it was at rest after 98 ticks.
    - **`seaIntoCave`**: with the wall broken, a small flow ran (12 updates a tick at 10 s). Its frames show the opening, not the cave's floor, so the tick figures carry "it does not fill".
    - **`bucketPlain`**: the full bucket was placed and the lake's voxel taken through the hook, as in the smoke. Ctrl+Z beside the moved water showed "Can't undo there: the water has moved" and dropped the step.
    - **The buckets through the page's real click path:** a water bucket placed on dry ground and taken back, and the empty bucket refused on the open sea (no history step, no notice). These ran on archipelago's sea above `seaIntoCave`'s cave, because no certain sea lies near `bucketPlain` or `lakeBySea`. As the control, the same click took `lakeBySea`'s lake, which is finite.
    - **`lakeBySea`** was looked at.
    - **The simulation distance:** after a teleport 40 columns away, the drain paused from about 3 s after landing (no tick for 15 s). It resumed 2 ms after the return.
    - **`?selftest=1`** read 68/68 and "IndexedDB contract: 10/10 passed". There were 0 page errors and 0 console errors.
  - The committed shots are 18 PNGs (3.5 MB), one or two per link and check plus Step 0's view, saved as 256-colour palettes at full resolution. The other frames and the originals stay in the agent-run evidence.
- **Step 3, Firefox by the user** (2026-12-12, Firefox 161.0 on the Iris Xe, RegionMesh).
  - `?selftest=1` read 68/68 with "IndexedDB contract: 10/10 passed" (the user's pasted copy).
  - One `?bench=medium` run is saved as `assets/sp7c/bench-iris-firefox.json`, byte-identical (`cmp`) to the user's download. Every G1 check passes: partial and mixed column frames, failed, `storeFull` and timeouts read 0 or none in every block and leg.
  - Recorded, not gated (§12.3): the stream's p95 8 ms, frames over 33 ms 0, main p95 1.76 ms. The whole run has five frames over 33 ms: L0's 74, 56 and 120 ms and L14's 166 and 54 ms.
  - L15 in Firefox: `floodP95` 8 ms, `floodOver33` 0, `floodMainP95` 1.5 ms and `floodEditVisibleP95` 22.86 ms (master §7's "Measured in SP7c" line). `floodTickP95` read 7.02 ms (the largest 2 s window 12.82 ms), with 264 busy and 41 held ticks and `deferredMax` 1,172, as in Chrome, so rulings R62's correction holds in Firefox too.
  - Firefox's sim tick reads 2.2× the committed Chrome cell's 3.14 ms (2.2-2.6× across Task 44e's four Chrome runs). It is recorded for SP11 (§17), with no gate.
  - The review links go with the user's check (Task 51).

With it, the §19 rows left pending at the exit are met: Firefox's `?selftest=1` (68/68), Firefox recorded by the user (L15's figures among them), and the production check, headful (Chrome by the agent, Firefox by the user). The user's check (Task 51) follows.

### The user's check (Task 51)

From the review links, in the user's own Firefox on production (§13.3), 2026-12-13. Production served `index-anHXbHVz.js`, the build of 5c7547c (a904210 changed only docs and a test). The links are the production check's (`assets/sp7c/production-check.json`, `firefox.links`). The user's words, verbatim; "[Image #n]" names the user's screenshots, committed as below:

> [Image #5] La prueba en el lakeRim: confirmo que el comportamiento es como describes. El agua que se queda estancada no queda completamente nivelada, que no es lo que normalmente esperaríamos, pero es un problema de importancia menor ahora mismo. Queda anotado en el backlog.
>
> [Image #6] En la prueba de springFall: puedo cortar la cascada colocando la piedra en el lugar indicado y luego al quitarla vuelve. Si sigo experimentando y poniendo más bloques cerca, puedo "romper" la corriente [Image #7]. Hay efectos secundarios en el agua del lago colindante, parece que se "cae" el mismo lago si el agua que he movido yo entra en contacto, y el lago es demasiado grande, por lo que puede ser un problema, así que tendremos que poner algunos límites más estrictos o simplificarlo. Este problema sí me parece importante. La inundación es tan grande que ronda los +4000 deferred [Image #8]. Mi propuesta es simplificar estas físicas y desde ahí avanzar con el SP.
>
> floodedCave: parece que todo va según lo previsto, aunque veo el mismo problema cuando el volumen de agua a vaciar es demasiado grande
>
> seaCave: según lo previsto. Este es el jsuto comportamiento que me gustaría cuando el volumen de agua que se movería es grande
>
> farSeaCave: según lo previsto. También es una cueva lo bastante grande como para que el agua no se vacíe
>
> seaIntoCave: todo perfecto.
>
> bucketPlain: [Image #9] queda el agua extraña al poner y quitar el cubo
>
> lakeBySea: está OK
>
> Los puntos de deshacer, alejarme, F3, y mundo guardado antiguo están OK

The screenshots (in `assets/sp7c/production/`, saved as 256-colour palettes at full resolution):
- [Image #5] `user-check-lake-rim.png`: `lakeRim` at rest after the drain (sim 20.5 TPS, tick p95 1.1 ms, 30 updates);
- [Image #6] `user-check-spring-fall-1.png`, [Image #7] `user-check-spring-fall-2.png` and [Image #8] `user-check-spring-fall-3.png`: `springFall` after the user's extra blocks, the stream "broken" and the lake beside it falling (sim 20.0-20.5 TPS, 256 updates a tick, tick p95 24.7 / 5.7 / 2.8 ms, +4,697 / +5,007 / +4,584 deferred, edit p95 120 ms over 89-98 edits, 95-109 fps);
- [Image #9] `user-check-bucket-plain.png`: `bucketPlain` after the bucket was placed and taken, thin water left in the grass (sim 5.0 TPS, tick p95 14.4 ms, 26 updates).

In English, check by check (§13.3):
1. **`lakeRim`**, a lake drained through a broken rim down to the gap (Point 1 (a)): as specified. The water left resting is not quite level, which is not what one would expect; a minor issue for now, noted in the backlog (the user's word).
2. **`springFall`**, a waterfall blocked and unblocked: the stone placed where the link says cuts the fall, and taking it away brings the fall back. Placing more blocks nearby can "break" the stream. Water the user moved that reaches the large lake beside it makes the lake itself fall, and the flood reads about +4,000 deferred. The user rates this important and proposes simplifying the physics, then going on from there.
3. **`floodedCave`**, a closed flooded cave drained: as expected, with the same problem when the volume to drain is too large.
4. **`seaCave`**, a sea-connected cave that stays full: as expected, and the user's wanted behaviour whenever the volume of water that would move is large.
5. **`farSeaCave`**, a cave joined to the sea only farther away (Point 2 (b)): as expected. The user also read it as a cave large enough that its water does not empty.
6. **`seaIntoCave`**, the sea broken into a dry cave: all fine.
7. **`bucketPlain`**, a bucket placed and taken: placing and taking the bucket leaves strange thin water.
8. **`lakeBySea`**: OK.
9. **Undo** near moved water with its notice, **the simulation distance** (flying away), **the HUD** (F3, its sim line and "+n deferred") and **the old saved world**: OK.

**The verdict:** the check passed with observations, and nothing is fixed in SP7c. The user chose the option "Cerrar SP7c; arranca SP7d (Recomendado)": SP7c closes now, and simplifying the water physics is SP7d's first design point (rulings R77). Nothing is retuned: `GENERATOR_VERSION` stays 10, with the 68 goldens unchanged. Production keeps SP7c's behaviour until SP7d. Each observation is routed below. Each hand-off is in §17 and in master §10's receiving line, pinned in 'master spec amendments (SP7c §16)'; the backlog's in `docs/backlog.md`.

| # | observation | receiver | why there |
|---|---|---|---|
| 1 | `lakeRim`: the water left resting after the drain is not quite level. | the backlog | The user's word: "Queda anotado en el backlog", a minor issue for now. |
| 2 | `springFall`: more blocks near the cut fall can "break" the stream; water the user moved that reaches the large lake beside it makes the lake itself fall, and the drain runs at the update cap with about +4,000-5,000 deferred. `floodedCave` shows the same when the volume to drain is large. | SP7d, its first design point | The user rates it important and proposes simplifying the physics ("Mi propuesta es simplificar estas físicas y desde ahí avanzar con el SP"), with large volumes behaving as `seaCave` does (staying full). The deferred updates are D39's price at the update cap (`SIM_MAX_UPDATES` 256), shown to the user at the drain-pace review (Task 46) and seen at the production check; the user now asks to bound the volume that moves. SP7d already owns `fluidRules.ts`'s reset after a fall (§17), and the user's remark at the drain-pace review ("no persigo el máximo realismo") holds for it. |
| 3 | `bucketPlain`: placing and taking the bucket leaves strange thin water. | SP7d, the same work block as 2 | The user's option choice ("Junto a la simplificación (Recomendado)"): it is finite water's behaviour after an edit, the rules the simplification revisits. Its cause is not diagnosed in SP7c. |
| 4 | Firefox's sim cost (the production check, Task 50 Step 3: `floodTickP95` 7.02 ms, about 2.2× Chrome's 3.14 ms). | SP11 | Recorded, not gated (§12.3); SP11's presets and per-browser budgets may read it (rulings R74, R76). |

With this check, SP7c is complete ("docs: SP7c complete").

### Minors closed by SP7d's first commit (rulings R78)

Rulings R78 deferred three minors to SP7d's first docs touch (the SP7d spec §13). SP7d's Task 1 closes them here.

1. **§13.3 check 7's two bucket items.** §13.3's bucket line ("a bucket placed and taken, a block taken from a lake, and the empty bucket on the sea", the user's check 7) holds two items that the user's check (Task 51) did not address: a block taken from a lake, and the empty bucket on the sea. The user answered only `bucketPlain`'s bucket placed and taken. Both were covered by the agent's Chrome Step 2 in the production check (above, "The production check (Task 50)", "The buckets through the page's real click path"). The empty bucket was refused on the open sea, with no history step and no notice. As the control, the same click took `lakeBySea`'s lake, which is finite: a block taken from a lake.
2. **The job tables of push runs 49115561049 and 49132163089.** Both are docs pushes to `main` on a slow afternoon runner, not §19's measured cold pairs (rulings R68, R70, R76, R78). They were read with `gh run view <id> --json jobs`. Each job's start and end are given from the first job's start (`changes`), then its duration; the wall runs from `changes`' start to `ci-ok`'s end. Each run had 23 jobs: 20 test jobs plus `changes`, `metrics-merge` and `ci-ok`. Every job was green and none queued (every test job started at 0:10-0:12 on 49115561049 and 0:17-0:19 on 49132163089).

| job | 49115561049 (a904210, `docs(sp7c): the production check`) | 49132163089 (fa8f0ef, `docs: SP7c complete`) |
|---|---|---|
| **wall** | **6:11** | **6:02** |
| changes | 0:00 → 0:09, 0:09 | 0:00 → 0:16, 0:16 |
| check | 0:11 → 6:06, **5:55** | 0:18 → 5:25, 5:07 |
| unit (heavy-a) | 0:11 → 4:50, 4:39 | 0:18 → 5:56, **5:38** |
| unit (heavy-b) | 0:11 → 5:17, 5:06 | 0:18 → 5:23, 5:05 |
| unit (liveness) | 0:11 → 2:51, 2:40 | 0:18 → 3:14, 2:56 |
| unit (rest) | 0:11 → 3:42, 3:31 | 0:17 → 3:20, 3:03 |
| metrics-fast (caves-clipboard-dt1) | 0:10 → 3:44, 3:34 | 0:18 → 3:56, 3:38 |
| metrics-fast (rest) | 0:11 → 3:39, 3:28 | 0:18 → 3:33, 3:15 |
| metrics-fast (surface) | 0:11 → 4:19, 4:08 | 0:18 → 3:21, 3:03 |
| metrics-fast (terrain-edit) | 0:11 → 3:43, 3:32 | 0:17 → 4:54, 4:37 |
| metrics-quick (caves) | 0:11 → 3:52, 3:41 | 0:17 → 2:47, 2:30 |
| metrics-quick (caves-biomes-persist) | 0:11 → 5:10, 4:59 | 0:18 → 3:30, 3:12 |
| metrics-quick (caves-presets-edit-clipboard) | 0:11 → 3:34, 3:23 | 0:18 → 4:40, 4:22 |
| metrics-quick (region-params) | 0:11 → 3:50, 3:39 | 0:18 → 2:41, 2:23 |
| metrics-quick (render) | 0:11 → 5:19, 5:08 | 0:19 → 3:40, 3:21 |
| metrics-quick (rest) | 0:11 → 4:15, 4:04 | 0:18 → 4:10, 3:52 |
| metrics-quick (surface-large-slice-0) | 0:11 → 3:29, 3:18 | 0:18 → 2:52, 2:34 |
| metrics-quick (surface-large-slice-1) | 0:11 → 2:45, 2:34 | 0:18 → 3:41, 3:23 |
| metrics-quick (terrain-large-waterfalls-slice-0) | 0:11 → 3:16, 3:05 | 0:18 → 4:50, 4:32 |
| metrics-quick (terrain-large-waterfalls-slice-1) | 0:11 → 4:03, 3:52 | 0:18 → 5:33, 5:15 |
| metrics-quick (terrain-surface-default) | 0:12 → 4:38, 4:26 | 0:18 → 2:43, 2:25 |
| metrics-merge (after metrics-quick) | 5:21 → 5:35, 0:14 | 5:35 → 5:54, 0:19 |
| `ci-ok` | 6:08 → 6:11, 0:03 | 5:59 → 6:02, 0:03 |

Timestamps (UTC), 2026-12-13: 49115561049 13:29:20-13:35:31, 49132163089 16:08:59-16:15:01.

The wall is set by `check` on 49115561049: it ended at 6:06 and `ci-ok` at 6:11. On 49132163089 it is set by `unit (heavy-a)`: it ended at 5:56 and `ci-ok` at 6:02. Read from the run's creation to its last update, the walls are 6:14 (13:29:18-13:35:32), the figure "The production check (Task 50)" quotes for 49115561049, and 6:06 (16:08:56-16:15:02).
3. **The "(Recomendado)" suffix.** The two routing choices in "The user's check (Task 51)" were options the user picked from the AskUserQuestion choices, each offered with its "(Recomendado)" suffix, as `.superpowers/sp7c/decisions.md` records them (the 2026-12-13 routing entry): "Cerrar SP7c; arranca SP7d (Recomendado)" and "Junto a la simplificación (Recomendado)". Both are now quoted whole and named as option choices. "Queda anotado en el backlog" is the user's own words and stays as it is.

## Threshold log

Added by the first commit (§15.1), in SP7a's format: one line per change, naming TIGHTEN or LOOSEN and its approval.

- 2026-12-05 — SP7c Task 1: startedSps gains 'SP7c' (spec §15.1); F1 convergeTicks, tickLogDiffs, F2 updatesOverCap, diffBytesPerVoxel, remeshHz, tickP95Ms, F3 idleTicks, idleDiffEntries, idleUnsettledChanged, ticksOutsideFront activeFrom 'SP7c' → 'SP7e' (LOOSEN, parked: approval III, "Sí, apruébalas las cuatro"; each returns to 'SP7c' with its metric); F1 volumeDrift max 0, returnMismatch max 0, restTicks max 20000 added at 'SP7e' (TIGHTEN; plan: parked until F1's metric lands, approval I's stricter checks).
- 2026-12-06 — SP7c Task 23: A2 permanenceSpring, permanenceSea, permanenceRiver, permanenceTagged added max 0 (TIGHTEN, new parts approved with the spec §12.1; Spec correction 10).
- 2026-12-08 — SP7c Task 38: F2 diffBytesPerVoxel max 5 → 5.25 (LOOSEN, approved by the user on 2026-12-08, rulings R32: D35's whole-record count kept, a sparse entry being exactly 5 B, so headers and sections may add at most 5 %; both F2 floods read 5.045). Still parked at 'SP7e' until S2.
- 2026-12-08 — SP7c Task 39: the bench project sets `benchmark.suppressExportGetterWarnings: true` in `vitest.config.ts` (a measurement correction, approved by the user on 2026-12-08, rulings R35 (2): vitest 5's bench-mode export-getter tracker, a counter wrapped around every module export getter, about doubled `sim.tick`'s per-update cost and quadrupled `sim.classify`'s; it is a harness cost the tests and the shipped bundle never pay). No threshold or gate changed; every baseline is re-recorded with the tracker off.
- 2026-12-08 — SP7c Task 39: bench gates sim.tick ≤ 4 ms p95 (gated through p99) and persist.flush.flood ≤ 2 ms p99 (new gates approved with the spec, §12.3); test/baselines.json gains sim.classify, sim.tick, persist.flush.flood (p50 3.968, 1.386 and 0.273 ms; sim.tick p99 2.806 ms at cap 256, persist.flush.flood p99 0.497 ms), every row re-recorded with the tracker off.
- 2026-12-08 — SP7c Task 39: SIM_MAX_UPDATES 8192 → 256 (§4.11 amendment, the cap set by measurement, Point 3 (a); not a gate change): sim.tick p99 on the worst flood 32.36 / 17.42 / 9.62 / 5.94 / 4.13 (4.08 again) / 3.15 ms at caps 8,192 … 256.
- 2026-12-08 — SP7c S1 (Task 41's Step 0, after MP3, which took in MP2: rulings R22, R38): F1 convergeTicks, tickLogDiffs, volumeDrift, returnMismatch, restTicks and F3 idleTicks, idleDiffEntries, idleUnsettledChanged, ticksOutsideFront activeFrom 'SP7e' → 'SP7c' (TIGHTEN, Approval III: switched on as they land); measured F1 35 / 0 / 0 / 0 / 8,178 and F3 0 / 0 / 0 / 0 on fast and quick.
- 2026-12-08 — SP7c S2: F2 updatesOverCap, diffBytesPerVoxel, remeshHz and tickP95Ms activeFrom 'SP7e' → 'SP7c' (TIGHTEN, Approval III); updatesOverCap, diffBytesPerVoxel, remeshHz gain tiers ['quick', 'full'] (LOOSEN: fast dropped, approved with the spec's §12.1 tier cell "quick"); measured on quick updatesOverCap 0, diffBytesPerVoxel 5.046, remeshHz 10 (F2's quick flood at cap 256), tickP95Ms 1.879 on every tier (the committed `sim.tick` record).
- 2026-12-08 — SP7c Task 41: DT1 simDiffs added max 0, activeFrom 'SP7c' (TIGHTEN, spec §12.1); measured 0 on fast and quick; classifyParked recorded 0.
- 2026-12-08 — SP7c Task 43: G1 floodP95 max 16.7, floodOver33 max 0, floodMainP95 max 6, floodTickP95 max 4, floodEditVisibleP95 max 50 added at 'SP7e' (TIGHTEN; parked as a plan device, not an approval, until Task 44's file; the gates themselves approved with the spec §12.3).
- 2026-12-10 — SP7c Task 44 (resumed as 44c): G1 floodP95, floodOver33, floodMainP95, floodTickP95, floodEditVisibleP95 activeFrom 'SP7e' → 'SP7c' (TIGHTEN, new gates approved with the spec §12.3; floodTickP95 read as the whole flood's busy-tick p95 with held ticks counted, the user's reading (c) of 2026-12-10, "Tick: c", its 4 ms bound unchanged); every G1, G1.enter and G2 cell re-read from assets/sp7c; measured 4.165, 0, 2.005, 3.14, 12.675 on eDP-1 at 240 Hz (Task 44e's bench3 on 2383a76c, 2026-12-11, the busy ticks counted from the flood's start: 255, 41 held; rulings R62-R67, the SP7b rule R12's repeat of bench2; pacing 4.165 ms, probe median 4.200; hottest zone 42 °C at the start). Task 44c's first reading on 3ed46a38, 4.165, 0, 1.985, 2.655, 8.79, counted 106 of L12's busy ticks (rulings R62) and is superseded.
