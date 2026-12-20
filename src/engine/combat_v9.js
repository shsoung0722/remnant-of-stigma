/*
 * 성흔의 잔영 — 흑성 대요새 공성전 (v9 Engine Module 4/4: Movement, Destructibles, Guard Stance, Respawn/Retire, Command Cascade, Combat & AI)
 * Pure logic module: zero DOM / Canvas dependencies.
 * Safe for both Node.js CommonJS and browser concatenation after map_v9.js -> stats_v9.js -> units_v9.js.
 */

const _CMB_MAP = (typeof globalThis !== "undefined" && globalThis.__V9_MAP__)
  || (typeof require === "function" ? require("./map_v9") : {});
const _CMB_STATS = (typeof globalThis !== "undefined" && globalThis.__V9_STATS__)
  || (typeof require === "function" ? require("./stats_v9") : {});
const _CMB_UNITS = (typeof globalThis !== "undefined" && globalThis.__V9_UNITS__)
  || (typeof require === "function" ? require("./units_v9") : {});

// ---- Tiny Binary Min-Heap for Fast 72x72 Dijkstra & A* ----
function _heapPush(heap, node, keyField) {
  heap.push(node);
  let i = heap.length - 1;
  while (i > 0) {
    const p = (i - 1) >> 1;
    if (heap[p][keyField] <= heap[i][keyField]) break;
    const tmp = heap[p]; heap[p] = heap[i]; heap[i] = tmp;
    i = p;
  }
}

function _heapPop(heap, keyField) {
  const top = heap[0];
  const last = heap.pop();
  if (heap.length > 0) {
    heap[0] = last;
    let i = 0;
    const n = heap.length;
    while (true) {
      let best = i;
      const l = (i << 1) + 1;
      const r = l + 1;
      if (l < n && heap[l][keyField] < heap[best][keyField]) best = l;
      if (r < n && heap[r][keyField] < heap[best][keyField]) best = r;
      if (best === i) break;
      const tmp = heap[i]; heap[i] = heap[best]; heap[best] = tmp;
      i = best;
    }
  }
  return top;
}

// ---- Elevation-Aware Exclusion Zones, Symmetric 1-Tile Sealed Gap Wall & Smoke Zones ----
function getExclusionZoneTiles(sourceTeam, state) {
  const seen = new Set();
  const out = [];
  if (!state || !Array.isArray(state.units)) return out;
  const ELEV_REF = _CMB_MAP.ELEV;
  for (const u of state.units) {
    if (u.hp <= 0 || u.placed === false || u.retired || u.team !== sourceTeam) continue;
    const uElev = ELEV_REF[u.gy][u.gx];
    for (const [dx, dy] of [[0, 1], [0, -1], [1, 0], [-1, 0]]) {
      const nx = u.gx + dx, ny = u.gy + dy;
      if (_CMB_MAP.isVoidTile(nx, ny) || _CMB_MAP.isSolidMapTile(nx, ny) || _CMB_MAP.isObstacleBlocking(state, nx, ny)) continue;
      if (ELEV_REF[ny][nx] !== uElev) continue;
      const occ = _CMB_MAP.getUnitAt(state, nx, ny);
      if (occ && occ.team === sourceTeam) continue;
      const k = `${nx},${ny}`;
      if (!seen.has(k)) { seen.add(k); out.push({ gx: nx, gy: ny }); }
    }
  }
  return out;
}

function isSealedFormationGap(gx, gy, myTeam, state) {
  if (_CMB_MAP.isVoidTile(gx, gy) || _CMB_MAP.isSolidMapTile(gx, gy) || _CMB_MAP.isObstacleBlocking(state, gx, gy)) return false;
  const oppTeam = myTeam === "ally" ? "enemy" : "ally";
  const ELEV_REF = _CMB_MAP.ELEV;
  const tileElev = ELEV_REF[gy][gx];
  const checkAxis = (ax, ay, bx, by) => {
    if (_CMB_MAP.isVoidTile(ax, ay) || _CMB_MAP.isVoidTile(bx, by)) return false;
    const uA = _CMB_MAP.getUnitAt(state, ax, ay);
    const uB = _CMB_MAP.getUnitAt(state, bx, by);
    if (!uA || !uB || uA.team !== oppTeam || uB.team !== oppTeam) return false;
    return Math.abs(ELEV_REF[ay][ax] - tileElev) <= 1 && Math.abs(ELEV_REF[by][bx] - tileElev) <= 1;
  };
  return checkAxis(gx - 1, gy, gx + 1, gy) || checkAxis(gx, gy - 1, gx, gy + 1);
}

function getSealedGapLinks(team, state) {
  const units = _CMB_MAP.getLivingUnits(state, team);
  const ELEV_REF = _CMB_MAP.ELEV;
  const out = [];
  for (let i = 0; i < units.length; i++) {
    for (let j = i + 1; j < units.length; j++) {
      const u1 = units[i], u2 = units[j];
      const sameRow = u1.gy === u2.gy && Math.abs(u1.gx - u2.gx) === 2;
      const sameCol = u1.gx === u2.gx && Math.abs(u1.gy - u2.gy) === 2;
      if (!sameRow && !sameCol) continue;
      const mx = (u1.gx + u2.gx) >> 1;
      const my = (u1.gy + u2.gy) >> 1;
      if (_CMB_MAP.isVoidTile(mx, my) || _CMB_MAP.isSolidMapTile(mx, my) || _CMB_MAP.isObstacleBlocking(state, mx, my)) continue;
      const tileElev = ELEV_REF[my][mx];
      if (Math.abs(ELEV_REF[u1.gy][u1.gx] - tileElev) <= 1 && Math.abs(ELEV_REF[u2.gy][u2.gx] - tileElev) <= 1) {
        out.push({ gx: mx, gy: my, u1, u2, team });
      }
    }
  }
  return out;
}

function isTileInSmoke(gx, gy, state) {
  if (!state || !Array.isArray(state.smokeZones) || state.smokeZones.length === 0) return false;
  return state.smokeZones.some((z) => z.turns > 0 && z.gx === gx && z.gy === gy);
}

function addSmokeZone(state, tiles, duration = 2, ownerId = null) {
  if (!state) return;
  if (!Array.isArray(state.smokeZones)) state.smokeZones = [];
  for (const t of tiles) {
    if (_CMB_MAP.isVoidTile(t.gx, t.gy) || _CMB_MAP.isSolidMapTile(t.gx, t.gy)) continue;
    const existing = state.smokeZones.find((z) => z.gx === t.gx && z.gy === t.gy);
    if (existing) {
      existing.turns = Math.max(existing.turns, duration);
      existing.ownerId = ownerId || existing.ownerId;
    } else {
      state.smokeZones.push({ gx: t.gx, gy: t.gy, turns: duration, ownerId });
    }
  }
}

function tickSmokeZonesForActor(state, actorId) {
  if (!state || !Array.isArray(state.smokeZones) || state.smokeZones.length === 0) return;
  const aliveSet = new Set(_CMB_MAP.getLivingUnits(state).map((u) => u.id));
  const partLen = Math.max(4, getCTBParticipants(state).length);
  for (const z of state.smokeZones) {
    const ownerAlive = z.ownerId ? aliveSet.has(z.ownerId) : false;
    if (z.ownerId === actorId || (!ownerAlive && state.turnCount % partLen === 0)) {
      z.turns--;
    }
  }
  state.smokeZones = state.smokeZones.filter((z) => z.turns > 0);
}

// ---- 2-Tier Command Hierarchy: Squads, Battalions & Alert Cascade ----
function getSquadLivingUnits(state, squadId) {
  if (!state || !Array.isArray(state.units)) return [];
  return state.units.filter((u) => u.team === "enemy" && u.hp > 0 && u.placed !== false && u.squadId === squadId);
}

function getBattalionLivingUnits(state, battalionId) {
  if (!state || !Array.isArray(state.units)) return [];
  return state.units.filter((u) => u.team === "enemy" && u.hp > 0 && u.placed !== false && u.battalionId === battalionId);
}

function isAnySquadAlerted(state) {
  if (!state || !state.squads) return false;
  return Object.values(state.squads).some((sq) => sq.alerted && !sq.cleared && getSquadLivingUnits(state, sq.id).length > 0);
}

function checkCommandAlerts(state) {
  const newlyAlertedSquads = [];
  const newlyAlertedBattalions = [];
  const cascadeEvents = [];
  const allies = _CMB_MAP.getLivingUnits(state, "ally");
  if (allies.length === 0 || !state.squads) {
    return { squads: newlyAlertedSquads, battalions: newlyAlertedBattalions, cascadeEvents };
  }

  const alertedSquadIdsSet = new Set();
  const markSquadAlerted = (sq, reason = "proximity") => {
    if (!sq || sq.alerted || sq.cleared) return false;
    const members = getSquadLivingUnits(state, sq.id);
    if (members.length === 0) return false;
    sq.alerted = true;
    for (const m of members) m.ct = Math.max(m.ct || 0, 38);
    if (!alertedSquadIdsSet.has(sq.id)) {
      alertedSquadIdsSet.add(sq.id);
      newlyAlertedSquads.push(sq);
    }
    cascadeEvents.push({ kind: "squad", id: sq.id, name: sq.name, battalionId: sq.battalionId, reason });
    return true;
  };

  // Pass 1: Direct proximity or damage detection on squads
  const damagedSquadIds = new Set();
  for (const sq of Object.values(state.squads)) {
    if (sq.cleared) continue;
    const members = getSquadLivingUnits(state, sq.id);
    if (members.length === 0) continue;
    let damaged = false;
    let triggered = false;
    for (const m of members) {
      if (m.hp < m.maxHp) { damaged = true; triggered = true; break; }
      for (const a of allies) {
        if (_CMB_MAP.manhattan(a.gx, a.gy, m.gx, m.gy) <= (sq.alertRange || 9)) {
          triggered = true;
          break;
        }
      }
      if (triggered) break;
    }
    if (damaged) damagedSquadIds.add(sq.id);
    if (triggered && !sq.alerted) {
      markSquadAlerted(sq, damaged ? "damage" : "proximity");
    }
  }

  // Pass 2: 2-Tier Command Cascade (Commander <-> Subordinate Squads + Boss Royal Guard!)
  if (state.battalions) {
    for (const bat of Object.values(state.battalions)) {
      if (bat.cleared) continue;
      const cmd = bat.commanderId ? _CMB_MAP.getUnitById(state, bat.commanderId) : null;
      const cmdAlive = Boolean(cmd && cmd.hp > 0 && cmd.placed !== false);
      const batSquads = (bat.squadIds || []).map((sid) => state.squads[sid]).filter(Boolean);

      let mobilizeBattalion = false;
      let cascadeReason = null;

      // Case A: Commander directly spots an ally, took damage, or commander's own squad is already alerted
      if (cmdAlive) {
        const cmdSq = cmd.squadId ? state.squads[cmd.squadId] : null;
        if (bat.alerted || (cmdSq && cmdSq.alerted) || cmd.hp < cmd.maxHp) {
          mobilizeBattalion = true;
          cascadeReason = "commander_order";
        } else {
          for (const a of allies) {
            if (_CMB_MAP.manhattan(a.gx, a.gy, cmd.gx, cmd.gy) <= (bat.alertRange || 10)) {
              mobilizeBattalion = true;
              cascadeReason = "commander_sight";
              break;
            }
          }
        }
      }

      // Case B: Any subordinate squad in this battalion alerted AND (commander alive within commandRadius OR squad damaged)
      if (!mobilizeBattalion && cmdAlive) {
        const cmdRad = bat.commandRadius || 20;
        for (const sq of batSquads) {
          if (!sq.alerted || sq.cleared) continue;
          const members = getSquadLivingUnits(state, sq.id);
          const inCmdRange = members.some((m) => _CMB_MAP.manhattan(m.gx, m.gy, cmd.gx, cmd.gy) <= cmdRad);
          if (inCmdRange || damagedSquadIds.has(sq.id)) {
            mobilizeBattalion = true;
            cascadeReason = damagedSquadIds.has(sq.id) ? "subordinate_under_fire" : "subordinate_report";
            break;
          }
        }
      }

      // Case C: Boss Barkas Royal Guard (b4): if any guard takes damage or Boss alerts, mobilize entire b4!
      if (!mobilizeBattalion && bat.id === "b4") {
        if (batSquads.some((sq) => damagedSquadIds.has(sq.id))) {
          mobilizeBattalion = true;
          cascadeReason = "royal_guard_alarm";
        }
      }

      if (mobilizeBattalion) {
        const wasAlerted = bat.alerted;
        bat.alerted = true;
        if (!wasAlerted) {
          newlyAlertedBattalions.push(bat);
          cascadeEvents.push({ kind: "battalion", id: bat.id, name: bat.name, reason: cascadeReason });
        }
        for (const sq of batSquads) {
          markSquadAlerted(sq, cascadeReason || "command_cascade");
        }
      }
    }
  }

  return { squads: newlyAlertedSquads, battalions: newlyAlertedBattalions, cascadeEvents };
}

function checkSquadAlerts(state) {
  return checkCommandAlerts(state).squads;
}

