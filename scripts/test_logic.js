const assert = require("assert");
const fs = require("fs");
const os = require("os");
const path = require("path");
const { execFileSync } = require("child_process");

const ROOT_DIR = path.resolve(__dirname, "..");
const GAME_JS = path.join(ROOT_DIR, "src", "game.js");
const ARTIFACT_HTML = path.join(ROOT_DIR, "public", "index.html");
const TMP_JS = path.join(os.tmpdir(), "remnant_of_stigma_v8_check.js");

// Deterministic Mulberry32 PRNG for statistical distribution checks
function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// 1. Syntax & Bundle checks
execFileSync("node", ["--check", GAME_JS], { stdio: "inherit" });
const html = fs.readFileSync(ARTIFACT_HTML, "utf8");
const sizeKB = fs.statSync(ARTIFACT_HTML).size / 1024;
assert(!html.includes("/*__ASSET_PAYLOAD__*/"), "Asset placeholder left behind!");
assert(!html.includes("/*__GAME_ENGINE_JS__*/"), "JS placeholder left behind!");
const webpMatches = html.match(/data:image\/webp;base64,/g) || [];
assert.strictEqual(webpMatches.length, 47, `Expected 47 WebP URIs, got ${webpMatches.length}`);
assert(sizeKB < 1900, `Bundle size ${sizeKB.toFixed(1)} KB exceeds 1900 KB limit`);

const inlineScripts = [...html.matchAll(/<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/g)].map((m) => m[1]);
assert.strictEqual(inlineScripts.length, 2, `Expected 2 inline scripts, got ${inlineScripts.length}`);
fs.writeFileSync(TMP_JS, inlineScripts[1], "utf8");
execFileSync("node", ["--check", TMP_JS], { stdio: "inherit" });
console.log(`[PASS] Syntax & bundle checks (${sizeKB.toFixed(1)} KB, ${webpMatches.length} WebP URIs)`);

const game = require(GAME_JS);
const state = game.createInitialState("standard", "south");

// 2. 32x32 Grid, Strategic 2-Tier Cliffs, Cliff Leap Traits, & 100% Ramp Connectivity
assert.strictEqual(game.GRID_SIZE, 32, "Grid must be 32x32");
let twoTierCliffPairs = [];
for (let y = 0; y < 32; y++) {
  for (let x = 0; x < 32; x++) {
    if (x + 1 < 32) {
      const d = Math.abs(game.ELEV[y][x] - game.ELEV[y][x + 1]);
      assert(d <= 2, `Shear cliff >= 3 between (${x},${y}) and (${x + 1},${y})`);
      if (d === 2 && !game.isPillarTile(x, y) && !game.isPillarTile(x + 1, y)) {
        twoTierCliffPairs.push([[x, y], [x + 1, y]]);
      }
    }
    if (y + 1 < 32) {
      const d = Math.abs(game.ELEV[y][x] - game.ELEV[y + 1][x]);
      assert(d <= 2, `Shear cliff >= 3 between (${x},${y}) and (${x},${y + 1})`);
      if (d === 2 && !game.isPillarTile(x, y) && !game.isPillarTile(x, y + 1)) {
        twoTierCliffPairs.push([[x, y], [x, y + 1]]);
      }
    }
  }
}
assert(twoTierCliffPairs.length >= 6, `Expected strategic 2-tier cliffs on map, found ${twoTierCliffPairs.length}`);

// Normal maxClimb=1 BFS from south staging must still reach all 5 squad centers via ramps
const visited = new Set(["15,28"]);
const q = [[15, 28]];
while (q.length) {
  const [cx, cy] = q.shift();
  for (const [dx, dy] of [[0, 1], [0, -1], [1, 0], [-1, 0]]) {
    const nx = cx + dx, ny = cy + dy;
    const k = `${nx},${ny}`;
    if (nx >= 0 && ny >= 0 && nx < 32 && ny < 32 && !visited.has(k) && !game.isPillarTile(nx, ny)) {
      if (Math.abs(game.ELEV[ny][nx] - game.ELEV[cy][cx]) <= 1) {
        visited.add(k); q.push([nx, ny]);
      }
    }
  }
}
for (const sq of game.SQUAD_DEFS) {
  assert(visited.has(`${sq.cx},${sq.cy}`), `Squad ${sq.id} center unreachable for normal units!`);
}

// Verify Cliff Leap traits (Ria wind_step, Yujin skirmisher, Assault bloodlust = maxClimb 2; Garen/Hansol = 1)
const leapSt = game.createInitialState("standard", "south");
assert.strictEqual(game.getUnitMaxClimb(game.getUnitById(leapSt, "archer")), 2, "Ria (wind_step) must have maxClimb 2");
assert.strictEqual(game.getUnitMaxClimb(game.getUnitById(leapSt, "lancer")), 2, "Yujin (skirmisher) must have maxClimb 2");
assert.strictEqual(game.getUnitMaxClimb(game.getUnitById(leapSt, "g2_swA")), 2, "Assault soldier (bloodlust) must have maxClimb 2");
assert.strictEqual(game.getUnitMaxClimb(game.getUnitById(leapSt, "shield")), 1, "Garen must have maxClimb 1");
assert.strictEqual(game.getUnitMaxClimb(game.getUnitById(leapSt, "hero")), 1, "Hansol must have maxClimb 1");

