const assert = require("assert");
const fs = require("fs");
const os = require("os");
const path = require("path");
const { execFileSync } = require("child_process");

const ROOT_DIR = path.resolve(__dirname, "..");
const GAME_JS = path.join(ROOT_DIR, "src", "game.js");
const ARTIFACT_HTML = path.join(ROOT_DIR, "public", "index.html");
const TMP_JS = path.join(os.tmpdir(), "remnant_of_stigma_v7_check.js");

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
assert(sizeKB < 1850, `Bundle size ${sizeKB.toFixed(1)} KB exceeds 1850 KB limit`);

const inlineScripts = [...html.matchAll(/<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/g)].map((m) => m[1]);
assert.strictEqual(inlineScripts.length, 2, `Expected 2 inline scripts, got ${inlineScripts.length}`);
fs.writeFileSync(TMP_JS, inlineScripts[1], "utf8");
execFileSync("node", ["--check", TMP_JS], { stdio: "inherit" });
console.log(`[PASS] Syntax & bundle checks (${sizeKB.toFixed(1)} KB, ${webpMatches.length} WebP URIs)`);

const game = require(GAME_JS);
const state = game.createInitialState("standard", "south");

// 2. 32x32 Grid, Smooth Elevation & Full Connectivity across all 5 sectors
assert.strictEqual(game.GRID_SIZE, 32, "Grid must be 32x32");
for (let y = 0; y < 32; y++) {
  for (let x = 0; x < 32; x++) {
    if (x + 1 < 32) assert(Math.abs(game.ELEV[y][x] - game.ELEV[y][x + 1]) <= 1, `Cliff between (${x},${y}) and (${x + 1},${y})`);
    if (y + 1 < 32) assert(Math.abs(game.ELEV[y][x] - game.ELEV[y + 1][x]) <= 1, `Cliff between (${x},${y}) and (${x},${y + 1})`);
  }
}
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
  assert(visited.has(`${sq.cx},${sq.cy}`), `Squad ${sq.id} center unreachable!`);
}
console.log(`[PASS] 32x32 elevation smoothness & 100% map connectivity (${visited.size} walkable tiles)`);

// 3. Roster, 5 Enemy Squads (including Robed Hexers), & Party Items
assert.strictEqual(game.getAllAllies(state).length, 5, "Must have 5 playable allies");
assert.strictEqual(game.getLivingUnits(state, "ally").length, 0, "All 5 allies must start unplaced");
assert.strictEqual(game.getLivingUnits(state, "enemy").length, 20, "Must have 20 enemies across 5 squads");
const hexers = game.getLivingUnits(state, "enemy").filter((e) => e.isHexer && e.armor === "robe");
assert.strictEqual(hexers.length, 4, `Expected 4 robed Imperial Hexers in G2-G5, got ${hexers.length}`);
assert.strictEqual(game.PARTY_ITEMS.length, 3, "Must define 3 tactical party items");
assert(state.items.heal_elixir === 4 && state.items.stamina_tonic === 3 && state.items.clarity_incense === 3, "Initial item stock mismatch");
console.log("[PASS] 5 allies + 20 enemies (4 robed Imperial Hexers in G2-G5) + 3 tactical party items");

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

// 5. v7 Composite 4-Resource Equations (CT, MV, AP, SP) & Armor/Class/Trait Differentiation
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
console.log(`[PASS] v7 4-resource composite equations (CT/MV/AP/SP) & dual AP+SP ultimate gate`);

// 6. Elevation-Weighted Split Movement, Backtrack MV Refund & Post-Action Hit-and-Run Anchor Lock
const mvSt = game.createInitialState("standard", "south");
mvSt.phase = "player";
// Place Hansol near elevation boundary: (15,21) is elev 0, (15,20) is elev 1 -> wait: avoid g1 enemies by moving g1 out of way or using (12,21)->(12,20)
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
// Plate Garen pays more uphill than Wind-Step Ria!
assert(game.getStepMoveCost(12, 21, 12, 20, garen) > game.getStepMoveCost(12, 21, 12, 20, ria), "Plate uphill must cost more than Cloth/wind_step");

// Split movement forward -> partial MV spent -> click closer/origin tile -> MV refunded!
game.beginUnitTurn(h, mvSt, mulberry32(42));
const startMv = h.mv;
const reach1 = game.getReachableTiles(h, mvSt);
const stepForward = reach1.find((t) => t.gx === 12 && t.gy === 23); // 2 flat steps south = 20 MV
assert(stepForward && stepForward.deltaMv === 20 && !stepForward.isBacktrack, "2 flat steps forward must cost +20 MV");
const out1 = game.applyMoveOutcome(h, stepForward.gx, stepForward.gy, stepForward.anchorCost);
assert.strictEqual(out1.deltaMv, 20);
assert.strictEqual(h.mv, startMv - 20, "MV must decrease by 20 after moving 2 flat steps");

