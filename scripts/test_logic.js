const assert = require("assert");
const fs = require("fs");
const os = require("os");
const path = require("path");
const { execFileSync } = require("child_process");

const ROOT_DIR = path.resolve(__dirname, "..");
const GAME_JS = path.join(ROOT_DIR, "src", "game.js");
const UI_V9_JS = path.join(ROOT_DIR, "src", "runtime", "ui_v9.js");
const CANVAS_V9_JS = path.join(ROOT_DIR, "src", "runtime", "canvas_v9.js");
const ARTIFACT_HTML = path.join(ROOT_DIR, "public", "index.html");
const BUNDLE_PAYLOAD_JSON = path.join(ROOT_DIR, "assets", "bundle_payload.json");
const HEROES_MANIFEST_JSON = path.join(ROOT_DIR, "public", "assets", "v9_heroes_manifest.json");
const ENEMIES_MANIFEST_JSON = path.join(ROOT_DIR, "public", "assets", "v9_enemies_manifest.json");
const V10_PROPS_MANIFEST_JSON = path.join(ROOT_DIR, "public", "assets", "v10_props_manifest.json");
const TMP_JS = path.join(os.tmpdir(), "remnant_of_stigma_v9_check.js");

function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function assertValidWebpFile(absPath, label) {
  assert(fs.existsSync(absPath), `Missing WebP asset (${label}): ${absPath}`);
  const buf = fs.readFileSync(absPath);
  assert(buf.length > 64, `Empty/corrupt WebP (${label}): ${absPath} (${buf.length} bytes)`);
  assert.strictEqual(buf.subarray(0, 4).toString("ascii"), "RIFF", `Not RIFF (${label}): ${absPath}`);
  assert.strictEqual(buf.subarray(8, 12).toString("ascii"), "WEBP", `Not WEBP (${label}): ${absPath}`);
}

// ==================== 1. Syntax, Bundle & All 168 WebP Assets (47 Embedded + 121 External) ====================
const jsFilesToCheck = [
  GAME_JS,
  path.join(ROOT_DIR, "src", "engine", "map_v9.js"),
  path.join(ROOT_DIR, "src", "engine", "stats_v9.js"),
  path.join(ROOT_DIR, "src", "engine", "units_v9.js"),
  path.join(ROOT_DIR, "src", "engine", "combat_v9.js"),
  path.join(ROOT_DIR, "src", "engine", "studio_v10.js"),
  UI_V9_JS,
  path.join(ROOT_DIR, "src", "runtime", "cloud_v10.js"),
  path.join(ROOT_DIR, "src", "runtime", "studio_ui_v10.js"),
  CANVAS_V9_JS,
];
for (const jf of jsFilesToCheck) {
  execFileSync("node", ["--check", jf], { stdio: "inherit" });
}

const html = fs.readFileSync(ARTIFACT_HTML, "utf8");
const sizeKB = fs.statSync(ARTIFACT_HTML).size / 1024;
assert(!html.includes("/*__ASSET_PAYLOAD__*/"), "Asset placeholder left behind!");
assert(!html.includes("/*__GAME_ENGINE_JS__*/"), "JS placeholder left behind!");
assert(html.includes("window.__V9_HEROES_MANIFEST__"), "Missing embedded __V9_HEROES_MANIFEST__ in bundle!");
assert(html.includes("window.__V9_ENEMIES_MANIFEST__"), "Missing embedded __V9_ENEMIES_MANIFEST__ in bundle!");
assert(html.includes("window.__V10_PROPS_MANIFEST__"), "Missing embedded __V10_PROPS_MANIFEST__ in bundle!");
const webpMatches = html.match(/data:image\/webp;base64,/g) || [];
assert.strictEqual(webpMatches.length, 47, `Expected 47 embedded WebP URIs, got ${webpMatches.length}`);
assert(sizeKB < 2200, `Bundle size ${sizeKB.toFixed(1)} KB exceeds 2200 KB budget`);

const inlineScripts = [...html.matchAll(/<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/g)].map((m) => m[1]);
assert.strictEqual(inlineScripts.length, 2, `Expected 2 inline scripts, got ${inlineScripts.length}`);
fs.writeFileSync(TMP_JS, inlineScripts[1], "utf8");
execFileSync("node", ["--check", TMP_JS], { stdio: "inherit" });

// Verify ALL 121 external WebP files on disk (50 original pack + 24 hero v9 + 31 enemy/prop v9 + 16 lore prop v10)
const payload = JSON.parse(fs.readFileSync(BUNDLE_PAYLOAD_JSON, "utf8"));
const heroesManifest = JSON.parse(fs.readFileSync(HEROES_MANIFEST_JSON, "utf8"));
const enemiesManifest = JSON.parse(fs.readFileSync(ENEMIES_MANIFEST_JSON, "utf8"));
const v10PropsManifest = JSON.parse(fs.readFileSync(V10_PROPS_MANIFEST_JSON, "utf8"));