// Test direct 2-tier cliff step using an open cliff pair (e.g., East watchtower rim)
const openCliff = twoTierCliffPairs.find(([a, b]) => !game.getUnitAt(leapSt, a[0], a[1]) && !game.getUnitAt(leapSt, b[0], b[1]));
assert(openCliff, "Must find unoccupied 2-tier cliff pair to test Cliff Leap");
const [[cx1, cy1], [cx2, cy2]] = openCliff;
const lowPt = game.ELEV[cy1][cx1] < game.ELEV[cy2][cx2] ? [cx1, cy1] : [cx2, cy2];
const highPt = game.ELEV[cy1][cx1] < game.ELEV[cy2][cx2] ? [cx2, cy2] : [cx1, cy1];
const riaLeap = game.getUnitById(leapSt, "archer");
const garenNoLeap = game.getUnitById(leapSt, "shield");
riaLeap.placed = true; riaLeap.gx = lowPt[0]; riaLeap.gy = lowPt[1]; riaLeap.mv = 40;
riaLeap.moveAnchor = { gx: lowPt[0], gy: lowPt[1], mvAtAnchor: 40, spentFromAnchor: 0 };
const riaReach = game.getReachableTiles(riaLeap, leapSt);
assert(riaReach.some((t) => t.gx === highPt[0] && t.gy === highPt[1]), "Cliff-leap unit must scale 2-tier cliff directly");
riaLeap.placed = false;
garenNoLeap.placed = true; garenNoLeap.gx = lowPt[0]; garenNoLeap.gy = lowPt[1]; garenNoLeap.mv = 25;
garenNoLeap.moveAnchor = { gx: lowPt[0], gy: lowPt[1], mvAtAnchor: 25, spentFromAnchor: 0 };
const directStepCost = game.getStepMoveCost(lowPt[0], lowPt[1], highPt[0], highPt[1], garenNoLeap);
assert.strictEqual(directStepCost, Infinity, "Normal maxClimb=1 unit must get Infinity direct step cost on 2-tier cliff");
console.log(`[PASS] 32x32 map (${twoTierCliffPairs.length} 2-tier cliff edges, Cliff Leap verified, ${visited.size} ramp-connected tiles)`);

// 3. Roster, 5 Enemy Squads (20 enemies incl. G1 Shield Wall & 4 Robed Hexers), & Separated 4 Potions + 3 Tools
assert.strictEqual(game.getAllAllies(state).length, 5, "Must have 5 playable allies");
assert.strictEqual(game.getLivingUnits(state, "ally").length, 0, "All 5 allies must start unplaced");
assert.strictEqual(game.getLivingUnits(state, "enemy").length, 20, "Must have 20 enemies across 5 squads (incl. G1 phalanx shield pair)");
const hexers = game.getLivingUnits(state, "enemy").filter((e) => e.isHexer && e.armor === "robe");
assert.strictEqual(hexers.length, 4, `Expected 4 robed Imperial Hexers in G2-G5, got ${hexers.length}`);
assert.strictEqual(game.POTION_ITEMS.length, 4, "Must define 4 recovery potions");
assert.strictEqual(game.TOOL_ITEMS.length, 3, "Must define 3 tactical tools");
assert.strictEqual(game.PARTY_ITEMS.length, 7, "Must combine 7 total party consumables (4 potions + 3 tools)");
assert(
  state.items.heal_elixir === 4 && state.items.regen_elixir === 3 && state.items.stamina_tonic === 3 && state.items.clarity_incense === 3
    && state.items.smoke_pouch === 3 && state.items.fire_flask === 3 && state.items.ward_talisman === 3,
  "Initial potion/tool stock mismatch"
);
console.log("[PASS] 5 allies + 20 enemies (G1 phalanx pair + 4 Hexers) + 4 potions & 3 tactical tools");

// 4. Custom Deployment Zone Brush & Manual Unit Placement
assert(!game.isValidCustomDeployPaintTile(15, 3, state), "Must forbid painting on Boss");
assert(!game.isValidCustomDeployPaintTile(15, 20, state), "Must forbid painting within 3 tiles of Group 1");
assert(game.toggleCustomDeployTile(state, 15, 24, true), "Must allow painting (15,24)");
assert(game.placeAllyUnit(state, "shield", 15, 24), "Must allow placing Garen on (15,24)");
assert(!game.placeAllyUnit(state, "hero", 0, 0), "Must reject placing outside deployZone");
assert(game.toggleCustomDeployTile(state, 15, 24, false), "Must allow erasing painted tile");
assert(!game.getUnitById(state, "shield").placed, "Erasing occupied tile must unplace unit");
for (const zoneName of ["west", "east", "south"]) {
  const zst = game.createInitialState("standard", zoneName);
  assert(game.autoFillDeployment(zst), `autoFillDeployment failed for ${zoneName}`);
  assert.strictEqual(game.getLivingUnits(zst, "ally").length, 5);
  for (const a of game.getLivingUnits(zst, "ally")) {
    assert(!game.isHostileOrthogonalTile(a.gx, a.gy, "ally", zst));
  }
}
console.log("[PASS] Manual placement, custom zone brush, & south/west/east staging");