function checkSquadClears(state) {
  const newlyCleared = [];
  if (!state || !state.squads) return newlyCleared;
  for (const sq of Object.values(state.squads)) {
    if (sq.cleared) continue;
    if (getSquadLivingUnits(state, sq.id).length === 0) {
      sq.cleared = true;
      state.stats.squadsCleared = (state.stats.squadsCleared || 0) + 1;
      newlyCleared.push(sq);
      for (const a of _CMB_MAP.getLivingUnits(state, "ally")) {
        a.hp = Math.min(a.maxHp, a.hp + Math.round(a.maxHp * 0.14));
        a.ap = Math.min(a.maxAp, (a.ap || 0) + 22);
        _CMB_STATS.adjustCondition(a, 12);
      }
    }
  }
  if (state.battalions) {
    for (const bat of Object.values(state.battalions)) {
      if (bat.cleared) continue;
      if (getBattalionLivingUnits(state, bat.id).length === 0) {
        bat.cleared = true;
        state.stats.battalionsCleared = (state.stats.battalionsCleared || 0) + 1;
        for (const a of _CMB_MAP.getLivingUnits(state, "ally")) {
          a.hp = Math.min(a.maxHp, a.hp + Math.round(a.maxHp * 0.15));
          a.sp = Math.min(a.maxSp || 100, (a.sp || 0) + 18);
          _CMB_STATS.adjustCondition(a, 14);
        }
      }
    }
  }
  return newlyCleared;
}

// ---- Hero Death -> Base Camp Respawn -> 2nd Death Retire & Battalion Command Shatter ----
function getQueuedRespawnAllies(state) {
  if (!state || !Array.isArray(state.units)) return [];
  return state.units.filter((u) => u.team === "ally" && !u.retired && u.deathCount === 1 && !u.placed);
}

function getRetiredAllies(state) {
  if (!state || !Array.isArray(state.units)) return [];
  return state.units.filter((u) => u.team === "ally" && u.retired);
}

function applyCommandShatter(battalionId, state, commanderId = null) {
  if (!state || !battalionId) return null;
  const bat = state.battalions ? state.battalions[battalionId] : null;
  if (bat) bat.commanderDefeated = true;

  const affected = [];
  const subs = getBattalionLivingUnits(state, battalionId).filter((u) => u.id !== commanderId);
  for (const u of subs) {
    const prevCond = u.condBase ?? 72;
    u.condBase = _CMB_MAP.clamp(prevCond - 18, 0, 100);
    const condDelta = u.condBase - prevCond;

    const prevCt = u.ct || 0;
    u.ct = Math.max(0, Number((prevCt - 20).toFixed(2)));
    const ctDelta = Number((u.ct - prevCt).toFixed(2));

    affected.push({ unit: u, condDelta, ctDelta });
  }
  return {
    battalionId,
    battalionName: bat ? bat.name : battalionId,
    affected,
  };
}

function handleUnitDefeated(unit, state) {
  if (!unit || !state) return null;
  unit.hp = 0;
  unit.overwatchBonus = false;
  unit.overwatchPower = 0;
  unit.guardTurns = 0;
  unit.moveAnchor = null;

  if (unit.team === "ally") {
    if ((unit.deathCount || 0) === 0) {
      unit.deathCount = 1;
      unit.placed = false;
      unit.gx = -1;
      unit.gy = -1;
      unit.ct = 0;
      const turns = _CMB_STATS.computeRespawnTurns(unit, state) || 3;
      unit.respawnTurnsLeft = turns;
      state.stats.allyDowns = (state.stats.allyDowns || 0) + 1;
      return { outcome: "respawn_queued", unit, turns };
    }
    unit.deathCount = (unit.deathCount || 1) + 1;
    unit.retired = true;
    unit.placed = false;
    unit.gx = -1;
    unit.gy = -1;
    unit.respawnTurnsLeft = 0;
    unit.ct = 0;
    state.stats.allyRetires = (state.stats.allyRetires || 0) + 1;
    return { outcome: "retired", unit };
  }

  unit.placed = false;
  state.stats.enemiesDefeated = (state.stats.enemiesDefeated || 0) + 1;
  let commandShatter = null;
  if (unit.commandTier === 1 && unit.battalionId) {
    commandShatter = applyCommandShatter(unit.battalionId, state, unit.id);
  }
  return { outcome: "enemy_defeated", unit, commandShatter };
}

function _findOpenRespawnTile(state) {
  const candidates = _CMB_MAP.RESPAWN_TILES || [];
  // Priority 1: Open tile in RESPAWN_TILES without hostile orthogonal adjacency
  for (const t of candidates) {
    if (_CMB_MAP.isVoidTile(t.gx, t.gy) || _CMB_MAP.isSolidMapTile(t.gx, t.gy) || _CMB_MAP.isObstacleBlocking(state, t.gx, t.gy)) continue;
    if (_CMB_MAP.getUnitAt(state, t.gx, t.gy)) continue;
    if (_CMB_MAP.isHostileOrthogonalTile(t.gx, t.gy, "ally", state)) continue;
    return t;
  }
  // Priority 2: Any unoccupied tile in RESPAWN_TILES
  for (const t of candidates) {
    if (!_CMB_MAP.getUnitAt(state, t.gx, t.gy) && !_CMB_MAP.isObstacleBlocking(state, t.gx, t.gy)) return t;
  }
  // Priority 3: Fallback scan across Rear Base Camp (y=61..69, x=28..43)
  for (let gy = 69; gy >= 61; gy--) {
    for (let gx = 30; gx <= 41; gx++) {
      if (_CMB_MAP.isVoidTile(gx, gy) || _CMB_MAP.isSolidMapTile(gx, gy) || _CMB_MAP.isObstacleBlocking(state, gx, gy)) continue;
      if (!_CMB_MAP.getUnitAt(state, gx, gy)) return { gx, gy };
    }
  }
  return null;
}

function spawnReadyRespawnHeroes(state) {
  const respawned = [];
  const queued = getQueuedRespawnAllies(state).filter((u) => (u.respawnTurnsLeft || 0) <= 0);
  for (const u of queued) {
    const tile = _findOpenRespawnTile(state);
    if (!tile) break;
    u.gx = tile.gx;
    u.gy = tile.gy;
    u.placed = true;
    u.facing = "NE";
    u.hp = Math.max(1, Math.round(u.maxHp * 2 / 3));
    const caps = _CMB_STATS.computeUnitResourceCaps(u);
    u.maxMv = caps.maxMv;
    u.maxAp = caps.maxAp;
    u.mv = caps.maxMv;
    u.ap = Math.round(caps.maxAp * 0.75);
    u.ct = 40;
    u.condBase = Math.max(u.condBase || 50, 62);
    u.respawnTurnsLeft = 0;
    u.slowTurns = 0; u.armorBreakTurns = 0; u.weakenTurns = 0; u.brokenTurns = 0;
    u.illusionTurns = 0; u.gloomTurns = 0; u.fearTurns = 0; u.burnTurns = 0;
    u.overwatchBonus = false; u.overwatchPower = 0;
    respawned.push({ unit: u, gx: tile.gx, gy: tile.gy, hp: u.hp });
  }
  return respawned;
}

function tickHeroRespawnsOnGlobalRound(state) {
  const queued = getQueuedRespawnAllies(state);
  for (const u of queued) {
    if ((u.respawnTurnsLeft || 0) > 0) {
      u.respawnTurnsLeft = Math.max(0, u.respawnTurnsLeft - 1);
    }
  }
  return spawnReadyRespawnHeroes(state);
}

function applyRespawnReduction(state, amount = 1) {
  const queued = getQueuedRespawnAllies(state);
  const reduced = [];
  for (const u of queued) {
    if ((u.respawnTurnsLeft || 0) > 0) {
      const prev = u.respawnTurnsLeft;
      u.respawnTurnsLeft = Math.max(0, prev - amount);
      reduced.push({ unit: u, prev, next: u.respawnTurnsLeft });
    }
  }
  const respawned = spawnReadyRespawnHeroes(state);
  return { reduced, respawned };
}

function checkBattleOutcome(state) {
  const boss = _CMB_MAP.getUnitById(state, "boss");
  if ((boss && boss.hp <= 0) || _CMB_MAP.getLivingUnits(state, "enemy").length === 0) {
    return "victory";
  }
  const livingAllies = _CMB_MAP.getLivingUnits(state, "ally");
  const queuedRespawns = getQueuedRespawnAllies(state);
  if (livingAllies.length === 0 && queuedRespawns.length === 0) {
    return "defeat";
  }
  return "ongoing";
}

// ---- Morale Rally, Turn Lifecycle, Guard Stance (6th Hex Command), & CTB ----
function applyNearbyMoraleRally(actor, state, reason) {
  const affected = [];
  if (!actor || !state) return affected;
  const selfGain = reason === "kill" ? 14 : 7;
  const comradeGain = reason === "kill" ? 10 : 5;
  const foeShock = reason === "kill" ? -5 : 0;

  const sd = _CMB_STATS.adjustCondition(actor, selfGain);
  if (sd !== 0) affected.push({ unit: actor, delta: sd, kind: "self" });

  for (const u of _CMB_MAP.getLivingUnits(state)) {
    if (u.id === actor.id) continue;
    const d = _CMB_MAP.manhattan(actor.gx, actor.gy, u.gx, u.gy);
    if (d > 3) continue;
    if (u.team === actor.team) {
      const cd = _CMB_STATS.adjustCondition(u, comradeGain);
      if (cd !== 0) affected.push({ unit: u, delta: cd, kind: "rally" });
    } else if (foeShock !== 0) {
      const fd = _CMB_STATS.adjustCondition(u, foeShock);
      if (fd !== 0) affected.push({ unit: u, delta: fd, kind: "shock" });
    }
  }
  return affected;
}

function beginUnitTurn(unit, state, rng = Math.random) {
  // Guard/Overwatch stance expires at start of unit's next turn
  unit.overwatchBonus = false;
  unit.overwatchPower = 0;

  const caps = _CMB_STATS.computeUnitResourceCaps(unit);
  unit.maxMv = caps.maxMv;
  unit.maxAp = caps.maxAp;
  unit.maxSp = caps.maxSp;

  const effCond = _CMB_STATS.sampleCondition(unit, rng);
  const regen = _CMB_STATS.computeUnitRegenRates(unit, effCond, state);

  const mvCapEff = (state && unit.team === "ally" && !isAnySquadAlerted(state)) ? caps.maxMv + 28 : caps.maxMv;
  unit.mv = Math.min(mvCapEff, (unit.mv || 0) + regen.mvRegen);
  unit.ap = Math.min(caps.maxAp, (unit.ap || 0) + regen.apRegen);
  unit.sp = Math.min(caps.maxSp, (unit.sp || 0) + regen.spRegen);

  let regenHeal = 0;
  let burnDmg = 0;
  if (unit.hp > 0 && unit.regenTurns > 0) {
    regenHeal = Math.max(12, Math.round(unit.maxHp * 0.12));
    unit.hp = Math.min(unit.maxHp, unit.hp + regenHeal);
  }
  if (unit.hp > 0 && unit.burnTurns > 0) {
    burnDmg = Math.max(10, Math.round(unit.maxHp * 0.08));
    unit.hp = Math.max(1, unit.hp - burnDmg);
  }
  if (state) tickSmokeZonesForActor(state, unit.id);

  if (unit.hp / unit.maxHp <= 0.30) _CMB_STATS.adjustCondition(unit, -4);

  unit.moveAnchor = { gx: unit.gx, gy: unit.gy, mvAtAnchor: unit.mv, spentFromAnchor: 0 };
  unit.turnMvSpent = 0;
  unit.turnApSpent = 0;
  unit.usedSkillsThisTurn = [];
  unit.actionsTakenThisTurn = 0;
  unit.moved = false;
  unit.acted = false;

  return { effCond, regen, regenHeal, burnDmg };
}

function tickUnitStatusesOnTurnEnd(unit, opts = {}) {
  const fields = [
    "slowTurns", "atkBuffTurns", "armorBreakTurns", "guardTurns", "weakenTurns", "brokenTurns",
    "illusionTurns", "fervorTurns", "calmTurns", "gloomTurns", "fearTurns", "regenTurns", "burnTurns",
  ];
  for (const f of fields) {
    if (f === "guardTurns" && opts.preserveGuard) continue;
    if (unit[f] > 0) unit[f]--;
  }
}

function clearSwapWindow(state) {
  if (!state) return;
  state.swapPool = null;
  state.turnStartSnapshot = null;
}

function finishUnitTurn(unit, state, facing = null, opts = {}) {
  if (!unit) return { ctBonus: 0, fatigueDelta: 0 };
  if (facing && facing !== "center") unit.facing = facing;
  const res = _CMB_STATS.computeTurnEndCTRefund(unit);
  unit.ct = Math.min(82, Math.max(0, (unit.ct || 0) + res.ctBonus));
  if (res.fatigueDelta !== 0) _CMB_STATS.adjustCondition(unit, res.fatigueDelta);
  tickUnitStatusesOnTurnEnd(unit, opts);
  unit.moveAnchor = null;
  unit.usedSkillsThisTurn = [];
  unit.acted = true;
  clearSwapWindow(state);
  if (state && state.activeUnitId === unit.id) state.activeUnitId = null;
  return res;
}

// ---- 6th Hex Command: 방어/경계 (Guard & Overwatch Stance) ----
function canPerformGuardStance(unit) {
  return Boolean(unit && unit.hp > 0 && (unit.ap || 0) >= 12);
}