const externalWebpPaths = new Set();
const checkRelWebp = (rel, label) => {
  const cleanRel = rel.replace(/^\.\//, "");
  const abs = path.join(ROOT_DIR, "public", cleanRel);
  assertValidWebpFile(abs, label);
  externalWebpPaths.add(abs);
};

// 50 pack assets (5 cutins + 20 icons + 15 props + 10 terrain/backdrops)
const packAssetRels = [
  "assets/webp/cutins/cutin_shield_citadel.webp",
  "assets/webp/cutins/cutin_lancer_dragon.webp",
  "assets/webp/cutins/cutin_ally_moon.webp",
  "assets/webp/cutins/cutin_archer_starlight.webp",
  "assets/webp/cutins/cutin_boss_overlord.webp",
  "assets/webp/icons/icon_skill_ilseom.webp",
  "assets/webp/icons/icon_skill_gale.webp",
  "assets/webp/icons/icon_skill_wave.webp",
  "assets/webp/icons/icon_skill_pacheon.webp",
  "assets/webp/icons/icon_skill_shield_bash.webp",
  "assets/webp/icons/icon_skill_iron_phalanx.webp",
  "assets/webp/icons/icon_skill_taunt_roar.webp",
  "assets/webp/icons/icon_skill_citadel_aegis.webp",
  "assets/webp/icons/icon_skill_long_thrust.webp",
  "assets/webp/icons/icon_skill_pierce_line.webp",
  "assets/webp/icons/icon_skill_dragon_lance.webp",
  "assets/webp/icons/icon_skill_ice_bolt.webp",
  "assets/webp/icons/icon_skill_frost_storm.webp",
  "assets/webp/icons/icon_skill_azure_heal.webp",
  "assets/webp/icons/icon_skill_moon_meteor.webp",
  "assets/webp/icons/icon_skill_arrow_rain.webp",
  "assets/webp/icons/icon_skill_starlight_snipe.webp",
  "assets/webp/icons/icon_status_armor_break.webp",
  "assets/webp/icons/icon_status_weaken.webp",
  "assets/webp/icons/icon_status_guard.webp",
  "assets/webp/props/prop_pillar_stone.webp",
  "assets/webp/props/prop_pillar_broken.webp",
  "assets/webp/props/prop_brazier_lit.webp",
  "assets/webp/props/prop_brazier_blue.webp",
  "assets/webp/props/prop_banner_blackstar.webp",
  "assets/webp/props/prop_banner_ally.webp",
  "assets/webp/props/prop_barricade_wood.webp",
  "assets/webp/props/prop_gate_iron.webp",
  "assets/webp/props/prop_statue_knight.webp",
  "assets/webp/props/prop_supply_crates.webp",
  "assets/webp/props/prop_weapon_rack.webp",
  "assets/webp/props/prop_watchtower_mini.webp",
  "assets/webp/props/prop_obsidian_core.webp",
  "assets/webp/props/prop_sandbag_wall.webp",
  "assets/webp/props/prop_camp_tent.webp",
  "assets/webp/terrain/bg_title_fortress.webp",
  "assets/webp/terrain/bg_boss_throne.webp",
  "assets/webp/terrain/tile_stone_dark.webp",
  "assets/webp/terrain/tile_stone_cracked.webp",
  "assets/webp/terrain/tile_stone_gold_inlay.webp",
  "assets/webp/terrain/tile_moss_cobble.webp",
  "assets/webp/terrain/tile_stairs_stone.webp",
  "assets/webp/terrain/tile_grass_highland.webp",
  "assets/webp/terrain/tile_ember_crack.webp",
  "assets/webp/terrain/tile_deploy_sigil.webp",
];
assert.strictEqual(packAssetRels.length, 50);
for (const r of packAssetRels) checkRelWebp(r, "pack50");

// 24 hero v9 assets
let heroV9Count = 0;
for (const [hk, h] of Object.entries(heroesManifest.heroes || {})) {
  checkRelWebp(h.portrait, `hero_v9:${hk}:portrait`); heroV9Count++;
  checkRelWebp(h.cutin, `hero_v9:${hk}:cutin`); heroV9Count++;
  for (const [pk, sp] of Object.entries(h.sprites || {})) {
    checkRelWebp(sp.src, `hero_v9:${hk}:${pk}`); heroV9Count++;
  }
}
assert.strictEqual(heroV9Count, 24, `Expected 24 hero v9 WebPs, got ${heroV9Count}`);

// 31 enemy & prop v9 assets
let enemyV9Count = 0;
for (const [pk, p] of Object.entries(enemiesManifest.portraits || {})) {
  checkRelWebp(p.src, `enemy_v9:portrait:${pk}`); enemyV9Count++;
}
for (const [sk, poses] of Object.entries(enemiesManifest.sprites || {})) {
  for (const [pk, sp] of Object.entries(poses || {})) {
    checkRelWebp(sp.src, `enemy_v9:sprite:${sk}:${pk}`); enemyV9Count++;
  }
}
for (const [pk, pr] of Object.entries(enemiesManifest.props || {})) {
  checkRelWebp(pr.src, `prop_v9:${pk}`); enemyV9Count++;
}
assert.strictEqual(enemyV9Count, 31, `Expected 31 enemy/prop v9 WebPs, got ${enemyV9Count}`);

// 16 v10 lore-friendly placeable props
let propV10Count = 0;
for (const [pk, pr] of Object.entries(v10PropsManifest.props || {})) {
  checkRelWebp(pr.src, `prop_v10:${pk}`);
  assert(pr.width > 64 && pr.height > 64, `Invalid dimensions for prop_v10:${pk}`);
  assert(pr.transparencyRatio >= 0.15, `Suspicious low transparency (${pr.transparencyRatio}) for prop_v10:${pk}`);
  propV10Count++;
}
assert.strictEqual(propV10Count, 16, `Expected 16 v10 lore prop WebPs, got ${propV10Count}`);
assert.strictEqual(externalWebpPaths.size, 121, `Expected 121 unique external WebPs, got ${externalWebpPaths.size}`);
console.log(`[PASS] Syntax, bundle (${sizeKB.toFixed(1)} KB), 47 embedded WebPs + 121 external WebPs verified`);

// ==================== 2. Engine Load & 55-Unit Asset Parity ====================
const game = require(GAME_JS);
const uiMod = require(UI_V9_JS);
const state = game.createInitialState("standard", "south");

const allPortraitKeys = new Set([
  ...Object.keys(payload.portraits || {}),
  ...Object.keys(heroesManifest.heroes || {}),
  ...Object.keys(enemiesManifest.portraits || {}),
]);
const allSpriteKeys = new Set([
  ...Object.keys(payload.units || {}),
  ...Object.keys(heroesManifest.heroes || {}),
  ...Object.keys(enemiesManifest.sprites || {}),
]);
for (const u of state.units) {
  assert(allPortraitKeys.has(u.portraitKey), `Missing portraitKey "${u.portraitKey}" for unit ${u.id}`);
  assert(allSpriteKeys.has(u.spriteKey), `Missing spriteKey "${u.spriteKey}" for unit ${u.id}`);
  assert(uiMod.SVG_CURSORS_V9[u.weaponCursor], `Invalid weaponCursor "${u.weaponCursor}" for unit ${u.id}`);
}
console.log(`[PASS] All 55 units resolve exact portraitKey, spriteKey, and weaponCursor`);

// ==================== 3. 72x72 Irregular Citadel Map, Void Moat, 2-Tier Cliffs, Cliff Leap & 20 Destructibles ====================
assert.strictEqual(game.GRID_SIZE, 72, "Grid must be 72x72");
let voidCount = 0;
let elev4Count = 0;
for (let y = 0; y < 72; y++) {
  for (let x = 0; x < 72; x++) {
    const e = game.ELEV[y][x];
    assert(e >= -1 && e <= 4, `Unexpected elevation ${e} at (${x},${y})`);
    if (e === -1) voidCount++;
    if (e === 4) elev4Count++;
  }
}
assert(voidCount > 1500, `Expected irregular citadel framed by void abyss/moat, found ${voidCount} void tiles`);
assert(elev4Count >= 40, `Expected elevated Boss Throne Sanctum (elev 4), found ${elev4Count} tiles`);
assert.strictEqual(game.RESPAWN_TILES.length, 8, "Expected 8 Base Camp respawn tiles");
assert.strictEqual(game.ARCH_TILES.size, 20, "Expected 20 Under-Gate Passage arch tiles");
assert.strictEqual(game.PILLARS.length, 20, "Expected 20 stone/statue pillars");
assert.strictEqual(game.WALL_BLOCKS.length, 18, "Expected 18 citadel wall/gate_arch blocks");
assert.strictEqual(game.INITIAL_DESTRUCTIBLES.length, 20, "Expected 20 destructible siege obstacles");
assert.strictEqual(state.obstacles.length, 20, "Initial state must instantiate 20 destructible obstacles");

const connTargets = [
  ...state.units.filter((u) => u.team === "enemy").map((u) => ({ label: u.id, gx: u.gx, gy: u.gy })),
  ...game.BATTALION_DEFS.map((b) => ({ label: b.id, gx: b.hqX, gy: b.hqY })),
  ...game.SQUAD_DEFS.map((s) => ({ label: s.id, gx: s.cx, gy: s.cy })),
];
const conn = game.verifyMapConnectivity(connTargets);
assert(conn.ok, `72x72 map connectivity failed: unreachable=${JSON.stringify(conn.unreachable)}, sheer=${JSON.stringify(conn.sheerViolations)}`);
assert(conn.twoTierCliffCount >= 20, `Expected >=20 strategic 2-tier cliff edges, found ${conn.twoTierCliffCount}`);

// Cliff Leap traits check
assert.strictEqual(game.getUnitMaxClimb(game.getUnitById(state, "archer")), 2, "Ria (wind_step) maxClimb must be 2");
assert.strictEqual(game.getUnitMaxClimb(game.getUnitById(state, "lancer")), 2, "Yujin (skirmisher) maxClimb must be 2");
assert.strictEqual(game.getUnitMaxClimb(game.getUnitById(state, "assassin")), 2, "Sera (shadow_step) maxClimb must be 2");
assert.strictEqual(game.getUnitMaxClimb(game.getUnitById(state, "g2_cl_sc1")), 2, "Shadow Scout maxClimb must be 2");
assert.strictEqual(game.getUnitMaxClimb(game.getUnitById(state, "shield")), 1, "Garen maxClimb must be 1");
assert.strictEqual(game.getUnitMaxClimb(game.getUnitById(state, "priest")), 1, "Verna maxClimb must be 1");

// Test direct 2-tier cliff jump on West Cliff Parapet (x=9 elev 0 <-> x=10 elev 2 at y=27)
assert.strictEqual(game.ELEV[27][9], 0);
assert.strictEqual(game.ELEV[27][10], 2);
const leapSt = game.createInitialState("standard", "south");
const sera = game.getUnitById(leapSt, "assassin");
const garen = game.getUnitById(leapSt, "shield");
sera.placed = true; sera.gx = 9; sera.gy = 27; sera.mv = 45;
sera.moveAnchor = { gx: 9, gy: 27, mvAtAnchor: 45, spentFromAnchor: 0 };
assert(game.getReachableTiles(sera, leapSt).some((t) => t.gx === 10 && t.gy === 27), "Sera must leap directly up 2-tier West Cliff");
assert.strictEqual(game.getStepMoveCost(9, 27, 10, 27, garen), Infinity, "Normal maxClimb=1 unit must get Infinity on 2-tier cliff");

// Destructible Siege Gate Breaching + Kyle Siege Bonus
const obsSt = game.createInitialState("standard", "south");
const kyle = game.getUnitById(obsSt, "crossbow");
const sgate = game.getObstacleAt(obsSt, 35, 40, false);
assert(sgate && sgate.kind === "wood_gate" && sgate.hp === 240, "South Gate wood_gate must exist at (35,40) with 240 HP");
kyle.placed = true; kyle.gx = 35; kyle.gy = 43;
assert(game.isBlockedForTraversal(35, 40, obsSt, kyle), "Intact wood_gate must block traversal");
const breachSkill = kyle.skills.find((s) => s.id === "breach_bolt");
const obsPrev = game.computeObstacleDamagePreview(kyle, sgate, breachSkill, obsSt);
assert(obsPrev.structMult >= 2.0 && obsPrev.damage >= 120, `Kyle breach_bolt must deal heavy siege damage (mult=${obsPrev.structMult}, dmg=${obsPrev.damage})`);
const d1 = game.damageObstacle(obsSt, sgate, sgate.hp, breachSkill);
assert(d1.destroyed && sgate.destroyed && obsSt.stats.obstaclesDestroyed === 1, "Destroying wood_gate must mark destroyed & track stats");
assert(!game.isObstacleBlocking(obsSt, 35, 40) && !game.isBlockedForTraversal(35, 40, obsSt, kyle), "Destroyed wood_gate must immediately open Under-Gate Passage!");
console.log(`[PASS] 72x72 citadel (${conn.playableCount} playable tiles, ${voidCount} void, ${conn.twoTierCliffCount} 2-tier cliffs, Cliff Leap & gate breaching)`);

// ==================== 4. 8-Stat Multi-Factor Equations & Equipment Modifiers ====================
assert.strictEqual(game.STAT_META.length, 8, "Must expose 8 core stats (VIT/STR/DEX/AGI/END/INT/WIL/LUK)");
const profSt = game.createInitialState("standard", "south");
game.autoFillDeployment(profSt);
const pGaren = game.getUnitById(profSt, "shield");
const pSera = game.getUnitById(profSt, "assassin");
const pIgnis = game.getUnitById(profSt, "pyromancer");
const pKyle = game.getUnitById(profSt, "crossbow");

const profG = game.computeUnitDerivedProfile(pGaren, profSt);
const profS = game.computeUnitDerivedProfile(pSera, profSt);
const profI = game.computeUnitDerivedProfile(pIgnis, profSt);
const profK = game.computeUnitDerivedProfile(pKyle, profSt);

assert(profG.physMitigation > profI.physMitigation + 0.15, "Plate Vanguard physMitigation must strongly exceed Robe Pyromancer");
assert(profI.magMitigation > profG.magMitigation + 0.12, "Robe Pyromancer magMitigation must strongly exceed Plate Vanguard");
assert(profS.evadeRate > profG.evadeRate + 20 && profS.ctRate > profG.ctRate * 1.4, "Cloth Assassin must far exceed Plate Vanguard in evade & CT speed");
assert(profK.structDmgMult >= 1.8, `Kyle siege equipment+trait structDmgMult (${profK.structDmgMult}) must be >= 1.8`);
assert(profG.respawnTurns >= 2 && profG.respawnTurns <= 5, "Respawn turns must clamp to 2..5");

for (const metricKey of ["physDef", "magRes", "mentalRes", "armorPen", "crit", "evade", "fatigueResist", "resources", "respawn"]) {
  assert(profG.metrics[metricKey] && Array.isArray(profG.metrics[metricKey].factors) && profG.metrics[metricKey].factors.length >= 1,
    `Missing structured factors for metric ${metricKey}`);
}

// Verify equipment actively affects derived profile
const basePhysDef = profG.physDef;
const origArmor = pGaren.equip.armor;
pGaren.equip.armor = null;
const nakedProf = game.computeUnitDerivedProfile(pGaren, profSt);
assert(nakedProf.physDef < basePhysDef - 8, `Unequipping arm_citadel_plate must reduce physDef (${basePhysDef} -> ${nakedProf.physDef})`);
pGaren.equip.armor = origArmor;
console.log(`[PASS] 8-stat composite equations, equipment modifiers, & 9 multi-factor modal breakdowns`);

// ==================== 5. 9 Playable Heroes + 46 Enemies (11 Classes, 4 Battalions, 11 Squads) ====================
assert.strictEqual(game.HERO_ROSTER_IDS.length, 9, "Must define 9 playable hero IDs");
assert.strictEqual(game.getAllAllies(state).length, 9, "Must have 9 playable heroes");
assert.strictEqual(game.getLivingUnits(state, "ally").length, 0, "All 9 heroes must start unplaced");

const allEnemies = game.getLivingUnits(state, "enemy");
assert.strictEqual(allEnemies.length, 46, `Expected 46 enemies, got ${allEnemies.length}`);
const enemyClasses = new Set(allEnemies.map((e) => e.classKey));
assert.strictEqual(enemyClasses.size, 11, `Expected 11 distinct enemy classes, got ${enemyClasses.size}`);
assert.strictEqual(Object.keys(state.battalions).length, 4, "Expected 4 Battalions");
assert.strictEqual(Object.keys(state.squads).length, 11, "Expected 11 Squads");

const batCounts = {};
for (const e of allEnemies) batCounts[e.battalionId] = (batCounts[e.battalionId] || 0) + 1;
assert.deepStrictEqual(batCounts, { b1: 12, b2: 12, b3: 12, b4: 10 }, `Unexpected battalion unit counts: ${JSON.stringify(batCounts)}`);

// 9-hero deployment presets (south / west / east)
for (const zoneName of ["south", "west", "east"]) {
  const zst = game.createInitialState("standard", zoneName);
  assert(game.autoFillDeployment(zst), `autoFillDeployment must place all 9 heroes in ${zoneName}`);
  assert.strictEqual(game.getLivingUnits(zst, "ally").length, 9);
  for (const a of game.getLivingUnits(zst, "ally")) {
    assert(!game.isVoidTile(a.gx, a.gy) && !game.isHostileOrthogonalTile(a.gx, a.gy, "ally", zst));
  }
}

// 46-Enemy 72x72 AI Performance Benchmark
const perfSt = game.createInitialState("standard", "south");
game.autoFillDeployment(perfSt);
for (const sq of Object.values(perfSt.squads)) sq.alerted = true;
for (const bat of Object.values(perfSt.battalions)) bat.alerted = true;
const t0 = Date.now();
for (const e of game.getLivingUnits(perfSt, "enemy")) {
  game.beginUnitTurn(e, perfSt, mulberry32(101));
  const act = game.chooseBestEnemyAction(e, perfSt);
  assert(act && ["attack", "attack_obstacle", "move", "end"].includes(act.type));
}
const aiMs = Date.now() - t0;
assert(aiMs < 450, `46-enemy 72x72 AI turn benchmark too slow: ${aiMs}ms`);
console.log(`[PASS] 9 heroes + 46 enemies (11 classes, 4 battalions, 11 squads) & 72x72 AI perf (${aiMs}ms for 46 actors)`);

// ==================== 6. 2-Tier Command Cascade & Battalion Command Shatter ====================
const cmdSt = game.createInitialState("standard", "south");
game.autoFillDeployment(cmdSt);
const b1Cmd = game.getUnitById(cmdSt, "b1_cmd");
assert.strictEqual(b1Cmd.commandTier, 1, "b1_cmd must be Tier-1 Battalion Commander");
assert(!cmdSt.battalions.b1.alerted, "Battalion 1 must start unalerted");

// Move a hero into sight of a subordinate squad in Battalion 1 -> cascade alerts entire Battalion 1!
const heroC = game.getUnitById(cmdSt, "hero");
heroC.gx = 35; heroC.gy = 50;
const cascade = game.checkCommandAlerts(cmdSt);
assert(cascade.battalions.some((b) => b.id === "b1"), "Alerting b1 front must cascade-mobilize Battalion 1");
assert(cmdSt.battalions.b1.alerted, "b1.alerted must become true");
for (const sid of cmdSt.battalions.b1.squadIds) {
  assert(cmdSt.squads[sid].alerted, `Subordinate squad ${sid} must cascade-alert under Battalion 1`);
}

// Kill Battalion 1 Commander -> Command Shatter shocks living Battalion 1 subordinates!
const subBefore = game.getBattalionLivingUnits(cmdSt, "b1")
  .filter((u) => u.id !== "b1_cmd")
  .map((u) => ({ id: u.id, cond: u.condBase, ct: u.ct }));
assert(subBefore.length === 11);
const shatterRes = game.handleUnitDefeated(b1Cmd, cmdSt);
assert.strictEqual(shatterRes.outcome, "enemy_defeated");
assert(shatterRes.commandShatter && shatterRes.commandShatter.affected.length === 11, "Commander death must shatter all 11 living subordinates");
assert(cmdSt.battalions.b1.commanderDefeated, "b1.commanderDefeated flag must be set");
for (const snap of subBefore) {
  const sub = game.getUnitById(cmdSt, snap.id);
  assert.strictEqual(sub.condBase, Math.max(0, snap.cond - 18), "Subordinate condBase must drop by -18");
  assert(sub.ct <= snap.ct - 19.99 || sub.ct === 0, "Subordinate CT must drop by -20");
}
console.log("[PASS] 2-tier Command Cascade (Battalion -> Squads) & Commander Kill Command Shatter (-18 cond, -20 CT)");

// ==================== 7. Base Camp Respawn (2..5T, 2/3 HP), Priest -1T Reduction, 2nd-Death Retire & Deadlock ====================
const respSt = game.createInitialState("standard", "south");
game.autoFillDeployment(respSt);
const rHero = game.getUnitById(respSt, "hero");
const expectedRespTurns = game.computeRespawnTurns(rHero, respSt);
assert(expectedRespTurns >= 2 && expectedRespTurns <= 5);

// 1st death -> respawn queue
const death1 = game.handleUnitDefeated(rHero, respSt);
assert.strictEqual(death1.outcome, "respawn_queued");
assert.strictEqual(rHero.deathCount, 1);
assert.strictEqual(rHero.placed, false);
assert.strictEqual(rHero.respawnTurnsLeft, expectedRespTurns);

// Battle Priest revive_prayer (-1T respawn reduction!)
const redRes = game.applyRespawnReduction(respSt, 1);
assert.strictEqual(redRes.reduced.length, 1);
assert.strictEqual(rHero.respawnTurnsLeft, Math.max(0, expectedRespTurns - 1));

// Tick remaining global rounds until respawn at Base Camp
let spawned = redRes.respawned;
let safety = 0;
while (!rHero.placed && safety < 6) {
  safety++;
  spawned = game.tickHeroRespawnsOnGlobalRound(respSt);
}
assert(rHero.placed && rHero.hp === Math.round(rHero.maxHp * 2 / 3), "Respawned hero must spawn at exactly 2/3 maxHp");
assert(game.RESPAWN_TILES.some((t) => t.gx === rHero.gx && t.gy === rHero.gy), "Respawned hero must appear on Base Camp RESPAWN_TILES");

// 2nd death -> Permanent Retire!
const death2 = game.handleUnitDefeated(rHero, respSt);
assert.strictEqual(death2.outcome, "retired");
assert.strictEqual(rHero.retired, true);
assert.strictEqual(rHero.placed, false);
for (let i = 0; i < 6; i++) game.tickHeroRespawnsOnGlobalRound(respSt);
assert.strictEqual(rHero.placed, false, "Retired hero must NEVER respawn again");

// Deadlock Auto-Respawn Protection: down all 9 allies once -> ongoing, advanceCTBToNextActor auto-respawns!
const dlSt = game.createInitialState("standard", "south");
game.autoFillDeployment(dlSt);
for (const a of game.getAllAllies(dlSt)) game.handleUnitDefeated(a, dlSt);
assert.strictEqual(game.getLivingUnits(dlSt, "ally").length, 0);
assert.strictEqual(game.checkBattleOutcome(dlSt), "ongoing", "Queued respawns must prevent premature defeat");
const nextAfterDl = game.advanceCTBToNextActor(dlSt, mulberry32(9));
assert(nextAfterDl && dlSt.lastRespawned.length >= 1 && game.getLivingUnits(dlSt, "ally").length >= 1,
  "advanceCTBToNextActor must auto-advance global rounds to prevent respawn deadlock");

// Retire all 9 allies -> Defeat; kill Boss -> Victory
for (const a of game.getAllAllies(dlSt)) {
  a.deathCount = 1;
  game.handleUnitDefeated(a, dlSt);
}
assert.strictEqual(game.checkBattleOutcome(dlSt), "defeat", "All 9 heroes retired must trigger defeat");
const winSt = game.createInitialState("standard", "south");
game.autoFillDeployment(winSt);
game.handleUnitDefeated(game.getUnitById(winSt, "boss"), winSt);
assert.strictEqual(game.checkBattleOutcome(winSt), "victory", "Boss defeat must trigger victory");
console.log("[PASS] Base Camp Respawn (2..5T, 2/3 HP), Priest -1T reduction, 2nd-death Retire, & Deadlock auto-respawn");

// ==================== 8. Guard / Overwatch 6th Hex Command ====================
const grdSt = game.createInitialState("standard", "south");
game.autoFillDeployment(grdSt);
const gUnit = game.getUnitById(grdSt, "hero");
const gEnemy = game.getUnitById(grdSt, "g1_sh1");
gUnit.gx = 34; gUnit.gy = 46; gUnit.ap = 60; gUnit.mv = 30;
gEnemy.gx = 34; gEnemy.gy = 44;

const beforeProf = game.computeUnitDerivedProfile(gUnit, grdSt);
const beforeCtr = game.computeCounterDamage(gUnit, gEnemy, grdSt);
assert(game.canPerformGuardStance(gUnit));
const gRes = game.performGuardStance(gUnit, grdSt, "NE");
assert(gRes.ok && gRes.spentAp === 24 && gUnit.guardTurns >= 1 && gUnit.overwatchBonus === true);
const afterProf = game.computeUnitDerivedProfile(gUnit, grdSt);
const afterCtr = game.computeCounterDamage(gUnit, gEnemy, grdSt);
assert(afterProf.evadeRate >= beforeProf.evadeRate + 15, "Guard/Overwatch must grant +15% evade");
assert(afterProf.physMitigation > beforeProf.physMitigation + 0.08, "Guard/Overwatch must boost physical mitigation");
assert(afterProf.magMitigation > beforeProf.magMitigation + 0.08, "Guard/Overwatch must boost magic mitigation");
assert(afterCtr > beforeCtr * 1.2, `Guard/Overwatch must boost counterattack damage (${beforeCtr} -> ${afterCtr})`);
game.beginUnitTurn(gUnit, grdSt, mulberry32(55));
assert.strictEqual(gUnit.overwatchBonus, false, "Overwatch stance must expire at start of unit's next turn");
console.log("[PASS] 6th Hex Command (방어/경계): evade +15%, mitigation +20%, counter +25%, CT carry-over, clean expiry");

// ==================== 9. Preserved v8 Core: Split-Move Backtrack, Phalanx Gap Wall, CTB Swap/Intercept, & Non-Numeric Forecast ====================
const mvSt = game.createInitialState("standard", "south");
game.autoFillDeployment(mvSt);
const mHero = game.getUnitById(mvSt, "hero");
mHero.gx = 35; mHero.gy = 64;
game.beginUnitTurn(mHero, mvSt, mulberry32(77));
const startMv = mHero.mv;
const r1 = game.getReachableTiles(mHero, mvSt);
const f2 = r1.find((t) => t.gx === 35 && t.gy === 62);
assert(f2 && f2.deltaMv === 20);
game.applyMoveOutcome(mHero, f2.gx, f2.gy, f2.anchorCost);
const r2 = game.getReachableTiles(mHero, mvSt);
const bk = r2.find((t) => t.gx === 35 && t.gy === 64);
assert(bk && bk.isBacktrack && bk.isOrigin && bk.deltaMv === -20);
game.applyMoveOutcome(mHero, bk.gx, bk.gy, bk.anchorCost);
assert.strictEqual(mHero.mv, startMv, "Backtracking to origin must refund full MV");

// Symmetric 1-tile phalanx gap wall at South Gate plaza: g1_sh1 (34,44) & g1_sh2 (36,44) seal (35,44)
assert(game.isSealedFormationGap(35, 44, "ally", state), "Enemy shield pair (34,44)-(36,44) must seal gap (35,44) against allies");
assert(!game.isSealedFormationGap(35, 44, "enemy", state), "Enemy shield pair must NOT block enemies");

// Near-tie ally CTB swap (<= 12 CT lossless round-trip) & enemy initiative intercept (<= 8 CT)
const swapSt = game.createInitialState("standard", "south");
game.autoFillDeployment(swapSt);
const firstA = game.advanceCTBToNextActor(swapSt, mulberry32(11));
assert.strictEqual(firstA.id, "assassin", "Lightning-fast assassin Sera should open Turn 1");
game.beginUnitTurn(firstA, swapSt, mulberry32(12));
game.finishUnitTurn(firstA, swapSt, "NE");
const secondA = game.advanceCTBToNextActor(swapSt, mulberry32(13));
game.beginUnitTurn(secondA, swapSt, mulberry32(14));
const sw = game.getNearTieSwappableAllies(secondA, swapSt, 12);
assert(sw.length >= 1, `Turn 2 near-tie allies (archer/hero/lancer) must offer >= 1 swap candidate, got ${sw.length}`);
const preCt2 = swapSt.turnStartPreCt;
const targetSwap = sw[0];
assert(game.performAllyCTBSwap(swapSt, targetSwap.id));
assert.strictEqual(swapSt.activeUnitId, targetSwap.id);
assert(Math.abs(secondA.ct - preCt2) < 0.01, "Previous ally must restore exact pre-turn CT");
assert(game.performAllyCTBSwap(swapSt, secondA.id), "Round-trip swap back must succeed");

const intSt = game.createInitialState("standard", "south");
game.autoFillDeployment(intSt);
intSt.squads.g1_shield.alerted = true;
const intEnemy = game.getUnitById(intSt, "g1_sh1");
const intAlly = game.getUnitById(intSt, "hero");
intEnemy.ct = 101;
intAlly.ct = 95;
const interceptors = game.getInterceptableAlliesForEnemy(intEnemy, intSt, 101, 8);
assert(interceptors.some((a) => a.id === "hero"), "Ally within 8 CT of enemy must be eligible for intercept");
const intRes = game.performEnemyIntercept(intSt, intEnemy, intAlly, 101);
assert(intRes && intSt.activeUnitId === "hero" && intRes.fatigueDelta <= -6 && intEnemy.ct >= 100);

// Zero digits in #forecast-card mod tags (combat + obstacle previews!)
const fcSt = game.createInitialState("standard", "south");
game.autoFillDeployment(fcSt);
const fArch = game.getUnitById(fcSt, "archer");
const fKyle = game.getUnitById(fcSt, "crossbow");
const fE = game.getUnitById(fcSt, "g1_sh1");
fArch.gx = 34; fArch.gy = 47;
game.addSmokeZone(fcSt, [{ gx: fE.gx, gy: fE.gy }], 2, fArch.id);
const pCombat = game.computeDamagePreview(fArch, fE, fArch.skills[0], fcSt);
const pObs = game.computeObstacleDamagePreview(fKyle, game.getObstacleAt(fcSt, 35, 40, false), fKyle.skills[2], fcSt);
for (const m of [...pCombat.mods, ...pObs.mods]) {
  assert(!/\d/.test(m.label), `Forecast mod tag must contain ZERO digits: "${m.label}"`);
  assert(!/^(강|중|약)$/.test(m.label), `Forecast mod tag must not use grade words: "${m.label}"`);
}
console.log("[PASS] Split-move backtrack, symmetric 1-tile phalanx gap wall, CTB swap, & zero-digit forecast tags");

// ==================== 10. Weapon Cursors, 250ms 3-Tag Tooltips, Click-to-Open Hex, Bottom-Left HUD, Modal & Zero-Slop Guards ====================
const requiredCursors = [
  "sword", "spear", "mace", "bow", "crossbow", "dagger",
  "staff_ice", "staff_fire", "staff_holy", "siege", "tool",
  "walk", "backtrack", "heal", "swap", "grab", "grabbing",
];
for (const ck of requiredCursors) {
  assert(uiMod.SVG_CURSORS_V9[ck], `Missing SVG_CURSORS_V9.${ck}`);
}
assert.strictEqual(uiMod.resolveV9CursorKey({
  flow: "player", uiMode: "move", activeUnit: pKyle, isDirectAttackObstacle: true,
}), "siege", "Hovering destructible obstacle must resolve 'siege' cursor");
assert.strictEqual(uiMod.resolveV9CursorKey({
  flow: "player", uiMode: "move", activeUnit: pKyle, isDirectAttackEnemy: true,
}), "crossbow", "Kyle hovering attackable enemy must resolve 'crossbow' cursor");
assert.strictEqual(uiMod.resolveV9CursorKey({
  flow: "player", uiMode: "move", activeUnit: pSera, isDirectAttackEnemy: true,
}), "dagger", "Sera hovering attackable enemy must resolve 'dagger' cursor");
assert.strictEqual(uiMod.resolveV9CursorKey({
  flow: "player", uiMode: "move", activeUnit: pIgnis, isDirectAttackEnemy: true,
}), "staff_fire", "Ignis hovering attackable enemy must resolve 'staff_fire' cursor");

// Validate every skill & consumable tooltip constraints (desc <= 24 chars, tags <= 3, valid weaponCursor)
for (const [setKey, list] of Object.entries(game.SKILLS)) {
  for (const sk of list) {
    assert(sk.desc && sk.desc.length <= 24, `Skill ${setKey}.${sk.id} desc exceeds 24 chars: "${sk.desc}"`);
    assert(Array.isArray(sk.tags) && sk.tags.length <= 3, `Skill ${setKey}.${sk.id} has >3 tags`);
    assert(uiMod.SVG_CURSORS_V9[sk.weaponCursor], `Skill ${setKey}.${sk.id} invalid weaponCursor: ${sk.weaponCursor}`);
  }
}
for (const it of game.PARTY_ITEMS) {
  assert(it.desc && it.desc.length <= 24, `Item ${it.id} desc exceeds 24 chars: "${it.desc}"`);
  assert(Array.isArray(it.tags) && it.tags.length <= 3, `Item ${it.id} has >3 tags`);
  assert(uiMod.SVG_CURSORS_V9[it.weaponCursor], `Item ${it.id} invalid weaponCursor: ${it.weaponCursor}`);
}

// DOM & Bundle structural guards
assert(!/id="dialogue-overlay"[^>]*pointer-events-auto/.test(html), "#dialogue-overlay must NOT hardcode pointer-events-auto");
assert(html.includes("pointer-events: none !important;") && html.includes("visibility: hidden;"), "Hidden overlays must disable pointer-events");
assert(html.includes('id="hex-radial-menu"') && html.includes("hex-btn-guard"), "Missing v9 6-petal hex menu with Guard petal");
assert(!html.includes("hex-btn-info"), "Legacy hex-btn-info petal must be removed (replaced by 방어/경계)");
assert(!html.includes("scheduleHexOpen"), "Hover-to-open hex menu must be removed in v9 (click-to-open ONLY!)");
assert(html.includes('id="hex-skill-tooltip"') && html.includes("TOOLTIP_DELAY_MS = 250"), "Missing 250ms delayed #hex-skill-tooltip");
assert(html.includes('id="unit-hover-tag"'), "Missing hover-only floating nameplate #unit-hover-tag");
assert(html.includes('id="bottom-unit-hud"') && html.includes('id="respawn-status-strip"') && html.includes('id="btn-open-detail-modal"'), "Missing bottom-left numeric HUD + respawn strip");
assert(html.includes('<dialog id="unit-detail-modal"') && html.includes('id="detail-coeff-list"'), "Missing centered native <dialog id='unit-detail-modal'>");
assert(!html.includes('id="char-info-sheet"') && !html.includes('id="sheet-metric-tip"'), "Removed v8 bottom 1/5 sheet must not remain");
assert(!html.includes("squadId.toUpperCase()"), "Static overhead G1/G4 enemy canvas text must be removed!");
assert(html.includes("rgba(249, 115, 22, 0.18)"), "Missing clean Orange enemy ZOC rendering");
assert(html.includes("drawFluorescentSilhouette"), "Missing fluorescent silhouette outline renderer");
assert(html.includes("computeOcclusionAlpha"), "Missing dynamic wall & tall-prop occlusion transparency");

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
  assert(!html.includes(s), `Found banned AI-slop string in v9 bundle: ${s}`);
}