// 5. Composite 4-Resource Equations (CT, MV, AP, SP) & Armor/Class/Trait Differentiation
const eqSt = game.createInitialState("standard", "south");
game.autoFillDeployment(eqSt);
const garen = game.getUnitById(eqSt, "shield");  // Plate Vanguard
const ria = game.getUnitById(eqSt, "archer");    // Cloth Ranger (wind_step)
const seorin = game.getUnitById(eqSt, "ally");   // Robe Mystic (mana_conduit)
const hansol = game.getUnitById(eqSt, "hero");   // Leather Stigma Blade

const gCaps = game.computeUnitResourceCaps(garen);
const rCaps = game.computeUnitResourceCaps(ria);
const sCaps = game.computeUnitResourceCaps(seorin);
assert(rCaps.maxMv > gCaps.maxMv + 15, `Cloth ranger MV (${rCaps.maxMv}) must significantly exceed Plate vanguard (${gCaps.maxMv})`);
assert(sCaps.maxAp > gCaps.maxAp, `Mystic maxAp (${sCaps.maxAp}) must exceed Vanguard (${gCaps.maxAp})`);

const gRates = game.computeUnitRegenRates(garen, 70, eqSt);
const rRates = game.computeUnitRegenRates(ria, 70, eqSt);
const sRates = game.computeUnitRegenRates(seorin, 70, eqSt);
assert(rRates.ctRate > gRates.ctRate * 1.4, `Ria CT rate (${rRates.ctRate}) must strongly exceed Plate Garen (${gRates.ctRate})`);
assert(sRates.spRegen > rRates.spRegen, `Robe Mystic SP regen (${sRates.spRegen}) must exceed Ranger (${rRates.spRegen})`);

// Ultimate dual-resource check: requires BOTH AP >= 55 AND SP >= 100
const ult = hansol.skills[hansol.skills.length - 1];
hansol.sp = 100; hansol.ap = 40;
assert(!game.canUseSkill(hansol, ult), "Ultimate must fail when SP=100 but AP < 55");
hansol.sp = 95; hansol.ap = 90;
assert(!game.canUseSkill(hansol, ult), "Ultimate must fail when AP=90 but SP < 100");
hansol.sp = 100; hansol.ap = 55;
assert(game.canUseSkill(hansol, ult), "Ultimate must succeed when BOTH AP >= 55 and SP >= 100");
console.log("[PASS] 4-resource composite equations (CT/MV/AP/SP) & dual AP+SP ultimate gate");

// 6. Elevation-Weighted Split Movement, Backtrack MV Refund & Post-Action Hit-and-Run Anchor Lock
const mvSt = game.createInitialState("standard", "south");
mvSt.phase = "player";
game.placeAllyUnit(mvSt, "hero", 12, 26);
const h = game.getUnitById(mvSt, "hero");
h.gx = 12; h.gy = 21; // elev 0
assert.strictEqual(game.ELEV[21][12], 0);
assert.strictEqual(game.ELEV[20][12], 1);
const flatCost = game.getStepMoveCost(12, 21, 13, 21, h);
const upCost = game.getStepMoveCost(12, 21, 12, 20, h);
const downCost = game.getStepMoveCost(12, 20, 12, 21, h);
assert.strictEqual(flatCost, 10, `Flat step must cost 10, got ${flatCost}`);
assert(upCost > flatCost, `Uphill (${upCost}) must cost more than flat (${flatCost})`);
assert(downCost < flatCost, `Downhill (${downCost}) must cost less than flat (${flatCost})`);
assert(game.getStepMoveCost(12, 21, 12, 20, garen) > game.getStepMoveCost(12, 21, 12, 20, ria), "Plate uphill must cost more than Cloth/wind_step");

game.beginUnitTurn(h, mvSt, mulberry32(42));
const startMv = h.mv;
const reach1 = game.getReachableTiles(h, mvSt);
const stepForward = reach1.find((t) => t.gx === 12 && t.gy === 23);
assert(stepForward && stepForward.deltaMv === 20 && !stepForward.isBacktrack, "2 flat steps forward must cost +20 MV");
const out1 = game.applyMoveOutcome(h, stepForward.gx, stepForward.gy, stepForward.anchorCost);
assert.strictEqual(out1.deltaMv, 20);
assert.strictEqual(h.mv, startMv - 20);

const reach2 = game.getReachableTiles(h, mvSt);
const midBack = reach2.find((t) => t.gx === 12 && t.gy === 22);
const originBack = reach2.find((t) => t.gx === 12 && t.gy === 21);
assert(midBack && midBack.isBacktrack && midBack.deltaMv === -10, "Closer tile must offer +10 MV backtrack refund");
assert(originBack && originBack.isBacktrack && originBack.isOrigin && originBack.deltaMv === -20, "Origin tile must offer +20 MV full refund");

const outBack = game.applyMoveOutcome(h, midBack.gx, midBack.gy, midBack.anchorCost);
assert.strictEqual(outBack.refunded, 10);
assert.strictEqual(h.mv, startMv - 10);

const mvBeforeAct = h.mv;
game.lockPreActionMoveAnchor(h);
const reachAfterAct = game.getReachableTiles(h, mvSt);
assert(!reachAfterAct.some((t) => t.isBacktrack), "After action, pre-action tiles must NOT refund MV");
assert(reachAfterAct.length > 0 && h.mv === mvBeforeAct, "Post-action Hit-and-Run must remain usable with remaining MV");
console.log("[PASS] Elevation MV costs (up>flat>down), split-move, path-backtrack MV refund, & Hit-and-Run lock");