function performGuardStance(unit, state, facing = null) {
  if (!canPerformGuardStance(unit)) return { ok: false, reason: "AP 부족 (최소 12 AP 필요)" };
  const spentAp = Math.min(unit.ap, 24);
  const ratio = _CMB_MAP.clamp((spentAp - 12) / 12, 0, 1);
  const overwatchPower = Number((0.75 + ratio * 0.25).toFixed(2));

  unit.ap = Math.max(0, (unit.ap || 0) - spentAp);
  unit.turnApSpent = (unit.turnApSpent || 0) + spentAp;
  unit.actionsTakenThisTurn = (unit.actionsTakenThisTurn || 0) + 1;
  unit.guardTurns = Math.max(unit.guardTurns || 0, 1);
  unit.overwatchBonus = true;
  unit.overwatchPower = overwatchPower;
  _CMB_STATS.adjustCondition(unit, 4);

  // Ends turn with partial unused-MV/AP CT carry-over while keeping guardTurns=1 active through enemy turns!
  const endRes = finishUnitTurn(unit, state, facing, { preserveGuard: true });
  return {
    ok: true,
    spentAp,
    overwatchPower,
    evadeBonus: Math.round(15 * overwatchPower),
    counterBonusPct: Math.round(25 * overwatchPower),
    mitBonusPct: Math.round(20 * overwatchPower),
    ctBonus: endRes.ctBonus,
    fatigueDelta: endRes.fatigueDelta,
  };
}

function getCTBParticipants(state) {
  return _CMB_MAP.getLivingUnits(state).filter(
    (u) => u.team === "ally" || (u.squadId && state.squads[u.squadId] && state.squads[u.squadId].alerted)
  );
}

function captureUnitPreTurnSnapshot(unit, preCt) {
  return {
    actorId: unit.id,
    preCt,
    hp: unit.hp,
    mv: unit.mv,
    ap: unit.ap,
    sp: unit.sp,
    condBase: unit.condBase,
    gx: unit.gx,
    gy: unit.gy,
    facing: unit.facing,
  };
}

function advanceCTBToNextActor(state, rng = Math.random) {
  state.lastRespawned = [];

  // Deadlock Protection: If 0 living allies remain on field while >=1 hero is in respawn queue,
  // auto-advance global rounds so the earliest queued hero(es) immediately return at Base Camp!
  const livingAlliesNow = _CMB_MAP.getLivingUnits(state, "ally");
  if (livingAlliesNow.length === 0) {
    const queued = getQueuedRespawnAllies(state);
    if (queued.length > 0) {
      const minTurns = Math.max(1, Math.min(...queued.map((u) => u.respawnTurnsLeft || 1)));
      state.turn = (state.turn || 1) + minTurns;
      for (const u of queued) {
        u.respawnTurnsLeft = Math.max(0, (u.respawnTurnsLeft || 1) - minTurns);
      }
      state.lastRespawned = spawnReadyRespawnHeroes(state);
    }
  }

  const participants = getCTBParticipants(state);
  if (participants.length === 0) return null;

  const pickReady = () => {
    const ready = participants.filter((u) => u.ct >= 100);
    if (ready.length === 0) return null;
    ready.sort((a, b) => {
      if (b.ct !== a.ct) return b.ct - a.ct;
      const agiDiff = (b.stats?.agi || 10) - (a.stats?.agi || 10);
      if (agiDiff !== 0) return agiDiff;
      if (a.team !== b.team) return a.team === "ally" ? -1 : 1;
      return a.id.localeCompare(b.id);
    });
    return ready[0];
  };

  let winner = pickReady();
  let guard = 0;
  while (!winner && guard < 200) {
    guard++;
    for (const u of participants) {
      const cSample = _CMB_STATS.sampleCondition(u, rng);
      const { ctRate } = _CMB_STATS.computeUnitRegenRates(u, cSample, state);
      u.ct = Number((u.ct + ctRate).toFixed(2));
    }
    winner = pickReady();
  }
  if (!winner) return null;

  const preCt = winner.ct;
  state.turnStartPreCt = preCt;
  if (winner.team === "ally") {
    const pool = {};
    for (const a of _CMB_MAP.getLivingUnits(state, "ally")) {
      if (a.brokenTurns <= 0) pool[a.id] = a.ct;
    }
    state.swapPool = pool;
    state.turnStartSnapshot = captureUnitPreTurnSnapshot(winner, preCt);
  } else {
    clearSwapWindow(state);
  }

  winner.ct = Math.max(0, Number((winner.ct - 100).toFixed(2)));
  state.activeUnitId = winner.id;
  state.turnCount = (state.turnCount || 0) + 1;

  // Global round advancement & automatic Hero Respawn countdown tick!
  const prevRound = state.turn || 1;
  const allySpan = Math.max(5, Math.min(10, _CMB_MAP.getLivingUnits(state, "ally").length || 5));
  const computedRound = Math.max(prevRound, 1 + Math.floor((state.turnCount - 1) / allySpan));
  if (computedRound > prevRound) {
    state.turn = computedRound;
    const newlyBack = tickHeroRespawnsOnGlobalRound(state);
    if (newlyBack.length > 0) {
      state.lastRespawned = [...state.lastRespawned, ...newlyBack];
    }
  }

  state.phase = winner.team === "ally" ? "player" : "enemy";
  return winner;
}

// Near-Tie Ally CTB Swap (<= 12 CT difference at start of ally turn, lossless)
function getNearTieSwappableAllies(actor, state, threshold = 12) {
  if (!actor || !state || actor.team !== "ally") return [];
  if ((actor.turnMvSpent || 0) > 0 || (actor.actionsTakenThisTurn || 0) > 0) return [];
  if (!state.swapPool || !state.turnStartSnapshot || state.turnStartSnapshot.actorId !== actor.id) return [];
  const leaderCt = Math.max(...Object.values(state.swapPool));
  return _CMB_MAP.getLivingUnits(state, "ally").filter((a) => {
    if (a.id === actor.id || a.brokenTurns > 0) return false;
    const origCt = state.swapPool[a.id];
    if (typeof origCt !== "number") return false;
    return (leaderCt - origCt) <= threshold;
  });
}

function performAllyCTBSwap(state, targetAllyId, rng = Math.random) {
  const cur = _CMB_MAP.getUnitById(state, state.activeUnitId);
  if (!cur || cur.team !== "ally") return null;
  const swappable = getNearTieSwappableAllies(cur, state);
  const target = swappable.find((a) => a.id === targetAllyId);
  if (!target || !state.turnStartSnapshot || !state.swapPool) return null;

  const snap = state.turnStartSnapshot;
  cur.hp = snap.hp;
  cur.mv = snap.mv;
  cur.ap = snap.ap;
  cur.sp = snap.sp;
  cur.condBase = snap.condBase;
  cur.gx = snap.gx;
  cur.gy = snap.gy;
  cur.facing = snap.facing;
  cur.ct = state.swapPool[cur.id];
  cur.moveAnchor = null;
  cur.turnMvSpent = 0;
  cur.turnApSpent = 0;
  cur.usedSkillsThisTurn = [];
  cur.actionsTakenThisTurn = 0;
  cur.moved = false;
  cur.acted = false;

  const targetPreCt = state.swapPool[target.id];
  state.turnStartSnapshot = captureUnitPreTurnSnapshot(target, targetPreCt);
  target.ct = Math.max(0, Number((targetPreCt - 100).toFixed(2)));
  state.activeUnitId = target.id;
  state.phase = "player";
  const turnInfo = beginUnitTurn(target, state, rng);
  return { prevActor: cur, nextActor: target, turnInfo };
}

// Enemy Initiative Intercept (<= 8 CT difference when enemy wins CTB tick)
function getInterceptableAlliesForEnemy(enemy, state, enemyPreCt, threshold = 8) {
  if (!enemy || !state || enemy.team !== "enemy" || enemy.brokenTurns > 0) return [];
  return _CMB_MAP.getLivingUnits(state, "ally")
    .filter((a) => a.brokenTurns <= 0 && a.fearTurns <= 0 && (enemyPreCt - (a.ct || 0)) <= threshold)
    .sort((a, b) => (b.ct || 0) - (a.ct || 0));
}

function performEnemyIntercept(state, enemy, ally, enemyPreCt, rng = Math.random) {
  if (!state || !enemy || !ally || ally.team !== "ally" || ally.hp <= 0) return null;
  enemy.ct = Math.max(100, Number(enemyPreCt.toFixed(2)));
  const fatigueDelta = _CMB_STATS.adjustCondition(ally, -10);
  ally.ct = 0;
  clearSwapWindow(state);
  state.activeUnitId = ally.id;
  state.phase = "player";
  const turnInfo = beginUnitTurn(ally, state, rng);
  return { ally, enemy, fatigueDelta, turnInfo };
}

function predictTurnOrder(state, count = 18, previewActiveEnd = false) {
  const participants = getCTBParticipants(state);
  if (participants.length === 0) return [];

  const clones = participants.map((u) => {
    const isAct = u.id === state.activeUnitId;
    let startCt = u.ct || 0;
    if (isAct && previewActiveEnd) {
      const { ctBonus } = _CMB_STATS.computeTurnEndCTRefund(u);
      startCt = Math.min(82, startCt + ctBonus);
    }
    const rate = _CMB_STATS.computeUnitRegenRates(u, _CMB_STATS.getConditionBand(u).center, state).ctRate;
    return {
      id: u.id,
      name: u.name,
      team: u.team,
      portraitKey: u.portraitKey,
      squadId: u.squadId || null,
      battalionId: u.battalionId || null,
      commandTier: u.commandTier || 0,
      agi: u.stats?.agi || 10,
      ct: startCt,
      rate: Math.max(1, rate),
      isActive: isAct,
    };
  });

  const out = [];
  if (state.activeUnitId && !previewActiveEnd) {
    const cur = clones.find((c) => c.id === state.activeUnitId);
    if (cur) {
      out.push({
        unitId: cur.id, name: cur.name, team: cur.team, portraitKey: cur.portraitKey,
        squadId: cur.squadId, battalionId: cur.battalionId, commandTier: cur.commandTier,
        isCurrent: true, ctPct: 100,
      });
    }
  }

  let guard = 0;
  while (out.length < count && guard < 300) {
    guard++;
    let minTicks = Infinity;
    for (const c of clones) {
      const rem = Math.max(0, 100 - c.ct);
      const t = rem / c.rate;
      if (t < minTicks) minTicks = t;
    }
    if (!Number.isFinite(minTicks)) break;
    if (minTicks > 0) {
      for (const c of clones) c.ct += c.rate * minTicks;
    }
    const ready = clones.filter((c) => c.ct >= 99.999);
    ready.sort((a, b) => {
      if (Math.abs(b.ct - a.ct) > 0.001) return b.ct - a.ct;
      if (b.agi !== a.agi) return b.agi - a.agi;
      if (a.team !== b.team) return a.team === "ally" ? -1 : 1;
      return a.id.localeCompare(b.id);
    });
    const next = ready[0];
    if (!next) break;
    next.ct = Math.max(0, next.ct - 100);
    next.ct = Math.min(82, next.ct + 10);
    out.push({
      unitId: next.id, name: next.name, team: next.team, portraitKey: next.portraitKey,
      squadId: next.squadId, battalionId: next.battalionId, commandTier: next.commandTier,
      isCurrent: false, isPreviewActive: previewActiveEnd && next.isActive, ctPct: Math.min(100, Math.round(next.ct)),
    });
  }
  return out;
}

// ---- Elevation-Weighted Split Movement, Void/Obstacle Blocking & Fast Pathfinding ----
function isBlockedForTraversal(gx, gy, state, unit) {
  if (_CMB_MAP.isVoidTile(gx, gy) || _CMB_MAP.isSolidMapTile(gx, gy)) return true;
  if (_CMB_MAP.isObstacleBlocking(state, gx, gy)) return true;
  if (unit && isSealedFormationGap(gx, gy, unit.team, state)) return true;
  const occ = _CMB_MAP.getUnitAt(state, gx, gy);
  if (!occ || occ.id === unit.id) return false;
  return occ.team !== unit.team;
}

function canStopOnTile(gx, gy, unit, state) {
  if (_CMB_MAP.isVoidTile(gx, gy) || _CMB_MAP.isSolidMapTile(gx, gy)) return false;
  if (_CMB_MAP.isObstacleBlocking(state, gx, gy)) return false;
  const occ = _CMB_MAP.getUnitAt(state, gx, gy);
  if (occ && occ.id !== unit.id) return false;
  if (isSealedFormationGap(gx, gy, unit.team, state)) return false;
  if (_CMB_MAP.isHostileOrthogonalTile(gx, gy, unit.team, state)) return false;
  return true;
}

function getStepMoveCost(fromGx, fromGy, toGx, toGy, unit) {
  if (_CMB_MAP.isVoidTile(fromGx, fromGy) || _CMB_MAP.isVoidTile(toGx, toGy)) return Infinity;
  const ELEV_REF = _CMB_MAP.ELEV;
  const dElev = ELEV_REF[toGy][toGx] - ELEV_REF[fromGy][fromGx];
  if (Math.abs(dElev) > _CMB_STATS.getUnitMaxClimb(unit)) return Infinity;
  const arm = _CMB_STATS.ARMOR_DEFS[unit?.armor] || _CMB_STATS.ARMOR_DEFS.leather;
  const discount = _CMB_STATS.getTraitSum(unit || {}, "uphillDiscount", 0) + _CMB_STATS.getEquipSum(unit || {}, "uphillDiscount", 0);
  if (dElev >= 2) return Math.max(17, 22 + (arm.uphillExtra || 0) - discount);
  if (dElev === 1) return Math.max(10, 15 + (arm.uphillExtra || 0) - discount);
  if (dElev <= -2) return 10;
  if (dElev === -1) return 7;
  return 10;
}