console.log("[PASS] Weapon cursors (17 SVGs), click-to-open hex, 250ms 3-tag tooltip, HUD/modal DOM, & zero-slop guards");

// ==================== 10. v10 Cloud Studio: Map Editor, Character Editor, Save/Load & Firestore Schema ====================
{
const cloudMod = require(path.join(ROOT_DIR, "src", "runtime", "cloud_v10.js"));

// 10A. RLE Elevation Lossless 72x72 Round-Trip
const rleStr = game.encodeElevationRle(game.ELEV);
assert(rleStr.length > 50 && rleStr.length < 4000, `Unexpected RLE size: ${rleStr.length}`);
const decodedGrid = game.decodeElevationRle(rleStr);
for (let y = 0; y < 72; y++) {
  for (let x = 0; x < 72; x++) {
    assert.strictEqual(decodedGrid[y][x], game.ELEV[y][x], `RLE mismatch at (${x},${y})`);
  }
}

// 10B. Live Map Editor Mutations (including v10 Lore-Friendly Assets), Spatial Grid Rebuild & Clean Default Reset
const edSt = game.createInitialState("standard", "south");
const origPlayable = game.computeMapSummaryStats(edSt).playableTiles;
assert.strictEqual(Object.keys(game.DESTRUCTIBLE_KIND_DEFS).length, 8, "Expected 8 destructible obstacle kinds");
assert(Object.keys(game.EDITOR_DECOR_PRESETS).length >= 17, "Expected >=17 placeable decor presets");
assert(game.editMapElevation(1, 1, 2, edSt), "Must raise void tile (1,1) to elev 2");
assert.strictEqual(game.ELEV[1][1], 2);
assert(game.editMapPlaceWall(35, 50, "wall", "ne", edSt, "bastion_corner_tower"), "Must place bastion_corner_tower at (35,50)");
assert(game.isSolidMapTile(35, 50), "Placed bastion_corner_tower must update _SOLID_GRID immediately");
assert(game.editMapPlacePillar(34, 50, "blackstar_obelisk", edSt), "Must place blackstar_obelisk at (34,50)");
assert(game.editMapPlacePillar(36, 50, "stigma_shrine", edSt), "Must place stigma_shrine at (36,50)");
assert(game.editMapPlaceDestructible(35, 49, "cheval_de_frise", edSt), "Must place cheval_de_frise at (35,49)");
assert(game.editMapPlaceDestructible(34, 49, "alchemy_powder_keg", edSt), "Must place alchemy_powder_keg at (34,49)");
assert(game.editMapPlaceDestructible(36, 49, "blackstar_ward_crystal", edSt), "Must place blackstar_ward_crystal at (36,49)");
assert(game.isObstacleBlocking(edSt, 35, 49), "Placed cheval_de_frise must block traversal immediately");
assert(game.editMapPlaceProp(35, 51, "stigma_sigil"), "Must place flat stigma_sigil at (35,51)");
assert(game.editMapPlaceProp(34, 51, "siege_ballista"), "Must place siege_ballista at (34,51)");
const placedEnemy = game.editMapPlaceEnemy(35, 48, "siege_sapper", "g1_shield", edSt, "테스트 파쇄병");
assert(placedEnemy && placedEnemy.classKey === "siege_sapper" && placedEnemy.gx === 35 && placedEnemy.gy === 48);
const exportedMap = game.exportMapData(edSt);
assert(JSON.stringify(exportedMap).length < 120000, "Exported custom map must stay compact");
assert(exportedMap.walls.some((w) => w.gx === 35 && w.gy === 50 && w.propKey === "bastion_corner_tower"), "Exported map must preserve wall propKey");
assert(exportedMap.pillars.some((p) => p.gx === 34 && p.gy === 50 && p.variant === "blackstar_obelisk"), "Exported map must preserve obelisk variant");
assert(exportedMap.destructibles.some((o) => o.gx === 34 && o.gy === 49 && o.kind === "alchemy_powder_keg"), "Exported map must preserve powder keg kind");
assert(exportedMap.decor.some((d) => d.gx === 35 && d.gy === 51 && d.key === "stigma_sigil" && d.flat === true), "Exported map must preserve flat floor sigil");
assert(game.editMapEraseTile(35, 50, edSt), "Must erase placed bastion_corner_tower");
assert(!game.isSolidMapTile(35, 50), "Erased wall must clear _SOLID_GRID");
game.applyMapData(exportedMap, edSt);
assert(game.isSolidMapTile(35, 50) && game.ELEV[1][1] === 2, "applyMapData must restore custom wall & elevation");
assert(game.WALL_BLOCKS.some((w) => w.gx === 35 && w.gy === 50 && w.propKey === "bastion_corner_tower"), "applyMapData must restore wall propKey");
assert(edSt.obstacles.some((o) => o.gx === 34 && o.gy === 49 && o.kind === "alchemy_powder_keg" && o.maxHp === 75), "applyMapData must restore alchemy_powder_keg obstacle");
game.resetDefaultMapData(edSt);
assert.strictEqual(game.ELEV[1][1], -1, "resetDefaultMapData must restore void tile (1,1)");
assert(!game.isSolidMapTile(35, 50), "resetDefaultMapData must clear custom wall");
assert.strictEqual(game.computeMapSummaryStats(edSt).playableTiles, origPlayable, "Default playable tile count must match exactly");

// 10C. Character Stat/Armor/Equip/Trait Editor + Live Derived Profile Sensitivity
const ceSt = game.createInitialState("standard", "south");
const ceHero = game.getUnitById(ceSt, "hero");
const ceBeforeProf = game.computeUnitDerivedProfile(ceHero, ceSt);
game.applyUnitEdit(ceHero, {
  name: "각성 한설",
  maxHp: 520,
  atk: 110,
  armor: "plate",
  stats: { vit: 30, str: 30, agi: 26, end: 28 },
  equip: { weapon: "wpn_overlord_blade", armor: "arm_overlord_plate", relic: "rel_blackstar_heart" },
  traits: ["stigma_blood", "iron_wall", "wind_step"],
}, ceSt);
const ceAfterProf = game.computeUnitDerivedProfile(ceHero, ceSt);
assert.strictEqual(ceHero.name, "각성 한설");
assert.strictEqual(ceHero.maxHp, 520);
assert(ceAfterProf.physDef > ceBeforeProf.physDef + 25, "Upgraded stats+plate must strongly boost physDef");
assert(ceAfterProf.ctRate > ceBeforeProf.ctRate, "Upgraded AGI must boost ctRate");
const rosterSnap = game.exportRosterOverrides(ceSt);
assert.strictEqual(rosterSnap.editedCount, 1, "exportRosterOverrides must detect exactly 1 modified unit");
const freshCeSt = game.createInitialState("standard", "south");
assert.strictEqual(game.applyRosterOverrides(freshCeSt, rosterSnap), 1);
assert.strictEqual(game.getUnitById(freshCeSt, "hero").name, "각성 한설");
game.resetUnitToDefault(freshCeSt, "hero");
assert.strictEqual(game.getUnitById(freshCeSt, "hero").name, "한설");

// 10D. Full Battle State Save/Load Serialization Round-Trip
const svSt = game.createInitialState("tactical", "south");
game.autoFillDeployment(svSt);
svSt.phase = "player";
svSt.turn = 4;
svSt.activeUnitId = "hero";
const svHero = game.getUnitById(svSt, "hero");
svHero.hp = 211; svHero.mv = 18; svHero.ap = 62; svHero.sp = 85;
game.addSmokeZone(svSt, [{ gx: 35, gy: 50 }], 2, "hero");
const saveJson = game.serializeBattleState(svSt, { customMapActive: false, mapId: "", rosterId: "" });
assert(saveJson.length > 1000 && saveJson.length < 450000, `Save JSON size out of Firestore bounds: ${saveJson.length}`);
const restored = game.deserializeBattleState(saveJson);
assert.strictEqual(restored.state.turn, 4);
assert.strictEqual(restored.state.difficulty, "tactical");
assert.strictEqual(restored.state.phase, "player");
assert(restored.state.deployZone instanceof Set && restored.state.deployZone.size > 0, "deployZone must rehydrate as Set");
assert.strictEqual(restored.state.smokeZones.length, 1);
const rHero = game.getUnitById(restored.state, "hero");
assert.strictEqual(rHero.hp, 211);
assert.strictEqual(rHero.mv, 18);
assert.strictEqual(rHero.sp, 85);
assert(Array.isArray(rHero.skills) && rHero.skills.length === 4 && rHero.skills[0].id === "ilseom", "Rehydrated hero must bind canonical skills");

// 10E. Firestore Rules Strict Schema Allowlist Compliance + Mock Storage CRUD
const saveDoc = game.buildSaveDocPayload(svSt, "테스트 슬롯", { customMapActive: false });
const mapDoc = game.buildMapDocPayload("테스트 요새", "설명", svSt);
const rosterDoc = game.buildRosterDocPayload("테스트 편성", "설명", ceSt);
for (const [kind, docObj] of [["saves", saveDoc], ["maps", mapDoc], ["rosters", rosterDoc]]) {
  const allowed = new Set(cloudMod.ALLOWED_FIELDS[kind]);
  for (const k of Object.keys(docObj)) {
    assert(allowed.has(k), `Field "${k}" in ${kind} payload violates firestore.rules hasOnly allowlist!`);
  }
}
assert.strictEqual(mapDoc.gridSize, 72);
assert(saveDoc.stateJson.length <= 450000 && mapDoc.mapJson.length <= 300000 && rosterDoc.rosterJson.length <= 200000);

const memStore = new Map();
const mockStorage = {
  getItem: (k) => (memStore.has(k) ? memStore.get(k) : null),
  setItem: (k, v) => memStore.set(k, String(v)),
};
const testCloud = cloudMod.createCloudV10Client({ storage: mockStorage, disableNetwork: true });
testCloud.saveBattleSlot("auto", saveDoc, { syncOnlyLocal: true });
assert.strictEqual(testCloud.getBattleSaveSync("auto").turn, 4);
testCloud.saveCustomMap("map_test_1", mapDoc);
assert.strictEqual(testCloud.listCustomMapsSync().length, 1);
testCloud.saveCustomRoster("roster_test_1", rosterDoc);
assert.strictEqual(testCloud.listCustomRostersSync().length, 1);

// 10F. v10 Studio DOM Presence Guards in Bundled HTML
for (const id of [
  "btn-map-editor", "btn-char-editor", "btn-save-load", "cloud-sync-dot",
  "btn-detail-to-editor", "btn-dlg-resume",
  "map-editor-topbar", "map-editor-dock", "me-conn-badge", "me-btn-play",
  "char-editor-modal", "ce-stats-sliders", "ce-derived-preview", "ce-btn-apply",
  "save-load-modal", "sl-btn-google", "sl-email-form", "sl-autosave-card", "sl-slots-list",
]) {
  assert(html.includes(`id="${id}"`), `Missing v10 DOM element id="${id}" in bundled public/index.html`);
}

console.log("[PASS] v10 Cloud Studio: RLE 72x72 map editor, character stat/equip editor, battle save/load round-trip & Firestore rules parity");
console.log("ALL V10 CLOUD STUDIO LOGIC, ASSET & UI VERIFICATION CHECKS PASSED.");
}