// 7. Individual CTB Timeline & Unused MV/AP -> CT Carry-Over Acceleration
const ctbSt = game.createInitialState("standard", "south");
game.autoFillDeployment(ctbSt);
const firstActor = game.advanceCTBToNextActor(ctbSt, mulberry32(7));
assert(firstActor && firstActor.team === "ally", "First CTB actor in South deploy must be an ally");
game.beginUnitTurn(firstActor, ctbSt, mulberry32(8));
const idleRefund = game.computeTurnEndCTRefund(firstActor);
assert(idleRefund.ctBonus >= 25, `Conserving MV+AP must grant strong CT carry-over, got ${idleRefund.ctBonus}`);
firstActor.mv = 0; firstActor.ap = 0;
firstActor.turnMvSpent = firstActor.maxMv; firstActor.turnApSpent = firstActor.maxAp;
const spentRefund = game.computeTurnEndCTRefund(firstActor);
assert(spentRefund.ctBonus === 0 && spentRefund.fatigueDelta < 0, "Spending full MV+AP must give 0 CT bonus and cause fatigue");
const orderPreview = game.predictTurnOrder(ctbSt, 16, false);
assert.strictEqual(orderPreview.length, 16, "predictTurnOrder must forecast 16 upcoming CTB turns");
console.log(`[PASS] CTB timeline ordering, unused MV/AP CT carry-over (+${idleRefund.ctBonus} CT vs 0), & overexertion fatigue`);

// 8. 3 Domains x 9 Affinities x 4 Armor Materials
assert.strictEqual(Object.keys(game.AFFINITY_DEFS).length, 9, "Must have 9 affinities across 3 domains");
assert.strictEqual(Object.keys(game.ARMOR_DEFS).length, 4, "Must have 4 armor materials");
const affSt = game.createInitialState("standard", "south");
const plateGuard = game.getUnitById(affSt, "g1_shA");
const robeHexer = game.getUnitById(affSt, "g2_hx");
const slashSkill = game.SKILLS.hero[0];     // slash
const bluntSkill = game.SKILLS.shield[0];   // blunt
const arcaneSkill = game.SKILLS.ally[0];    // arcane
const illusionSkill = game.SKILLS.ally[2];  // illusion (mental)

const slashVsPlate = game.computeAffinityMultiplier(hansol, plateGuard, slashSkill).mult;
const bluntVsPlate = game.computeAffinityMultiplier(garen, plateGuard, bluntSkill).mult;
const arcaneVsPlate = game.computeAffinityMultiplier(seorin, plateGuard, arcaneSkill).mult;
const slashVsRobe = game.computeAffinityMultiplier(hansol, robeHexer, slashSkill).mult;
const arcaneVsRobe = game.computeAffinityMultiplier(seorin, robeHexer, arcaneSkill).mult;

assert(slashVsPlate < bluntVsPlate && bluntVsPlate < arcaneVsPlate);
assert(arcaneVsRobe < 0.8 && slashVsRobe > 1.2);
assert(game.computeAffinityMultiplier(seorin, plateGuard, illusionSkill).mult > game.computeAffinityMultiplier(seorin, robeHexer, illusionSkill).mult);
console.log("[PASS] 3 Domains × 9 Affinities × 4 Armor Materials resistance coherence");

// 9. Fuzzy Condition Band, Skewed Min-Max Damage Statistics, Hit/Evade, Crit & Nearby Comrade Morale Rally
const rng = mulberry32(2026);
const statSt = game.createInitialState("standard", "south");
game.placeAllyUnit(statSt, "hero", 14, 26);
game.placeAllyUnit(statSt, "shield", 15, 26);
const aHero = game.getUnitById(statSt, "hero");
const aGaren = game.getUnitById(statSt, "shield");
const targetG1 = game.getUnitById(statSt, "g1_shA");
aHero.gx = 14; aHero.gy = 22; aGaren.gx = 15; aGaren.gy = 22; targetG1.gx = 14; targetG1.gy = 20;

const band = game.getConditionBand(aHero);
assert(band.max > band.min, "Condition must be a fuzzy range band");
const samples = new Set();
for (let i = 0; i < 60; i++) {
  const s = game.sampleCondition(aHero, rng);
  assert(s >= band.min && s <= band.max);
  samples.add(s);
}
assert(samples.size >= 4);

let sumHigh = 0, sumLow = 0;
const N = 500;
for (let i = 0; i < N; i++) {
  sumHigh += game.rollSkewedDamage(43, 57, 95, 14, rng);
  sumLow += game.rollSkewedDamage(43, 57, 15, 14, rng);
}
const meanHigh = sumHigh / N, meanLow = sumLow / N;
assert(meanHigh > 51.5 && meanLow < 48.5 && meanHigh - meanLow > 4.0);

let allyCrits = 0, enemyCrits = 0, enemyMisses = 0;
for (let i = 0; i < 250; i++) {
  const rA = game.rollCombatHitOutcome(aHero, targetG1, aHero.skills[0], statSt, rng);
  if (!rA.evaded && rA.isCrit) allyCrits++;
  const rE = game.rollCombatHitOutcome(targetG1, aHero, targetG1.skills[0], statSt, rng);
  if (rE.evaded) enemyMisses++;
  else if (rE.isCrit) enemyCrits++;
}
assert(allyCrits > 0 && enemyCrits > 0 && enemyMisses > 0);