function _buildFastSpatialGrid(state, myTeam) {
  const G = _CMB_MAP.GRID_SIZE;
  const ELEV_REF = _CMB_MAP.ELEV;
  const unitByIdx = new Map();
  const obsIdxSet = new Set();
  const hostileOrthoSet = new Set();
  const oppTeam = myTeam === "ally" ? "enemy" : "ally";

  if (state && Array.isArray(state.obstacles)) {
    for (let i = 0; i < state.obstacles.length; i++) {
      const o = state.obstacles[i];
      if (!o.destroyed && o.hp > 0) obsIdxSet.add(o.gy * G + o.gx);
    }
  }
  if (state && Array.isArray(state.units)) {
    for (let i = 0; i < state.units.length; i++) {
      const u = state.units[i];
      if (u.hp <= 0 || u.placed === false || u.retired) continue;
      const idx = u.gy * G + u.gx;
      unitByIdx.set(idx, u);
      if (u.team === oppTeam) {
        const ue = ELEV_REF[u.gy][u.gx];
        if (u.gx + 1 < G && ELEV_REF[u.gy][u.gx + 1] === ue) hostileOrthoSet.add(idx + 1);
        if (u.gx - 1 >= 0 && ELEV_REF[u.gy][u.gx - 1] === ue) hostileOrthoSet.add(idx - 1);
        if (u.gy + 1 < G && ELEV_REF[u.gy + 1][u.gx] === ue) hostileOrthoSet.add(idx + G);
        if (u.gy - 1 >= 0 && ELEV_REF[u.gy - 1][u.gx] === ue) hostileOrthoSet.add(idx - G);
      }
    }
  }

  const isSealedFast = (gx, gy, idx) => {
    const te = ELEV_REF[gy][gx];
    if (gx > 0 && gx + 1 < G) {
      const uL = unitByIdx.get(idx - 1);
      const uR = unitByIdx.get(idx + 1);
      if (uL && uR && uL.team === oppTeam && uR.team === oppTeam &&
          Math.abs(ELEV_REF[gy][gx - 1] - te) <= 1 && Math.abs(ELEV_REF[gy][gx + 1] - te) <= 1) {
        return true;
      }
    }
    if (gy > 0 && gy + 1 < G) {
      const uU = unitByIdx.get(idx - G);
      const uD = unitByIdx.get(idx + G);
      if (uU && uD && uU.team === oppTeam && uD.team === oppTeam &&
          Math.abs(ELEV_REF[gy - 1][gx] - te) <= 1 && Math.abs(ELEV_REF[gy + 1][gx] - te) <= 1) {
        return true;
      }
    }
    return false;
  };

  return { unitByIdx, obsIdxSet, hostileOrthoSet, isSealedFast, oppTeam };
}

function runWeightedDijkstra(startGx, startGy, maxBudget, unit, state, _spatial = null) {
  const G = _CMB_MAP.GRID_SIZE;
  const ELEV_REF = _CMB_MAP.ELEV;
  const sp = _spatial || _buildFastSpatialGrid(state, unit ? unit.team : "ally");
  const startIdx = startGy * G + startGx;
  const dist = new Map([[startIdx, 0]]);
  const heap = [{ gx: startGx, gy: startGy, cost: 0 }];
  const maxClimb = _CMB_STATS.getUnitMaxClimb(unit);
  const myId = unit ? unit.id : null;
  const myTeam = unit ? unit.team : "ally";

  while (heap.length > 0) {
    const cur = _heapPop(heap, "cost");
    const cIdx = cur.gy * G + cur.gx;
    if (cur.cost > (dist.get(cIdx) ?? Infinity)) continue;
    const curElev = ELEV_REF[cur.gy][cur.gx];

    for (const [dx, dy] of [[0, 1], [0, -1], [1, 0], [-1, 0]]) {
      const nx = cur.gx + dx, ny = cur.gy + dy;
      if (nx < 0 || ny < 0 || nx >= G || ny >= G) continue;
      const ne = ELEV_REF[ny][nx];
      if (ne < 0 || Math.abs(ne - curElev) > maxClimb) continue;
      const nIdx = ny * G + nx;
      if (_CMB_MAP.isSolidMapTile(nx, ny) || sp.obsIdxSet.has(nIdx)) continue;
      const occ = sp.unitByIdx.get(nIdx);
      if (occ && occ.id !== myId && occ.team !== myTeam) continue;
      if (unit && sp.isSealedFast(nx, ny, nIdx)) continue;

      const stepC = getStepMoveCost(cur.gx, cur.gy, nx, ny, unit);
      const nextCost = cur.cost + stepC;
      if (nextCost > maxBudget) continue;
      if (nextCost < (dist.get(nIdx) ?? Infinity)) {
        dist.set(nIdx, nextCost);
        _heapPush(heap, { gx: nx, gy: ny, cost: nextCost }, "cost");
      }
    }
  }
  return dist;
}

function getReachableTiles(unit, state) {
  const G = _CMB_MAP.GRID_SIZE;
  const sp = _buildFastSpatialGrid(state, unit.team);
  const anchor = unit.moveAnchor || { gx: unit.gx, gy: unit.gy, mvAtAnchor: unit.mv ?? 40, spentFromAnchor: 0 };
  const budget = Math.max(0, anchor.mvAtAnchor);
  const anchorDist = runWeightedDijkstra(anchor.gx, anchor.gy, budget, unit, state, sp);
  const out = [];

  for (const [idx, anchorCost] of anchorDist.entries()) {
    const gy = Math.floor(idx / G);
    const gx = idx % G;
    if (gx === unit.gx && gy === unit.gy) continue;
    if (_CMB_MAP.isSolidMapTile(gx, gy) || sp.obsIdxSet.has(idx)) continue;
    const occ = sp.unitByIdx.get(idx);
    if (occ && occ.id !== unit.id) continue;
    if (sp.hostileOrthoSet.has(idx) || sp.isSealedFast(gx, gy, idx)) continue;
    const deltaMv = anchorCost - anchor.spentFromAnchor;
    out.push({
      gx, gy,
      cost: anchorCost,
      anchorCost,
      deltaMv,
      isBacktrack: deltaMv < 0,
      isOrigin: gx === anchor.gx && gy === anchor.gy,
    });
  }
  return out;
}

function findPath(sx, sy, tx, ty, unit, state, maxVisited = 1400) {
  if (sx === tx && sy === ty) return [];
  if (!canStopOnTile(tx, ty, unit, state)) return [];
  const G = _CMB_MAP.GRID_SIZE;
  const ELEV_REF = _CMB_MAP.ELEV;
  const sp = _buildFastSpatialGrid(state, unit ? unit.team : "ally");
  const sIdx = sy * G + sx;
  const tIdx = ty * G + tx;

  const open = [{ x: sx, y: sy, g: 0, f: _CMB_MAP.manhattan(sx, sy, tx, ty) * 7 }];
  const cameFrom = new Map();
  const gScore = new Map([[sIdx, 0]]);
  const closed = new Set();
  const maxClimb = _CMB_STATS.getUnitMaxClimb(unit);
  const myId = unit ? unit.id : null;
  const myTeam = unit ? unit.team : "ally";

  while (open.length > 0 && closed.size < maxVisited) {
    const cur = _heapPop(open, "f");
    const cIdx = cur.y * G + cur.x;
    if (cIdx === tIdx) {
      const path = [];
      let n = cIdx;
      while (cameFrom.has(n)) {
        path.unshift({ gx: n % G, gy: Math.floor(n / G) });
        n = cameFrom.get(n);
      }
      return path;
    }
    if (closed.has(cIdx)) continue;
    closed.add(cIdx);
    const curElev = ELEV_REF[cur.y][cur.x];

    for (const [dx, dy] of [[0, 1], [0, -1], [1, 0], [-1, 0]]) {
      const nx = cur.x + dx, ny = cur.y + dy;
      if (nx < 0 || ny < 0 || nx >= G || ny >= G) continue;
      const ne = ELEV_REF[ny][nx];
      if (ne < 0 || Math.abs(ne - curElev) > maxClimb) continue;
      const nIdx = ny * G + nx;
      if (closed.has(nIdx)) continue;
      if (_CMB_MAP.isSolidMapTile(nx, ny) || sp.obsIdxSet.has(nIdx)) continue;
      const occ = sp.unitByIdx.get(nIdx);
      if (occ && occ.id !== myId && occ.team !== myTeam) continue;
      if (unit && sp.isSealedFast(nx, ny, nIdx)) continue;

      const tg = cur.g + getStepMoveCost(cur.x, cur.y, nx, ny, unit);
      if (tg < (gScore.get(nIdx) ?? Infinity)) {
        cameFrom.set(nIdx, cIdx);
        gScore.set(nIdx, tg);
        _heapPush(open, { x: nx, y: ny, g: tg, f: tg + _CMB_MAP.manhattan(nx, ny, tx, ty) * 7 }, "f");
      }
    }
  }
  return [];
}

function applyMoveOutcome(unit, destGx, destGy, anchorCost) {
  if (!unit.moveAnchor) {
    unit.moveAnchor = { gx: unit.gx, gy: unit.gy, mvAtAnchor: unit.mv, spentFromAnchor: 0 };
  }
  const prevSpent = unit.moveAnchor.spentFromAnchor || 0;
  const deltaMv = anchorCost - prevSpent;
  unit.gx = destGx;
  unit.gy = destGy;
  unit.moveAnchor.spentFromAnchor = anchorCost;
  unit.mv = Math.max(0, unit.moveAnchor.mvAtAnchor - anchorCost);
  unit.turnMvSpent = Math.max(0, (unit.turnMvSpent || 0) + deltaMv);
  unit.moved = anchorCost > 0 || unit.actionsTakenThisTurn > 0;
  return { deltaMv, refunded: deltaMv < 0 ? -deltaMv : 0 };
}

function lockPreActionMoveAnchor(unit) {
  if (!unit) return;
  unit.moveAnchor = { gx: unit.gx, gy: unit.gy, mvAtAnchor: unit.mv, spentFromAnchor: 0 };
}

function getEffectiveMove(unit, state = null) {
  return Math.max(0, Math.floor((unit.mv || 0) / 10));
}

// ---- Skill Targeting, Elevation Range Modifiers, AoE, Obstacles & Phalanx Helpers ----
function isCardinalPillarBlocked(ox, oy, gx, gy, state = null) {
  const dx = gx - ox, dy = gy - oy;
  if (dx === 0 && Math.abs(dy) >= 2 && Math.abs(dy) <= 3) {
    const sy = Math.sign(dy);
    for (let s = 1; s < Math.abs(dy); s++) {
      const mx = ox, my = oy + sy * s;
      if (_CMB_MAP.isVoidTile(mx, my) || _CMB_MAP.isSolidMapTile(mx, my) || (state && _CMB_MAP.isObstacleBlocking(state, mx, my))) return true;
    }
  } else if (dy === 0 && Math.abs(dx) >= 2 && Math.abs(dx) <= 3) {
    const sx = Math.sign(dx);
    for (let s = 1; s < Math.abs(dx); s++) {
      const mx = ox + sx * s, my = oy;
      if (_CMB_MAP.isVoidTile(mx, my) || _CMB_MAP.isSolidMapTile(mx, my) || (state && _CMB_MAP.isObstacleBlocking(state, mx, my))) return true;
    }
  }
  return false;
}

function canUseSkill(unit, skill) {
  if (!unit || !skill) return false;
  if ((unit.ap || 0) < (skill.apCost || 0)) return false;
  if ((unit.sp || 0) < (skill.spCost || 0)) return false;
  const isBasic = unit.skills && unit.skills[0] && unit.skills[0].id === skill.id;
  if (!isBasic && skill.type !== "item" && skill.type !== "tool" && (unit.usedSkillsThisTurn || []).includes(skill.id)) return false;
  return true;
}

function getEffectiveRangeBounds(caster, skill, fromPos, targetPos) {
  if (!skill || (skill.minRange === 0 && skill.maxRange === 0)) {
    return { minRange: 0, maxRange: 0, dElev: 0, rangeDelta: 0 };
  }
  const ox = fromPos ? fromPos.gx : caster.gx;
  const oy = fromPos ? fromPos.gy : caster.gy;
  const tx = targetPos.gx, ty = targetPos.gy;
  if (_CMB_MAP.isVoidTile(ox, oy) || _CMB_MAP.isVoidTile(tx, ty)) {
    return { minRange: skill.minRange, maxRange: 0, dElev: 0, rangeDelta: 0 };
  }
  const ELEV_REF = _CMB_MAP.ELEV;
  const dElev = ELEV_REF[ty][tx] - ELEV_REF[oy][ox];
  let rangeDelta = 0;
  let maxRange = skill.maxRange;

  if (skill.type === "phys") {
    if (dElev > 0) rangeDelta = -dElev;
    maxRange = skill.maxRange + rangeDelta;
  } else if (["ranged", "mag", "mental", "tool"].includes(skill.type)) {
    if (dElev > 0) rangeDelta = -Math.floor(dElev / 2) || 0;
    else if (dElev < 0) rangeDelta = Math.floor(Math.abs(dElev) / 2);
    maxRange = Math.max(1, skill.maxRange + rangeDelta);
  }

  // Across elevation steps (dElev !== 0) OR targeting an adjacent destructible obstacle, allow Manhattan 1!
  const minRange = (dElev !== 0 && skill.minRange === 2 && maxRange >= 1) ? 1 : skill.minRange;
  return { minRange, maxRange, dElev, rangeDelta };
}