// Mid-turn reachable tiles now show closer tile (12,22) as backtrack (-10 MV) & origin (12,21) as backtrack (-20 MV)!
const reach2 = game.getReachableTiles(h, mvSt);
const midBack = reach2.find((t) => t.gx === 12 && t.gy === 22);
const originBack = reach2.find((t) => t.gx === 12 && t.gy === 21);
assert(midBack && midBack.isBacktrack && midBack.deltaMv === -10, "Closer tile must offer +10 MV backtrack refund");
assert(originBack && originBack.isBacktrack && originBack.isOrigin && originBack.deltaMv === -20, "Origin tile must offer +20 MV full refund");

const outBack = game.applyMoveOutcome(h, midBack.gx, midBack.gy, midBack.anchorCost);
assert.strictEqual(outBack.refunded, 10, "Moving to closer tile must refund 10 MV");
assert.strictEqual(h.mv, startMv - 10, "MV must restore cleanly on path backtrack");

// Acting locks pre-action moveAnchor while keeping remaining MV for post-action Hit-and-Run!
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
// Spend almost all MV + AP -> much smaller CT refund + fatigue penalty!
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

assert(slashVsPlate < bluntVsPlate && bluntVsPlate < arcaneVsPlate, `Plate must resist slash (${slashVsPlate}) > blunt (${bluntVsPlate}) < weak to arcane (${arcaneVsPlate})`);
assert(arcaneVsRobe < 0.8 && slashVsRobe > 1.2, `Robe must resist arcane (${arcaneVsRobe}) and be weak to slash (${slashVsRobe})`);
assert(game.computeAffinityMultiplier(seorin, plateGuard, illusionSkill).mult > game.computeAffinityMultiplier(seorin, robeHexer, illusionSkill).mult, "High-WIL/Robe hexer must resist mental illusion better than low-WIL plate guard");
console.log("[PASS] 3 Domains × 9 Affinities × 4 Armor Materials resistance coherence");

// 9. Fuzzy Condition Band, Skewed Min-Max Damage Statistics, Hit/Evade, Crit & Nearby Comrade Morale Rally
const rng = mulberry32(2026);
const statSt = game.createInitialState("standard", "south");
game.placeAllyUnit(statSt, "hero", 14, 26);
game.placeAllyUnit(statSt, "shield", 15, 26);
const aHero = game.getUnitById(statSt, "hero");
const aGaren = game.getUnitById(statSt, "shield");
const targetG1 = game.getUnitById(statSt, "g1_shA");
aHero.gx = 14; aHero.gy = 22; aGaren.gx = 15; aGaren.gy = 22; targetG1.gx = 14; targetG1.gy = 20; // Manhattan 2 & adjacent comrade

// Fuzzy condition band sampling fluctuates inside [min, max]
const band = game.getConditionBand(aHero);
assert(band.max > band.min, "Condition must be a fuzzy range band, not a fixed point");
const samples = new Set();
for (let i = 0; i < 60; i++) {
  const s = game.sampleCondition(aHero, rng);
  assert(s >= band.min && s <= band.max, `Sample ${s} outside band [${band.min}, ${band.max}]`);
  samples.add(s);
}
assert(samples.size >= 4, "Fuzzy condition must dynamically vary across samples");

// Skewed damage distribution test (N = 500): Peak condition (95) mean >> Exhausted condition (15) mean!
let sumHigh = 0, sumLow = 0;
const N = 500;
for (let i = 0; i < N; i++) {
  sumHigh += game.rollSkewedDamage(43, 57, 95, 14, rng);
  sumLow += game.rollSkewedDamage(43, 57, 15, 14, rng);
}
const meanHigh = sumHigh / N, meanLow = sumLow / N;
assert(meanHigh > 51.5 && meanLow < 48.5 && meanHigh - meanLow > 4.0, `Expected high-cond mean (${meanHigh.toFixed(2)}) >> low-cond mean (${meanLow.toFixed(2)})`);

// Hit/Evade & Crit work symmetrically for both allies & enemies!
let allyCrits = 0, enemyCrits = 0, enemyMisses = 0;
for (let i = 0; i < 250; i++) {
  const rA = game.rollCombatHitOutcome(aHero, targetG1, aHero.skills[0], statSt, rng);
  if (!rA.evaded && rA.isCrit) allyCrits++;
  const rE = game.rollCombatHitOutcome(targetG1, aHero, targetG1.skills[0], statSt, rng);
  if (rE.evaded) enemyMisses++;
  else if (rE.isCrit) enemyCrits++;
}
assert(allyCrits > 0 && enemyCrits > 0 && enemyMisses > 0, `Expected symmetric crits & evades (allyCrits=${allyCrits}, enemyCrits=${enemyCrits}, enemyMisses=${enemyMisses})`);