aGaren.condBase = 50;
game.applyNearbyMoraleRally(aHero, statSt, "crit");
assert.strictEqual(aGaren.condBase, 55);
game.applyNearbyMoraleRally(aHero, statSt, "kill");
assert.strictEqual(aGaren.condBase, 65);
console.log(`[PASS] Fuzzy condition band, skewed damage (Peak ${meanHigh.toFixed(1)} vs Tired ${meanLow.toFixed(1)}), symmetric Crit/Evade, & comrade rally`);

// 10. Multi-Group Aggro, Non-Combat March MV Boost, Squad-Clear Rally, & 4-Way Exclusion Invariant
const bSt = game.createInitialState("standard", "south");
bSt.phase = "player";
game.placeAllyUnit(bSt, "shield", 15, 30);
game.placeAllyUnit(bSt, "hero",   14, 30);
game.placeAllyUnit(bSt, "lancer", 16, 30);
game.placeAllyUnit(bSt, "ally",   15, 29);
game.placeAllyUnit(bSt, "archer", 16, 29);
const bh = game.getUnitById(bSt, "hero");
assert.strictEqual(game.checkSquadAlerts(bSt).length, 0);
const marchRates = game.computeUnitRegenRates(bh, 70, bSt);
const g1Lead = game.getUnitById(bSt, "g1_shA");
assert.strictEqual(game.chooseBestEnemyAction(g1Lead, bSt).type, "standby");
bh.gx = 14; bh.gy = 25;
const alerted = game.checkSquadAlerts(bSt);
assert.strictEqual(alerted.length, 1);
const combatRates = game.computeUnitRegenRates(bh, 70, bSt);
assert(marchRates.mvRegen > combatRates.mvRegen);
game.beginUnitTurn(g1Lead, bSt, rng);
const g1Act = game.chooseBestEnemyAction(g1Lead, bSt);
assert(g1Act && (g1Act.type === "move" || g1Act.type === "attack"));
assert(!game.isHostileOrthogonalTile(g1Act.moveTo.gx, g1Act.moveTo.gy, "enemy", bSt));

bh.hp = 100; bh.ap = 20; bh.condBase = 50;
for (const m of game.getSquadLivingUnits(bSt, "g1")) m.hp = 0;
assert.strictEqual(game.checkSquadClears(bSt).length, 1);
assert.strictEqual(bh.hp, 100 + Math.round(bh.maxHp * 0.25));
assert.strictEqual(bh.ap, 50);
assert(bh.condBase > 50);

game.beginUnitTurn(bh, bSt, rng);
const bReach = game.getReachableTiles(bh, bSt);
assert(!bReach.some((t) => game.isHostileOrthogonalTile(t.gx, t.gy, "ally", bSt)));
assert.strictEqual(game.getSkillTargetTiles(bh, bh.skills[0], { gx: 15, gy: 15 }).length, 8);
console.log("[PASS] Multi-group aggro, march MV boost, squad-clear AP/HP/condition rally, & 4-way exclusion");

// 11. v8 Symmetric 1-Tile Straight Phalanx Gap Wall (Allies & Enemies)
const gapSt = game.createInitialState("standard", "south");
// Group 1 naturally forms an enemy phalanx wall between g1_shA (14,20) and g1_shB (16,20) sealing (15,20) against allies!
assert(game.isSealedFormationGap(15, 20, "ally", gapSt), "Group 1 (14,20)-(16,20) must seal gap (15,20) against allies");
assert(!game.isSealedFormationGap(15, 20, "enemy", gapSt), "Group 1 (14,20)-(16,20) must NOT seal gap (15,20) against enemies");
const enemyLinks = game.getSealedGapLinks("enemy", gapSt);
assert(enemyLinks.some((l) => l.gx === 15 && l.gy === 20), "getSealedGapLinks must report (15,20) enemy shield wall");
const gapHero = game.getUnitById(gapSt, "hero");
gapHero.placed = true; gapHero.gx = 15; gapHero.gy = 21;
assert(game.isBlockedForTraversal(15, 20, gapSt, gapHero), "Allies must NOT pass through enemy 1-tile phalanx gap (15,20)");
assert(!game.canStopOnTile(15, 20, gapHero, gapSt), "Allies must NOT stop on enemy 1-tile phalanx gap (15,20)");
const gapEnemy = game.getUnitById(gapSt, "g1_sp"); // Same team as g1_shA/g1_shB
assert(!game.isBlockedForTraversal(15, 20, gapSt, gapEnemy), "Enemies MUST pass freely through their own phalanx gap (15,20)");
assert(game.canStopOnTile(15, 20, gapEnemy, gapSt), "Enemies MUST be allowed to stop inside their own phalanx gap (15,20)");

// Symmetric Ally Phalanx Wall: Garen (14,25) + Hansol (16,25) sealing (15,25) against enemies
const gapShield = game.getUnitById(gapSt, "shield");
const gapLancer = game.getUnitById(gapSt, "lancer");
gapShield.placed = true; gapShield.gx = 14; gapShield.gy = 25;
gapHero.gx = 16; gapHero.gy = 25;
gapLancer.placed = true; gapLancer.gx = 15; gapLancer.gy = 26;
assert(game.isSealedFormationGap(15, 25, "enemy", gapSt), "Allies (14,25)-(16,25) must seal gap (15,25) against enemies");
assert(game.isBlockedForTraversal(15, 25, gapSt, gapEnemy), "Enemies must NOT pass through ally 1-tile phalanx gap");
assert(!game.canStopOnTile(15, 25, gapEnemy, gapSt), "Enemies must NOT stop on ally 1-tile phalanx gap");
assert(!game.isBlockedForTraversal(15, 25, gapSt, gapLancer), "Allies MUST pass freely through ally phalanx gap");
assert(game.canStopOnTile(15, 25, gapLancer, gapSt), "Allies MUST stop freely inside ally phalanx gap");
console.log("[PASS] v8 Symmetric 1-tile straight phalanx gap wall blocks enemy pass & stop while allowing same-team movement");