function getSkillTargetTiles(caster, skill, overridePos = null, state = null) {
  const ox = overridePos ? overridePos.gx : caster.gx;
  const oy = overridePos ? overridePos.gy : caster.gy;
  if (skill.minRange === 0 && skill.maxRange === 0) return [{ gx: ox, gy: oy }];
  const tiles = [];
  const G = _CMB_MAP.GRID_SIZE;
  const searchMax = skill.maxRange + (["ranged", "mag", "mental", "tool"].includes(skill.type) ? 2 : 0);
  const minX = Math.max(0, ox - searchMax), maxX = Math.min(G - 1, ox + searchMax);
  const minY = Math.max(0, oy - searchMax), maxY = Math.min(G - 1, oy + searchMax);
  const canHitObs = !["heal", "buff", "aegis", "item"].includes(skill.type) && !skill.createSmoke;

  for (let gy = minY; gy <= maxY; gy++) {
    for (let gx = minX; gx <= maxX; gx++) {
      if (_CMB_MAP.isVoidTile(gx, gy) || _CMB_MAP.isSolidMapTile(gx, gy)) continue;
      const d = _CMB_MAP.manhattan(ox, oy, gx, gy);
      const b = getEffectiveRangeBounds(caster, skill, { gx: ox, gy: oy }, { gx, gy });
      // Allow melee units standing right next (d===1) to a destructible barricade/gate to strike it cleanly!
      const isObsAdj = canHitObs && state && d === 1 && skill.minRange === 2 && b.maxRange >= 1 && _CMB_MAP.isObstacleBlocking(state, gx, gy);
      if (!isObsAdj) {
        if (b.maxRange < 1 || d < b.minRange || d > b.maxRange) continue;
        if (!skill.ignoreWallCover && skill.type === "phys" && b.maxRange <= 3 && isCardinalPillarBlocked(ox, oy, gx, gy, state)) continue;
      }
      tiles.push({ gx, gy });
    }
  }
  return tiles;
}

function getAoETiles(caster, skill, tx, ty, overridePos = null) {
  const ox = overridePos ? overridePos.gx : caster.gx;
  const oy = overridePos ? overridePos.gy : caster.gy;
  const G = _CMB_MAP.GRID_SIZE;
  if (skill.aoe === "single" || skill.aoe === "heal") {
    return !_CMB_MAP.isVoidTile(tx, ty) ? [{ gx: tx, gy: ty }] : [];
  }
  if (skill.aoe === "cross") {
    return [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]]
      .map(([dx, dy]) => ({ gx: tx + dx, gy: ty + dy }))
      .filter((t) => !_CMB_MAP.isVoidTile(t.gx, t.gy) && !_CMB_MAP.isSolidMapTile(t.gx, t.gy));
  }
  if (skill.aoe === "box3") {
    const out = [];
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        const nx = tx + dx, ny = ty + dy;
        if (!_CMB_MAP.isVoidTile(nx, ny) && !_CMB_MAP.isSolidMapTile(nx, ny)) out.push({ gx: nx, gy: ny });
      }
    }
    return out;
  }
  if (skill.aoe === "radius2" || skill.aoe === "radius3") {
    const rad = skill.aoe === "radius3" ? 3 : 2, out = [];
    for (let gy = Math.max(0, oy - rad); gy <= Math.min(G - 1, oy + rad); gy++) {
      for (let gx = Math.max(0, ox - rad); gx <= Math.min(G - 1, ox + rad); gx++) {
        if (_CMB_MAP.manhattan(ox, oy, gx, gy) <= rad && !_CMB_MAP.isVoidTile(gx, gy) && !_CMB_MAP.isSolidMapTile(gx, gy)) {
          out.push({ gx, gy });
        }
      }
    }
    return out;
  }
  if (skill.aoe === "line4") {
    const [dx, dy] = _CMB_MAP.DIR_VEC[_CMB_MAP.getFacingFromDelta(tx - ox, ty - oy)], out = [];
    for (let step = 1; step <= 4; step++) {
      const gx = ox + dx * step, gy = oy + dy * step;
      if (_CMB_MAP.isVoidTile(gx, gy) || _CMB_MAP.isSolidMapTile(gx, gy)) break;
      out.push({ gx, gy });
    }
    return out;
  }
  return [{ gx: tx, gy: ty }];
}

function hasAdjacentSameTeam(unit, state, overridePos = null, filterFn = null) {
  const ux = overridePos ? overridePos.gx : unit.gx;
  const uy = overridePos ? overridePos.gy : unit.gy;
  return state.units.some((o) => {
    if (o.hp <= 0 || o.placed === false || o.retired || o.team !== unit.team || o.id === unit.id) return false;
    if (filterFn && !filterFn(o)) return false;
    return _CMB_MAP.manhattan(ux, uy, o.gx, o.gy) === 1;
  });
}

function isHeroPassiveActive(hero, state, overridePos = null) {
  return Boolean(hero && hero.id === "hero" && (hero.hp / hero.maxHp <= 0.6 || hasAdjacentSameTeam(hero, state, overridePos)));
}

function isPhalanxShielded(unit, state, overridePos = null) {
  return Boolean(unit && unit.team === "ally" && unit.id !== "shield" && hasAdjacentSameTeam(unit, state, overridePos, (o) => o.id === "shield"));
}

function findLinkAssistAlly(attacker, defender, skill, state) {
  if (!attacker || !defender || attacker.team !== "ally" || skill.aoe !== "single") return null;
  if (["heal", "buff", "aegis", "item", "tool"].includes(skill.type) || defender.hp <= 0) return null;
  let best = null, bestW = -1;
  for (const ally of state.units) {
    if (ally.hp <= 0 || ally.placed === false || ally.retired || ally.team !== "ally" || ally.id === attacker.id || ally.brokenTurns > 0 || ally.fearTurns > 0) continue;
    const basic = ally.skills?.[0] || { type: ally.isArcher ? "ranged" : ally.isMage ? "mag" : "phys", minRange: ally.basicRange[0], maxRange: ally.basicRange[1] };
    const b = getEffectiveRangeBounds(ally, basic, { gx: ally.gx, gy: ally.gy }, { gx: defender.gx, gy: defender.gy });
    const d = _CMB_MAP.manhattan(ally.gx, ally.gy, defender.gx, defender.gy);
    if (b.maxRange >= 1 && d >= b.minRange && d <= b.maxRange) {
      if (basic.type === "phys" && b.maxRange <= 3 && isCardinalPillarBlocked(ally.gx, ally.gy, defender.gx, defender.gy, state)) continue;
      const w = (ally.id === "ally" ? 1.45 : 1.0) * Math.max(ally.atk, ally.mag);
      if (w > bestW) { bestW = w; best = ally; }
    }
  }
  return best;
}

function canCounterattack(attacker, defender, skill, state, overrideAttackerPos = null) {
  if (!defender || !attacker || skill.noCounter || skill.isUltimate || skill.aoe !== "single") return false;
  if (["heal", "buff", "aegis", "ranged", "mag", "mental", "item", "tool"].includes(skill.type)) return false;
  if (defender.slowTurns > 0 || defender.brokenTurns > 0 || defender.fearTurns > 0) return false;
  if (defender.isBoss && state.telegraph && state.telegraph.casterId === defender.id) return false;
  const aPos = overrideAttackerPos || { gx: attacker.gx, gy: attacker.gy };
  if (_CMB_MAP.getRelativePosition(aPos, { gx: defender.gx, gy: defender.gy }, defender.facing) === "rear") return false;
  const basic = defender.skills?.[0] || { type: defender.isArcher ? "ranged" : defender.isMage ? "mag" : "phys", minRange: defender.basicRange[0], maxRange: defender.basicRange[1] };
  const b = getEffectiveRangeBounds(defender, basic, { gx: defender.gx, gy: defender.gy }, aPos);
  const d = _CMB_MAP.manhattan(aPos.gx, aPos.gy, defender.gx, defender.gy);
  if (b.maxRange < 1 || d < b.minRange || d > b.maxRange) return false;
  if (basic.type === "phys" && b.maxRange <= 3 && isCardinalPillarBlocked(defender.gx, defender.gy, aPos.gx, aPos.gy, state)) return false;
  return true;
}

function computeKnockbackOutcome(attackerPos, defender, dir, state) {
  const [dx, dy] = _CMB_MAP.DIR_VEC[dir];
  const nx = defender.gx + dx, ny = defender.gy + dy;
  if (_CMB_MAP.isVoidTile(nx, ny)) return { pushed: false, collided: true, reason: "절벽 끝 충돌", bonusDmg: 35 };
  if (_CMB_MAP.isSolidMapTile(nx, ny)) return { pushed: false, collided: true, reason: "성벽 충돌", bonusDmg: 35 };
  const obs = _CMB_MAP.getObstacleAt(state, nx, ny, false);
  if (obs) return { pushed: false, collided: true, reason: `${obs.name} 충돌`, bonusDmg: 35, collidedObstacle: obs };
  if (_CMB_MAP.getUnitAt(state, nx, ny)) return { pushed: false, collided: true, reason: "유닛 충돌", bonusDmg: 35 };
  if (Math.abs(_CMB_MAP.ELEV[ny][nx] - _CMB_MAP.ELEV[defender.gy][defender.gx]) > 1) return { pushed: false, collided: true, reason: "단차 충돌", bonusDmg: 35 };
  if (isSealedFormationGap(nx, ny, defender.team, state)) return { pushed: false, collided: true, reason: "방진벽 충돌", bonusDmg: 35 };
  if (_CMB_MAP.isHostileOrthogonalTile(nx, ny, defender.team, state)) return { pushed: false, collided: true, reason: "배제선 충돌", bonusDmg: 35 };
  return { pushed: true, destGx: nx, destGy: ny, collided: false, bonusDmg: 0 };
}

// ---- Destructible Obstacle Combat (1.6x+ Siege / Fire / Blunt Bonus!) ----
function computeObstacleDamagePreview(attacker, obstacle, skill, state, overrideAttackerPos = null) {
  const affKey = skill.affinity || (skill.type === "mag" ? "arcane" : skill.type === "ranged" ? "pierce" : "slash");
  const affDef = _CMB_STATS.AFFINITY_DEFS[affKey] || _CMB_STATS.AFFINITY_DEFS.slash;
  const attProf = _CMB_STATS.computeUnitDerivedProfile(attacker, state);
  const mods = [];

  let structMult = attProf.structDmgMult || 1.0;
  if (skill.structDmgMult && skill.structDmgMult > 1) {
    structMult = Math.max(structMult, skill.structDmgMult);
  }
  if (affKey === "blunt") {
    structMult *= 1.15;
    mods.push({ label: "타격 파쇄", kind: "good" });
  }
  if (skill.applyBurn) {
    structMult *= 1.20;
    mods.push({ label: "화염 약점", kind: "crit" });
  }
  if (affDef.domain === "mental") {
    structMult = 0.30;
    mods.push({ label: "정신 무효", kind: "bad" });
  }
  structMult = Number(_CMB_MAP.clamp(structMult, 0.25, 2.75).toFixed(2));
  if (structMult >= 1.45) mods.push({ label: "구조물 특효", kind: "crit" });

  const statBase = skill.type === "tool"
    ? Math.max(attacker.atk, attacker.mag, 72)
    : affDef.domain === "magic" ? Math.max(attacker.mag, attacker.atk * 0.72)
    : attacker.atk;
  const atkMod = (attacker.atkBuffTurns > 0 ? 1.2 : 1.0) * (attacker.weakenTurns > 0 ? 0.8 : 1.0) * (attacker.fervorTurns > 0 ? 1.12 : 1.0);
  const effPen = _CMB_MAP.clamp((attProf.armorPen || 0) + (skill.defPen || 0), 0, 0.75);
  const effDef = (obstacle.def || 10) * (1 - effPen);
  const power = Math.max(0.5, skill.power || 1.0);

  const damage = Math.max(12, Math.round((statBase * atkMod - effDef * 0.45) * power * structMult));
  const afterHp = Math.max(0, (obstacle.hp || 0) - damage);
  const willDestroy = afterHp === 0;
  if (willDestroy) mods.push({ label: "파괴 가능", kind: "crit" });

  return {
    damage,
    minDamage: damage,
    maxDamage: damage,
    baseDamage: damage,
    hitChance: 100,
    critChance: 0,
    critMult: 1.0,
    structMult,
    affinityKey: affKey,
    affinityLabel: affDef.label,
    domain: affDef.domain,
    isObstacle: true,
    isHeal: false,
    obstacle,
    afterHp,
    willKill: willDestroy,
    willDestroy,
    canCounter: false,
    counterDmg: 0,
    assistDamage: 0,
    assistAlly: null,
    collisionDmg: 0,
    mods,
  };
}

function damageObstacle(state, obstacleOrId, dmg, skill = null) {
  if (!state || !Array.isArray(state.obstacles)) return null;
  const obs = typeof obstacleOrId === "string"
    ? state.obstacles.find((o) => o.id === obstacleOrId)
    : obstacleOrId;
  if (!obs || obs.destroyed || obs.hp <= 0) return null;

  const prevHp = obs.hp;
  const dealt = Math.max(0, Math.round(dmg));
  obs.hp = Math.max(0, prevHp - dealt);
  const destroyed = obs.hp === 0;
  if (destroyed) {
    obs.destroyed = true;
    state.stats.obstaclesDestroyed = (state.stats.obstaclesDestroyed || 0) + 1;
  }
  return {
    obstacle: obs,
    damageDealt: prevHp - obs.hp,
    prevHp,
    afterHp: obs.hp,
    destroyed,
    skillId: skill ? skill.id : null,
  };
}