// Nearby comrade fatigue/condition rally on Crit (+5) & Kill (+10)
aGaren.condBase = 50;
game.applyNearbyMoraleRally(aHero, statSt, "crit");
assert.strictEqual(aGaren.condBase, 55, "Nearby comrade must gain +5 condition on ally Crit");
game.applyNearbyMoraleRally(aHero, statSt, "kill");
assert.strictEqual(aGaren.condBase, 65, "Nearby comrade must gain +10 condition on ally Kill");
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
assert.strictEqual(game.chooseBestEnemyAction(g1Lead, bSt).type, "standby", "Standby enemy must stay standby");
bh.gx = 14; bh.gy = 25;
const alerted = game.checkSquadAlerts(bSt);
assert.strictEqual(alerted.length, 1);
const combatRates = game.computeUnitRegenRates(bh, 70, bSt);
assert(marchRates.mvRegen > combatRates.mvRegen, "Non-combat march must boost MV regen");
game.beginUnitTurn(g1Lead, bSt, rng);
const g1Act = game.chooseBestEnemyAction(g1Lead, bSt);
assert(g1Act && (g1Act.type === "move" || g1Act.type === "attack"));
assert(!game.isHostileOrthogonalTile(g1Act.moveTo.gx, g1Act.moveTo.gy, "enemy", bSt), "Enemy AI must obey 4-way exclusion");

// Squad-clear rally restores +25% HP, +30 AP, +condition
bh.hp = 100; bh.ap = 20; bh.condBase = 50;
for (const m of game.getSquadLivingUnits(bSt, "g1")) m.hp = 0;
assert.strictEqual(game.checkSquadClears(bSt).length, 1);
assert.strictEqual(bh.hp, 100 + Math.round(bh.maxHp * 0.25));
assert.strictEqual(bh.ap, 50);
assert(bh.condBase > 50);

// 4-way exclusion + Manhattan-2 melee check
game.beginUnitTurn(bh, bSt, rng);
const bReach = game.getReachableTiles(bh, bSt);
assert(!bReach.some((t) => game.isHostileOrthogonalTile(t.gx, t.gy, "ally", bSt)), "Ally reach must obey 4-way exclusion");
assert.strictEqual(game.getSkillTargetTiles(bh, bh.skills[0], { gx: 15, gy: 15 }).length, 8, "Manhattan-2 melee must target exact 8 tiles");
console.log("[PASS] Multi-group aggro, march MV boost, squad-clear AP/HP/condition rally, & 4-way exclusion");

// 11. Mobile Ergonomics, Floating Menu Clamping & 4-Way Facing Math
assert(html.includes("viewport-fit=cover"), "Missing safe-area viewport-fit=cover");
assert(!html.includes("user-scalable=no") && !html.includes("maximum-scale=1"), "Must never block browser pinch zoom");
assert(html.includes("touch-action: none"), "Canvas/minimap must declare touch-action: none");
assert(html.includes("100dvh"), "Shell must use 100dvh");
assert(html.includes("pointer: coarse"), "Must adapt tap targets for touch");
const pinch = game.computePinchCameraState(0.8, 120, 240, 100, 200, 200, 300, 390, 500, 0.38, 1.65);
assert(Math.abs(pinch.zoom - 1.6) < 1e-6);
const mClamp = game.clampFloatingMenuPos(1200, 360, 362, 226, 1280, 800, 10, 98, 74);
assert(mClamp.flipped && mClamp.x >= 10 && mClamp.x + 362 <= 1270);
assert.strictEqual(game.pickFacingDirectionFromOffset(35, -22, 20), "NE");
assert.strictEqual(game.pickFacingDirectionFromOffset(5, -5, 20), "center");
console.log("[PASS] Mobile viewport guardrails, pinch-zoom math, floating menu clamping, & 4-way facing");

// 12. v7 UI Architecture, Native Popover/Scrollability & Zero-Slop Regression Guards
assert(!/id="dialogue-overlay"[^>]*pointer-events-auto/.test(html), "#dialogue-overlay must NOT hardcode pointer-events-auto");
assert(html.includes("pointer-events: none !important;") && html.includes("visibility: hidden;"), "Hidden overlays must enforce pointer-events: none !important & visibility: hidden");
assert(html.includes('id="ctb-timeline-shell"') && html.includes('id="ctb-strip"'), "Missing Top-Left Scrollable CTB Turn Ribbon");
assert(html.includes("@property --fade-start") && html.includes("animation-timeline: scroll(self inline)"), "Missing MWG Scrollability Affordance Fades on CTB strip");
assert(html.includes('id="char-info-sheet"') && html.includes("grid-template-columns: minmax(0, 7fr) minmax(72px, 1fr)"), "Missing Bottom 1/5 Character Info Sheet with exact 7/8 Data + 1/8 Portrait split");
assert(html.includes('id="sheet-metric-tip" popover="hint"'), "Missing native popover='hint' metric tooltip");
assert(html.includes('id="cmd-item-toggle"') && html.includes('id="cmd-item-sub"'), "Missing Party Item command blade");
assert(!html.includes('id="cmd-undo"'), "Teleport undo button (#cmd-undo) must be removed in favor of path-backtrack MV refund!");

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
  assert(!html.includes(s), `Found banned AI-slop string in v7 bundle: ${s}`);
}
console.log("[PASS] v7 UI architecture, CTB scrollability fades, 1/5 character sheet, & zero-slop regression guards");

console.log("ALL V7 DEEP TACTICAL SIMULATION VERIFICATION CHECKS PASSED.");