// 12. v8 Elevation Ledge Proximity & High/Low Ground Range Modifiers
const elevSt = game.createInitialState("standard", "south");
const eHero = game.getUnitById(elevSt, "hero");
const eLancer = game.getUnitById(elevSt, "lancer");
const eArcher = game.getUnitById(elevSt, "archer");
const eGuard = game.getUnitById(elevSt, "g1_shA");
// Move g1_shB out of the way so we test pure orthogonal exclusion at (12,20) [elev 1] vs (12,21) [elev 0]
game.getUnitById(elevSt, "g1_shB").hp = 0;
eGuard.gx = 12; eGuard.gy = 20; // elev 1
assert.strictEqual(game.ELEV[20][12], 1);
assert.strictEqual(game.ELEV[20][13], 1);
assert.strictEqual(game.ELEV[21][12], 0);
// Same elevation orthogonal (13,20) is EXCLUDED; different elevation ledge (12,21) is ALLOWED!
assert(game.isHostileOrthogonalTile(13, 20, "ally", elevSt), "Same-elevation Manhattan-1 tile must stay excluded");
assert(!game.isHostileOrthogonalTile(12, 21, "ally", elevSt), "Different-elevation cliff/ledge Manhattan-1 tile must allow standing!");
eHero.placed = true; eHero.gx = 12; eHero.gy = 22;
assert(game.canStopOnTile(12, 21, eHero, elevSt), "Ally must be able to stand right at the step foot below enemy");

// Melee (phys) range modifiers: uphill -1/tier, downhill unchanged, ledge allows Manhattan 1
const swordUp1 = game.getEffectiveRangeBounds(eHero, eHero.skills[0], { gx: 12, gy: 21 }, { gx: 12, gy: 20 }); // dElev=+1
assert.strictEqual(swordUp1.maxRange, 1, "Sword (range 2) uphill +1 tier must shrink to maxRange 1");
assert.strictEqual(swordUp1.minRange, 1, "Sword across elevation step must allow minRange 1");
const swordDown1 = game.getEffectiveRangeBounds(eHero, eHero.skills[0], { gx: 12, gy: 20 }, { gx: 12, gy: 21 }); // dElev=-1
assert.strictEqual(swordDown1.maxRange, 2, "Melee downhill must keep maxRange unchanged (2)");
assert.strictEqual(swordDown1.minRange, 1, "Melee downhill across step must allow minRange 1");
// +2 tier uphill check (lowPt -> highPt from our verified 2-tier cliff!)
const swordUp2 = game.getEffectiveRangeBounds(eHero, eHero.skills[0], { gx: lowPt[0], gy: lowPt[1] }, { gx: highPt[0], gy: highPt[1] });
assert.strictEqual(swordUp2.maxRange, 0, "Sword (range 2) uphill +2 tiers must drop to 0 (unreachable!)");
const spearUp2 = game.getEffectiveRangeBounds(eLancer, eLancer.skills[0], { gx: lowPt[0], gy: lowPt[1] }, { gx: highPt[0], gy: highPt[1] });
assert.strictEqual(spearUp2.maxRange, 1, "Lancer spear (range 3) uphill +2 tiers must drop to 1 (can still thrust up cliff!)");
// Ranged/Magic: -1 per +2 tiers up, +1 per -2 tiers down
const bowUp1 = game.getEffectiveRangeBounds(eArcher, eArcher.skills[0], { gx: 12, gy: 21 }, { gx: 12, gy: 20 });
assert.strictEqual(bowUp1.rangeDelta, 0, "Ranged uphill +1 tier must have 0 range change");
const bowUp2 = game.getEffectiveRangeBounds(eArcher, eArcher.skills[0], { gx: lowPt[0], gy: lowPt[1] }, { gx: highPt[0], gy: highPt[1] });
assert.strictEqual(bowUp2.maxRange, eArcher.skills[0].maxRange - 1, "Ranged uphill +2 tiers must lose -1 maxRange");
const bowDown2 = game.getEffectiveRangeBounds(eArcher, eArcher.skills[0], { gx: highPt[0], gy: highPt[1] }, { gx: lowPt[0], gy: lowPt[1] });
assert.strictEqual(bowDown2.maxRange, eArcher.skills[0].maxRange + 1, "Ranged downhill -2 tiers must gain +1 maxRange");
console.log("[PASS] v8 Ledge proximity unlock & elevation range rules (melee -1/tier up, ranged ±1 per 2 tiers)");