// ---- Affinity, Hit/Evasion, Crit Rate & Multiplier, Skewed Variance & Full 8-Stat Combat Equations ----
function computeAffinityMultiplier(attacker, defender, skill, state = null) {
  const affKey = skill.affinity || (skill.type === "mag" ? "arcane" : skill.type === "ranged" ? "pierce" : "slash");
  const affDef = _CMB_STATS.AFFINITY_DEFS[affKey] || _CMB_STATS.AFFINITY_DEFS.slash;
  const defArmor = _CMB_STATS.ARMOR_DEFS[defender.armor] || _CMB_STATS.ARMOR_DEFS.leather;
  let mult = defArmor.resist[affKey] ?? 1.0;

  if (affDef.domain === "mental") {
    const defProf = _CMB_STATS.computeUnitDerivedProfile(defender, state);
    const mentalFactor = _CMB_MAP.clamp(1.16 - defProf.mentalMitigation * 0.72, 0.58, 1.24);
    mult *= mentalFactor;
  } else if (affKey === "stigma" && (defender.isBoss || defender.isHexer)) {
    mult *= 1.14;
  }
  return { mult: Number(mult.toFixed(2)), affKey, affDef };
}

function computeHitAndCrit(attacker, defender, skill, state, aPos = { gx: attacker.gx, gy: attacker.gy }, effAttCond = attacker.condBase ?? 70, effDefCond = defender.condBase ?? 70) {
  const aStats = _CMB_STATS.normalizeUnitStats(attacker);
  const dStats = _CMB_STATS.normalizeUnitStats(defender);
  const attProf = _CMB_STATS.computeUnitDerivedProfile(attacker, state);
  const defProf = _CMB_STATS.computeUnitDerivedProfile(defender, state);
  const affDef = _CMB_STATS.AFFINITY_DEFS[skill.affinity || "slash"] || _CMB_STATS.AFFINITY_DEFS.slash;

  const rel = _CMB_MAP.getRelativePosition(aPos, { gx: defender.gx, gy: defender.gy }, defender.facing);
  const ELEV_REF = _CMB_MAP.ELEV;
  const aElev = ELEV_REF[aPos.gy][aPos.gx], dElev = ELEV_REF[defender.gy][defender.gx];
  const inSmoke = Boolean(state && (isTileInSmoke(aPos.gx, aPos.gy, state) || isTileInSmoke(defender.gx, defender.gy, state)));

  let hitChance = 100;
  if (!skill.isUltimate && !["heal", "buff", "aegis", "item"].includes(skill.type) && !skill.createSmoke) {
    const elevAcc = aElev > dElev ? 6 : (aElev < dElev && affDef.domain === "physical" ? -5 : 0);
    const facingAcc = rel === "rear" ? 20 : rel === "side" ? 8 : 0;
    const smokePen = inSmoke ? (skill.type === "phys" ? -14 : -32) : 0;
    const statusAcc = (attacker.calmTurns > 0 ? 10 : 0) - (attacker.illusionTurns > 0 ? 22 : 0) - (attacker.fearTurns > 0 ? 12 : 0) + (attacker.fervorTurns > 0 ? -4 : 0) + smokePen;
    const eqAcc = _CMB_STATS.getEquipSum(attacker, "accMod", 0);

    let acc, eva;
    if (affDef.domain === "mental") {
      acc = 80 + aStats.int * 0.95 + aStats.wil * 0.65 + aStats.luk * 0.25 + eqAcc + (skill.accMod || 0) + statusAcc + (effAttCond - 55) * 0.14;
      eva = 6 + defProf.mentalRes * 0.42 + (effDefCond - 55) * 0.10;
    } else {
      acc = 84 + aStats.dex * 1.10 + aStats.luk * 0.35 + eqAcc + _CMB_STATS.getTraitSum(attacker, "acc", 0) + (skill.accMod || 0) + elevAcc + facingAcc + statusAcc + (effAttCond - 55) * 0.14;
      let rawEva = defProf.evadeRate + Math.round((effDefCond - _CMB_STATS.getConditionBand(defender).center) * 0.12);
      if (rel === "rear") rawEva *= 0.45;
      eva = Math.max(0, rawEva);
    }
    hitChance = _CMB_MAP.clamp(Math.round(acc - eva), 20, 100);
  }

  const facingCrit = rel === "rear" ? (18 + (attacker.isAssassin ? 14 : 0)) : rel === "side" ? 6 : 0;
  const critChance = (["heal", "buff", "aegis", "item"].includes(skill.type) || skill.createSmoke) ? 0 : _CMB_MAP.clamp(
    Math.round(
      attProf.critRate
      + (skill.critMod || 0)
      + facingCrit
      + (effAttCond - _CMB_STATS.getConditionBand(attacker).center) * 0.16
      - dStats.luk * 0.30
    ),
    2, 90
  );

  return { hitChance, critChance, critMult: attProf.critMult, rel, inSmoke };
}

function rollSkewedDamage(minDmg, maxDmg, effCond, luk = 12, rng = Math.random) {
  if (maxDmg <= minDmg) return minDmg;
  const norm = _CMB_MAP.clamp((effCond - 50) / 50 + (luk - 12) * 0.008, -1, 1);
  let t;
  if (norm >= 0) {
    t = 1 - Math.pow(rng(), 1 + norm * 1.45);
  } else {
    t = Math.pow(rng(), 1 + Math.abs(norm) * 1.45);
  }
  return _CMB_MAP.clamp(Math.round(minDmg + (maxDmg - minDmg) * t), minDmg, maxDmg);
}

function computeCounterDamage(defender, attacker, state, overrideAttackerPos = null) {
  const aPos = overrideAttackerPos || { gx: attacker.gx, gy: attacker.gy };
  const basic = defender.skills?.[0] || { type: "phys", affinity: "slash", power: 1.0, defPen: 0 };
  const statBase = defender.isMage ? defender.mag : defender.atk;
  const atkMod = (defender.atkBuffTurns > 0 ? 1.2 : 1.0) * (defender.weakenTurns > 0 ? 0.8 : 1.0) * (defender.fervorTurns > 0 ? 1.12 : 1.0);
  const attProf = _CMB_STATS.computeUnitDerivedProfile(attacker, state);
  const { mult: affMult, affDef } = computeAffinityMultiplier(defender, attacker, basic, state);
  const ELEV_REF = _CMB_MAP.ELEV;
  const elevMult = ELEV_REF[defender.gy][defender.gx] > ELEV_REF[aPos.gy][aPos.gx] ? 1.15 : (ELEV_REF[defender.gy][defender.gx] < ELEV_REF[aPos.gy][aPos.gx] && !defender.isMage ? 0.9 : 1.0);
  const mit = affDef.domain === "magic" ? attProf.magMitigation : attProf.physMitigation;
  const overwatchBoost = defender.overwatchBonus ? (1 + 0.25 * (defender.overwatchPower ?? 1.0)) : 1.0;
  return Math.round(Math.max(12, statBase * atkMod * (1 - mit * 0.72) * 0.56) * affMult * elevMult * overwatchBoost);
}

function computeDamagePreview(attacker, defender, skill, state, overrideAttackerPos = null, overrideAttCond = null, overrideDefCond = null) {
  const aPos = overrideAttackerPos || { gx: attacker.gx, gy: attacker.gy };
  const effAttCond = overrideAttCond !== null ? overrideAttCond : _CMB_STATS.getConditionBand(attacker).center;
  const effDefCond = overrideDefCond !== null ? overrideDefCond : _CMB_STATS.getConditionBand(defender).center;
  const mods = [];

  if (skill.type === "item") {
    const healAmt = skill.healHp || 0;
    if (skill.applyRegen) mods.push({ label: "지속 재생", kind: "good" });
    if (skill.mvGain) mods.push({ label: "기동 회복", kind: "good" });
    if (skill.spGainTarget) mods.push({ label: "성흔 충전", kind: "crit" });
    if (skill.condGain) mods.push({ label: "활력", kind: "good" });
    if (skill.applyCalm) mods.push({ label: "냉정", kind: "buff" });
    if (skill.clearMental) mods.push({ label: "정신 정화", kind: "buff" });
    return {
      damage: healAmt, minDamage: healAmt, maxDamage: healAmt, baseDamage: healAmt,
      hitChance: 100, critChance: 0, critMult: 1.0, skewBias: 0,
      affinityMult: 1.0, affinityKey: skill.affinity || "stigma", affinityLabel: _CMB_STATS.AFFINITY_DEFS[skill.affinity || "stigma"].label,
      isHeal: true, assistDamage: 0, assistAlly: null, collisionDmg: 0, counterDmg: 0, canCounter: false,
      mods, willKill: false, willBreak: false, afterHp: Math.min(defender.maxHp, defender.hp + healAmt),
    };
  }

  if (skill.createSmoke) {
    mods.push({ label: "연막 전개", kind: "buff" });
    mods.push({ label: "원거리 시야 차단", kind: "info" });
    return {
      damage: 0, minDamage: 0, maxDamage: 0, baseDamage: 0,
      hitChance: 100, critChance: 0, critMult: 1.0, skewBias: 0,
      affinityMult: 1.0, affinityKey: skill.affinity || "illusion", affinityLabel: _CMB_STATS.AFFINITY_DEFS[skill.affinity || "illusion"].label,
      isHeal: true, isSmoke: true, assistDamage: 0, assistAlly: null, collisionDmg: 0, counterDmg: 0, canCounter: false,
      mods, willKill: false, willBreak: false, afterHp: defender ? defender.hp : 0,
    };
  }

  if (skill.type === "heal" || skill.type === "buff" || skill.type === "aegis") {
    const healAmt = skill.power > 0 ? Math.round(skill.power * (attacker.atkBuffTurns > 0 ? 1.15 : 1.0)) : 0;
    if (skill.applyAtkBuff) mods.push({ label: "강화", kind: "buff" });
    if (skill.applyGuard) mods.push({ label: "철벽", kind: "buff" });
    if (skill.applyCalm) mods.push({ label: "냉정", kind: "buff" });
    if (skill.condGainAlly) mods.push({ label: "활력", kind: "good" });
    if (skill.respawnReduce) mods.push({ label: "부활 가속", kind: "crit" });
    if (skill.clearMental) mods.push({ label: "정신 정화", kind: "buff" });
    return {
      damage: healAmt, minDamage: healAmt, maxDamage: healAmt, baseDamage: healAmt,
      hitChance: 100, critChance: 0, critMult: 1.0, skewBias: 0,
      affinityMult: 1.0, affinityKey: skill.affinity || "stigma", affinityLabel: _CMB_STATS.AFFINITY_DEFS[skill.affinity || "stigma"].label,
      isHeal: true, assistDamage: 0, assistAlly: null, collisionDmg: 0, counterDmg: 0, canCounter: false,
      mods, willKill: false, willBreak: false, afterHp: Math.min(defender.maxHp, defender.hp + healAmt),
    };
  }

  const attProf = _CMB_STATS.computeUnitDerivedProfile(attacker, state);
  const defProf = _CMB_STATS.computeUnitDerivedProfile(defender, state);
  const { mult: affinityMult, affKey, affDef } = computeAffinityMultiplier(attacker, defender, skill, state);
  const { hitChance, critChance, critMult, rel, inSmoke } = computeHitAndCrit(attacker, defender, skill, state, aPos, effAttCond, effDefCond);

  const aStats = attProf.stats;
  const statBase = skill.type === "tool"
    ? Math.max(attacker.atk, attacker.mag, 68)
    : affDef.domain === "magic" ? Math.max(attacker.mag, attacker.atk * 0.72)
    : affDef.domain === "mental" ? Math.max(attacker.mag, aStats.int * 3.2 + aStats.wil * 1.6)
    : attacker.atk;

  const atkMod = (attacker.atkBuffTurns > 0 ? 1.2 : 1.0)
    * (attacker.weakenTurns > 0 ? 0.8 : 1.0)
    * (attacker.fervorTurns > 0 ? 1.12 : 1.0)
    * (attacker.gloomTurns > 0 ? 0.90 : 1.0);
  if (attacker.atkBuffTurns > 0) mods.push({ label: "강화", kind: "buff" });
  if (attacker.fervorTurns > 0) mods.push({ label: "고양", kind: "crit" });
  if (attacker.weakenTurns > 0) mods.push({ label: "위축", kind: "bad" });
  if (attacker.gloomTurns > 0) mods.push({ label: "우울", kind: "bad" });

  let passiveMult = 1.0;
  if (isHeroPassiveActive(attacker, state, aPos)) { passiveMult *= 1.1; mods.push({ label: "성흔", kind: "good" }); }
  if (attacker.isArcher && attacker.team === "ally" && hasAdjacentSameTeam(attacker, state, aPos)) { passiveMult *= 1.1; mods.push({ label: "진형사격", kind: "good" }); }
  const dist = _CMB_MAP.manhattan(aPos.gx, aPos.gy, defender.gx, defender.gy);
  if (skill.sweetSpotMin && dist >= skill.sweetSpotMin) { passiveMult *= 1.15; mods.push({ label: "적정사거리", kind: "good" }); }

  // Full 8-stat Multi-Factor Defense / Resistance & Armor Penetration Equation
  const totalPen = _CMB_MAP.clamp((attProf.armorPen || 0) + (skill.defPen || 0), 0, 0.72);
  let domainMit = defProf.physMitigation;
  if (affDef.domain === "magic") domainMit = defProf.magMitigation;
  else if (affDef.domain === "mental") domainMit = defProf.mentalMitigation;

  const effectiveMit = _CMB_MAP.clamp(domainMit * (1 - totalPen * 0.85), 0.03, 0.74);
  if (defender.armorBreakTurns > 0) mods.push({ label: "파갑", kind: "crit" });
  if (defender.guardTurns > 0) mods.push({ label: "철벽", kind: "bad" });
  if (defender.overwatchBonus) mods.push({ label: "경계 태세", kind: "bad" });
  if (isPhalanxShielded(defender, state)) mods.push({ label: "방진", kind: "bad" });

  const base = Math.max(14, statBase * atkMod * (1 - effectiveMit) * skill.power * passiveMult);

  const ELEV_REF = _CMB_MAP.ELEV;
  const aElev = ELEV_REF[aPos.gy][aPos.gx], dElev = ELEV_REF[defender.gy][defender.gx];
  let elevMult = 1.0;
  if (aElev > dElev) { elevMult = attacker.isArcher ? 1.25 : 1.15; mods.push({ label: "고지", kind: "good" }); }
  else if (aElev < dElev && affDef.domain === "physical") { elevMult = 0.9; mods.push({ label: "저지", kind: "bad" }); }
  if (inSmoke) mods.push({ label: "연막", kind: "bad" });

  let relMult = 1.0;
  if (rel === "rear") {
    relMult = 1.30 + (skill.rearBonus || 0) + _CMB_STATS.getTraitSum(attacker, "rearBonus", 0);
    mods.push({ label: attacker.isAssassin ? "배후 급소" : "배면", kind: "crit" });
  } else if (rel === "side") {
    relMult = 1.15;
    mods.push({ label: "측면", kind: "good" });
  }

  let extraDefMult = 1.0;
  if (defender.fervorTurns > 0) extraDefMult *= 1.08;

  let chargeMult = 1.0;
  const isChargingBoss = Boolean(defender.isBoss && state.telegraph && state.telegraph.casterId === defender.id);
  if (isChargingBoss) { chargeMult = 1.25; mods.push({ label: "약점", kind: "crit" }); }

  if (affinityMult >= 1.12) mods.push({ label: `${affDef.label} ▲`, kind: "crit" });
  else if (affinityMult <= 0.82) mods.push({ label: `${affDef.label} ▼`, kind: "bad" });

  const meanMain = Math.max(10, Math.round(base * affinityMult * elevMult * relMult * extraDefMult * chargeMult));
  const spreadPct = attacker.calmTurns > 0 ? 0.07 : (attacker.fervorTurns > 0 || attacker.illusionTurns > 0) ? 0.20 : 0.14;
  const minMain = Math.max(8, Math.round(meanMain * (1 - spreadPct)));
  const maxMain = Math.max(minMain + 1, Math.round(meanMain * (1 + spreadPct)));
  const skewBias = _CMB_MAP.clamp((effAttCond - 50) / 50 + (aStats.luk - 12) * 0.008, -1, 1);

  const assistAlly = findLinkAssistAlly(attacker, defender, skill, state);
  let assistDamage = 0;
  if (assistAlly) {
    const aStat = assistAlly.isMage ? assistAlly.mag : assistAlly.atk;
    const ab = (assistAlly.atkBuffTurns > 0 ? 1.2 : 1.0) * (assistAlly.weakenTurns > 0 ? 0.8 : 1.0);
    assistDamage = Math.round(Math.max(14, aStat * ab * (1 - defProf.physMitigation * 0.65)) * (assistAlly.id === "ally" ? 0.45 : 0.34));
    mods.push({ label: `${assistAlly.name} 협공`, kind: "crit" });
  }

  let collisionDmg = 0;
  if (skill.knockback) {
    const kb = computeKnockbackOutcome(aPos, defender, _CMB_MAP.getFacingFromDelta(defender.gx - aPos.gx, defender.gy - aPos.gy), state);
    if (kb.collided) { collisionDmg = kb.bonusDmg; mods.push({ label: "충돌", kind: "crit" }); }
    else mods.push({ label: "넉백", kind: "info" });
  }

  if (skill.applyArmorBreak) mods.push({ label: "파갑", kind: "info" });
  if (skill.applyBurn) mods.push({ label: "화상", kind: "crit" });
  if (skill.applySlow) mods.push({ label: "둔화", kind: "info" });
  if (skill.applyIllusion) mods.push({ label: "환각", kind: "info" });
  if (skill.applyGloom) mods.push({ label: "우울", kind: "info" });
  if (skill.applyFear) mods.push({ label: "공포", kind: "crit" });
  if (skill.ctDelay) mods.push({ label: "행동 지연", kind: "info" });

  const minTotal = minMain + assistDamage + collisionDmg;
  const maxTotal = maxMain + assistDamage + collisionDmg;
  const expectedTotal = Math.round(minTotal + (maxTotal - minTotal) * _CMB_MAP.clamp(0.5 + skewBias * 0.22, 0.2, 0.8));
  const afterHp = Math.max(0, defender.hp - expectedTotal);
  const afterHpMin = Math.max(0, defender.hp - maxTotal);
  const afterHpMax = Math.max(0, defender.hp - minTotal);
  const willKill = afterHp === 0;
  const willBreak = isChargingBoss && !willKill && expectedTotal >= state.telegraph.chargeHp;
  if (willBreak) mods.push({ label: "BREAK", kind: "crit" });

  const counterAllowed = !willKill && canCounterattack(attacker, defender, skill, state, aPos);
  const counterDmg = counterAllowed ? computeCounterDamage(defender, attacker, state, aPos) : 0;
  if (counterAllowed) mods.push({ label: defender.overwatchBonus ? "경계 반격" : "반격 주의", kind: "bad" });

  return {
    damage: expectedTotal,
    minDamage: minTotal,
    maxDamage: maxTotal,
    baseDamage: meanMain,
    minMain,
    maxMain,
    hitChance,
    critChance,
    critMult,
    skewBias,
    affinityMult,
    affinityKey: affKey,
    affinityLabel: affDef.label,
    domain: affDef.domain,
    isHeal: false,
    assistDamage,
    assistAlly,
    collisionDmg,
    canCounter: counterAllowed,
    counterDmg,
    mods,
    willKill,
    willBreak,
    afterHp,
    afterHpMin,
    afterHpMax,
    rel,
    inSmoke,
  };
}