// 13. v8 Regen HoT Potion, Burn DoT, Smoke Zone Accuracy Penalty, & Pure Non-Numeric Forecast Tags
const toolSt = game.createInitialState("standard", "south");
game.autoFillDeployment(toolSt);
const tHero = game.getUnitById(toolSt, "hero");
const tArcher = game.getUnitById(toolSt, "archer");
const tEnemy = game.getUnitById(toolSt, "g1_shA");
tHero.hp = 100;
tHero.regenTurns = 3;
const regenTurn = game.beginUnitTurn(tHero, toolSt, rng);
assert.strictEqual(regenTurn.regenHeal, Math.round(tHero.maxHp * 0.12), "Regen HoT must heal 12% maxHp at turn start");
assert.strictEqual(tHero.hp, 100 + regenTurn.regenHeal);
game.tickUnitStatusesOnTurnEnd(tHero);
assert.strictEqual(tHero.regenTurns, 2, "regenTurns must decrement by 1 at turn end");

tEnemy.hp = 10;
tEnemy.burnTurns = 2;
const burnTurn = game.beginUnitTurn(tEnemy, toolSt, rng);
assert(burnTurn.burnDmg >= 1 && tEnemy.hp >= 1, "Burn DoT must deal damage while keeping minimum 1 HP");

// Smoke zone test
tArcher.gx = 14; tArcher.gy = 24;
tEnemy.gx = 14; tEnemy.gy = 20;
const clearHit = game.computeHitAndCrit(tArcher, tEnemy, tArcher.skills[0], toolSt).hitChance;
game.addSmokeZone(toolSt, [{ gx: 14, gy: 20 }], 2, tHero.id);
assert(game.isTileInSmoke(14, 20, toolSt), "Smoke tile must register in battle.smokeZones");
const smokedHit = game.computeHitAndCrit(tArcher, tEnemy, tArcher.skills[0], toolSt).hitChance;
assert(smokedHit <= clearHit - 20, `Smoke must strongly reduce ranged accuracy (${clearHit} -> ${smokedHit})`);
const smokedPrev = game.computeDamagePreview(tArcher, tEnemy, tArcher.skills[0], toolSt);
assert(smokedPrev.mods.some((m) => m.label.includes("연막")), "Smoked attack preview must include 연막 tactical tag");
for (const m of smokedPrev.mods) {
  assert(!/\d/.test(m.label), `Forecast mod tag must contain ZERO digits, found: "${m.label}"`);
  assert(!/^(강|중|약)$/.test(m.label), `Forecast mod tag must not use grade words, found: "${m.label}"`);
}
game.tickSmokeZonesForActor(toolSt, tHero.id);
assert(game.isTileInSmoke(14, 20, toolSt), "2-turn smoke must remain after 1 tick");
game.tickSmokeZonesForActor(toolSt, tHero.id);
assert(!game.isTileInSmoke(14, 20, toolSt), "2-turn smoke must expire after 2 ticks");
console.log("[PASS] v8 Regen HoT, Burn DoT, Smoke accuracy veil, & pure non-numeric forecast tags");

// 14. v8 Near-Tie Ally CTB Swap (<=12 CT, lossless) & Enemy Initiative Intercept (<=8 CT, fatigue cost)
const swapSt = game.createInitialState("standard", "south");
game.autoFillDeployment(swapSt);
const act1 = game.advanceCTBToNextActor(swapSt, mulberry32(11));
game.beginUnitTurn(act1, swapSt, mulberry32(12));
const swappables = game.getNearTieSwappableAllies(act1, swapSt, 12);
assert(swappables.length >= 1, `Turn 1 near-tie allies must offer >= 1 swap candidate, got ${swappables.length}`);
const act1PreCt = swapSt.turnStartPreCt;
const targetSwap = swappables[0];
const targetBeforeCt = targetSwap.ct;
const swapRes1 = game.performAllyCTBSwap(swapSt, targetSwap.id);
assert(swapRes1 && swapSt.activeUnitId === targetSwap.id, "Swap must switch active actor to chosen near-tie ally");
assert(Math.abs(act1.ct - act1PreCt) < 0.001, "Previous ally must restore exact pre-turn CT (zero inflation)");
// Swap back round-trip!
const swapRes2 = game.performAllyCTBSwap(swapSt, act1.id);
assert(swapRes2 && swapSt.activeUnitId === act1.id, "Round-trip swap back must restore original actor");
assert(Math.abs(targetSwap.ct - targetBeforeCt) < 0.001, "Round-trip swap must keep exact CT without inflation");
game.clearSwapWindow(swapSt);
assert.strictEqual(game.getNearTieSwappableAllies(act1, swapSt, 12).length, 0, "Spending MV/AP must close swap window");

// Enemy Initiative Intercept (<= 8 CT)
const intSt = game.createInitialState("standard", "south");
game.autoFillDeployment(intSt);
intSt.squads.g1.alerted = true;
const intEnemy = game.getUnitById(intSt, "g1_shA");
const intAlly = game.getUnitById(intSt, "hero");
intEnemy.ct = 101;
intAlly.ct = 95;
const interceptors = game.getInterceptableAlliesForEnemy(intEnemy, intSt, 101, 8);
assert(interceptors.some((a) => a.id === "hero"), "Ally within 8 CT of enemy must be eligible for initiative intercept");
const allyCondBefore = intAlly.condBase;
const intRes = game.performEnemyIntercept(intSt, intEnemy, intAlly, 101);
assert(intRes && intSt.activeUnitId === "hero", "Enemy intercept must grant turn to intercepting ally");
assert(intRes.fatigueDelta <= -6, `Enemy intercept must apply fatigue penalty, got ${intRes.fatigueDelta}`);
assert(intAlly.condBase <= allyCondBefore - 6, `Intercepting ally condition must drop (${allyCondBefore} -> ${intAlly.condBase})`);
assert(intEnemy.ct >= 100, `Intercepted enemy must remain at >=100 CT (${intEnemy.ct}) to act immediately next`);
console.log("[PASS] v8 Lossless near-tie ally CTB swap (<=12 CT) & enemy initiative intercept (<=8 CT, fatigue cost)");