function rollCombatHitOutcome(attacker, defender, skill, state, rng = Math.random) {
  const effAttCond = _CMB_STATS.sampleCondition(attacker, rng);
  const effDefCond = _CMB_STATS.sampleCondition(defender, rng);
  const prev = computeDamagePreview(attacker, defender, skill, state, null, effAttCond, effDefCond);
  if (prev.isHeal) return { ...prev, evaded: false, isCrit: false, rolledMain: prev.damage, effAttCond, effDefCond };

  const evaded = prev.hitChance < 100 && (rng() * 100 >= prev.hitChance);
  if (evaded) {
    return { ...prev, evaded: true, isCrit: false, rolledMain: 0, effAttCond, effDefCond };
  }

  let rolledMain = rollSkewedDamage(prev.minMain, prev.maxMain, effAttCond, attacker.stats?.luk || 12, rng);
  const isCrit = prev.critChance > 0 && (rng() * 100 < prev.critChance);
  if (isCrit) {
    rolledMain = Math.round(rolledMain * prev.critMult);
  }
  return { ...prev, evaded: false, isCrit, rolledMain, effAttCond, effDefCond };
}

function computeAoEForecastSummary(attacker, skill, tx, ty, state) {
  const aoeTiles = getAoETiles(attacker, skill, tx, ty);
  const validTeam = skill.targetTeam === "ally" ? attacker.team : (attacker.team === "ally" ? "enemy" : "ally");
  const allyTargets = [];
  const enemyTargets = [];
  const obstacleTargets = [];
  const canHitObs = !["heal", "buff", "aegis", "item"].includes(skill.type) && !skill.createSmoke;

  for (const t of aoeTiles) {
    const u = _CMB_MAP.getUnitAt(state, t.gx, t.gy);
    if (u) {
      if (u.team === attacker.team) allyTargets.push(u);
      else enemyTargets.push(u);
    }
    if (canHitObs) {
      const obs = _CMB_MAP.getObstacleAt(state, t.gx, t.gy, false);
      if (obs) obstacleTargets.push(obs);
    }
  }

  if (skill.createSmoke) {
    return {
      kind: "aoe",
      isSmoke: true,
      aoeTiles,
      allyTargets,
      enemyTargets,
      obstacleTargets: [],
      previews: [],
      obstaclePreviews: [],
      totalDamage: 0,
      totalMinDamage: 0,
      totalMaxDamage: 0,
      killCount: 0,
      primaryTarget: null,
      primaryPreview: computeDamagePreview(attacker, attacker, skill, state),
    };
  }

  if (skill.aoe === "single" || skill.aoe === "heal") {
    const direct = _CMB_MAP.getUnitAt(state, tx, ty);
    if (direct && direct.team === validTeam) {
      const preview = computeDamagePreview(attacker, direct, skill, state);
      return {
        kind: "single",
        target: direct,
        preview,
        aoeTiles,
        allyTargets,
        enemyTargets,
        obstacleTargets: [],
        obstaclePreviews: [],
        totalDamage: preview.damage,
        totalMinDamage: preview.minDamage,
        totalMaxDamage: preview.maxDamage,
        killCount: preview.willKill ? 1 : 0,
      };
    }
    if (canHitObs) {
      const directObs = _CMB_MAP.getObstacleAt(state, tx, ty, false);
      if (directObs) {
        const preview = computeObstacleDamagePreview(attacker, directObs, skill, state);
        return {
          kind: "obstacle",
          target: directObs,
          obstacle: directObs,
          preview,
          aoeTiles,
          allyTargets,
          enemyTargets,
          obstacleTargets: [directObs],
          obstaclePreviews: [{ obstacle: directObs, preview }],
          totalDamage: preview.damage,
          totalMinDamage: preview.minDamage,
          totalMaxDamage: preview.maxDamage,
          killCount: preview.willDestroy ? 1 : 0,
        };
      }
    }
    return null;
  }

  const relevant = validTeam === attacker.team ? allyTargets : enemyTargets;
  const previews = relevant.map((tg) => ({ unit: tg, preview: computeDamagePreview(attacker, tg, skill, state) }));
  const obstaclePreviews = obstacleTargets.map((obs) => ({ obstacle: obs, preview: computeObstacleDamagePreview(attacker, obs, skill, state) }));
  const totalDamage = previews.reduce((s, item) => s + item.preview.damage, 0) + obstaclePreviews.reduce((s, item) => s + item.preview.damage, 0);
  const totalMinDamage = previews.reduce((s, item) => s + item.preview.minDamage, 0) + obstaclePreviews.reduce((s, item) => s + item.preview.minDamage, 0);
  const totalMaxDamage = previews.reduce((s, item) => s + item.preview.maxDamage, 0) + obstaclePreviews.reduce((s, item) => s + item.preview.maxDamage, 0);
  const killCount = previews.filter((item) => item.preview.willKill).length;
  const primary = previews.length > 0 ? previews[0] : null;
  const primaryObs = !primary && obstaclePreviews.length > 0 ? obstaclePreviews[0] : null;

  return {
    kind: "aoe",
    aoeTiles,
    allyTargets,
    enemyTargets,
    obstacleTargets,
    previews,
    obstaclePreviews,
    totalDamage,
    totalMinDamage,
    totalMaxDamage,
    killCount,
    primaryTarget: primary ? primary.unit : (primaryObs ? primaryObs.obstacle : null),
    primaryPreview: primary ? primary.preview : (primaryObs ? primaryObs.preview : null),
  };
}

// ---- Boss Telegraph & Awakening ----
function getBossTelegraphTiles(boss, targetPos) {
  const dir = _CMB_MAP.getFacingFromDelta(targetPos.gx - boss.gx, targetPos.gy - boss.gy);
  const [fx, fy] = _CMB_MAP.DIR_VEC[dir], px = -fy, py = fx, tiles = [];
  for (let depth = 1; depth <= 3; depth++) {
    for (let lat = -1; lat <= 1; lat++) {
      const gx = boss.gx + fx * depth + px * lat, gy = boss.gy + fy * depth + py * lat;
      if (!_CMB_MAP.isVoidTile(gx, gy) && !_CMB_MAP.isSolidMapTile(gx, gy)) tiles.push({ gx, gy });
    }
  }
  return { tiles, facing: dir, chargeHp: 240, maxChargeHp: 240 };
}

function shouldAwakenBoss(state) {
  if (state.bossAwakened) return false;
  const boss = _CMB_MAP.getUnitById(state, "boss");
  if (!boss || boss.hp <= 0) return false;
  const royalAlerted = Boolean(state.squads?.g4_royal?.alerted || state.battalions?.b4?.alerted);
  return royalAlerted && (boss.hp / boss.maxHp <= 0.65 || state.bossTurnCounter >= 1);
}