// 15. Mobile Ergonomics, Radial/Floating Menu Clamping & 4-Way Facing Math
assert(html.includes("viewport-fit=cover"), "Missing safe-area viewport-fit=cover");
assert(!html.includes("user-scalable=no") && !html.includes("maximum-scale=1"), "Must never block browser pinch zoom");
assert(html.includes("touch-action: none"), "Canvas/minimap must declare touch-action: none");
assert(html.includes("100dvh"), "Shell must use 100dvh");
assert(html.includes("pointer: coarse"), "Must adapt tap targets for touch");
const pinch = game.computePinchCameraState(0.8, 120, 240, 100, 200, 200, 300, 390, 500, 0.38, 1.65);
assert(Math.abs(pinch.zoom - 1.6) < 1e-6);
const mClamp = game.clampFloatingMenuPos(1200, 360, 362, 226, 1280, 800, 10, 98, 74);
assert(mClamp.flipped && mClamp.x >= 10 && mClamp.x + 362 <= 1270);
const rClampDesk = game.clampRadialMenuCenter(20, 30, 118, 118, 1280, 800, 8, 98, 74);
assert(rClampDesk.x >= 126 && rClampDesk.y >= 216, "Radial menu must clamp safely inside desktop viewport");
const rClampMob = game.clampRadialMenuCenter(380, 820, 104, 104, 390, 844, 8, 56, 46);
assert(rClampMob.x + 104 <= 382 && rClampMob.y + 104 <= 798, "Radial menu must clamp safely inside mobile viewport");
assert.strictEqual(game.pickFacingDirectionFromOffset(35, -22, 20), "NE");
assert.strictEqual(game.pickFacingDirectionFromOffset(5, -5, 20), "center");
console.log("[PASS] Mobile viewport guardrails, pinch-zoom math, radial/floating menu clamping, & 4-way facing");

// 16. v8 UI Architecture, Hex Radial Spin-Morph, Orange ZOC, Pure Non-Numeric Forecast, & Zero-Slop Guards
assert(!/id="dialogue-overlay"[^>]*pointer-events-auto/.test(html), "#dialogue-overlay must NOT hardcode pointer-events-auto");
assert(html.includes("pointer-events: none !important;") && html.includes("visibility: hidden;"), "Hidden overlays must enforce pointer-events: none !important & visibility: hidden");
assert(html.includes('id="ctb-timeline-shell"') && html.includes('id="ctb-strip"'), "Missing Top-Left Scrollable CTB Turn Ribbon");
assert(html.includes("@property --fade-start") && html.includes("animation-timeline: scroll(self inline)"), "Missing MWG Scrollability Affordance Fades on CTB strip");
assert(html.includes('id="char-info-sheet"') && html.includes("grid-template-columns: minmax(0, 7fr) minmax(72px, 1fr)"), "Missing Bottom 1/5 Character Info Sheet");
assert(html.includes('id="sheet-metric-tip" popover="hint"'), "Missing native popover='hint' metric tooltip");
assert(html.includes('id="hex-radial-menu"') && html.includes('id="hex-wheel-rotor"') && html.includes('id="hex-center-hub"'), "Missing v8 Hex Radial Menu DOM");
assert(html.includes("hex-whirl-in") && html.includes("hex-whirl-back"), "Missing spin-morph radial animations");
assert(html.includes('id="intercept-bar"') && html.includes('id="btn-intercept-pass"'), "Missing Enemy Initiative Intercept Bar");
assert(html.includes("rgba(249, 115, 22, 0.18)"), "Missing v8 Orange enemy ZOC rendering");
assert(!html.includes("rgba(220, 38, 38, 0.14)"), "Legacy crimson enemy ZOC fill must be replaced with Orange");
assert(html.includes("SVG_CURSORS"), "Missing dynamic walking SVG cursors");

// Ensure removed v7 elements are cleanly gone
for (const staleId of ['id="unit-cmd-menu"', 'id="cmd-undo"', 'id="cmd-item-toggle"', 'id="fc-damage"', 'id="fc-odds-row"', 'id="fc-hp-text"', 'id="fc-ap-pill"']) {
  assert(!html.includes(staleId), `Stale v7 element found in v8 bundle: ${staleId}`);
}

const bannedSlopStrings = [
  "dock-hint",
  "규칙 안내",
  "WASD/드래그",
  "클릭 시 이동",
  "화면을 탭하여 계속",
  "배치 영역 밖 (2.영역설정으로 확장)",
  "정지 불가 (통과만 가능)",
];
for (const s of bannedSlopStrings) {
  assert(!html.includes(s), `Found banned AI-slop string in v8 bundle: ${s}`);
}
console.log("[PASS] v8 UI architecture, hex radial menu, orange ZOC, non-numeric forecast card, & zero-slop guards");

console.log("ALL V8 TACTICAL & RADIAL UX VERIFICATION CHECKS PASSED.");