// ---- Fast 72x72 Enemy AI (Optimized for 46 Enemies <3ms/actor + Barricade Breaching!) ----
function chooseBestEnemyAction(enemy, state) {
  if (enemy.brokenTurns > 0) return { type: "end" };
  const sq = state.squads ? state.squads[enemy.squadId] : null;
  if (sq && !sq.alerted) return { type: "standby" };

  const allies = _CMB_MAP.getLivingUnits(state, "ally");
  if (allies.length === 0) return null;

  const usableSkills = (enemy.skills || []).filter((sk) => canUseSkill(enemy, sk));
  const reachable = getReachableTiles(enemy, state);
  const candidates = [{ gx: enemy.gx, gy: enemy.gy, cost: 0, anchorCost: enemy.moveAnchor?.spentFromAnchor || 0 }, ...reachable];

  // Pre-filter allies within maximum possible strike envelope from enemy's current position
  const maxSkillRange = usableSkills.reduce((mx, sk) => Math.max(mx, (sk.maxRange || 0) + 2), 0);
  const maxMoveSpan = Math.ceil((enemy.moveAnchor?.mvAtAnchor ?? enemy.mv ?? 40) / 7) + 1;
  const strikeRadius = maxMoveSpan + maxSkillRange + 2;
  const nearAllies = allies.filter((a) => _CMB_MAP.manhattan(enemy.gx, enemy.gy, a.gx, a.gy) <= strikeRadius);

  const ELEV_REF = _CMB_MAP.ELEV;
  let best = null, bestScore = -1e9;

  if (usableSkills.length > 0 && nearAllies.length > 0) {
    for (let ci = 0; ci < candidates.length; ci++) {
      const pos = candidates[ci];
      for (let si = 0; si < usableSkills.length; si++) {
        const sk = usableSkills[si];
        if (sk.minRange === 0 && sk.maxRange === 0) {
          const aoe = getAoETiles(enemy, sk, pos.gx, pos.gy, pos);
          const hits = [];
          for (const t of aoe) {
            const u = _CMB_MAP.getUnitAt(state, t.gx, t.gy);
            if (u && u.team === "ally") hits.push(u);
          }
          if (hits.length >= 2) {
            let sum = 0;
            for (const tg of hits) sum += computeDamagePreview(enemy, tg, sk, state, pos).damage;
            const score = sum * 1.9 + hits.length * 48 - pos.cost * 0.35 - sk.apCost * 0.25;
            if (score > bestScore) {
              bestScore = score;
              best = { type: "attack", moveTo: { gx: pos.gx, gy: pos.gy, anchorCost: pos.anchorCost }, tx: pos.gx, ty: pos.gy, targetId: hits[0].id, skill: sk };
            }
          }
          continue;
        }
        for (let ai = 0; ai < nearAllies.length; ai++) {
          const target = nearAllies[ai];
          const d = _CMB_MAP.manhattan(pos.gx, pos.gy, target.gx, target.gy);
          if (d > sk.maxRange + 2) continue;
          const bounds = getEffectiveRangeBounds(enemy, sk, pos, target);
          if (bounds.maxRange < 1 || d < bounds.minRange || d > bounds.maxRange) continue;
          if (!sk.ignoreWallCover && sk.type === "phys" && bounds.maxRange <= 3 && isCardinalPillarBlocked(pos.gx, pos.gy, target.gx, target.gy, state)) continue;

          const prev = computeDamagePreview(enemy, target, sk, state, pos);
          const expDmg = prev.damage * (prev.hitChance / 100) * (1 + (prev.critChance / 100) * (prev.critMult - 1));
          const killB = prev.willKill ? 280 : 0;
          const elevB = ELEV_REF[pos.gy][pos.gx] * 9;
          const flankB = prev.rel === "rear" ? 28 : (prev.rel === "side" ? 12 : 0);
          const prioB = (target.isMage || target.isArcher || target.isHealer) ? 28 : 0;
          const debuffB = (sk.applyIllusion ? 32 : 0) + (sk.applyGloom ? 26 : 0) + (sk.applyFear ? 38 : 0) + (sk.applyArmorBreak ? 22 : 0) + (sk.applyBurn ? 20 : 0) + (sk.ctDelay ? sk.ctDelay * 1.2 : 0);
          const kiteB = ((enemy.isArcher || enemy.isHexer) && d >= 3) ? 38 : (enemy.isSpear && d === 3 && !prev.canCounter ? 44 : 0);
          const cPen = prev.canCounter ? prev.counterDmg * 0.68 : 0;
          const score = expDmg * 2.1 + killB + elevB + flankB + prioB + debuffB + kiteB - cPen - pos.cost * 0.35 - sk.apCost * 0.15;
          if (score > bestScore) {
            bestScore = score;
            best = { type: "attack", moveTo: { gx: pos.gx, gy: pos.gy, anchorCost: pos.anchorCost }, tx: target.gx, ty: target.gy, targetId: target.id, skill: sk };
          }
        }
      }
    }
  }

  if (best) return best;
  if (enemy.actionsTakenThisTurn > 0) return { type: "end" };

  // Find nearest ally for marching / obstacle breaching evaluation
  let nearestAlly = allies[0], curDistToAlly = Infinity;
  for (const a of allies) {
    const d = _CMB_MAP.manhattan(enemy.gx, enemy.gy, a.gx, a.gy);
    if (d < curDistToAlly) { curDistToAlly = d; nearestAlly = a; }
  }

  // Check if a living destructible barricade/gate blocks the enemy's direct advance toward the nearest ally!
  if (usableSkills.length > 0 && Array.isArray(state.obstacles) && state.obstacles.length > 0) {
    const basic = usableSkills[0];
    const blockingObs = state.obstacles.filter((o) =>
      !o.destroyed && o.hp > 0 &&
      _CMB_MAP.manhattan(enemy.gx, enemy.gy, o.gx, o.gy) <= maxMoveSpan + Math.max(2, basic.maxRange) &&
      _CMB_MAP.manhattan(o.gx, o.gy, nearestAlly.gx, nearestAlly.gy) < curDistToAlly
    );
    if (blockingObs.length > 0) {
      // Only chop an obstacle if movement candidates cannot significantly close distance around it
      let bestMoveMinD = curDistToAlly;
      for (const pos of candidates) {
        const d = _CMB_MAP.manhattan(pos.gx, pos.gy, nearestAlly.gx, nearestAlly.gy);
        if (d < bestMoveMinD) bestMoveMinD = d;
      }
      if (bestMoveMinD >= curDistToAlly - 1) {
        let bestObsAct = null, bestObsScore = -1e9;
        for (const pos of candidates) {
          for (const obs of blockingObs) {
            const d = _CMB_MAP.manhattan(pos.gx, pos.gy, obs.gx, obs.gy);
            const bounds = getEffectiveRangeBounds(enemy, basic, pos, obs);
            const canHit = (d === 1 && basic.minRange === 2 && bounds.maxRange >= 1) || (bounds.maxRange >= 1 && d >= bounds.minRange && d <= bounds.maxRange);
            if (!canHit) continue;
            const op = computeObstacleDamagePreview(enemy, obs, basic, state, pos);
            const sc = op.damage * 1.4 + (op.willDestroy ? 140 : 0) - pos.cost * 0.4;
            if (sc > bestObsScore) {
              bestObsScore = sc;
              bestObsAct = {
                type: "attack_obstacle",
                moveTo: { gx: pos.gx, gy: pos.gy, anchorCost: pos.anchorCost },
                tx: obs.gx,
                ty: obs.gy,
                obstacleId: obs.id,
                skill: basic,
              };
            }
          }
        }
        if (bestObsAct) return bestObsAct;
      }
    }
  }

  // Otherwise advance smartly toward nearest ally
  const ideal = (enemy.isArcher || enemy.isHexer) ? 4 : (enemy.isSpear ? 3 : 2);
  for (let ci = 0; ci < candidates.length; ci++) {
    const pos = candidates[ci];
    let minD = Infinity, nearest = allies[0];
    for (let ai = 0; ai < allies.length; ai++) {
      const d = _CMB_MAP.manhattan(pos.gx, pos.gy, allies[ai].gx, allies[ai].gy);
      if (d < minD) { minD = d; nearest = allies[ai]; }
    }
    const elevB = ELEV_REF[pos.gy][pos.gx] * (enemy.isArcher ? 8 : 3);
    const cohesion = (enemy.isShield || enemy.isSpear) && hasAdjacentSameTeam(enemy, state, pos) ? 6 : 0;
    const score = -Math.abs(minD - ideal) * 10 + elevB + cohesion - pos.cost * 0.25;
    if (score > bestScore) {
      bestScore = score;
      best = { type: "move", moveTo: { gx: pos.gx, gy: pos.gy, anchorCost: pos.anchorCost }, faceTarget: nearest };
    }
  }
  return best || { type: "end" };
}

// ---- Pure Camera & Floating Menu Geometry Helpers (preserved from v8) ----
function computePinchCameraState(startZoom, worldAnchorX, worldAnchorY, startDist, curDist, midX, midY, viewW, viewH, minZoom = 0.28, maxZoom = 1.65) {
  const safeStart = Math.max(8, startDist || 8);
  const safeCur = Math.max(8, curDist || safeStart);
  const zoom = Math.max(minZoom, Math.min(maxZoom, startZoom * (safeCur / safeStart)));
  const x = worldAnchorX - (midX - viewW / 2) / zoom;
  const y = worldAnchorY - (midY - viewH / 2) / zoom;
  return { zoom, x, y };
}

function clampFloatingMenuPos(anchorX, anchorY, menuW, menuH, viewW, viewH, pad = 12, topSafe = 60, bottomSafe = 86) {
  const offsetX = 44;
  let flipped = false;
  let x = anchorX + offsetX;
  if (x + menuW + pad > viewW) {
    x = anchorX - menuW - offsetX;
    flipped = true;
  }
  x = Math.max(pad, Math.min(viewW - menuW - pad, x));
  const y = Math.max(topSafe, Math.min(viewH - menuH - bottomSafe, anchorY - menuH * 0.45));
  return { x: Math.round(x), y: Math.round(y), flipped };
}

function clampRadialMenuCenter(anchorX, anchorY, halfW, halfH, viewW, viewH, pad = 10, topSafe = 96, bottomSafe = 74) {
  const minX = pad + halfW;
  const maxX = Math.max(minX, viewW - pad - halfW);
  const minY = topSafe + halfH;
  const maxY = Math.max(minY, viewH - bottomSafe - halfH);
  return {
    x: Math.round(_CMB_MAP.clamp(anchorX, minX, maxX)),
    y: Math.round(_CMB_MAP.clamp(anchorY, minY, maxY)),
  };
}

function pickFacingDirectionFromOffset(dx, dy, centerRadius = 18) {
  if (Math.hypot(dx, dy) <= centerRadius) return "center";
  if (dx >= 0 && dy < 0) return "NE";
  if (dx >= 0 && dy >= 0) return "SE";
  if (dx < 0 && dy >= 0) return "SW";
  return "NW";
}

const _COMBAT_V9_EXPORTS = {
  getExclusionZoneTiles,
  isSealedFormationGap,
  getSealedGapLinks,
  isTileInSmoke,
  addSmokeZone,
  tickSmokeZonesForActor,
  getSquadLivingUnits,
  getBattalionLivingUnits,
  isAnySquadAlerted,
  checkCommandAlerts,
  checkSquadAlerts,
  checkSquadClears,
  getQueuedRespawnAllies,
  getRetiredAllies,
  applyCommandShatter,
  handleUnitDefeated,
  spawnReadyRespawnHeroes,
  tickHeroRespawnsOnGlobalRound,
  applyRespawnReduction,
  checkBattleOutcome,
  applyNearbyMoraleRally,
  beginUnitTurn,
  tickUnitStatusesOnTurnEnd,
  clearSwapWindow,
  finishUnitTurn,
  canPerformGuardStance,
  performGuardStance,
  getCTBParticipants,
  captureUnitPreTurnSnapshot,
  advanceCTBToNextActor,
  getNearTieSwappableAllies,
  performAllyCTBSwap,
  getInterceptableAlliesForEnemy,
  performEnemyIntercept,
  predictTurnOrder,
  isBlockedForTraversal,
  canStopOnTile,
  getStepMoveCost,
  runWeightedDijkstra,
  getReachableTiles,
  findPath,
  applyMoveOutcome,
  lockPreActionMoveAnchor,
  getEffectiveMove,
  isCardinalPillarBlocked,
  canUseSkill,
  getEffectiveRangeBounds,
  getSkillTargetTiles,
  getAoETiles,
  hasAdjacentSameTeam,
  isHeroPassiveActive,
  isPhalanxShielded,
  findLinkAssistAlly,
  canCounterattack,
  computeKnockbackOutcome,
  computeObstacleDamagePreview,
  damageObstacle,
  computeAffinityMultiplier,
  computeHitAndCrit,
  rollSkewedDamage,
  computeCounterDamage,
  computeDamagePreview,
  rollCombatHitOutcome,
  computeAoEForecastSummary,
  getBossTelegraphTiles,
  shouldAwakenBoss,
  chooseBestEnemyAction,
  computePinchCameraState,
  clampFloatingMenuPos,
  clampRadialMenuCenter,
  pickFacingDirectionFromOffset,
};

const _FULL_V9_ENGINE = Object.assign({}, _CMB_MAP, _CMB_STATS, _CMB_UNITS, _COMBAT_V9_EXPORTS);

if (typeof globalThis !== "undefined") {
  globalThis.__V9_COMBAT__ = _COMBAT_V9_EXPORTS;
  globalThis.__V9_ENGINE__ = _FULL_V9_ENGINE;
}
if (typeof window !== "undefined") {
  Object.assign(window, _COMBAT_V9_EXPORTS);
  window.V9Engine = _FULL_V9_ENGINE;
}
if (typeof module !== "undefined" && module.exports) {
  module.exports = _FULL_V9_ENGINE;
}
