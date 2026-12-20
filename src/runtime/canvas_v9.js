/*
 * 성흔의 잔영 — 흑성 대요새 공성전 (v9 72x72 Canvas Renderer, Animation, Audio & Input Runtime)
 * Wires window.V9Engine (map_v9 + stats_v9 + units_v9 + combat_v9) + window.createV9UIController (ui_v9)
 * + window.__ASSET_PAYLOAD__ (47 embedded WebPs) + 50 external pack WebPs
 * + window.__V9_HEROES_MANIFEST__ (24 hero WebPs) + window.__V9_ENEMIES_MANIFEST__ (31 enemy & siege prop WebPs).
 */

if (typeof window !== "undefined" && typeof document !== "undefined") {
  (function bootstrapV9Runtime() {
    const ASSETS = window.__ASSET_PAYLOAD__;
    const ENG = window.V9Engine || globalThis.__V9_ENGINE__;
    const HEROES_V9 = (window.__V9_HEROES_MANIFEST__ && window.__V9_HEROES_MANIFEST__.heroes) || {};
    const ENEMIES_V9 = window.__V9_ENEMIES_MANIFEST__ || { portraits: {}, sprites: {}, props: {} };
    const PROPS_V10 = window.__V10_PROPS_MANIFEST__ || { props: {} };

    if (!ASSETS || !ASSETS.units) { console.error("Missing window.__ASSET_PAYLOAD__"); return; }
    if (!ENG) { console.error("Missing window.V9Engine"); return; }
    if (typeof window.createV9UIController !== "function") { console.error("Missing window.createV9UIController"); return; }

    const {
      GRID_SIZE, ELEV, PILLARS, WALL_BLOCKS, BRAZIERS, RESPAWN_TILES, STAIR_TILES, ARCH_TILES,
      BATTLEFIELD_DECOR_V9, DIR_ORDER, DIR_VEC, MIRROR_MAP,
      clamp, inBounds, manhattan, getFacingFromDelta, rotateFacing,
      isVoidTile, isPillarTile, isSolidMapTile, isStairTile, isArchTile,
      getObstacleAt, isObstacleBlocking, pickTerrainTileKey,
      getLivingUnits, getAllAllies, getUnitAt, getUnitById, isHostileOrthogonalTile,
      buildZonePreset, isValidCustomDeployPaintTile, toggleCustomDeployTile,
      placeAllyUnit, unplaceAllyUnit, autoFillDeployment,
      AFFINITY_DEFS, ARMOR_DEFS, CLASS_DEFS, TRAIT_DEFS, EQUIP_DEFS,
      POTION_ITEMS, TOOL_ITEMS, PARTY_ITEMS,
      getConditionBand, adjustCondition, computeUnitDerivedProfile, computeTurnEndCTRefund,
      DIALOGUES, createInitialState,
      getExclusionZoneTiles, isSealedFormationGap, getSealedGapLinks, isTileInSmoke, addSmokeZone,
      getSquadLivingUnits, isAnySquadAlerted, checkCommandAlerts, checkSquadClears,
      handleUnitDefeated, applyRespawnReduction, checkBattleOutcome,
      applyNearbyMoraleRally, beginUnitTurn, finishUnitTurn,
      canPerformGuardStance, performGuardStance, clearSwapWindow,
      advanceCTBToNextActor, getNearTieSwappableAllies, performAllyCTBSwap,
      getInterceptableAlliesForEnemy, performEnemyIntercept, predictTurnOrder,
      getReachableTiles, findPath, applyMoveOutcome, lockPreActionMoveAnchor,
      canUseSkill, getSkillTargetTiles, getAoETiles, isPhalanxShielded,
      canCounterattack, computeKnockbackOutcome, computeObstacleDamagePreview, damageObstacle,
      computeCounterDamage, computeDamagePreview, rollCombatHitOutcome, computeAoEForecastSummary,
      getBossTelegraphTiles, shouldAwakenBoss, chooseBestEnemyAction,
      computePinchCameraState, clampFloatingMenuPos, clampRadialMenuCenter, pickFacingDirectionFromOffset,
    } = ENG;

    // ==================== Procedural WebAudio Sound Engine ====================
    class SoundEngine {
      constructor() {
        this.ctx = null; this.sfxMuted = false; this.bgmMuted = false;
        this.bgmGain = null; this.bgmTimer = null; this.bgmStep = 0;
        this.intense = false; this.unlocked = false; this.pageHidden = false;
      }
      unlock() {
        if (!this.ctx) {
          const AC = window.AudioContext || window.webkitAudioContext;
          if (!AC) return;
          this.ctx = new AC();
          this.bgmGain = this.ctx.createGain();
          this.bgmGain.gain.value = this.bgmMuted ? 0 : 0.14;
          const lp = this.ctx.createBiquadFilter(); lp.type = "lowpass"; lp.frequency.value = 1850;
          this.bgmGain.connect(lp).connect(this.ctx.destination);
        }
        if (this.ctx.state === "suspended") this.ctx.resume().catch(() => {});
        this.unlocked = true; this.syncBgmLoop();
      }
      setIntense(f) { this.intense = Boolean(f); if (this.bgmTimer) { this.stopBgmLoop(); this.syncBgmLoop(); } }
      toggleSfx() { this.sfxMuted = !this.sfxMuted; return this.sfxMuted; }
      toggleBgm() {
        this.bgmMuted = !this.bgmMuted;
        if (this.bgmGain && this.ctx) this.bgmGain.gain.setTargetAtTime(this.bgmMuted ? 0 : 0.14, this.ctx.currentTime, 0.08);
        return this.bgmMuted;
      }
      setHidden(h) { this.pageHidden = Boolean(h); if (this.pageHidden) this.stopBgmLoop(); else this.syncBgmLoop(); }
      stopBgmLoop() { if (this.bgmTimer) { clearInterval(this.bgmTimer); this.bgmTimer = null; } }
      syncBgmLoop() {
        if (!this.unlocked || this.pageHidden || this.bgmTimer || !this.ctx) return;
        const bpm = this.intense ? 124 : 112, stepMs = (60 / bpm / 2) * 1000;
        const melN = [293.66, 0, 349.23, 0, 440, 0, 392, 349.23, 329.63, 0, 293.66, 0, 261.63, 0, 293.66, 0];
        const melI = [293.66, 349.23, 440, 466.16, 440, 392, 349.23, 329.63, 293.66, 0, 440, 523.25, 466.16, 440, 392, 349.23];
        const bassL = [73.42, 73.42, 73.42, 73.42, 58.27, 58.27, 65.41, 65.41];
        this.bgmTimer = setInterval(() => {
          if (!this.ctx || this.bgmMuted || this.pageHidden || this.ctx.state !== "running") return;
          const now = this.ctx.currentTime, s = this.bgmStep % 16, bar = Math.floor(this.bgmStep / 8) % 2;
          if (s % 4 === 0 || (this.intense && s % 2 === 0)) {
            const k = this.ctx.createOscillator(), kg = this.ctx.createGain();
            k.type = "sine"; k.frequency.setValueAtTime(s % 4 === 0 ? 110 : 88, now); k.frequency.exponentialRampToValueAtTime(42, now + 0.16);
            kg.gain.setValueAtTime(s % 4 === 0 ? 0.34 : 0.14, now); kg.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
            k.connect(kg).connect(this.bgmGain); k.start(now); k.stop(now + 0.2);
          }
          if (s % 8 === 0) {
            for (const f of (bar === 0 ? [146.83, 174.61, 220] : [116.54, 146.83, 196])) {
              const p = this.ctx.createOscillator(), pg = this.ctx.createGain();
              p.type = "sawtooth"; p.frequency.setValueAtTime(f, now);
              pg.gain.setValueAtTime(0.001, now); pg.gain.linearRampToValueAtTime(0.07, now + 0.18); pg.gain.exponentialRampToValueAtTime(0.001, now + (stepMs * 8) / 1000);
              p.connect(pg).connect(this.bgmGain); p.start(now); p.stop(now + (stepMs * 8) / 1000 + 0.05);
            }
          }
          if (this.intense || s % 2 === 0) {
            const b = this.ctx.createOscillator(), bg = this.ctx.createGain();
            b.type = "triangle"; b.frequency.setValueAtTime(bassL[Math.floor(s / 2) % bassL.length], now);
            bg.gain.setValueAtTime(0.22, now); bg.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
            b.connect(bg).connect(this.bgmGain); b.start(now); b.stop(now + 0.24);
          }
          const mf = (this.intense ? melI : melN)[s];
          if (mf > 0) {
            const l = this.ctx.createOscillator(), lg = this.ctx.createGain();
            l.type = this.intense ? "sawtooth" : "triangle"; l.frequency.setValueAtTime(mf, now);
            lg.gain.setValueAtTime(0.001, now); lg.gain.linearRampToValueAtTime(this.intense ? 0.09 : 0.1, now + 0.03); lg.gain.exponentialRampToValueAtTime(0.001, now + (stepMs / 1000) * 1.9);
            l.connect(lg).connect(this.bgmGain); l.start(now); l.stop(now + (stepMs / 1000) * 2.0);
          }
          this.bgmStep++;
        }, stepMs);
      }
      playTick(freq = 620, dur = 0.045, vol = 0.05) {
        if (this.sfxMuted || !this.ctx) return;
        const now = this.ctx.currentTime, o = this.ctx.createOscillator(), g = this.ctx.createGain();
        o.type = "triangle"; o.frequency.setValueAtTime(freq, now); o.frequency.exponentialRampToValueAtTime(freq * 0.72, now + dur);
        g.gain.setValueAtTime(vol, now); g.gain.exponentialRampToValueAtTime(0.001, now + dur);
        o.connect(g).connect(this.ctx.destination); o.start(now); o.stop(now + dur);
      }
      playStep() {
        if (this.sfxMuted || !this.ctx) return;
        const now = this.ctx.currentTime, o = this.ctx.createOscillator(), g = this.ctx.createGain();
        o.type = "sine"; o.frequency.setValueAtTime(145 + Math.random() * 25, now); o.frequency.exponentialRampToValueAtTime(52, now + 0.06);
        g.gain.setValueAtTime(0.07, now); g.gain.exponentialRampToValueAtTime(0.001, now + 0.065);
        o.connect(g).connect(this.ctx.destination); o.start(now); o.stop(now + 0.07);
      }
      playBow() {
        if (this.sfxMuted || !this.ctx) return;
        const now = this.ctx.currentTime, o = this.ctx.createOscillator(), g = this.ctx.createGain();
        o.type = "triangle"; o.frequency.setValueAtTime(380, now); o.frequency.exponentialRampToValueAtTime(1250, now + 0.06); o.frequency.exponentialRampToValueAtTime(240, now + 0.16);
        g.gain.setValueAtTime(0.14, now); g.gain.exponentialRampToValueAtTime(0.001, now + 0.17);
        o.connect(g).connect(this.ctx.destination); o.start(now); o.stop(now + 0.18);
      }
      playSlash(heavy = false) {
        if (this.sfxMuted || !this.ctx) return;
        const now = this.ctx.currentTime, dur = heavy ? 0.24 : 0.14;
        const bufSize = Math.floor(this.ctx.sampleRate * dur), buf = this.ctx.createBuffer(1, bufSize, this.ctx.sampleRate);
        const data = buf.getChannelData(0);
        for (let i = 0; i < bufSize; i++) data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (bufSize * 0.3));
        const src = this.ctx.createBufferSource(); src.buffer = buf;
        const f = this.ctx.createBiquadFilter(); f.type = "bandpass"; f.frequency.setValueAtTime(heavy ? 1800 : 2800, now); f.frequency.exponentialRampToValueAtTime(heavy ? 360 : 620, now + dur); f.Q.value = 1.6;
        const g = this.ctx.createGain(); g.gain.setValueAtTime(heavy ? 0.25 : 0.17, now); g.gain.exponentialRampToValueAtTime(0.001, now + dur);
        src.connect(f).connect(g).connect(this.ctx.destination); src.start(now);
      }
      playWoodBreak() {
        if (this.sfxMuted || !this.ctx) return;
        this.playSlash(true);
        const now = this.ctx.currentTime;
        [240, 155, 96].forEach((freq, i) => {
          const o = this.ctx.createOscillator(), g = this.ctx.createGain();
          o.type = "square"; o.frequency.setValueAtTime(freq, now + i * 0.035); o.frequency.exponentialRampToValueAtTime(48, now + i * 0.035 + 0.16);
          const lp = this.ctx.createBiquadFilter(); lp.type = "lowpass"; lp.frequency.value = 680;
          g.gain.setValueAtTime(0.09, now + i * 0.035); g.gain.exponentialRampToValueAtTime(0.001, now + i * 0.035 + 0.17);
          o.connect(lp).connect(g).connect(this.ctx.destination); o.start(now + i * 0.035); o.stop(now + i * 0.035 + 0.18);
        });
      }
      playGuard() {
        if (this.sfxMuted || !this.ctx) return;
        const now = this.ctx.currentTime;
        [392, 587.33, 783.99].forEach((f, i) => {
          const o = this.ctx.createOscillator(), g = this.ctx.createGain();
          o.type = "triangle"; o.frequency.setValueAtTime(f, now + i * 0.045);
          g.gain.setValueAtTime(0.075, now + i * 0.045); g.gain.exponentialRampToValueAtTime(0.001, now + i * 0.045 + 0.24);
          o.connect(g).connect(this.ctx.destination); o.start(now + i * 0.045); o.stop(now + i * 0.045 + 0.25);
        });
      }
      playEvade() {
        if (this.sfxMuted || !this.ctx) return;
        const now = this.ctx.currentTime, o = this.ctx.createOscillator(), g = this.ctx.createGain();
        o.type = "sine"; o.frequency.setValueAtTime(520, now); o.frequency.exponentialRampToValueAtTime(210, now + 0.11);
        g.gain.setValueAtTime(0.08, now); g.gain.exponentialRampToValueAtTime(0.001, now + 0.12);
        o.connect(g).connect(this.ctx.destination); o.start(now); o.stop(now + 0.13);
      }
      playCrit() {
        if (this.sfxMuted || !this.ctx) return;
        const now = this.ctx.currentTime;
        [1174, 1760].forEach((f, i) => {
          const o = this.ctx.createOscillator(), g = this.ctx.createGain();
          o.type = "triangle"; o.frequency.setValueAtTime(f, now + i * 0.03); o.frequency.exponentialRampToValueAtTime(f * 0.65, now + i * 0.03 + 0.22);
          g.gain.setValueAtTime(0.11, now + i * 0.03); g.gain.exponentialRampToValueAtTime(0.001, now + i * 0.03 + 0.23);
          o.connect(g).connect(this.ctx.destination); o.start(now + i * 0.03); o.stop(now + i * 0.03 + 0.24);
        });
      }
      playMental() {
        if (this.sfxMuted || !this.ctx) return;
        const now = this.ctx.currentTime;
        [660, 495, 740].forEach((f, i) => {
          const o = this.ctx.createOscillator(), g = this.ctx.createGain();
          o.type = "sine"; o.frequency.setValueAtTime(f, now + i * 0.045); o.frequency.exponentialRampToValueAtTime(f * 0.82, now + i * 0.045 + 0.22);
          g.gain.setValueAtTime(0.07, now + i * 0.045); g.gain.exponentialRampToValueAtTime(0.001, now + i * 0.045 + 0.23);
          o.connect(g).connect(this.ctx.destination); o.start(now + i * 0.045); o.stop(now + i * 0.045 + 0.24);
        });
      }
      playBreak() {
        if (this.sfxMuted || !this.ctx) return;
        const now = this.ctx.currentTime;
        [880, 1320, 1760, 440].forEach((freq, i) => {
          const o = this.ctx.createOscillator(), g = this.ctx.createGain();
          o.type = "triangle"; o.frequency.setValueAtTime(freq, now + i * 0.04); o.frequency.exponentialRampToValueAtTime(freq * 0.45, now + i * 0.04 + 0.25);
          g.gain.setValueAtTime(0.11, now + i * 0.04); g.gain.exponentialRampToValueAtTime(0.001, now + i * 0.04 + 0.26);
          o.connect(g).connect(this.ctx.destination); o.start(now + i * 0.04); o.stop(now + i * 0.04 + 0.28);
        });
      }
      playIce() {
        if (this.sfxMuted || !this.ctx) return;
        const now = this.ctx.currentTime;
        [1046, 1396, 1760].forEach((f, i) => {
          const o = this.ctx.createOscillator(), g = this.ctx.createGain();
          o.type = "sine"; o.frequency.setValueAtTime(f, now + i * 0.028); o.frequency.exponentialRampToValueAtTime(f * 0.55, now + i * 0.028 + 0.18);
          g.gain.setValueAtTime(0.065, now + i * 0.028); g.gain.exponentialRampToValueAtTime(0.001, now + i * 0.028 + 0.18);
          o.connect(g).connect(this.ctx.destination); o.start(now + i * 0.028); o.stop(now + i * 0.028 + 0.19);
        });
      }
      playHeal() {
        if (this.sfxMuted || !this.ctx) return;
        const now = this.ctx.currentTime;
        [523, 659, 784, 1046].forEach((f, i) => {
          const o = this.ctx.createOscillator(), g = this.ctx.createGain();
          o.type = "sine"; o.frequency.setValueAtTime(f, now + i * 0.06);
          g.gain.setValueAtTime(0.06, now + i * 0.06); g.gain.exponentialRampToValueAtTime(0.001, now + i * 0.06 + 0.24);
          o.connect(g).connect(this.ctx.destination); o.start(now + i * 0.06); o.stop(now + i * 0.06 + 0.25);
        });
      }
      playAlertHorn() {
        if (this.sfxMuted || !this.ctx) return;
        const now = this.ctx.currentTime;
        [220, 293.66].forEach((f, i) => {
          const o = this.ctx.createOscillator(), g = this.ctx.createGain();
          o.type = "sawtooth"; o.frequency.setValueAtTime(f, now + i * 0.11);
          const lp = this.ctx.createBiquadFilter(); lp.type = "lowpass"; lp.frequency.value = 900;
          g.gain.setValueAtTime(0.11, now + i * 0.11); g.gain.exponentialRampToValueAtTime(0.001, now + i * 0.11 + 0.34);
          o.connect(lp).connect(g).connect(this.ctx.destination); o.start(now + i * 0.11); o.stop(now + i * 0.11 + 0.36);
        });
      }
      playUltimateDrop() {
        if (this.sfxMuted || !this.ctx) return;
        const now = this.ctx.currentTime, o = this.ctx.createOscillator(), g = this.ctx.createGain();
        o.type = "sawtooth"; o.frequency.setValueAtTime(190, now); o.frequency.exponentialRampToValueAtTime(38, now + 0.48);
        const lp = this.ctx.createBiquadFilter(); lp.type = "lowpass"; lp.frequency.setValueAtTime(600, now);
        g.gain.setValueAtTime(0.22, now); g.gain.exponentialRampToValueAtTime(0.001, now + 0.52);
        o.connect(lp).connect(g).connect(this.ctx.destination); o.start(now); o.stop(now + 0.55);
      }
    }
    const sfx = new SoundEngine();

    // ==================== Unified v9 Asset Loader ====================
    // Combines: 47 embedded WebPs + 50 pack WebPs + 24 v9 hero WebPs + 31 v9 enemy/prop WebPs
    const PACK_BASE = "./assets/webp";
    const PACK_CUTINS = {
      shield: `${PACK_BASE}/cutins/cutin_shield_citadel.webp`,
      lancer: `${PACK_BASE}/cutins/cutin_lancer_dragon.webp`,
      ally:   `${PACK_BASE}/cutins/cutin_ally_moon.webp`,
      archer: `${PACK_BASE}/cutins/cutin_archer_starlight.webp`,
      boss:   `${PACK_BASE}/cutins/cutin_boss_overlord.webp`,
    };
    const PACK_SKILL_ICONS = {
      ilseom:          `${PACK_BASE}/icons/icon_skill_ilseom.webp`,
      gale:            `${PACK_BASE}/icons/icon_skill_gale.webp`,
      wave:            `${PACK_BASE}/icons/icon_skill_wave.webp`,
      pacheon:         `${PACK_BASE}/icons/icon_skill_pacheon.webp`,
      shield_bash:     `${PACK_BASE}/icons/icon_skill_shield_bash.webp`,
      iron_phalanx:    `${PACK_BASE}/icons/icon_skill_iron_phalanx.webp`,
      taunt_roar:      `${PACK_BASE}/icons/icon_skill_taunt_roar.webp`,
      citadel_aegis:   `${PACK_BASE}/icons/icon_skill_citadel_aegis.webp`,
      long_thrust:     `${PACK_BASE}/icons/icon_skill_long_thrust.webp`,
      pierce_line:     `${PACK_BASE}/icons/icon_skill_pierce_line.webp`,
      dragon_lance:    `${PACK_BASE}/icons/icon_skill_dragon_lance.webp`,
      ice_bolt:        `${PACK_BASE}/icons/icon_skill_ice_bolt.webp`,
      frost_storm:     `${PACK_BASE}/icons/icon_skill_frost_storm.webp`,
      azure_heal:      `${PACK_BASE}/icons/icon_skill_azure_heal.webp`,
      moon_meteor:     `${PACK_BASE}/icons/icon_skill_moon_meteor.webp`,
      arrow_rain:      `${PACK_BASE}/icons/icon_skill_arrow_rain.webp`,
      starlight_snipe: `${PACK_BASE}/icons/icon_skill_starlight_snipe.webp`,
    };
    const PACK_STATUS_ICONS = {
      armorBreak: `${PACK_BASE}/icons/icon_status_armor_break.webp`,
      weaken:     `${PACK_BASE}/icons/icon_status_weaken.webp`,
      guard:      `${PACK_BASE}/icons/icon_status_guard.webp`,
    };
    const PACK_BACKDROPS = {
      fortress: `${PACK_BASE}/terrain/bg_title_fortress.webp`,
      throne:   `${PACK_BASE}/terrain/bg_boss_throne.webp`,
    };
    window.PACK_SKILL_ICONS = PACK_SKILL_ICONS;
    window.PACK_STATUS_ICONS = PACK_STATUS_ICONS;

    // Unified Unit Sprite Registry (8 embedded + 4 new heroes + 4 new enemies = 16 sprite sets)
    const SPRITE_META = {};
    const SPRITE_IMGS = {};

    for (const uk of Object.keys(ASSETS.units)) {
      SPRITE_META[uk] = {};
      SPRITE_IMGS[uk] = {};
      for (const pk of Object.keys(ASSETS.units[uk])) {
        const entry = ASSETS.units[uk][pk];
        SPRITE_META[uk][pk] = {
          width: entry.width,
          height: entry.height,
          footAnchorX: entry.footAnchorX,
          footAnchorY: entry.footAnchorY,
        };
        const img = new Image();
        img.src = entry.dataUri;
        SPRITE_IMGS[uk][pk] = img;
      }
    }

    for (const [hk, hDef] of Object.entries(HEROES_V9)) {
      if (!hDef || !hDef.sprites) continue;
      SPRITE_META[hk] = {};
      SPRITE_IMGS[hk] = {};
      for (const [pk, sDef] of Object.entries(hDef.sprites)) {
        SPRITE_META[hk][pk] = {
          width: sDef.width,
          height: sDef.height,
          footAnchorX: sDef.footAnchorX,
          footAnchorY: sDef.footAnchorY,
        };
        const img = new Image();
        img.decoding = "async";
        img.src = sDef.src;
        SPRITE_IMGS[hk][pk] = img;
      }
    }

    for (const [ek, eSprites] of Object.entries(ENEMIES_V9.sprites || {})) {
      if (!eSprites) continue;
      SPRITE_META[ek] = {};
      SPRITE_IMGS[ek] = {};
      for (const [pk, sDef] of Object.entries(eSprites)) {
        SPRITE_META[ek][pk] = {
          width: sDef.width,
          height: sDef.height,
          footAnchorX: sDef.footAnchorX,
          footAnchorY: sDef.footAnchorY,
        };
        const img = new Image();
        img.decoding = "async";
        img.src = sDef.src;
        SPRITE_IMGS[ek][pk] = img;
      }
    }

    // Unified Prop Registry (15 original pack props + 5 new v9 citadel/siege props)
    const PACK_PROP_KEYS = [
      "pillar_stone", "pillar_broken", "brazier_lit", "brazier_blue",
      "banner_blackstar", "banner_ally", "barricade_wood", "gate_iron",
      "statue_knight", "supply_crates", "weapon_rack", "watchtower_mini",
      "obsidian_core", "sandbag_wall", "camp_tent",
    ];
    const PACK_PROP_IMGS = {};
    const PROP_META = {};
    for (const key of PACK_PROP_KEYS) {
      const img = new Image();
      img.decoding = "async";
      img.src = `${PACK_BASE}/props/prop_${key}.webp`;
      PACK_PROP_IMGS[key] = img;
    }
    for (const [pk, pDef] of Object.entries(ENEMIES_V9.props || {})) {
      if (!pDef || !pDef.src) continue;
      const img = new Image();
      img.decoding = "async";
      img.src = pDef.src;
      PACK_PROP_IMGS[pk] = img;
      PROP_META[pk] = pDef;
    }
    for (const [pk, pDef] of Object.entries(PROPS_V10.props || {})) {
      if (!pDef || !pDef.src) continue;
      const img = new Image();
      img.decoding = "async";
      img.src = pDef.src;
      PACK_PROP_IMGS[pk] = img;
      PROP_META[pk] = pDef;
    }

    function resolvePropUrl(propKey) {
      if (!propKey) return "";
      if (PROP_META[propKey] && PROP_META[propKey].src) return PROP_META[propKey].src;
      if (PACK_PROP_IMGS[propKey] && PACK_PROP_IMGS[propKey].getAttribute("src")) {
        return PACK_PROP_IMGS[propKey].getAttribute("src");
      }
      return `${PACK_BASE}/props/prop_${propKey}.webp`;
    }

    function resolvePortraitUrl(unitOrKey) {
      if (!unitOrKey) return "";
      const key = typeof unitOrKey === "string"
        ? unitOrKey
        : (unitOrKey.portraitKey || unitOrKey.id || "");
      if (!key) return "";
      if (ASSETS.portraits && ASSETS.portraits[key]) return ASSETS.portraits[key];
      if (HEROES_V9[key] && HEROES_V9[key].portrait) return HEROES_V9[key].portrait;
      if (ENEMIES_V9.portraits && ENEMIES_V9.portraits[key] && ENEMIES_V9.portraits[key].src) {
        return ENEMIES_V9.portraits[key].src;
      }
      if (typeof unitOrKey === "object" && unitOrKey.id && HEROES_V9[unitOrKey.id]?.portrait) {
        return HEROES_V9[unitOrKey.id].portrait;
      }
      return (ASSETS.portraits && ASSETS.portraits.hero) || "";
    }

    function resolveCutinUrl(unit) {
      if (!unit) return "";
      const key = unit.cutinKey || unit.id || "";
      if (ASSETS.cutins && ASSETS.cutins[key]) return ASSETS.cutins[key];
      if (PACK_CUTINS[key]) return PACK_CUTINS[key];
      if (HEROES_V9[key] && HEROES_V9[key].cutin) return HEROES_V9[key].cutin;
      return resolvePortraitUrl(unit);
    }

    function resolveUnitSprite(unit, pose = "idle") {
      const base = MIRROR_MAP[unit?.facing] || MIRROR_MAP.SW;
      const sk = (unit && unit.spriteKey && SPRITE_META[unit.spriteKey]) ? unit.spriteKey : "soldier";
      const metaSet = SPRITE_META[sk];
      const imgSet = SPRITE_IMGS[sk];
      let chosenKey = base.src;
      if (pose === "attack") {
        const ak = base.src === "NE" ? "attack_NE" : "attack_SW";
        if (metaSet[ak] && imgSet[ak]) chosenKey = ak;
      } else if (pose === "hit") {
        if (metaSet.hit_SW && imgSet.hit_SW) chosenKey = "hit_SW";
      }
      if (!metaSet[chosenKey]) chosenKey = metaSet.SW ? "SW" : Object.keys(metaSet)[0];
      return {
        spriteKey: sk,
        key: chosenKey,
        flipX: base.flipX,
        img: imgSet[chosenKey],
        meta: metaSet[chosenKey],
        idleMeta: metaSet.SW || metaSet[chosenKey],
      };
    }

    // Procedural fallback stone textures for elevations 0..4
    const TILE_TEX = {};
    (function initTileTextures() {
      const pals = {
        0: { base: "#202731", alt: "#262f3b", speck: "rgba(14,18,24,0.45)", hi: "rgba(180,196,218,0.08)" },
        1: { base: "#2b3442", alt: "#333d4d", speck: "rgba(20,25,34,0.42)", hi: "rgba(210,224,242,0.10)" },
        2: { base: "#36404f", alt: "#404a5b", speck: "rgba(26,31,40,0.42)", hi: "rgba(245,228,186,0.11)" },
        3: { base: "#434b5c", alt: "#4e566a", speck: "rgba(30,34,44,0.42)", hi: "rgba(255,230,165,0.15)" },
        4: { base: "#525360", alt: "#5f5e6a", speck: "rgba(32,30,36,0.42)", hi: "rgba(253,224,71,0.22)" },
      };
      for (const e of [0, 1, 2, 3, 4]) {
        const c = document.createElement("canvas"); c.width = 128; c.height = 128;
        const g = c.getContext("2d"), p = pals[e];
        g.fillStyle = p.base; g.fillRect(0, 0, 128, 128);
        for (let i = 0; i < 40; i++) {
          g.fillStyle = i % 3 === 0 ? p.alt : p.speck; g.globalAlpha = 0.28;
          g.fillRect((i * 73) % 128, (i * 41) % 128, 8 + (i % 5) * 6, 6 + (i % 4) * 5);
        }
        g.globalAlpha = 1; g.strokeStyle = "rgba(10,14,20,0.34)"; g.lineWidth = 1.4;
        g.beginPath(); g.moveTo(0, 42); g.lineTo(128, 42); g.moveTo(0, 86); g.lineTo(128, 86);
        g.moveTo(46, 0); g.lineTo(46, 42); g.moveTo(88, 42); g.lineTo(88, 86); g.moveTo(32, 86); g.lineTo(32, 128); g.stroke();
        g.strokeStyle = p.hi; g.lineWidth = 1;
        g.beginPath(); g.moveTo(0, 44); g.lineTo(128, 44); g.moveTo(0, 88); g.lineTo(128, 88); g.stroke();
        TILE_TEX[e] = c;
      }
    })();

    // Pre-bake 8 isometric diamond floor tile textures into 132x66 canvases per elevation (0..4) for 60fps
    const PACK_TILE_DEFS = {
      stone_dark:       { src: `${PACK_BASE}/terrain/tile_stone_dark.webp`,       sx: 16, sy: 14, sw: 480, sh: 268 },
      stone_cracked:    { src: `${PACK_BASE}/terrain/tile_stone_cracked.webp`,    sx: 16, sy: 14, sw: 480, sh: 274 },
      stone_gold_inlay: { src: `${PACK_BASE}/terrain/tile_stone_gold_inlay.webp`, sx: 16, sy: 14, sw: 480, sh: 282 },
      moss_cobble:      { src: `${PACK_BASE}/terrain/tile_moss_cobble.webp`,      sx: 16, sy: 14, sw: 480, sh: 264 },
      stairs_stone:     { src: `${PACK_BASE}/terrain/tile_stairs_stone.webp`,     sx: 48, sy: 42, sw: 416, sh: 344 },
      grass_highland:   { src: `${PACK_BASE}/terrain/tile_grass_highland.webp`,   sx: 16, sy: 14, sw: 480, sh: 264 },
      ember_crack:      { src: `${PACK_BASE}/terrain/tile_ember_crack.webp`,      sx: 16, sy: 14, sw: 480, sh: 280 },
      deploy_sigil:     { src: `${PACK_BASE}/terrain/tile_deploy_sigil.webp`,     sx: 16, sy: 14, sw: 480, sh: 274 },
    };
    const BAKED_TILE_TEX = {};
    (function initPackTileTextures() {
      const elevShade = {
        0: "rgba(6, 10, 18, 0.28)",
        1: "rgba(8, 13, 22, 0.14)",
        2: null,
        3: "rgba(242, 201, 76, 0.07)",
        4: "rgba(242, 201, 76, 0.14)",
      };
      for (const [key, def] of Object.entries(PACK_TILE_DEFS)) {
        const img = new Image();
        img.decoding = "async";
        img.onload = () => {
          const perElev = {};
          for (const e of [0, 1, 2, 3, 4]) {
            const c = document.createElement("canvas");
            c.width = 132; c.height = 66;
            const g = c.getContext("2d");
            g.beginPath();
            g.moveTo(66, 0); g.lineTo(132, 33); g.lineTo(66, 66); g.lineTo(0, 33);
            g.closePath();
            g.clip();
            g.drawImage(img, def.sx, def.sy, def.sw, def.sh, 0, 0, 132, 66);
            const shade = key === "grass_highland" ? "rgba(6, 10, 16, 0.18)"
              : (key === "ember_crack" || key === "deploy_sigil") ? null
              : elevShade[e];
            if (shade) {
              g.fillStyle = shade;
              g.fillRect(0, 0, 132, 66);
            }
            perElev[e] = c;
          }
          BAKED_TILE_TEX[key] = perElev;
        };
        img.src = def.src;
      }
    })();

    // Offscreen helper canvases (hit flash + cached zero-shadowBlur fluorescent silhouettes)
    const tintCanvas = document.createElement("canvas");
    const tintCtx = tintCanvas.getContext("2d");
    const silhouetteCache = new Map();
    const SIL_PAD = 10;

    // Pre-baked 72x72 static minimap layer (180x180)
    const minimapBaseCanvas = document.createElement("canvas");
    minimapBaseCanvas.width = 180;
    minimapBaseCanvas.height = 180;
    const mbCtx = minimapBaseCanvas.getContext("2d");

    function rebakeMinimapBase() {
      const cell = minimapBaseCanvas.width / GRID_SIZE;
      const elevCols = ["#1c2430", "#293444", "#39465a", "#4b556b", "#645f52"];
      mbCtx.fillStyle = "#05080f";
      mbCtx.fillRect(0, 0, minimapBaseCanvas.width, minimapBaseCanvas.height);

      for (let y = 0; y < GRID_SIZE; y++) {
        for (let x = 0; x < GRID_SIZE; x++) {
          const e = ELEV[y][x];
          if (e < 0) {
            if (y >= 55 && y <= 60 && x >= 10 && x <= 61) {
              mbCtx.fillStyle = "#091829";
              mbCtx.fillRect(x * cell, y * cell, cell + 0.3, cell + 0.3);
            }
            continue;
          }
          mbCtx.fillStyle = isStairTile(x, y) ? "#5a687c" : (elevCols[e] || elevCols[0]);
          mbCtx.fillRect(x * cell, y * cell, cell + 0.3, cell + 0.3);
        }
      }
      mbCtx.fillStyle = "#94a3b8";
      for (const p of PILLARS) mbCtx.fillRect(p.gx * cell, p.gy * cell, cell, cell);
      mbCtx.fillStyle = "#cbd5e1";
      for (const w of WALL_BLOCKS) mbCtx.fillRect(w.gx * cell, w.gy * cell, cell, cell);
      // Base camp respawn pad highlight
      mbCtx.fillStyle = "rgba(56, 189, 248, 0.32)";
      for (const r of RESPAWN_TILES) mbCtx.fillRect(r.gx * cell, r.gy * cell, cell, cell);
    }
    rebakeMinimapBase();

    // Progressive Popover API polyfill (Modern Web Guidance)
    if (!Object.hasOwn(HTMLElement.prototype, "popover")) {
      const s = document.createElement("script");
      s.src = "https://unpkg.com/@oddbird/popover-polyfill@latest/dist/popover.min.js";
      s.defer = true;
      document.head.appendChild(s);
    }

    // ==================== DOM Bindings ====================
    const stageWrapper = document.getElementById("stage-wrapper");
    const canvas = document.getElementById("battle-canvas");
    const ctx = canvas.getContext("2d");
    const miniCanvas = document.getElementById("minimap-canvas");
    const mctx = miniCanvas.getContext("2d");
    const minimapShell = document.getElementById("minimap-shell");
    const bottomRightHud = document.getElementById("bottom-right-hud");
    const btnMinimapClose = document.getElementById("btn-minimap-close");
    const btnMinimapToggle = document.getElementById("btn-minimap-toggle");

    const hudTurn = document.getElementById("hud-turn");
    const hudPhaseDot = document.getElementById("hud-phase-dot");
    const hudCounts = document.getElementById("hud-counts");
    const hudMarchPip = document.getElementById("hud-march-pip");
    const ctbStrip = document.getElementById("ctb-strip");

    const btnZoc = document.getElementById("btn-zoc");
    const btnSpeed = document.getElementById("btn-speed");
    const settingsPopover = document.getElementById("settings-popover");
    const btnDiffStd = document.getElementById("btn-diff-std");
    const btnDiffTac = document.getElementById("btn-diff-tac");
    const btnBgm = document.getElementById("btn-bgm");
    const btnAudio = document.getElementById("btn-audio");
    const btnRestart = document.getElementById("btn-restart");
    const btnEndTurn = document.getElementById("btn-end-turn");

    const activeActorChip = document.getElementById("active-actor-chip");
    const btnInterceptPass = document.getElementById("btn-intercept-pass");

    const targetCancelBar = document.getElementById("target-cancel-bar");
    const btnCancelAction = document.getElementById("btn-cancel-action");
    const cancelActionLabel = document.getElementById("cancel-action-label");

    const deployUnitTools = document.getElementById("deploy-unit-tools");
    const btnDeployRot = document.getElementById("btn-deploy-rot");
    const btnDeployUnplace = document.getElementById("btn-deploy-unplace");
    const deployTray = document.getElementById("deploy-tray");
    const zoneBrushStrip = document.getElementById("zone-brush-strip");
    const btnBrushAdd = document.getElementById("btn-brush-add");
    const btnBrushErase = document.getElementById("btn-brush-erase");
    const btnBrushPan = document.getElementById("btn-brush-pan");
    const btnClearPlace = document.getElementById("btn-clear-place");
    const btnQuickPlace = document.getElementById("btn-quick-place");
    const btnToggleBrush = document.getElementById("btn-toggle-brush");
    const btnStartBattle = document.getElementById("btn-start-battle");
    const startBattleLabel = document.getElementById("start-battle-label");

    const btnFcCancel = document.getElementById("btn-fc-cancel");
    const btnFcConfirm = document.getElementById("btn-fc-confirm");

    const btnZoomOut = document.getElementById("btn-zoom-out");
    const btnZoomIn = document.getElementById("btn-zoom-in");
    const btnCamAllies = document.getElementById("btn-cam-allies");

    const phaseBanner = document.getElementById("phase-banner");
    const phaseBannerText = document.getElementById("phase-banner-text");
    const phaseBannerSub = document.getElementById("phase-banner-sub");
    const cutinOverlay = document.getElementById("cutin-overlay");
    const cutinBanner = document.getElementById("cutin-banner");
    const cutinImg = document.getElementById("cutin-img");
    const cutinSpeaker = document.getElementById("cutin-speaker");
    const cutinSkill = document.getElementById("cutin-skill");
    const cutinLine = document.getElementById("cutin-line");
    const dialogueOverlay = document.getElementById("dialogue-overlay");
    const dlgBackdrop = document.getElementById("dlg-backdrop");
    const dlgLeft = document.getElementById("dlg-portrait-left");
    const dlgRight = document.getElementById("dlg-portrait-right");
    const dlgSpeaker = document.getElementById("dlg-speaker");
    const dlgText = document.getElementById("dlg-text");
    const btnDlgSkip = document.getElementById("btn-dlg-skip");
    const resultModal = document.getElementById("result-modal");
    const resultBackdrop = document.getElementById("result-backdrop");
    const resultTitle = document.getElementById("result-title");
    const statTurns = document.getElementById("stat-turns");
    const statMaxDmg = document.getElementById("stat-maxdmg");
    const statSquads = document.getElementById("stat-squads");
    const statBreaks = document.getElementById("stat-breaks");
    const btnRetry = document.getElementById("btn-retry");

    // ==================== Camera & Runtime State ====================
    const BASE_TILE_W = 66;
    const BASE_TILE_H = 33;
    const BASE_ELEV_H = 12;
    const MIN_ZOOM = 0.28;
    const MAX_ZOOM = 1.65;

    let difficulty = "standard";
    let battle = createInitialState(difficulty, "south");
    let flow = "dialogue"; // "dialogue" | "deploy" | "player" | "intercept" | "anim" | "enemy" | "result"
    let uiMode = "move";   // "move" | "menu" | "target" | "facing"
    let previewWaitCT = false;
    let deployEditMode = "place"; // "place" | "zone"
    let zoneBrushAction = "add";  // "add" | "erase" | "pan"
    let showExclusionZones = true;
    let speedMult = 1;
    let selectedUnitId = "shield";
    let inspectedUnitId = null;     // Any selected ally/enemy for bottom-left numeric HUD + silhouette + CTB highlight
    let spotlightUnitId = null;     // Extra pulsing beacon when selected via CTB ribbon
    let spotlightTimer = 0;
    let selectedSkillId = null;
    let selectedItemId = null;
    let reachableTiles = [];
    let directAttackTargets = [];   // Attackable living enemies in basic range
    let directAttackObstacles = []; // Attackable living destructible obstacles in basic range
    let skillTargetTiles = [];
    let hoverTile = null;
    let hoveredEntity = null;
    let pendingTarget = null;
    let pendingIntercept = null;    // { enemy, enemyPreCt, enemyPostSubCt, allies }
    let facingHoverDir = null;
    let isWalkingAnim = false;
    let unitVis = {};
    let popups = [];
    let vfx = [];
    let tileFlashes = [];
    let animQueue = [];
    let lastUnitBoxes = [];         // Screen sprite bboxes computed each frame for occlusion + hover hit-testing
    const propAlphaMap = new Map(); // Smooth dynamic wall/prop occlusion alpha interpolation
    let bannerTimer = 0, shakeTimer = 0, shakeMag = 0, dimLevel = 0, animTime = 0, hitStopTimer = 0;
    let lastFrameDt = 0.016;
    let reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const coarseMql = window.matchMedia("(pointer: coarse)");
    let pausedByVisibility = false, rafId = null, lastTs = 0;
    let mobileMinimapOpen = false;
    let lastDeployToolPosKey = "";
    let facingBeforeWait = "NE";

    let dlgScript = [], dlgIdx = 0, dlgCharCount = 0, dlgCharTimer = 0, dlgOnComplete = null;

    const view = { w: 1280, h: 800, dpr: 1 };
    const cam = { x: 0, y: 760, targetX: 0, targetY: 760, zoom: 0.90, targetZoom: 0.90, panLerp: false };
    const heldPanKeys = new Set();

    // Multi-touch pointer & pinch state
    const activePointers = new Map();
    let primaryPointerId = null;
    let isDraggingCam = false, dragStartX = 0, dragStartY = 0, camStartX = 0, camStartY = 0;
    let paintDragVal = null;
    let isPinching = false, pinchSuppressedTap = false;
    let pinchStartDist = 1, pinchStartZoom = 1, pinchWorldX = 0, pinchWorldY = 0;
    let miniDragging = false, miniPointerId = null;
    let lastCanvasTouchTapAt = 0, hexTouchOpenedAt = 0, hexSawOwnPointerDown = false;

    function isTouchConfirmMode(pointerType = "") {
      return pointerType === "touch" || pointerType === "pen" || coarseMql.matches;
    }

    function haptic(ms = 10) {
      if (!reducedMotion && typeof navigator !== "undefined" && typeof navigator.vibrate === "function") {
        try { navigator.vibrate(ms); } catch (_) {}
      }
    }

    function flashInvalidTile(gx, gy, color = "#f43f5e") {
      tileFlashes.push({ gx, gy, color, age: 0, life: 0.36 });
    }

    function syncMinimapDrawer() {
      minimapShell.classList.toggle("mobile-closed", !mobileMinimapOpen);
    }

    // ==================== Isometric Projection & 72x72 Camera ====================
    function worldIso(gx, gy, elev = 0) {
      return {
        x: (gx - gy) * (BASE_TILE_W / 2),
        y: (gx + gy - (GRID_SIZE - 1)) * (BASE_TILE_H / 2) - elev * BASE_ELEV_H,
      };
    }

    function isoToScreen(gx, gy, elev = 0) {
      const w = worldIso(gx, gy, elev);
      return {
        x: view.w / 2 + (w.x - cam.x) * cam.zoom,
        y: view.h / 2 + (w.y - cam.y) * cam.zoom,
      };
    }

    function clampCamera(x, y) {
      const maxX = GRID_SIZE * BASE_TILE_W * 0.48;
      const maxY = GRID_SIZE * BASE_TILE_H * 0.56;
      return {
        x: clamp(x, -maxX, maxX),
        y: clamp(y, -maxY - 90, maxY + 70),
      };
    }

    function focusCameraOnTile(gx, gy, instant = false) {
      const rx = Math.round(gx), ry = Math.round(gy);
      const elev = (inBounds(rx, ry) && !isVoidTile(rx, ry)) ? ELEV[ry][rx] : 0;
      const w = worldIso(gx, gy, elev);
      const cl = clampCamera(w.x, w.y);
      cam.targetX = cl.x; cam.targetY = cl.y;
      if (instant) { cam.x = cl.x; cam.y = cl.y; cam.panLerp = false; }
      else cam.panLerp = true;
    }

    function focusCameraOnZone(preset) {
      const centers = {
        south: [35.5, 62.5],
        west:  [18.5, 51.5],
        east:  [52.5, 51.5],
      };
      const c = centers[preset] || centers.south;
      focusCameraOnTile(c[0], c[1], false);
    }

    function setZoom(z) {
      cam.targetZoom = clamp(z, MIN_ZOOM, MAX_ZOOM);
    }

    function safeElevAt(gx, gy) {
      const rx = clamp(Math.round(gx), 0, GRID_SIZE - 1);
      const ry = clamp(Math.round(gy), 0, GRID_SIZE - 1);
      const e = ELEV[ry][rx];
      return e >= 0 ? e : 0;
    }

    function bilinearElev(gx, gy) {
      const x0 = clamp(Math.floor(gx), 0, GRID_SIZE - 1);
      const y0 = clamp(Math.floor(gy), 0, GRID_SIZE - 1);
      const x1 = Math.min(GRID_SIZE - 1, x0 + 1);
      const y1 = Math.min(GRID_SIZE - 1, y0 + 1);
      const tx = gx - x0, ty = gy - y0;
      const base = safeElevAt(gx, gy);
      const e00 = ELEV[y0][x0] >= 0 ? ELEV[y0][x0] : base;
      const e10 = ELEV[y0][x1] >= 0 ? ELEV[y0][x1] : base;
      const e01 = ELEV[y1][x0] >= 0 ? ELEV[y1][x0] : base;
      const e11 = ELEV[y1][x1] >= 0 ? ELEV[y1][x1] : base;
      return (e00 * (1 - tx) + e10 * tx) * (1 - ty) + (e01 * (1 - tx) + e11 * tx) * ty;
    }

    function pickTile(px, py, forgiving = false) {
      const hw = (BASE_TILE_W / 2) * cam.zoom;
      const hh = (BASE_TILE_H / 2) * cam.zoom;
      const wx = (px - view.w / 2) / cam.zoom + cam.x;
      const wy = (py - view.h / 2) / cam.zoom + cam.y;
      const approxSum = Math.round(wy / (BASE_TILE_H / 2) + (GRID_SIZE - 1));
      const approxDiff = Math.round(wx / (BASE_TILE_W / 2));
      const minSum = Math.max(0, approxSum - 6);
      const maxSum = Math.min((GRID_SIZE - 1) * 2, approxSum + 8);

      let nearest = null, nearestNorm = forgiving ? 1.24 : 0;
      for (let sum = maxSum; sum >= minSum; sum--) {
        const minGx = Math.max(0, Math.floor((sum + approxDiff) / 2) - 4);
        const maxGx = Math.min(GRID_SIZE - 1, Math.ceil((sum + approxDiff) / 2) + 4);
        for (let gx = minGx; gx <= maxGx; gx++) {
          const gy = sum - gx;
          if (gy < 0 || gy >= GRID_SIZE) continue;
          const elev = ELEV[gy][gx];
          if (elev < 0) continue; // Skip void chasm/moat tiles
          const c = isoToScreen(gx, gy, elev);
          const norm = Math.abs(px - c.x) / hw + Math.abs(py - c.y) / hh;
          if (norm <= 1.03) return { gx, gy };
          if (forgiving && norm < nearestNorm) {
            nearestNorm = norm;
            nearest = { gx, gy };
          }
        }
      }
      return nearest;
    }

    let flowBeforeMapEditor = "deploy";
    let mapPaintActive = false;
    let mapPaintLastKey = "";

    function pickTileIncludeVoid(px, py) {
      const hit = pickTile(px, py, false);
      if (hit) return hit;
      const wx = (px - view.w / 2) / cam.zoom + cam.x;
      const wy = (py - view.h / 2) / cam.zoom + cam.y;
      const sum = wy / (BASE_TILE_H / 2) + (GRID_SIZE - 1);
      const diff = wx / (BASE_TILE_W / 2);
      const gx = Math.round((sum + diff) / 2);
      const gy = Math.round((sum - diff) / 2);
      if (inBounds(gx, gy)) return { gx, gy };
      return null;
    }

    function pickSpriteUnitAt(px, py) {
      // Check frontmost rendered unit tight torso hit-boxes first (prevents wide front-row sprites from stealing back-row hover/clicks)
      for (let i = lastUnitBoxes.length - 1; i >= 0; i--) {
        const b = lastUnitBoxes[i];
        if (px >= b.hitX1 && px <= b.hitX2 && py >= b.hitY1 && py <= b.hitY2) {
          const u = getUnitById(battle, b.id);
          if (u && u.hp > 0 && u.placed && !u.retired) return u;
        }
      }
      return null;
    }

    // Unified tile + sprite-torso picker shared by handleCanvasTap and mouse hover:
    // 1) Explicit foot-diamond hit on an occupied unit or living obstacle is authoritative.
    // 2) Otherwise, hitting a unit's tight torso hit-box resolves to that unit's tile even if an empty/reachable tile lies behind it.
    // 3) Otherwise, falls back to the ground tile under the cursor.
    function resolvePointerTile(px, py, forgiving = false) {
      const tile = pickTile(px, py, forgiving);
      if (tile) {
        const tileUnit = getUnitAt(battle, tile.gx, tile.gy);
        if (tileUnit) return { gx: tile.gx, gy: tile.gy, unit: tileUnit, obstacle: null };
        const tileObs = getObstacleAt(battle, tile.gx, tile.gy, false);
        if (tileObs) return { gx: tile.gx, gy: tile.gy, unit: null, obstacle: tileObs };
      }
      const torsoUnit = pickSpriteUnitAt(px, py);
      if (torsoUnit) {
        return { gx: torsoUnit.gx, gy: torsoUnit.gy, unit: torsoUnit, obstacle: null };
      }
      return tile ? { gx: tile.gx, gy: tile.gy, unit: null, obstacle: null } : null;
    }

    // ==================== Active Unit & Action Helpers ====================
    function getActiveUnit() {
      if (flow === "deploy" || flow === "dialogue") return getUnitById(battle, selectedUnitId);
      const u = getUnitById(battle, battle.activeUnitId || selectedUnitId);
      return (u && u.hp > 0 && u.placed && !u.retired) ? u : null;
    }

    function getSelectedHudUnit() {
      if (inspectedUnitId) {
        const insp = getUnitById(battle, inspectedUnitId);
        if (insp && (flow === "deploy" || (insp.hp > 0 && insp.placed && !insp.retired))) return insp;
      }
      return getActiveUnit();
    }

    function getSelectedAction() {
      const u = getActiveUnit();
      if (!u) return null;
      if (selectedItemId) return PARTY_ITEMS.find((it) => it.id === selectedItemId) || null;
      if (selectedSkillId) return (u.skills || []).find((s) => s.id === selectedSkillId) || null;
      return null;
    }

    function canAffordAnyAction(u) {
      if (!u || u.hp <= 0) return false;
      if (u.skills && u.skills.some((sk) => canUseSkill(u, sk))) return true;
      if (canPerformGuardStance(u)) return true;
      if (u.team === "ally" && PARTY_ITEMS.some((it) => (battle.items[it.id] || 0) > 0 && (u.ap || 0) >= it.apCost)) return true;
      return false;
    }

    function ensureUnitVis(u) {
      if (!unitVis[u.id]) {
        unitVis[u.id] = { rgx: u.gx, rgy: u.gy, offsetY: 0, scaleX: 1, scaleY: 1, flashTimer: 0, lungeX: 0, lungeY: 0, pose: "idle", poseTimer: 0 };
      }
      return unitVis[u.id];
    }

    function syncAllVisPositions() {
      for (const u of battle.units) {
        const v = ensureUnitVis(u);
        v.rgx = u.gx; v.rgy = u.gy;
      }
    }

    function dismissPhaseBanner() {
      if (bannerTimer > 0) {
        bannerTimer = 0;
        phaseBanner.classList.add("phase-banner-hidden");
      }
    }

    function showBanner(text, sub = "", dur = 0.95) {
      phaseBannerText.textContent = text;
      phaseBannerSub.textContent = sub;
      phaseBannerSub.classList.toggle("hidden", !sub);
      phaseBanner.classList.remove("phase-banner-hidden");
      bannerTimer = dur;
    }

    function addPopup(gx, gy, text, color = "#ffffff", big = false, ox = 0, oy = -58) {
      const rx = Math.round(gx), ry = Math.round(gy);
      if (!inBounds(rx, ry)) return;
      const w = worldIso(gx, gy, safeElevAt(rx, ry));
      popups.push({ wx: w.x + ox, wy: w.y + oy, text, color, age: 0, life: big ? 1.3 : 0.96, big });
    }

    function triggerShake(mag, dur = 0.15) {
      if (reducedMotion) return;
      shakeMag = Math.max(shakeMag, mag); shakeTimer = Math.max(shakeTimer, dur);
    }

    function setUnitPose(unitId, pose, dur = 0.28) {
      const u = getUnitById(battle, unitId); if (!u) return;
      const v = ensureUnitVis(u); v.pose = pose; v.poseTimer = dur;
    }

    // ==================== Instantiate Modular v9 UI Controller ====================
    const ui = window.createV9UIController({
      defs: {
        AFFINITY_DEFS,
        ARMOR_DEFS,
        CLASS_DEFS,
        TRAIT_DEFS,
        EQUIP_DEFS,
        POTION_ITEMS,
        TOOL_ITEMS,
        STATUS_ICONS: PACK_STATUS_ICONS,
        SKILL_ICONS: PACK_SKILL_ICONS,
      },
      playSfx: (kind, ...args) => {
        sfx.unlock();
        if (kind === "tick") sfx.playTick(...args);
      },
      haptic,
      getPortraitSrc: resolvePortraitUrl,
      getSkillIconSrc: (sk) => (sk && PACK_SKILL_ICONS[sk.id]) || "",
      getState: () => battle,
      getFlow: () => flow,
      getActiveUnit,
      getSelectedUnit: getSelectedHudUnit,
      getInspectedUnitId: () => inspectedUnitId,
      getView: () => ({ w: view.w, h: view.h, zoom: cam.zoom }),
      getElev: (gx, gy) => safeElevAt(gx, gy),
      isoToScreen,
      clampRadialMenuCenter,
      canUseSkill,
      getDirectAttackTargets: () => [...directAttackTargets, ...directAttackObstacles],
      computeTurnEndCTRefund,
      isPhalanxShielded,
      getConditionBand,
      computeDerivedProfile: computeUnitDerivedProfile,
      onSelectAction: (action) => enterActionTargeting(action),
      onGuardStance: () => executeGuardStance(),
      onWaitFacing: () => enterFacingSelection(),
      onPreviewWaitCT: (active) => {
        previewWaitCT = Boolean(active);
        refreshCTBRibbon();
      },
      onSelectUnit: (unitId, focusCam) => selectUnitForHud(unitId, focusCam, true),
      onCTBSwap: (unitId) => handleAllyCTBSwapUI(unitId),
      onCTBIntercept: (unitId) => resolveEnemyIntercept(unitId),
      onSelectDeployUnit: (unitId, focusCam) => {
        deployEditMode = "place";
        selectDeployUnit(unitId, focusCam);
      },
      onFocusTile: (gx, gy) => focusCameraOnTile(gx, gy, false),
      onHexStateChange: (isOpen) => {
        if (isOpen) {
          if (performance.now() - lastCanvasTouchTapAt < 120) {
            hexTouchOpenedAt = performance.now();
            hexSawOwnPointerDown = false;
          }
          dismissPhaseBanner();
          uiMode = "menu";
          selectedSkillId = null;
          selectedItemId = null;
          pendingTarget = null;
          facingHoverDir = null;
          recomputeHighlights();
        } else if (uiMode === "menu") {
          uiMode = "move";
          recomputeHighlights();
        }
        updateCanvasCursor();
        updateForecast();
      },
      onDetailModalChange: () => {
        ui.hideHoverTag();
        updateCanvasCursor();
      },
    });

    // ==================== Instantiate v10 Cloud & Studio Controllers ====================
    const cloud = typeof window.createCloudV10Client === "function"
      ? window.createCloudV10Client()
      : null;

    function enterMapEditorMode() {
      if (flow !== "map_editor") {
        flowBeforeMapEditor = (flow === "dialogue" || flow === "result") ? "deploy" : flow;
      }
      dialogueOverlay.classList.add("dialogue-hidden", "pointer-events-none");
      dialogueOverlay.classList.remove("pointer-events-auto");
      dlgOnComplete = null;
      resultModal.classList.add("hidden");
      deployTray.classList.add("hidden");
      deployUnitTools.classList.add("cmd-hidden");
      ui.closeHexMenu();
      ui.hideHoverTag();
      if (ui.isDetailModalOpen()) ui.closeDetailModal();
      flow = "map_editor";
      uiMode = "move";
      reachableTiles = []; directAttackTargets = []; directAttackObstacles = []; skillTargetTiles = [];
      pendingTarget = null; pendingIntercept = null;
      updateHUD();
      studio?.syncMapEditorStatus();
    }

    function startCustomMapDeploy() {
      dialogueOverlay.classList.add("dialogue-hidden", "pointer-events-none");
      dialogueOverlay.classList.remove("pointer-events-auto");
      dlgOnComplete = null;
      resultModal.classList.add("hidden");
      battle.phase = "deploy";
      battle.turn = 1;
      battle.turnCount = 0;
      battle.activeUnitId = null;
      battle.smokeZones = [];
      battle.telegraph = null;
      battle.bossAwakened = false;
      battle.obstacles = ENG.createInitialObstacles();
      for (const b of Object.values(battle.battalions || {})) {
        b.alerted = false; b.cleared = false; b.commanderDefeated = false;
      }
      for (const s of Object.values(battle.squads || {})) {
        s.alerted = false; s.cleared = false;
      }
      for (const u of battle.units) {
        u.hp = u.maxHp;
        u.retired = false;
        u.deathCount = 0;
        u.respawnTurnsLeft = 0;
        u.moved = false;
        u.acted = false;
        if (u.team === "ally") {
          u.placed = false; u.gx = -1; u.gy = -1;
        }
      }
      if (!battle.deployZone || battle.deployZone.size === 0) {
        battle.deployZone = buildZonePreset("south");
      }
      initVisuals();
      rebakeMinimapBase();
      enterDeployPhase();
      autoFillDeployment(battle);
      syncAllVisPositions();
      updateHUD();
    }

    function exitMapEditorMode(playImmediately = false) {
      mapPaintActive = false;
      mapPaintLastKey = "";
      if (playImmediately) {
        startCustomMapDeploy();
        studio?.syncMapEditorStatus();
        return;
      }
      const nextFlow = flowBeforeMapEditor || "deploy";
      if (nextFlow === "deploy" || battle.phase === "deploy") {
        enterDeployPhase();
      } else {
        flow = nextFlow;
        recomputeHighlights();
        updateHUD();
      }
      studio?.syncMapEditorStatus();
    }

    function restoreBattleState(newState) {
      if (!newState) return;
      dialogueOverlay.classList.add("dialogue-hidden", "pointer-events-none");
      dialogueOverlay.classList.remove("pointer-events-auto");
      dlgOnComplete = null;
      cutinBanner.classList.remove("active");
      cutinOverlay.classList.add("hidden");
      resultModal.classList.add("hidden");
      deployTray.classList.add("hidden");
      deployUnitTools.classList.add("cmd-hidden");
      if (ui.isDetailModalOpen()) ui.closeDetailModal();

      difficulty = newState.difficulty === "tactical" ? "tactical" : "standard";
      battle = newState;
      initVisuals();
      rebakeMinimapBase();
      syncAllVisPositions();

      if (battle.phase === "deploy") {
        enterDeployPhase();
      } else if (battle.phase === "result") {
        const outcome = checkBattleOutcome(battle);
        triggerOutcome(outcome === "victory" ? "victory" : "defeat");
      } else {
        const active = getUnitById(battle, battle.activeUnitId)
          || getLivingUnits(battle, "ally")[0]
          || getLivingUnits(battle)[0];
        if (active && active.team === "ally" && active.hp > 0 && active.placed) {
          battle.activeUnitId = active.id;
          selectedUnitId = active.id;
          flow = "player";
          battle.phase = "player";
          uiMode = "move";
          if (!active.moveAnchor) {
            active.moveAnchor = { gx: active.gx, gy: active.gy, mvAtAnchor: active.mv, spentFromAnchor: 0 };
          }
          focusCameraOnTile(active.gx, active.gy, true);
          recomputeHighlights();
          updateHUD();
        } else {
          startNextCTBTurn();
        }
      }
      studio?.syncMapEditorStatus();
    }

    const studio = typeof window.createStudioUIController === "function"
      ? window.createStudioUIController({
          engine: ENG,
          cloud,
          getState: () => battle,
          getFlow: () => flow,
          getSelectedHudUnit,
          resolvePortraitUrl,
          resolvePropUrl,
          playSfx: (kind, ...args) => {
            sfx.unlock();
            if (kind === "tick") sfx.playTick(...args);
          },
          haptic,
          rebakeMinimap: rebakeMinimapBase,
          syncAllVisPositions,
          updateHUD,
          closeDetailModal: () => ui.closeDetailModal(),
          enterMapEditor: enterMapEditorMode,
          exitMapEditor: exitMapEditorMode,
          startCustomMapDeploy,
          restoreBattleState,
        })
      : null;

    function selectUnitForHud(unitId, panTo = false, fromCTB = false) {
      const u = getUnitById(battle, unitId);
      if (!u) return;
      if (flow !== "deploy" && (u.hp <= 0 || !u.placed || u.retired)) return;
      const act = getActiveUnit();
      if (!act || act.id !== unitId) ui.closeHexMenu();
      inspectedUnitId = unitId;
      if (fromCTB || u.team === "enemy") {
        spotlightUnitId = unitId;
        spotlightTimer = fromCTB ? 2.8 : 1.6;
      }
      if (panTo && u.placed) focusCameraOnTile(u.gx, u.gy, false);
      updateHUD();
    }

    function clearInspectedUnit() {
      if (!inspectedUnitId) return;
      inspectedUnitId = null;
      spotlightUnitId = null;
      spotlightTimer = 0;
      updateHUD();
    }

    function selectDeployUnit(id, panTo = false) {
      const u = getUnitById(battle, id);
      if (!u) return;
      selectedUnitId = id;
      if (panTo && u.placed) focusCameraOnTile(u.gx, u.gy, false);
      updateHUD();
    }

    // ==================== Dynamic Weapon-Matched Cursor & Hover Nameplate ====================
    function isValidActionTarget(u, act, gx, gy) {
      if (!skillTargetTiles.some((t) => t.gx === gx && t.gy === gy)) return false;
      if (act.createSmoke) return true;
      const isSelf = act.minRange === 0 && act.maxRange === 0;
      if (isSelf) return gx === u.gx && gy === u.gy;
      const target = getUnitAt(battle, gx, gy);
      if (act.type === "heal" || act.type === "item") return Boolean(target && target.team === "ally");
      const canHitObs = !["heal", "buff", "aegis", "item"].includes(act.type) && !act.createSmoke;
      const obs = canHitObs ? getObstacleAt(battle, gx, gy, false) : null;
      if (act.aoe === "single") {
        return Boolean((target && target.team === "enemy") || obs);
      }
      return true;
    }

    function updateCanvasCursor() {
      const u = getActiveUnit();
      const act = uiMode === "target" ? getSelectedAction() : null;
      const ht = hoverTile;

      let isInterceptAlly = false;
      if (flow === "intercept" && ht && pendingIntercept) {
        const occ = getUnitAt(battle, ht.gx, ht.gy);
        isInterceptAlly = Boolean(occ && pendingIntercept.allies.some((a) => a.id === occ.id));
      }

      const hoveredObstacle = ht ? getObstacleAt(battle, ht.gx, ht.gy, false) : null;
      const isValidTarget = Boolean(flow === "player" && u && act && ht && isValidActionTarget(u, act, ht.gx, ht.gy));
      const isDirectAttackObstacle = Boolean(ht && directAttackObstacles.some((o) => o.gx === ht.gx && o.gy === ht.gy));
      const isDirectAttackEnemy = Boolean(ht && directAttackTargets.some((e) => e.gx === ht.gx && e.gy === ht.gy));

      let isSwappableAlly = false;
      if (flow === "player" && u && u.team === "ally" && ht && (uiMode === "move" || uiMode === "menu")) {
        const occ = getUnitAt(battle, ht.gx, ht.gy);
        if (occ && occ.team === "ally" && occ.id !== u.id) {
          isSwappableAlly = getNearTieSwappableAllies(u, battle, 12).some((a) => a.id === occ.id);
        }
      }

      const reachObj = ht ? reachableTiles.find((t) => t.gx === ht.gx && t.gy === ht.gy) : null;

      const mode = ui.resolveCursorKey({
        isDraggingCam,
        isWalkingAnim,
        flow,
        activeUnit: u,
        uiMode,
        selectedAction: act,
        isValidTarget,
        hoveredObstacle,
        canHitHoveredObstacle: isDirectAttackObstacle || isValidTarget,
        isDirectAttackObstacle,
        isDirectAttackEnemy,
        isSwappableAlly,
        isBacktrackTile: Boolean(reachObj && reachObj.isBacktrack),
        isReachableTile: Boolean(reachObj),
        isInterceptAlly,
      });

      ui.applyCanvasCursor(canvas, mode);
    }

    function updateHoverNameplate(px, py) {
      if (isDraggingCam || isPinching || flow === "dialogue" || flow === "result" || flow === "map_editor" || ui.isDetailModalOpen() || (studio && studio.isAnyModalOpen())) {
        hoveredEntity = null;
        ui.hideHoverTag();
        return;
      }

      let target = null;
      if (hoverTile) {
        target = getUnitAt(battle, hoverTile.gx, hoverTile.gy)
          || getObstacleAt(battle, hoverTile.gx, hoverTile.gy, false);
      }
      if (!target && typeof px === "number" && typeof py === "number") {
        target = pickSpriteUnitAt(px, py);
      }

      hoveredEntity = target;
      if (!target) {
        ui.hideHoverTag();
        return;
      }

      const isObs = !target.team;
      const gx = isObs ? target.gx : ensureUnitVis(target).rgx;
      const gy = isObs ? target.gy : ensureUnitVis(target).rgy;
      const elev = isObs ? safeElevAt(gx, gy) : bilinearElev(gx, gy);
      const sc = isoToScreen(gx, gy, elev);

      let tagY = sc.y - 68 * cam.zoom;
      if (!isObs) {
        const box = lastUnitBoxes.find((b) => b.id === target.id);
        if (box) tagY = box.y1 - 18;
      } else {
        tagY = sc.y - BASE_TILE_W * 1.12 * cam.zoom;
      }

      ui.updateHoverTag(isObs ? { ...target, isObstacle: true } : target, sc.x, tagY);
    }

    // ==================== Visual Init & Resize ====================
    function initVisuals() {
      unitVis = {};
      for (const u of battle.units) ensureUnitVis(u);
      popups = []; vfx = []; tileFlashes = []; animQueue = [];
      lastUnitBoxes = [];
      propAlphaMap.clear();
      selectedSkillId = null; selectedItemId = null;
      inspectedUnitId = null; spotlightUnitId = null; spotlightTimer = 0;
      reachableTiles = []; directAttackTargets = []; directAttackObstacles = []; skillTargetTiles = [];
      hoverTile = null; hoveredEntity = null; pendingTarget = null; pendingIntercept = null; facingHoverDir = null;
      uiMode = "move"; previewWaitCT = false; isWalkingAnim = false;
      bannerTimer = 0; shakeTimer = 0; dimLevel = 0; hitStopTimer = 0;
      ui.closeHexMenu();
      ui.hideSkillTooltip(true);
      ui.hideHoverTag();
      ui.applyCanvasCursor(canvas, "grab");
      sfx.setIntense(false);
    }

    function resizeCanvas() {
      const rect = canvas.getBoundingClientRect();
      if (rect.width < 10 || rect.height < 10) return;
      view.dpr = Math.min(window.devicePixelRatio || 1, 2);
      view.w = rect.width; view.h = rect.height;
      canvas.width = Math.round(rect.width * view.dpr);
      canvas.height = Math.round(rect.height * view.dpr);
      lastDeployToolPosKey = "";
      positionFloatingOverlays();
      draw();
    }

    // ==================== Dialogue ====================
    function startDialogue(script, onComplete) {
      dlgScript = script; dlgIdx = 0; dlgCharCount = 0; dlgCharTimer = 0; dlgOnComplete = onComplete;
      flow = "dialogue"; uiMode = "move"; pendingTarget = null; pendingIntercept = null;
      inspectedUnitId = null; spotlightUnitId = null; spotlightTimer = 0;
      ui.closeHexMenu();
      ui.hideHoverTag();
      deployTray.classList.add("hidden");
      if (dlgBackdrop) {
        const useThrone = script === DIALOGUES.bossPhase2 || script === DIALOGUES.victory;
        dlgBackdrop.src = useThrone ? PACK_BACKDROPS.throne : PACK_BACKDROPS.fortress;
        dlgBackdrop.classList.remove("hidden");
      }
      dialogueOverlay.classList.remove("dialogue-hidden", "pointer-events-none");
      dialogueOverlay.classList.add("pointer-events-auto");
      renderDialogueLine();
      updateHUD();
    }

    function renderDialogueLine() {
      const line = dlgScript[dlgIdx]; if (!line) return;
      dlgLeft.src = resolvePortraitUrl(line.left);
      dlgRight.src = resolvePortraitUrl(line.right);
      dlgLeft.className = `w-24 sm:w-40 h-auto max-h-[155px] sm:max-h-[240px] object-contain object-bottom tac-chamfer shadow-2xl border border-[#f2c94c]/35 bg-[#0e1522] ${line.active === "left" ? "portrait-active" : "portrait-inactive"}`;
      dlgRight.className = `w-24 sm:w-40 h-auto max-h-[155px] sm:max-h-[240px] object-contain object-bottom tac-chamfer shadow-2xl border border-[#f2c94c]/35 bg-[#0e1522] ${line.active === "right" ? "portrait-active" : "portrait-inactive"}`;
      dlgSpeaker.textContent = line.speaker;
      dlgText.textContent = line.text.slice(0, dlgCharCount);
    }

    function advanceDialogue() {
      if (flow !== "dialogue") return;
      sfx.unlock();
      const line = dlgScript[dlgIdx];
      if (line && dlgCharCount < line.text.length) {
        dlgCharCount = line.text.length;
        dlgText.textContent = line.text;
        return;
      }
      sfx.playTick(540, 0.04, 0.04);
      dlgIdx++;
      if (dlgIdx >= dlgScript.length) finishDialogue();
      else { dlgCharCount = 0; dlgCharTimer = 0; renderDialogueLine(); }
    }

    function finishDialogue() {
      dialogueOverlay.classList.add("dialogue-hidden", "pointer-events-none");
      dialogueOverlay.classList.remove("pointer-events-auto");
      const cb = dlgOnComplete; dlgOnComplete = null;
      if (cb) cb();
    }

    // ==================== Deploy Phase (9 Playable Heroes) ====================
    function enterDeployPhase() {
      flow = "deploy"; battle.phase = "deploy"; deployEditMode = "place"; zoneBrushAction = "add";
      uiMode = "move"; pendingTarget = null; pendingIntercept = null;
      inspectedUnitId = null; spotlightUnitId = null; spotlightTimer = 0;
      ui.closeHexMenu();
      ui.hideHoverTag();
      mobileMinimapOpen = false; syncMinimapDrawer();
      deployTray.classList.remove("hidden");
      selectedUnitId = "shield"; selectedSkillId = null; selectedItemId = null;
      reachableTiles = []; directAttackTargets = []; directAttackObstacles = []; skillTargetTiles = [];
      focusCameraOnZone(battle.zonePreset);
      updateHUD();
    }

    function startBattleFromDeploy() {
      const totalHeroes = getAllAllies(battle).length;
      const placedAllies = getLivingUnits(battle, "ally");
      if (placedAllies.length < totalHeroes) {
        sfx.playTick(240, 0.08, 0.06);
        return;
      }
      sfx.unlock(); sfx.playTick(760, 0.06, 0.07); haptic(18);
      deployTray.classList.add("hidden");
      deployEditMode = "place";
      pendingTarget = null; pendingIntercept = null; uiMode = "move";
      inspectedUnitId = null; spotlightUnitId = null; spotlightTimer = 0;
      ui.closeHexMenu();
      mobileMinimapOpen = false; syncMinimapDrawer();

      const alertRes = checkCommandAlerts(battle);
      if (alertRes.battalions.length > 0) {
        sfx.playAlertHorn();
        showBanner("전투 개시", `${alertRes.battalions[0].name} 동원`, 1.05);
      } else if (alertRes.squads.length > 0) {
        sfx.playAlertHorn();
        showBanner("전투 개시", alertRes.squads[0].name, 0.95);
      } else {
        showBanner("전투 개시", "흑성 대요새 진격", 0.9);
      }
      startNextCTBTurn();
    }

    // ==================== Hero Respawn Presentation ====================
    function presentRespawnedHeroes(respawnedList) {
      if (!Array.isArray(respawnedList) || respawnedList.length === 0) return;
      sfx.playHeal();
      const names = [];
      for (const r of respawnedList) {
        const u = r.unit;
        if (!u) continue;
        names.push(u.name);
        const v = ensureUnitVis(u);
        v.rgx = u.gx; v.rgy = u.gy; v.offsetY = 0; v.pose = "idle"; v.flashTimer = 0.16;
        spawnRespawnBeamVFX(r.gx, r.gy);
        addPopup(r.gx, r.gy, "전선 복귀!", "#fde047", true, 0, -84);
      }
      if (names.length > 0) {
        showBanner("전선 복귀!", `${names.join(" · ")} 본진 합류`, 1.15);
      }
      ui.renderRespawnStrip();
    }

    // ==================== CTB Turn Engine ====================
    function startNextCTBTurn() {
      const outcome = checkBattleOutcome(battle);
      if (outcome !== "ongoing") { triggerOutcome(outcome); return; }

      const actor = advanceCTBToNextActor(battle);
      if (battle.lastRespawned && battle.lastRespawned.length > 0) {
        presentRespawnedHeroes(battle.lastRespawned);
      }
      if (!actor) { triggerOutcome("defeat"); return; }

      selectedUnitId = actor.id;
      inspectedUnitId = null;
      spotlightUnitId = null;
      spotlightTimer = 0;
      selectedSkillId = null;
      selectedItemId = null;
      pendingTarget = null;
      pendingIntercept = null;
      ui.closeHexMenu();
      previewWaitCT = false;
      facingHoverDir = null;

      // Enemy Initiative Intercept Check (<= 8 CT gap)
      if (actor.team === "enemy" && actor.brokenTurns <= 0) {
        const interceptors = getInterceptableAlliesForEnemy(actor, battle, battle.turnStartPreCt, 8);
        if (interceptors.length > 0) {
          const postSubCt = actor.ct;
          actor.ct = battle.turnStartPreCt;
          pendingIntercept = { enemy: actor, enemyPreCt: battle.turnStartPreCt, enemyPostSubCt: postSubCt, allies: interceptors };
          flow = "intercept";
          reachableTiles = []; directAttackTargets = []; directAttackObstacles = []; skillTargetTiles = [];
          focusCameraOnTile(actor.gx, actor.gy, false);
          sfx.playTick(760, 0.05, 0.05);
          updateHUD();
          return;
        }
      }

      const turnInfo = beginUnitTurn(actor, battle);

      if (shouldAwakenBoss(battle)) {
        battle.bossAwakened = true; sfx.setIntense(true);
        const boss = getUnitById(battle, "boss");
        if (boss) focusCameraOnTile(boss.gx, boss.gy, false);
        startDialogue(DIALOGUES.bossPhase2, () => enterActorTurn(actor, turnInfo));
        return;
      }

      enterActorTurn(actor, turnInfo);
    }

    function resolveEnemyIntercept(chosenAllyId = null) {
      if (flow !== "intercept" || !pendingIntercept) return;
      const { enemy, enemyPreCt, enemyPostSubCt, allies } = pendingIntercept;
      pendingIntercept = null;

      if (chosenAllyId) {
        const ally = allies.find((a) => a.id === chosenAllyId);
        if (ally) {
          const res = performEnemyIntercept(battle, enemy, ally, enemyPreCt);
          if (res) {
            selectedUnitId = ally.id;
            inspectedUnitId = null;
            sfx.playTick(840, 0.055, 0.06); haptic(14);
            addPopup(ally.gx, ally.gy, "⚡ 선공! (피로)", "#f59e0b", true, 0, -84);
            enterActorTurn(ally, res.turnInfo);
            return;
          }
        }
      }

      enemy.ct = enemyPostSubCt;
      battle.activeUnitId = enemy.id;
      battle.phase = "enemy";
      const turnInfo = beginUnitTurn(enemy, battle);
      enterActorTurn(enemy, turnInfo);
    }

    function handleAllyCTBSwapUI(targetAllyId) {
      if (flow !== "player") return false;
      const res = performAllyCTBSwap(battle, targetAllyId);
      if (!res) return false;
      selectedUnitId = res.nextActor.id;
      inspectedUnitId = null;
      selectedSkillId = null; selectedItemId = null; pendingTarget = null;
      ui.closeHexMenu();
      uiMode = "move"; previewWaitCT = false; facingHoverDir = null;
      sfx.playTick(780, 0.05, 0.05); haptic(10);
      addPopup(res.nextActor.gx, res.nextActor.gy, "⇄ 순서 교대", "#34d399", false, 0, -78);
      enterActorTurn(res.nextActor, res.turnInfo);
      return true;
    }

    function enterActorTurn(actor, turnInfo = null) {
      if (!actor || actor.hp <= 0 || !actor.placed) { startNextCTBTurn(); return; }
      if (ctbStrip) ctbStrip.scrollLeft = 0;
      focusCameraOnTile(actor.gx, actor.gy, false);

      if (turnInfo && turnInfo.regenHeal > 0) {
        sfx.playHeal();
        spawnHealVFX(actor.gx, actor.gy, "#34d399");
        addPopup(actor.gx, actor.gy, `+${turnInfo.regenHeal} 재생`, "#34d399", false, 0, -86);
      }
      if (turnInfo && turnInfo.burnDmg > 0) {
        setUnitPose(actor.id, "hit", 0.22);
        addPopup(actor.gx, actor.gy, `-${turnInfo.burnDmg} 화상`, "#fb923c", false, 0, -98);
      }

      if (actor.brokenTurns > 0) {
        flow = "anim"; reachableTiles = []; directAttackTargets = []; directAttackObstacles = []; skillTargetTiles = [];
        addPopup(actor.gx, actor.gy, "경직!", "#38bdf8", true, 0, -72);
        finishUnitTurn(actor, battle);
        updateHUD();
        enqueue({
          dur: 0.36, elapsed: 0,
          step(dt, t, task) {
            if (task.elapsed >= task.dur && !task._done) {
              task._done = true;
              startNextCTBTurn();
            }
          },
        });
        return;
      }

      if (actor.team === "ally") {
        flow = "player"; battle.phase = "player"; uiMode = "move";
        recomputeHighlights();
        updateHUD();
        studio?.triggerAutoSave("turn_start");
      } else {
        flow = "enemy"; battle.phase = "enemy"; uiMode = "move";
        reachableTiles = []; directAttackTargets = []; directAttackObstacles = []; skillTargetTiles = [];
        updateHUD();
        runEnemyCTBTurn(actor);
      }
    }

    function resumeActiveAllyTurn(actor) {
      const outcome = checkBattleOutcome(battle);
      if (outcome !== "ongoing") { triggerOutcome(outcome); return; }
      if (!actor || actor.hp <= 0 || !actor.placed) { startNextCTBTurn(); return; }

      flow = "player"; battle.phase = "player";
      selectedSkillId = null; selectedItemId = null; pendingTarget = null;
      ui.closeHexMenu();
      facingHoverDir = null; previewWaitCT = false;

      if (actor.mv >= 7 || canAffordAnyAction(actor)) {
        uiMode = "move";
        recomputeHighlights();
        updateHUD();
        studio?.triggerAutoSave("action");
      } else {
        enterFacingSelection();
      }
    }

    // ==================== Action Targeting, Guard Stance (6th Hex), & Facing ====================
    function enterActionTargeting(action) {
      const u = getActiveUnit();
      if (flow !== "player" || !u || !action) return;
      dismissPhaseBanner();
      ui.closeHexMenu();
      if (action.type === "item" || action.type === "tool") {
        selectedItemId = action.id;
        selectedSkillId = null;
      } else {
        selectedSkillId = action.id;
        selectedItemId = null;
      }
      uiMode = "target";
      pendingTarget = null;
      facingHoverDir = null;
      previewWaitCT = false;
      recomputeHighlights();
      if (action.minRange === 0 && action.maxRange === 0) {
        pendingTarget = { gx: u.gx, gy: u.gy };
        hoverTile = { gx: u.gx, gy: u.gy };
      }
      updateHUD();
    }

    function executeGuardStance() {
      const u = getActiveUnit();
      if (flow !== "player" || !u || u.team !== "ally") return;
      if (!canPerformGuardStance(u)) {
        sfx.playTick(220, 0.07, 0.05);
        addPopup(u.gx, u.gy, "AP 부족 (12+)", "#f43f5e", false, 0, -76);
        return;
      }
      const res = performGuardStance(u, battle, null);
      if (!res || !res.ok) return;

      ui.closeHexMenu();
      selectedSkillId = null; selectedItemId = null; pendingTarget = null;
      uiMode = "move"; facingHoverDir = null; previewWaitCT = false;
      sfx.playGuard(); haptic(12);
      spawnGuardVFX(u.gx, u.gy);
      addPopup(u.gx, u.gy, "방어 태세!", "#38bdf8", true, 0, -78);
      if (res.ctBonus > 0) addPopup(u.gx, u.gy, `+${res.ctBonus} CT`, "#fde047", false, 0, -100);

      flow = "anim";
      reachableTiles = []; directAttackTargets = []; directAttackObstacles = []; skillTargetTiles = [];
      updateHUD();
      enqueue({
        dur: 0.28, elapsed: 0,
        step(dt, t, task) {
          if (task.elapsed >= task.dur && !task._done) {
            task._done = true;
            startNextCTBTurn();
          }
        },
      });
    }

    function enterFacingSelection() {
      const u = getActiveUnit();
      if (flow !== "player" || !u || u.team !== "ally" || !u.placed) return;
      dismissPhaseBanner();
      ui.closeHexMenu();
      facingBeforeWait = u.facing;
      uiMode = "facing";
      selectedSkillId = null;
      selectedItemId = null;
      pendingTarget = null;
      previewWaitCT = true;
      facingHoverDir = u.facing;
      recomputeHighlights();
      updateHUD();
    }

    function cancelFacingSelection() {
      const u = getActiveUnit();
      if (u && facingBeforeWait) u.facing = facingBeforeWait;
      facingHoverDir = null;
      previewWaitCT = false;
      uiMode = "move";
      recomputeHighlights();
      ui.openHexMenu("root");
      updateHUD();
    }

    function commitWaitWithFacing(dir) {
      const u = getActiveUnit();
      if (flow !== "player" || !u || u.team !== "ally") return;
      const res = finishUnitTurn(u, battle, dir);
      selectedSkillId = null; selectedItemId = null; pendingTarget = null;
      ui.closeHexMenu();
      uiMode = "move"; facingHoverDir = null; previewWaitCT = false;
      sfx.playTick(520, 0.05, 0.05); haptic(10);

      if (res.ctBonus > 0) addPopup(u.gx, u.gy, `+${res.ctBonus} CT ⏩`, "#38bdf8", false, 0, -76);
      if (res.fatigueDelta <= -5) addPopup(u.gx, u.gy, "피로", "#f97316", false, 0, -96);
      else if (res.fatigueDelta >= 5) addPopup(u.gx, u.gy, `활력 +${res.fatigueDelta}`, "#34d399", false, 0, -96);

      flow = "anim"; reachableTiles = []; directAttackTargets = []; directAttackObstacles = []; skillTargetTiles = [];
      updateHUD();
      enqueue({
        dur: 0.16, elapsed: 0,
        step(dt, t, task) {
          if (task.elapsed >= task.dur && !task._done) {
            task._done = true;
            startNextCTBTurn();
          }
        },
      });
    }

    function recomputeHighlights() {
      reachableTiles = [];
      directAttackTargets = [];
      directAttackObstacles = [];
      skillTargetTiles = [];
      const u = getActiveUnit();
      if (flow !== "player" || !u || u.team !== "ally" || !u.placed) return;
      if (uiMode === "target") {
        const act = getSelectedAction();
        if (act) skillTargetTiles = getSkillTargetTiles(u, act, null, battle);
      } else if (uiMode === "move" || uiMode === "menu") {
        reachableTiles = getReachableTiles(u, battle);
        const basic = u.skills && u.skills[0];
        if (basic && canUseSkill(u, basic)) {
          for (const t of getSkillTargetTiles(u, basic, null, battle)) {
            const enemy = getUnitAt(battle, t.gx, t.gy);
            if (enemy && enemy.team === "enemy") {
              directAttackTargets.push(enemy);
            } else {
              const obs = getObstacleAt(battle, t.gx, t.gy, false);
              if (obs) directAttackObstacles.push(obs);
            }
          }
        }
      }
    }

    // ==================== HUD Sync & Forecast ====================
    function refreshCTBRibbon() {
      const timeline = predictTurnOrder(battle, 20, previewWaitCT);
      const activeActor = getActiveUnit();
      const swappableIds = new Set(
        (flow === "player" && activeActor && activeActor.team === "ally")
          ? getNearTieSwappableAllies(activeActor, battle, 12).map((a) => a.id)
          : []
      );
      const interceptIds = new Set(
        (flow === "intercept" && pendingIntercept)
          ? pendingIntercept.allies.map((a) => a.id)
          : []
      );
      ui.renderCTBRibbon(timeline, {
        swappableIds,
        interceptIds,
        inspectedUnitId,
      });
    }

    function positionFloatingOverlays() {
      ui.positionHexMenu();
      const u = getActiveUnit();
      if (flow === "deploy" && deployEditMode === "place" && u && u.team === "ally" && u.placed) {
        deployUnitTools.classList.remove("cmd-hidden");
        const sc = isoToScreen(u.gx, u.gy, safeElevAt(u.gx, u.gy));
        const pos = clampFloatingMenuPos(sc.x, sc.y - 26, 92, 44, view.w, view.h, 10, 52, 98);
        const key = `${pos.x},${pos.y}`;
        if (key !== lastDeployToolPosKey) {
          lastDeployToolPosKey = key;
          deployUnitTools.style.left = `${pos.x}px`;
          deployUnitTools.style.top = `${pos.y}px`;
        }
      } else {
        deployUnitTools.classList.add("cmd-hidden");
      }
    }

    function updateForecast() {
      const u = getActiveUnit();
      const previewTile = pendingTarget || hoverTile;
      let action = null;
      if (flow === "player" && u && u.team === "ally" && previewTile) {
        if (uiMode === "target") {
          const act = getSelectedAction();
          if (act && skillTargetTiles.some((t) => t.gx === previewTile.gx && t.gy === previewTile.gy)) {
            action = act;
          }
        } else if (uiMode === "move" || uiMode === "menu") {
          const hitDirect = directAttackTargets.some((e) => e.gx === previewTile.gx && e.gy === previewTile.gy)
            || directAttackObstacles.some((o) => o.gx === previewTile.gx && o.gy === previewTile.gy);
          if (hitDirect) action = u.skills[0];
        }
      }

      if (!action) {
        ui.renderForecastCard(null, null);
        return;
      }

      const summary = computeAoEForecastSummary(u, action, previewTile.gx, previewTile.gy, battle);
      ui.renderForecastCard(action, summary, { isLocked: Boolean(pendingTarget) });
    }

    function updateHUD() {
      const totalAllies = getAllAllies(battle).length;
      const placedCount = getLivingUnits(battle, "ally").length;
      const aliveEnemies = getLivingUnits(battle, "enemy").length;
      const isDeployPhase = battle.phase === "deploy";
      const marching = (flow === "player" || flow === "anim") && !isAnySquadAlerted(battle);

      hudTurn.textContent = isDeployPhase ? "배치" : `T${battle.turn}`;
      hudCounts.textContent = isDeployPhase ? `${placedCount}/${totalAllies}` : `${placedCount} · ${aliveEnemies}`;
      hudPhaseDot.style.background = (flow === "enemy" || flow === "intercept") ? "#f43f5e" : isDeployPhase ? "#38bdf8" : (marching ? "#10b981" : "#f2c94c");
      hudMarchPip.classList.toggle("hidden", !marching);

      btnZoc.setAttribute("aria-pressed", showExclusionZones ? "true" : "false");
      btnZoc.className = showExclusionZones
        ? "tac-btn tac-glass tac-chamfer w-9 h-9 sm:w-10 sm:h-10 flex items-center justify-center text-[#38bdf8] border-[#38bdf8]/70 cursor-pointer"
        : "tac-btn tac-glass tac-chamfer w-9 h-9 sm:w-10 sm:h-10 flex items-center justify-center text-slate-500 cursor-pointer";
      btnSpeed.textContent = `${speedMult}×`;

      btnDiffStd.className = `tac-btn tac-chamfer px-2.5 py-1.5 cursor-pointer ${difficulty === "standard" ? "font-bold bg-[#f2c94c]/20 border border-[#f2c94c]/70 text-[#f2c94c]" : "font-semibold bg-slate-900/80 border border-slate-700 text-slate-300"}`;
      btnDiffTac.className = `tac-btn tac-chamfer px-2.5 py-1.5 cursor-pointer ${difficulty === "tactical" ? "font-bold bg-rose-950/80 border border-rose-500/80 text-rose-200" : "font-semibold bg-slate-900/80 border border-slate-700 text-slate-300"}`;
      btnBgm.textContent = sfx.bgmMuted ? "BGM OFF" : "BGM ON";
      btnAudio.textContent = sfx.sfxMuted ? "SFX OFF" : "SFX ON";

      const showEndTurn = flow === "player" || flow === "intercept" || flow === "anim" || flow === "enemy";
      btnEndTurn.classList.toggle("hidden", !showEndTurn);
      btnEndTurn.disabled = flow !== "player";

      deployTray.classList.toggle("hidden", flow !== "deploy");
      bottomRightHud.classList.toggle("deploy-mobile-lift", flow === "deploy" && deployEditMode !== "zone");
      bottomRightHud.classList.toggle("deploy-mobile-lift-high", flow === "deploy" && deployEditMode === "zone");

      if (flow === "deploy") {
        const isZone = deployEditMode === "zone";
        zoneBrushStrip.classList.toggle("hidden", !isZone);
        btnToggleBrush.setAttribute("aria-pressed", isZone ? "true" : "false");
        btnToggleBrush.className = isZone
          ? "tac-btn tac-chamfer w-9 h-10 sm:w-10 sm:h-10 flex items-center justify-center bg-[#f2c94c]/25 border border-[#f2c94c] text-[#fde047] cursor-pointer shrink-0"
          : "tac-btn tac-chamfer w-9 h-10 sm:w-10 sm:h-10 flex items-center justify-center bg-slate-900/85 border border-slate-600/80 text-slate-200 cursor-pointer shrink-0";

        const setBrush = (el, active, cls) => {
          el.className = active
            ? `tac-btn tac-chamfer px-2.5 py-1 text-xs font-bold border cursor-pointer ${cls}`
            : "tac-btn tac-chamfer px-2.5 py-1 text-xs font-bold bg-slate-900/80 border border-slate-700 text-slate-300 cursor-pointer";
        };
        setBrush(btnBrushAdd, zoneBrushAction === "add", "bg-[#f2c94c]/25 border-[#f2c94c] text-[#fde047]");
        setBrush(btnBrushErase, zoneBrushAction === "erase", "bg-rose-950/90 border-rose-500 text-rose-200");
        setBrush(btnBrushPan, zoneBrushAction === "pan", "bg-sky-950/90 border-[#38bdf8] text-[#7dd3fc]");

        document.querySelectorAll("[data-zone]").forEach((btn) => {
          const active = btn.dataset.zone === battle.zonePreset;
          btn.className = active
            ? "tac-btn tac-chamfer px-2.5 py-1 text-xs font-bold bg-[#f2c94c]/20 border border-[#f2c94c]/70 text-[#f2c94c] cursor-pointer"
            : "tac-btn tac-chamfer px-2.5 py-1 text-xs font-bold bg-slate-900/80 border border-slate-700 text-slate-200 cursor-pointer";
        });

        btnStartBattle.disabled = placedCount < totalAllies;
        startBattleLabel.textContent = placedCount >= totalAllies ? "출진" : `출진 ${placedCount}/${totalAllies}`;
      }

      const showCancelChip = flow === "player" && ((uiMode === "target" && !pendingTarget) || uiMode === "facing");
      targetCancelBar.classList.toggle("hidden", !showCancelChip);
      if (showCancelChip) {
        const act = getSelectedAction();
        cancelActionLabel.textContent = uiMode === "facing" ? "방향" : (act ? act.name : "조준");
      }

      ui.renderInterceptBar(pendingIntercept, flow === "intercept");
      ui.renderMinimapPips(battle);
      refreshCTBRibbon();
      ui.renderDeployRoster(getAllAllies(battle), selectedUnitId, flow === "deploy");
      ui.renderBottomUnitHud(getSelectedHudUnit());
      if (ui.isDetailModalOpen()) ui.refreshDetailModal();
      ui.renderHexRadialMenu();
      positionFloatingOverlays();
      updateForecast();
      updateCanvasCursor();
    }

    // ==================== Animation Queue & VFX ====================
    function enqueue(task) { animQueue.push(task); }

    function spawnWalkDust(gx, gy) {
      const w = worldIso(gx, gy, safeElevAt(gx, gy));
      vfx.push({ kind: "dust", wx: w.x, wy: w.y + 2, age: 0, life: 0.28 });
    }
    function spawnSlashVFX(gx, gy, color = "#fde68a", angle = -0.6, radius = 56) {
      const w = worldIso(gx, gy, safeElevAt(gx, gy));
      vfx.push({ kind: "slash", wx: w.x, wy: w.y - 30, color, angle, radius, age: 0, life: 0.25 });
    }
    function spawnArrowVFX(fromUnit, tx, ty, color = "#fde68a") {
      const a = worldIso(fromUnit.gx, fromUnit.gy, safeElevAt(fromUnit.gx, fromUnit.gy));
      const b = worldIso(tx, ty, safeElevAt(tx, ty));
      vfx.push({ kind: "arrow", wx1: a.x, wy1: a.y - 36, wx2: b.x, wy2: b.y - 28, color, age: 0, life: 0.22 });
    }
    function spawnIceVFX(gx, gy, color = "#38bdf8") {
      const w = worldIso(gx, gy, safeElevAt(gx, gy));
      vfx.push({ kind: "ice", wx: w.x, wy: w.y - 24, color, age: 0, life: 0.36 });
    }
    function spawnHealVFX(gx, gy, color = "#4ade80") {
      const w = worldIso(gx, gy, safeElevAt(gx, gy));
      vfx.push({ kind: "heal", wx: w.x, wy: w.y - 10, color, age: 0, life: 0.46 });
    }
    function spawnGuardVFX(gx, gy) {
      const w = worldIso(gx, gy, safeElevAt(gx, gy));
      vfx.push({ kind: "guard", wx: w.x, wy: w.y - 18, age: 0, life: 0.52 });
    }
    function spawnRespawnBeamVFX(gx, gy) {
      const w = worldIso(gx, gy, safeElevAt(gx, gy));
      vfx.push({ kind: "respawn_beam", wx: w.x, wy: w.y, age: 0, life: 0.85 });
      spawnHealVFX(gx, gy, "#fde047");
    }
    function spawnDebrisVFX(gx, gy, destroyed = false) {
      const w = worldIso(gx, gy, safeElevAt(gx, gy));
      const count = destroyed ? 14 : 6;
      const chunks = [];
      for (let i = 0; i < count; i++) {
        const ang = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.4;
        const spd = (destroyed ? 48 : 26) + Math.random() * 34;
        chunks.push({
          vx: Math.cos(ang) * spd,
          vy: Math.sin(ang) * spd * 0.55 - (destroyed ? 46 : 24) - Math.random() * 24,
          size: (destroyed ? 4.5 : 3) + Math.random() * 3.5,
          col: i % 3 === 0 ? "#f59e0b" : i % 2 === 0 ? "#a16207" : "#78350f",
        });
      }
      vfx.push({ kind: "debris", wx: w.x, wy: w.y - 18, chunks, age: 0, life: destroyed ? 0.62 : 0.34 });
    }
    function spawnLinkBeam(fromUnit, toUnit) {
      const a = worldIso(fromUnit.gx, fromUnit.gy, safeElevAt(fromUnit.gx, fromUnit.gy));
      const b = worldIso(toUnit.gx, toUnit.gy, safeElevAt(toUnit.gx, toUnit.gy));
      vfx.push({ kind: "beam", wx1: a.x, wy1: a.y - 32, wx2: b.x, wy2: b.y - 32, age: 0, life: 0.32 });
    }
    function spawnShockwaveVFX(tiles) {
      for (const t of tiles) {
        const w = worldIso(t.gx, t.gy, safeElevAt(t.gx, t.gy));
        vfx.push({ kind: "shock", wx: w.x, wy: w.y, age: 0, life: 0.44 });
      }
    }
    function spawnSmokeVFX(tiles) {
      for (const t of tiles) {
        const w = worldIso(t.gx, t.gy, safeElevAt(t.gx, t.gy));
        vfx.push({ kind: "smoke", wx: w.x, wy: w.y - 8, age: 0, life: 0.56 });
      }
    }

    function enqueueWalk(unit, path) {
      if (!path || path.length === 0) return;
      const isAllyWalk = unit.team === "ally";
      for (let idx = 0; idx < path.length; idx++) {
        const step = path[idx];
        const isFirst = idx === 0;
        const isLast = idx === path.length - 1;
        let init = false, sx = 0, sy = 0;
        enqueue({
          dur: unit.team === "enemy" ? 0.095 : 0.125,
          elapsed: 0,
          step(dt, t, task) {
            const v = ensureUnitVis(unit);
            if (!init) {
              init = true; sx = unit.gx; sy = unit.gy;
              if (isAllyWalk && isFirst) { isWalkingAnim = true; updateCanvasCursor(); }
              unit.facing = getFacingFromDelta(step.gx - sx, step.gy - sy);
              sfx.playStep(); spawnWalkDust(sx, sy);
            }
            const p = Math.min(1, task.elapsed / task.dur);
            v.rgx = sx + (step.gx - sx) * p; v.rgy = sy + (step.gy - sy) * p;
            v.offsetY = reducedMotion ? 0 : -Math.abs(Math.sin(p * Math.PI)) * 8;
            if (p >= 1) {
              unit.gx = step.gx; unit.gy = step.gy; v.rgx = step.gx; v.rgy = step.gy; v.offsetY = 0;
              if (isAllyWalk && isLast) { isWalkingAnim = false; updateCanvasCursor(); }
            }
          },
        });
      }
    }

    function enqueueCutin(caster, skill) {
      let shown = false, exiting = false;
      enqueue({
        dur: reducedMotion ? 0.65 : 1.15, elapsed: 0,
        step(dt, t, task) {
          if (!shown) {
            shown = true; sfx.playUltimateDrop();
            const fallbackPortrait = resolvePortraitUrl(caster);
            const cutinSrc = resolveCutinUrl(caster);
            cutinImg.onerror = () => { cutinImg.onerror = null; if (fallbackPortrait) cutinImg.src = fallbackPortrait; };
            cutinImg.src = cutinSrc;
            cutinSpeaker.textContent = caster.name; cutinSkill.textContent = `★ ${skill.name}`;
            cutinLine.textContent = `"${skill.cutinLine || ""}"`;
            cutinOverlay.classList.remove("hidden");
            requestAnimationFrame(() => cutinBanner.classList.add("active"));
          }
          if (!exiting && task.elapsed >= task.dur - 0.22) { exiting = true; cutinBanner.classList.remove("active"); }
          if (task.elapsed >= task.dur) { cutinBanner.classList.remove("active"); cutinOverlay.classList.add("hidden"); }
        },
      });
    }

    function showMoraleRallyPopups(affected) {
      for (const item of affected) {
        if (item.kind === "rally") {
          addPopup(item.unit.gx, item.unit.gy, `사기 +${item.delta}`, "#34d399", false, 14, -92);
        } else if (item.kind === "shock") {
          addPopup(item.unit.gx, item.unit.gy, `동요 ${item.delta}`, "#c084fc", false, -14, -92);
        }
      }
    }

    // Centralized defeat handler: Ally 1st-Death Respawn / 2nd-Death Retire / Enemy Commander Shatter!
    function processUnitDefeat(unit, killer = null) {
      if (!unit || unit.hp > 0 || !unit.placed || unit.retired) return null;
      const ux = unit.gx, uy = unit.gy;
      if (killer && killer.hp > 0 && killer.placed) {
        showMoraleRallyPopups(applyNearbyMoraleRally(killer, battle, "kill"));
      }
      const defRes = handleUnitDefeated(unit, battle);
      if (!defRes) return null;

      if (inspectedUnitId === unit.id) {
        inspectedUnitId = null;
        spotlightUnitId = null;
      }

      if (defRes.outcome === "respawn_queued") {
        spawnSmokeVFX([{ gx: ux, gy: uy }]);
        addPopup(ux, uy, `전선 이탈 · 복귀 ${defRes.turns}T`, "#fbbf24", true, 0, -78);
        showBanner(`${unit.name} 전선 이탈`, `본진 복귀까지 ${defRes.turns}라운드`, 1.05);
        ui.renderRespawnStrip();
      } else if (defRes.outcome === "retired") {
        spawnSmokeVFX([{ gx: ux, gy: uy }]);
        addPopup(ux, uy, "리타이어...", "#f43f5e", true, 0, -78);
        showBanner(`${unit.name} 리타이어`, "이번 전투 복귀 불가", 1.15);
        ui.renderRespawnStrip();
      } else if (defRes.outcome === "enemy_defeated" && defRes.commandShatter) {
        const sh = defRes.commandShatter;
        if (sh.affected && sh.affected.length > 0) {
          sfx.playBreak();
          triggerShake(6.2, 0.22);
          showBanner("지휘 붕괴!", `${sh.battalionName} 전열 동요`, 1.2);
          for (const item of sh.affected) {
            const sub = item.unit;
            if (!sub || !sub.placed) continue;
            ensureUnitVis(sub).flashTimer = 0.16;
            spawnIceVFX(sub.gx, sub.gy, "#fb7185");
            addPopup(sub.gx, sub.gy, "지휘 붕괴!", "#f43f5e", true, 0, -86);
          }
        }
      }
      return defRes;
    }

    function handleCommandTransitions() {
      const cleared = checkSquadClears(battle);
      for (const sq of cleared) {
        sfx.playHeal();
        showBanner(`${sq.name} 격파`, "HP·AP 회복 · 사기 상승", 1.05);
        for (const a of getLivingUnits(battle, "ally")) {
          spawnHealVFX(a.gx, a.gy, "#4ade80");
          addPopup(a.gx, a.gy, "재정비", "#4ade80", false, 0, -78);
        }
      }
      const alertRes = checkCommandAlerts(battle);
      if (alertRes.battalions.length > 0) {
        const bat = alertRes.battalions[0];
        sfx.playAlertHorn();
        const cmd = bat.commanderId ? getUnitById(battle, bat.commanderId) : null;
        const fx = (cmd && cmd.hp > 0 && cmd.placed) ? cmd.gx : bat.hqX;
        const fy = (cmd && cmd.hp > 0 && cmd.placed) ? cmd.gy : bat.hqY;
        addPopup(fx, fy, `${bat.shortName} 총동원!`, bat.color || "#f43f5e", true, 0, -74);
        showBanner(bat.name, "군단 지휘 연계 발동!", 1.15);
        focusCameraOnTile(fx, fy, false);
      } else if (alertRes.squads.length > 0) {
        const sq = alertRes.squads[0];
        sfx.playAlertHorn();
        for (const s of alertRes.squads) {
          addPopup(s.cx, s.cy, `${s.name}!`, s.color, true, 0, -68);
        }
        showBanner(sq.name, "교전 돌입", 0.95);
        focusCameraOnTile(sq.cx, sq.cy, false);
      }
    }

    function applyBossChargeDamage(boss, dmg) {
      if (!boss.isBoss || !battle.telegraph || battle.telegraph.casterId !== boss.id || boss.hp <= 0) return;
      battle.telegraph.chargeHp = Math.max(0, battle.telegraph.chargeHp - dmg);
      if (battle.telegraph.chargeHp <= 0) {
        battle.telegraph = null; boss.brokenTurns = 1; battle.stats.breaks++;
        sfx.playBreak(); triggerShake(7.5, 0.22); hitStopTimer = 0.07;
        addPopup(boss.gx, boss.gy, "⚡ BREAK!", "#38bdf8", true, 0, -86);
      }
    }

    // ==================== Unified v9 Combat, Support, Respawn-Reduce & Obstacle Execution ====================
    function executeAction(caster, action, tx, ty, onComplete = null) {
      flow = "anim"; uiMode = "move"; facingHoverDir = null; previewWaitCT = false;
      ui.closeHexMenu();
      ui.hideHoverTag();
      clearSwapWindow(battle);
      selectedSkillId = null; selectedItemId = null;
      reachableTiles = []; directAttackTargets = []; directAttackObstacles = []; skillTargetTiles = [];
      hoverTile = null; pendingTarget = null;
      haptic(action.isUltimate ? 28 : 16);

      lockPreActionMoveAnchor(caster);
      const apCost = action.apCost || 0;
      caster.ap = Math.max(0, (caster.ap || 0) - apCost);
      caster.turnApSpent = (caster.turnApSpent || 0) + apCost;
      caster.sp = Math.max(0, (caster.sp || 0) - (action.spCost || 0));
      caster.actionsTakenThisTurn = (caster.actionsTakenThisTurn || 0) + 1;
      if (action.type === "item" || action.type === "tool") {
        battle.items[action.id] = Math.max(0, (battle.items[action.id] || 0) - 1);
      } else {
        caster.usedSkillsThisTurn = caster.usedSkillsThisTurn || [];
        caster.usedSkillsThisTurn.push(action.id);
      }

      if (caster.gx !== tx || caster.gy !== ty) caster.facing = getFacingFromDelta(tx - caster.gx, ty - caster.gy);
      updateHUD();

      const aoeTiles = getAoETiles(caster, action, tx, ty);
      const isSupportOnly = action.type === "heal" || action.type === "buff" || action.type === "item" || Boolean(action.createSmoke);
      const canHitObs = !isSupportOnly && action.type !== "aegis";
      const allyTargets = [], enemyTargets = [], obstacleTargets = [];

      for (const t of aoeTiles) {
        const u = getUnitAt(battle, t.gx, t.gy);
        if (u) {
          if (u.team === caster.team) allyTargets.push(u);
          else enemyTargets.push(u);
        }
        if (canHitObs) {
          const obs = getObstacleAt(battle, t.gx, t.gy, false);
          if (obs) obstacleTargets.push(obs);
        }
      }

      if (action.isUltimate) enqueueCutin(caster, action);

      enqueue({
        dur: 0.08, elapsed: 0,
        step(dt, t, task) {
          const v = ensureUnitVis(caster), p = Math.min(1, task.elapsed / task.dur);
          v.scaleY = reducedMotion ? 1 : 1 - Math.sin(p * Math.PI) * 0.08;
          v.scaleX = reducedMotion ? 1 : 1 + Math.sin(p * Math.PI) * 0.06;
        },
      });

      const totalHits = action.hits || 1;
      const impactDur = action.isUltimate ? 0.85 : totalHits > 1 ? 0.48 : 0.34;
      let hitIndex = 0, impactStarted = false;
      const rolledByTarget = new Map();
      const rolledByObstacle = new Map();

      const triggerRespawnReductionIfNeeded = () => {
        if (caster.team === "ally" && action.respawnReduce > 0) {
          const rRes = applyRespawnReduction(battle, action.respawnReduce);
          if (rRes.reduced.length > 0) {
            addPopup(caster.gx, caster.gy, "복귀 단축!", "#fde047", true, 0, -98);
            ui.renderRespawnStrip();
          }
          if (rRes.respawned.length > 0) {
            presentRespawnedHeroes(rRes.respawned);
          }
        }
      };

      enqueue({
        dur: impactDur, elapsed: 0,
        step(dt, t, task) {
          const v = ensureUnitVis(caster), p = Math.min(1, task.elapsed / task.dur);
          if (!impactStarted) {
            impactStarted = true; v.scaleX = 1; v.scaleY = 1;
            setUnitPose(caster.id, "attack", impactDur + 0.05);
            if (action.isUltimate) dimLevel = 0.52;

            if (action.type === "item") {
              sfx.playHeal();
              for (const tg of allyTargets) {
                if (action.healHp) {
                  tg.hp = Math.min(tg.maxHp, tg.hp + action.healHp);
                  addPopup(tg.gx, tg.gy, `+${action.healHp}`, "#4ade80", false);
                }
                if (action.applyRegen) {
                  tg.regenTurns = Math.max(tg.regenTurns || 0, action.applyRegen);
                  addPopup(tg.gx, tg.gy, "재생!", "#34d399", false, 0, -94);
                }
                if (action.mvGain) {
                  const newMv = Math.min(tg.maxMv + 16, (tg.mv || 0) + action.mvGain);
                  const gained = newMv - (tg.mv || 0);
                  tg.mv = newMv;
                  if (tg.id === caster.id && tg.moveAnchor) tg.moveAnchor.mvAtAnchor += gained;
                  addPopup(tg.gx, tg.gy, `+${action.mvGain} MV`, "#14b8a6", false, 0, -76);
                }
                if (action.spGainTarget) {
                  tg.sp = Math.min(tg.maxSp, (tg.sp || 0) + action.spGainTarget);
                  addPopup(tg.gx, tg.gy, `+${action.spGainTarget} SP`, "#f2c94c", false, 0, -76);
                }
                if (action.condGain) adjustCondition(tg, action.condGain);
                if (action.clearSlow) tg.slowTurns = 0;
                if (action.clearGloom) tg.gloomTurns = 0;
                if (action.clearMental) { tg.illusionTurns = 0; tg.gloomTurns = 0; tg.fearTurns = 0; }
                if (action.applyCalm) { tg.calmTurns = Math.max(tg.calmTurns, action.applyCalm); addPopup(tg.gx, tg.gy, "냉정", "#7dd3fc", false, 0, -94); }
                spawnHealVFX(tg.gx, tg.gy, "#34d399");
              }
            } else if (action.createSmoke) {
              sfx.playMental();
              addSmokeZone(battle, aoeTiles, action.createSmoke, caster.id);
              spawnSmokeVFX(aoeTiles);
              addPopup(tx, ty, "연막 전개", "#cbd5e1", true, 0, -64);
            } else if (isSupportOnly || action.type === "aegis") {
              sfx.playHeal();
              for (const tg of allyTargets) {
                if (action.power > 0) {
                  const hAmt = Math.round(action.power * (caster.atkBuffTurns > 0 ? 1.15 : 1.0));
                  tg.hp = Math.min(tg.maxHp, tg.hp + hAmt);
                  addPopup(tg.gx, tg.gy, `+${hAmt}`, "#4ade80", false);
                }
                if (action.applyAtkBuff) { tg.atkBuffTurns = Math.max(tg.atkBuffTurns, action.applyAtkBuff); addPopup(tg.gx, tg.gy, "강화", "#67e8f9", false, 0, -76); }
                if (action.applyGuard) { tg.guardTurns = Math.max(tg.guardTurns, action.applyGuard); addPopup(tg.gx, tg.gy, "철벽", "#38bdf8", false, 0, -76); }
                if (action.applyRegen) { tg.regenTurns = Math.max(tg.regenTurns || 0, action.applyRegen); addPopup(tg.gx, tg.gy, "재생!", "#34d399", false, 0, -94); }
                if (action.applyCalm) { tg.calmTurns = Math.max(tg.calmTurns, action.applyCalm); addPopup(tg.gx, tg.gy, "냉정", "#7dd3fc", false, 0, -108); }
                if (action.condGainAlly) adjustCondition(tg, action.condGainAlly);
                if (action.clearMental) { tg.illusionTurns = 0; tg.gloomTurns = 0; tg.fearTurns = 0; }
                if (action.clearBurn) tg.burnTurns = 0;
                spawnHealVFX(tg.gx, tg.gy, action.applyGuard ? "#38bdf8" : "#4ade80");
              }
              triggerRespawnReductionIfNeeded();
              if (action.type === "aegis") {
                for (const eg of enemyTargets) {
                  if (action.applyArmorBreak) eg.armorBreakTurns = Math.max(eg.armorBreakTurns, action.applyArmorBreak);
                  if (action.applySlow) eg.slowTurns = Math.max(eg.slowTurns, action.applySlow);
                  if (action.ctDelay) eg.ct = Math.max(0, (eg.ct || 0) - action.ctDelay);
                  setUnitPose(eg.id, "hit", 0.28); addPopup(eg.gx, eg.gy, "파갑·둔화!", "#fbbf24", false);
                }
              }
            }
          }

          if (!isSupportOnly && action.type !== "aegis") {
            if (action.type !== "ranged" && action.type !== "mag" && action.type !== "mental" && action.type !== "tool") {
              const dW = worldIso(caster.gx + Math.sign(tx - caster.gx || 0) * 0.14, caster.gy + Math.sign(ty - caster.gy || 0) * 0.14, 0);
              const cW = worldIso(caster.gx, caster.gy, 0);
              const lAmt = Math.sin(Math.min(1, p * 2.1) * Math.PI) * (reducedMotion ? 0.25 : 1.0);
              v.lungeX = (dW.x - cW.x) * lAmt * 1.4; v.lungeY = (dW.y - cW.y) * lAmt * 1.4;
            }
            const threshold = (hitIndex / totalHits) * 0.68 + 0.06;
            if (hitIndex < totalHits && p >= threshold) {
              const curHit = hitIndex++, isFinal = curHit === totalHits - 1;
              if (action.type === "mental") sfx.playMental();
              else if (action.type === "tool") {
                if (action.applyBurn) sfx.playSlash(true);
                else sfx.playMental();
              } else if (action.type === "mag") sfx.playIce();
              else if (action.type === "ranged") sfx.playBow();
              else sfx.playSlash(action.isUltimate || isFinal);

              if (action.applyBurn && (action.aoe === "box3" || action.aoe === "cross")) spawnShockwaveVFX(aoeTiles);
              for (const tile of aoeTiles) {
                const affColor = AFFINITY_DEFS[action.affinity || "slash"]?.color || "#fde68a";
                if (action.type === "mag" || action.type === "mental" || (action.type === "tool" && !action.applyBurn)) {
                  spawnIceVFX(tile.gx, tile.gy, action.applyBurn ? "#fb923c" : affColor);
                } else if (action.type === "ranged") {
                  spawnArrowVFX(caster, tile.gx, tile.gy, action.isUltimate ? "#fde047" : (caster.team === "enemy" ? "#fca5a5" : "#f8fafc"));
                } else {
                  spawnSlashVFX(
                    tile.gx, tile.gy,
                    action.isUltimate ? (isFinal ? "#ef4444" : "#f6c453") : (action.applyBurn ? "#fb923c" : (caster.team === "enemy" ? "#fca5a5" : affColor)),
                    [-0.7, 0.55, -0.15, 0.9, -1.05][curHit % 5],
                    action.isUltimate ? 74 : 54
                  );
                }
              }

              let anyCrit = false;
              for (const tg of enemyTargets) {
                if (!rolledByTarget.has(tg.id)) {
                  const rolled = rollCombatHitOutcome(caster, tg, action, battle);
                  rolledByTarget.set(tg.id, { rolled, appliedSum: 0 });
                }
                const rec = rolledByTarget.get(tg.id);
                const res = rec.rolled;

                if (res.evaded) {
                  if (curHit === 0) {
                    sfx.playEvade();
                    battle.stats.evades++;
                    const tv = ensureUnitVis(tg);
                    tv.lungeX = reducedMotion ? 0 : (tg.gx >= caster.gx ? 14 : -14);
                    addPopup(tg.gx, tg.gy, "MISS", "#cbd5e1", true, 0, -64);
                    setTimeout(() => { tv.lungeX = 0; }, 160);
                  }
                  continue;
                }

                const portion = isFinal ? res.rolledMain - rec.appliedSum : Math.round(res.rolledMain / totalHits);
                rec.appliedSum += portion;
                const wasAlive = tg.hp > 0 && tg.placed;
                tg.hp = Math.max(0, tg.hp - portion);
                setUnitPose(tg.id, "hit", 0.28); ensureUnitVis(tg).flashTimer = 0.13;

                if (res.isCrit) anyCrit = true;
                const isCritPop = isFinal && (res.isCrit || action.isUltimate);
                const popText = isCritPop ? `CRIT! ${portion}` : `${portion}`;
                const popCol = isCritPop ? "#fde047" : (action.type === "mental" ? "#e879f9" : action.type === "mag" ? "#7dd3fc" : (caster.team === "enemy" ? "#fca5a5" : "#ffffff"));
                addPopup(tg.gx, tg.gy, popText, popCol, isCritPop, ((curHit % 3) - 1) * 14, -48 - curHit * 13);
                applyBossChargeDamage(tg, portion);

                if (isFinal) {
                  if (caster.team === "ally") battle.stats.maxDamage = Math.max(battle.stats.maxDamage, res.rolledMain);
                  if (res.isCrit) {
                    battle.stats.crits++;
                    sfx.playCrit();
                    showMoraleRallyPopups(applyNearbyMoraleRally(caster, battle, "crit"));
                  }
                  if (action.applyFervorSelf && caster.hp > 0) {
                    caster.fervorTurns = Math.max(caster.fervorTurns, action.applyFervorSelf);
                    addPopup(caster.gx, caster.gy, "고양!", "#fde047", false, 0, -82);
                  }
                  if (wasAlive && tg.hp === 0) {
                    processUnitDefeat(tg, caster);
                  } else if (tg.hp > 0) {
                    if (action.applyArmorBreak) { tg.armorBreakTurns = Math.max(tg.armorBreakTurns, action.applyArmorBreak); addPopup(tg.gx, tg.gy, "파갑!", "#fbbf24", false, 0, -88); }
                    if (action.applyBurn) { tg.burnTurns = Math.max(tg.burnTurns || 0, action.applyBurn); addPopup(tg.gx, tg.gy, "화상!", "#fb923c", false, 0, -98); }
                    if (action.applySlow) { tg.slowTurns = Math.max(tg.slowTurns, action.applySlow); addPopup(tg.gx, tg.gy, "둔화!", "#67e8f9", false, 0, -104); }
                    if (action.applyWeaken) { tg.weakenTurns = Math.max(tg.weakenTurns, action.applyWeaken); addPopup(tg.gx, tg.gy, "위축!", "#f472b6", false, 0, -88); }
                    if (action.applyIllusion) { tg.illusionTurns = Math.max(tg.illusionTurns, action.applyIllusion); addPopup(tg.gx, tg.gy, "환각!", "#e879f9", false, 0, -88); }
                    if (action.applyGloom) { tg.gloomTurns = Math.max(tg.gloomTurns, action.applyGloom); addPopup(tg.gx, tg.gy, "우울!", "#c084fc", false, 0, -104); }
                    if (action.applyFear) { tg.fearTurns = Math.max(tg.fearTurns, action.applyFear); addPopup(tg.gx, tg.gy, "공포!", "#fb7185", false, 0, -88); }
                    if (action.ctDelay) { tg.ct = Math.max(0, (tg.ct || 0) - action.ctDelay); addPopup(tg.gx, tg.gy, `CT -${action.ctDelay}`, "#38bdf8", false, 0, -118); }
                    if (action.forceFaceCaster) tg.facing = getFacingFromDelta(caster.gx - tg.gx, caster.gy - tg.gy);
                    if (action.knockback) {
                      const kb = computeKnockbackOutcome({ gx: caster.gx, gy: caster.gy }, tg, getFacingFromDelta(tg.gx - caster.gx, tg.gy - caster.gy), battle);
                      if (kb.pushed) {
                        tg.gx = kb.destGx; tg.gy = kb.destGy;
                        ensureUnitVis(tg).rgx = tg.gx; ensureUnitVis(tg).rgy = tg.gy;
                        addPopup(tg.gx, tg.gy, "밀려남", "#cbd5e1", false, 0, -78);
                      } else if (kb.collided) {
                        const aliveBeforeKb = tg.hp > 0 && tg.placed;
                        tg.hp = Math.max(0, tg.hp - kb.bonusDmg);
                        triggerShake(4, 0.13);
                        addPopup(tg.gx, tg.gy, `${kb.reason} +${kb.bonusDmg}`, "#f87171", true, 0, -84);
                        applyBossChargeDamage(tg, kb.bonusDmg);
                        if (aliveBeforeKb && tg.hp === 0) processUnitDefeat(tg, caster);
                      }
                    }
                  }
                }
              }

              // Destructible Siege Obstacles hit in AoE or direct target!
              for (const obs of obstacleTargets) {
                if (obs.destroyed || obs.hp <= 0) continue;
                if (!rolledByObstacle.has(obs.id)) {
                  const op = computeObstacleDamagePreview(caster, obs, action, battle);
                  rolledByObstacle.set(obs.id, { total: op.damage, appliedSum: 0 });
                }
                const oRec = rolledByObstacle.get(obs.id);
                const portion = isFinal ? oRec.total - oRec.appliedSum : Math.round(oRec.total / totalHits);
                oRec.appliedSum += portion;
                const dRes = damageObstacle(battle, obs, portion, action);
                if (dRes) {
                  spawnDebrisVFX(obs.gx, obs.gy, dRes.destroyed);
                  if (dRes.destroyed) {
                    sfx.playWoodBreak();
                    triggerShake(5.0, 0.17);
                    addPopup(obs.gx, obs.gy, `${obs.name} 파괴!`, "#fde047", true, 0, -68);
                  } else {
                    addPopup(obs.gx, obs.gy, `-${dRes.damageDealt}`, "#fbbf24", false, 0, -56 - curHit * 10);
                  }
                }
              }

              if (isFinal) triggerRespawnReductionIfNeeded();

              triggerShake(action.isUltimate || anyCrit ? (isFinal ? 6 : 3.2) : 2.1, isFinal ? 0.16 : 0.09);
              if (isFinal) hitStopTimer = action.isUltimate || anyCrit ? 0.06 : 0.03;
            }
          }
          if (p >= 1) { v.lungeX = 0; v.lungeY = 0; dimLevel = 0; v.pose = "idle"; }
        },
      });

      // Single-target Link Assist (Allies) + Symmetric Counterattack
      if (enemyTargets.length === 1 && action.aoe === "single" && !isSupportOnly && action.type !== "aegis") {
        const tg = enemyTargets[0];
        if (caster.team === "ally") {
          const assistPrev = computeDamagePreview(caster, tg, action, battle);
          if (assistPrev.assistAlly) {
            const assist = assistPrev.assistAlly;
            let fired = false;
            enqueue({
              dur: 0.36, elapsed: 0,
              step() {
                if (!fired) {
                  fired = true;
                  if (tg.hp > 0 && tg.placed) {
                    if (assist.isArcher) { sfx.playBow(); spawnArrowVFX(assist, tg.gx, tg.gy, "#facc15"); } else sfx.playSlash(false);
                    triggerShake(2.8, 0.11);
                    assist.facing = getFacingFromDelta(tg.gx - assist.gx, tg.gy - assist.gy);
                    setUnitPose(assist.id, "attack", 0.28); setUnitPose(tg.id, "hit", 0.25);
                    spawnLinkBeam(assist, tg); spawnSlashVFX(tg.gx, tg.gy, "#facc15", 0.35, 54);
                    const wasAlive = tg.hp > 0 && tg.placed;
                    tg.hp = Math.max(0, tg.hp - assistPrev.assistDamage);
                    ensureUnitVis(tg).flashTimer = 0.12;
                    addPopup(tg.gx, tg.gy, `${assist.name} 협공 +${assistPrev.assistDamage}`, "#facc15", true, 12, -80);
                    applyBossChargeDamage(tg, assistPrev.assistDamage);
                    if (wasAlive && tg.hp === 0) processUnitDefeat(tg, assist);
                  }
                  assist.sp = Math.min(assist.maxSp, assist.sp + 10);
                  caster.sp = Math.min(caster.maxSp, caster.sp + 10);
                  battle.stats.assists++;
                }
              },
            });
          }
        }
        if (canCounterattack(caster, tg, action, battle)) {
          let cf = false;
          enqueue({
            dur: 0.38, elapsed: 0,
            step() {
              if (!cf) {
                cf = true;
                if (tg.hp > 0 && tg.placed && caster.hp > 0 && caster.placed && canCounterattack(caster, tg, action, battle)) {
                  const cDmg = computeCounterDamage(tg, caster, battle);
                  tg.facing = getFacingFromDelta(caster.gx - tg.gx, caster.gy - tg.gy);
                  setUnitPose(tg.id, "attack", 0.28); setUnitPose(caster.id, "hit", 0.24);
                  sfx.playSlash(false); triggerShake(3, 0.11);
                  spawnSlashVFX(caster.gx, caster.gy, tg.team === "ally" ? "#fde047" : "#f87171", 0.65, 52);
                  const wasAlive = caster.hp > 0 && caster.placed;
                  caster.hp = Math.max(0, caster.hp - cDmg); ensureUnitVis(caster).flashTimer = 0.13;
                  tg.sp = Math.min(tg.maxSp, (tg.sp || 0) + 12);
                  addPopup(caster.gx, caster.gy, tg.overwatchBonus ? `경계 반격 ${cDmg}` : `반격 ${cDmg}`, tg.team === "ally" ? "#fde047" : "#fca5a5", true, 0, -72);
                  applyBossChargeDamage(caster, cDmg);
                  if (wasAlive && caster.hp === 0) processUnitDefeat(caster, tg);
                }
              }
            },
          });
        }
      }

      enqueue({
        dur: 0.06, elapsed: 0,
        step(dt, t, task) {
          if (task._done) return;
          task._done = true;
          if (action.spGain > 0 && caster.hp > 0) caster.sp = Math.min(caster.maxSp, caster.sp + action.spGain);
          handleCommandTransitions();
          const outcome = checkBattleOutcome(battle);
          if (outcome !== "ongoing") { triggerOutcome(outcome); return; }

          if (shouldAwakenBoss(battle)) {
            battle.bossAwakened = true; sfx.setIntense(true);
            const boss = getUnitById(battle, "boss");
            if (boss) focusCameraOnTile(boss.gx, boss.gy, false);
            startDialogue(DIALOGUES.bossPhase2, () => {
              if (onComplete) onComplete();
              else resumeActiveAllyTurn(caster);
            });
            return;
          }

          if (onComplete) onComplete();
          else resumeActiveAllyTurn(caster);
        },
      });
    }

    // ==================== Symmetric Enemy CTB Runner (with Destructible Breaching) ====================
    function runEnemyCTBTurn(enemy) {
      if (!enemy || enemy.hp <= 0 || !enemy.placed) { startNextCTBTurn(); return; }

      if (enemy.isBoss) {
        battle.bossTurnCounter++;
        if (battle.bossAwakened) {
          if (battle.telegraph) {
            const tele = battle.telegraph; battle.telegraph = null;
            enqueueCutin(enemy, { name: "흑성 패왕파", cutinLine: "어리석은 자들아—흑성의 패왕파 앞에 무릎 꿇어라!" });
            let boomed = false;
            enqueue({
              dur: 0.54, elapsed: 0,
              step() {
                if (!boomed) {
                  boomed = true; setUnitPose(enemy.id, "attack", 0.46);
                  sfx.playUltimateDrop(); sfx.playSlash(true); triggerShake(7, 0.22);
                  spawnShockwaveVFX(tele.tiles);
                  for (const t of tele.tiles) {
                    const victim = getUnitAt(battle, t.gx, t.gy);
                    if (victim && victim.team === "ally") {
                      const vProf = computeUnitDerivedProfile(victim, battle);
                      const dmg = Math.round(Math.max(36, enemy.atk * 1.48 * (1 - vProf.physMitigation * 0.72)));
                      const wasAlive = victim.hp > 0 && victim.placed;
                      victim.hp = Math.max(0, victim.hp - dmg);
                      setUnitPose(victim.id, "hit", 0.3); ensureUnitVis(victim).flashTimer = 0.16;
                      addPopup(victim.gx, victim.gy, `패왕파 ${dmg}`, "#f87171", true, 0, -72);
                      if (wasAlive && victim.hp === 0) processUnitDefeat(victim, enemy);
                    }
                  }
                }
              },
            });
            enqueue({
              dur: 0.18, elapsed: 0,
              step(dt, t, task) {
                if (task.elapsed >= task.dur && !task._done) {
                  task._done = true;
                  if (checkBattleOutcome(battle) !== "ongoing") triggerOutcome(checkBattleOutcome(battle));
                  else performEnemyCTBStep(enemy);
                }
              },
            });
            return;
          } else if (battle.bossTurnCounter % 2 === 1) {
            const allies = getLivingUnits(battle, "ally");
            if (allies.length === 0) { startNextCTBTurn(); return; }
            let nearest = allies[0], minD = Infinity;
            for (const a of allies) { const d = manhattan(enemy.gx, enemy.gy, a.gx, a.gy); if (d < minD) { minD = d; nearest = a; } }
            const plan = chooseBestEnemyAction(enemy, battle);
            if (plan && plan.moveTo && (plan.moveTo.gx !== enemy.gx || plan.moveTo.gy !== enemy.gy)) {
              const path = findPath(enemy.gx, enemy.gy, plan.moveTo.gx, plan.moveTo.gy, enemy, battle);
              enqueueWalk(enemy, path);
              enqueue({
                dur: 0.01, elapsed: 0,
                step(dt, t, task) {
                  if (!task._done) {
                    task._done = true;
                    applyMoveOutcome(enemy, plan.moveTo.gx, plan.moveTo.gy, plan.moveTo.anchorCost || 0);
                  }
                },
              });
            }
            enqueue({
              dur: 0.36, elapsed: 0,
              step(dt, t, task) {
                if (!task._armed) {
                  task._armed = true;
                  const teleData = getBossTelegraphTiles(enemy, { gx: nearest.gx, gy: nearest.gy });
                  enemy.facing = teleData.facing;
                  battle.telegraph = { ...teleData, casterId: enemy.id };
                  sfx.playUltimateDrop();
                  addPopup(enemy.gx, enemy.gy, `패왕파 차징! (${teleData.chargeHp})`, "#f87171", true, 0, -82);
                }
                if (task.elapsed >= task.dur && !task._done) {
                  task._done = true;
                  finishUnitTurn(enemy, battle);
                  startNextCTBTurn();
                }
              },
            });
            return;
          }
        }
      }

      performEnemyCTBStep(enemy);
    }

    function finishEnemyCTBTurn(enemy) {
      if (enemy && enemy.hp > 0 && enemy.placed) {
        const res = finishUnitTurn(enemy, battle);
        if (res.ctBonus >= 14) addPopup(enemy.gx, enemy.gy, `+${res.ctBonus} CT`, "#fca5a5", false, 0, -74);
      }
      startNextCTBTurn();
    }

    function performEnemyCTBStep(enemy) {
      if (!enemy || enemy.hp <= 0 || !enemy.placed) { startNextCTBTurn(); return; }
      const plan = chooseBestEnemyAction(enemy, battle);
      if (!plan || plan.type === "end" || plan.type === "standby") {
        finishEnemyCTBTurn(enemy);
        return;
      }

      if (plan.moveTo && (plan.moveTo.gx !== enemy.gx || plan.moveTo.gy !== enemy.gy)) {
        const path = findPath(enemy.gx, enemy.gy, plan.moveTo.gx, plan.moveTo.gy, enemy, battle);
        enqueueWalk(enemy, path);
        enqueue({
          dur: 0.01, elapsed: 0,
          step(dt, t, task) {
            if (!task._done) {
              task._done = true;
              applyMoveOutcome(enemy, plan.moveTo.gx, plan.moveTo.gy, plan.moveTo.anchorCost || 0);
            }
          },
        });
      }

      if ((plan.type === "attack" || plan.type === "attack_obstacle") && plan.skill) {
        enqueue({
          dur: 0.01, elapsed: 0,
          step(dt, t, task) {
            if (task._done) return;
            task._done = true;
            executeAction(enemy, plan.skill, plan.tx, plan.ty, () => {
              if (enemy.hp > 0 && enemy.placed && enemy.actionsTakenThisTurn < 2 && enemy.ap >= 36) {
                performEnemyCTBStep(enemy);
              } else {
                finishEnemyCTBTurn(enemy);
              }
            });
          },
        });
      } else {
        enqueue({
          dur: 0.14, elapsed: 0,
          step(dt, t, task) {
            if (!task._faced && plan.faceTarget) {
              task._faced = true;
              enemy.facing = getFacingFromDelta(plan.faceTarget.gx - enemy.gx, plan.faceTarget.gy - enemy.gy);
            }
            if (task.elapsed >= task.dur && !task._done) {
              task._done = true;
              finishEnemyCTBTurn(enemy);
            }
          },
        });
      }
    }

    function triggerOutcome(outcome) {
      flow = "result"; battle.telegraph = null; sfx.setIntense(false);
      uiMode = "move"; inspectedUnitId = null; spotlightUnitId = null; pendingIntercept = null; isWalkingAnim = false;
      ui.closeHexMenu();
      ui.hideHoverTag();
      if (ui.isDetailModalOpen()) ui.closeDetailModal();
      deployTray.classList.add("hidden");
      deployUnitTools.classList.add("cmd-hidden");
      startDialogue(outcome === "victory" ? DIALOGUES.victory : DIALOGUES.defeat, () => {
        flow = "result";
        resultTitle.textContent = outcome === "victory" ? "흑성 함락" : "작전 실패";
        resultTitle.style.color = outcome === "victory" ? "#f2c94c" : "#f43f5e";
        if (resultBackdrop) {
          resultBackdrop.src = outcome === "victory" ? PACK_BACKDROPS.throne : PACK_BACKDROPS.fortress;
          resultBackdrop.classList.remove("hidden");
        }
        statTurns.textContent = `${battle.turn}`;
        statMaxDmg.textContent = `${battle.stats.maxDamage}`;
        statSquads.textContent = `${battle.stats.battalionsCleared || 0} / ${Object.keys(battle.battalions || {}).length || 4}`;
        statBreaks.textContent = `${battle.stats.crits} / ${battle.stats.evades}`;
        resultModal.classList.remove("hidden");
        updateHUD();
      });
    }

    function resetGame(newDiff = difficulty) {
      difficulty = newDiff;
      sfx.unlock(); sfx.playTick(580, 0.05, 0.05);
      cutinBanner.classList.remove("active"); cutinOverlay.classList.add("hidden");
      resultModal.classList.add("hidden");
      deployTray.classList.add("hidden");
      deployUnitTools.classList.add("cmd-hidden");
      if (ui.isDetailModalOpen()) ui.closeDetailModal();
      try { settingsPopover.hidePopover(); } catch (_) {}
      mobileMinimapOpen = false; syncMinimapDrawer();
      battle = createInitialState(difficulty, "south");
      selectedUnitId = "shield";
      initVisuals();
      focusCameraOnZone("south");
      startDialogue(DIALOGUES.opening, () => enterDeployPhase());
    }

    // ==================== 72x72 Viewport-Culled Isometric Renderer ====================
    const RESPAWN_TILE_IDX_SET = new Set(RESPAWN_TILES.map((t) => t.gy * GRID_SIZE + t.gx));

    function drawTile(gx, gy, tables) {
      const elev = ELEV[gy][gx];
      if (elev < 0) return;

      const hw = (BASE_TILE_W / 2) * cam.zoom;
      const hh = (BASE_TILE_H / 2) * cam.zoom;
      const c = isoToScreen(gx, gy, elev);

      // Determine visible cliff skirt drop (extra deep where bordering void moat/chasm!)
      const leftVoid = isVoidTile(gx, gy + 1);
      const rightVoid = isVoidTile(gx + 1, gy);
      const leftDrop = leftVoid ? (elev + 2.4) : Math.max(0.72, elev - Math.max(0, ELEV[gy + 1][gx]) + 0.72);
      const rightDrop = rightVoid ? (elev + 2.4) : Math.max(0.72, elev - Math.max(0, ELEV[gy][gx + 1]) + 0.72);
      const wallHL = leftDrop * BASE_ELEV_H * cam.zoom;
      const wallHR = rightDrop * BASE_ELEV_H * cam.zoom;
      const maxWallH = Math.max(wallHL, wallHR);

      if (c.x + hw < -44 || c.x - hw > view.w + 44 || c.y + hh + maxWallH < -44 || c.y - hh > view.h + 44) return;

      const wallColL = ["#131821", "#1a202a", "#212731", "#282e3b", "#333340"][elev] || "#131821";
      const wallColR = ["#19202b", "#222a37", "#2b3341", "#343b4c", "#424150"][elev] || "#19202b";

      // Left (SW) cliff wall face
      ctx.beginPath();
      ctx.moveTo(c.x - hw, c.y); ctx.lineTo(c.x, c.y + hh);
      ctx.lineTo(c.x, c.y + hh + wallHL); ctx.lineTo(c.x - hw, c.y + wallHL);
      ctx.closePath();
      ctx.fillStyle = leftVoid ? "#0c1119" : wallColL;
      ctx.fill();

      // Right (SE) cliff wall face
      ctx.beginPath();
      ctx.moveTo(c.x + hw, c.y); ctx.lineTo(c.x, c.y + hh);
      ctx.lineTo(c.x, c.y + hh + wallHR); ctx.lineTo(c.x + hw, c.y + wallHR);
      ctx.closePath();
      ctx.fillStyle = rightVoid ? "#111722" : wallColR;
      ctx.fill();

      // Subtle dark-blue moat shimmer where south bailey/bridge meets void moat
      if ((leftVoid || rightVoid) && gy >= 44 && gy <= 61) {
        const shim = reducedMotion ? 0.28 : 0.20 + Math.sin(animTime * 2.2 + gx * 0.7 + gy * 0.5) * 0.10;
        ctx.strokeStyle = `rgba(56, 189, 248, ${shim.toFixed(3)})`;
        ctx.lineWidth = Math.max(1, 1.4 * cam.zoom);
        if (leftVoid) {
          ctx.beginPath();
          ctx.moveTo(c.x - hw, c.y + wallHL);
          ctx.lineTo(c.x, c.y + hh + wallHL);
          ctx.stroke();
        }
        if (rightVoid) {
          ctx.beginPath();
          ctx.moveTo(c.x + hw, c.y + wallHR);
          ctx.lineTo(c.x, c.y + hh + wallHR);
          ctx.stroke();
        }
      }

      const drawDiamond = () => {
        ctx.beginPath();
        ctx.moveTo(c.x, c.y - hh); ctx.lineTo(c.x + hw, c.y);
        ctx.lineTo(c.x, c.y + hh); ctx.lineTo(c.x - hw, c.y);
        ctx.closePath();
      };

      const tileKey = pickTerrainTileKey(gx, gy);
      const bakedTex = tileKey && BAKED_TILE_TEX[tileKey] && BAKED_TILE_TEX[tileKey][elev];

      if (bakedTex) {
        // Pre-clipped diamond canvas: zero ctx.clip() overhead per tile!
        ctx.drawImage(bakedTex, c.x - hw, c.y - hh, hw * 2, hh * 2);
      } else {
        ctx.save();
        drawDiamond(); ctx.clip();
        ctx.drawImage(TILE_TEX[elev] || TILE_TEX[0], c.x - hw, c.y - hh, hw * 2, hh * 2);
        ctx.restore();
      }
      if ((gx + gy) % 2 === 1 || isArchTile(gx, gy)) {
        drawDiamond();
        if ((gx + gy) % 2 === 1) { ctx.fillStyle = "rgba(6,10,16,0.10)"; ctx.fill(); }
        if (isArchTile(gx, gy)) { ctx.fillStyle = "rgba(6, 10, 18, 0.24)"; ctx.fill(); }
      }

      drawDiamond();
      ctx.strokeStyle = elev === 4 ? "rgba(242, 201, 76, 0.22)" : "rgba(218, 226, 238, 0.11)";
      ctx.lineWidth = 0.75;
      ctx.stroke();

      const idx = gy * GRID_SIZE + gx;

      // Subtle Allied Base Camp Respawn Pad Markers
      if (RESPAWN_TILE_IDX_SET.has(idx) && flow !== "deploy") {
        drawDiamond();
        ctx.strokeStyle = "rgba(56, 189, 248, 0.28)";
        ctx.lineWidth = 1.0;
        ctx.stroke();
      }

      // 2-Tier Cliff Rim Highlight (marks sheer |dElev| >= 2 drops between playable tiles!)
      if (elev >= 2) {
        const cliffEdges = [
          [gx, gy - 1, c.x - hw, c.y, c.x, c.y - hh],
          [gx + 1, gy, c.x, c.y - hh, c.x + hw, c.y],
          [gx, gy + 1, c.x + hw, c.y, c.x, c.y + hh],
          [gx - 1, gy, c.x - hw, c.y, c.x, c.y + hh],
        ];
        ctx.save();
        ctx.strokeStyle = "rgba(245, 158, 11, 0.76)";
        ctx.lineWidth = Math.max(1.5, 2.2 * cam.zoom);
        ctx.lineCap = "round";
        for (const [nx, ny, x1, y1, x2, y2] of cliffEdges) {
          if (inBounds(nx, ny) && ELEV[ny][nx] >= 0 && elev - ELEV[ny][nx] >= 2) {
            ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
          }
        }
        ctx.restore();
      }

      if (flow === "deploy" || flow === "map_editor") {
        if (tables.deployIntSet.has(idx)) {
          const sigilTex = BAKED_TILE_TEX.deploy_sigil && BAKED_TILE_TEX.deploy_sigil[elev];
          if (sigilTex) {
            ctx.globalAlpha = 0.62;
            ctx.drawImage(sigilTex, c.x - hw, c.y - hh, hw * 2, hh * 2);
            ctx.globalAlpha = 1;
          }
          drawDiamond();
          ctx.fillStyle = (flow === "deploy" && deployEditMode === "zone") ? "rgba(250, 204, 21, 0.20)" : "rgba(59, 130, 246, 0.18)";
          ctx.fill();
          ctx.strokeStyle = (flow === "deploy" && deployEditMode === "zone") ? "rgba(253, 224, 71, 0.78)" : "rgba(96, 165, 250, 0.72)";
          ctx.lineWidth = 1.2; ctx.stroke();
        } else if (flow === "deploy" && deployEditMode === "zone" && !isValidCustomDeployPaintTile(gx, gy, battle) && !isSolidMapTile(gx, gy)) {
          drawDiamond();
          ctx.fillStyle = "rgba(15, 23, 42, 0.45)"; ctx.fill();
        }
      }

      if (showExclusionZones && !isSolidMapTile(gx, gy)) {
        if (tables.allyExSet.has(idx)) {
          drawDiamond(); ctx.fillStyle = "rgba(56, 189, 248, 0.13)"; ctx.fill();
          ctx.strokeStyle = "rgba(56, 189, 248, 0.50)"; ctx.lineWidth = 1.1; ctx.stroke();
        }
        if (tables.enemyExSet.has(idx)) {
          // Clean Orange enemy ZOC (NO '+'/'×' glyphs!)
          drawDiamond(); ctx.fillStyle = "rgba(249, 115, 22, 0.18)"; ctx.fill();
          ctx.strokeStyle = "rgba(251, 146, 60, 0.64)"; ctx.lineWidth = 1.15; ctx.stroke();
        }
      }

      if (tables.telegraphSet.has(idx)) {
        const emberTex = BAKED_TILE_TEX.ember_crack && BAKED_TILE_TEX.ember_crack[elev];
        if (emberTex) {
          ctx.globalAlpha = 0.78;
          ctx.drawImage(emberTex, c.x - hw, c.y - hh, hw * 2, hh * 2);
          ctx.globalAlpha = 1;
        }
        const pulse = reducedMotion ? 0.35 : 0.26 + Math.sin(animTime * 4.5) * 0.1;
        drawDiamond(); ctx.fillStyle = `rgba(220, 38, 38, ${pulse.toFixed(3)})`; ctx.fill();
        ctx.strokeStyle = "#f87171"; ctx.lineWidth = 1.8; ctx.stroke();
      }

      const reachObj = tables.reachMap.get(idx);
      const isSkillT = tables.skillTargetSet.has(idx);
      const isDirectEnemy = tables.directEnemySet.has(idx);
      const isDirectObs = tables.directObsSet.has(idx);
      const isHover = tables.activePreviewIdx === idx;
      const isPending = tables.pendingIdx === idx;
      const isActiveTile = tables.activeUnitIdx === idx;

      if (reachObj) {
        drawDiamond();
        if (reachObj.isBacktrack) {
          ctx.fillStyle = reachObj.isOrigin ? "rgba(56, 189, 248, 0.34)" : "rgba(56, 189, 248, 0.22)";
          ctx.fill();
          ctx.strokeStyle = reachObj.isOrigin ? "#fde047" : "rgba(125, 211, 252, 0.85)";
          ctx.lineWidth = reachObj.isOrigin ? 1.8 : 1.3;
          ctx.stroke();
        } else {
          ctx.fillStyle = "rgba(16, 185, 129, 0.26)";
          ctx.fill();
          ctx.strokeStyle = "rgba(52, 211, 153, 0.78)";
          ctx.lineWidth = 1.3;
          ctx.stroke();
        }
      }
      if (isDirectEnemy) {
        const pulse = reducedMotion ? 0.34 : 0.24 + Math.sin(animTime * 5) * 0.08;
        drawDiamond(); ctx.fillStyle = `rgba(244, 63, 94, ${pulse.toFixed(3)})`; ctx.fill();
        ctx.strokeStyle = "#fb7185"; ctx.lineWidth = 1.8; ctx.stroke();
      } else if (isDirectObs) {
        const pulse = reducedMotion ? 0.34 : 0.22 + Math.sin(animTime * 5) * 0.08;
        drawDiamond(); ctx.fillStyle = `rgba(245, 158, 11, ${pulse.toFixed(3)})`; ctx.fill();
        ctx.strokeStyle = "#fbbf24"; ctx.lineWidth = 1.8; ctx.stroke();
      }
      if (isSkillT) {
        const act = tables.selectedAction;
        const isSmokeTool = act && Boolean(act.createSmoke);
        const isAllySkill = act && ["heal", "buff", "aegis", "item"].includes(act.type);
        drawDiamond();
        ctx.fillStyle = isSmokeTool ? "rgba(148, 163, 184, 0.30)" : isAllySkill ? "rgba(56, 189, 248, 0.26)" : "rgba(244, 63, 94, 0.28)";
        ctx.fill();
        ctx.strokeStyle = isSmokeTool ? "rgba(203, 213, 225, 0.82)" : isAllySkill ? "rgba(125, 211, 252, 0.82)" : "rgba(251, 113, 133, 0.80)";
        ctx.lineWidth = 1.3; ctx.stroke();
      }
      if (tables.aoePreviewSet.has(idx)) {
        const act = tables.aoePreviewAction;
        const isSup = act && ["heal", "buff", "item"].includes(act.type);
        drawDiamond();
        ctx.fillStyle = (act && act.createSmoke) ? "rgba(203, 213, 225, 0.42)" : isSup ? "rgba(56, 189, 248, 0.45)" : "rgba(242, 201, 76, 0.42)";
        ctx.fill();
        ctx.strokeStyle = (act && act.createSmoke) ? "#e2e8f0" : "#fde047";
        ctx.lineWidth = 1.8; ctx.stroke();
      }

      if (tables.smokeSet.has(idx)) {
        const drift = reducedMotion ? 0 : Math.sin(animTime * 2.1 + gx * 0.9 + gy * 0.7) * 3.5 * cam.zoom;
        drawDiamond();
        ctx.fillStyle = "rgba(148, 163, 184, 0.30)";
        ctx.fill();
        ctx.strokeStyle = "rgba(203, 213, 225, 0.48)";
        ctx.lineWidth = 1.1; ctx.stroke();
        ctx.save();
        ctx.fillStyle = "rgba(226, 232, 240, 0.24)";
        ctx.beginPath();
        ctx.ellipse(c.x - 7 * cam.zoom + drift, c.y - 4 * cam.zoom, hw * 0.46, hh * 0.44, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = "rgba(148, 163, 184, 0.28)";
        ctx.beginPath();
        ctx.ellipse(c.x + 8 * cam.zoom - drift * 0.7, c.y + 1 * cam.zoom, hw * 0.42, hh * 0.40, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      const fl = tables.flashMap.get(idx);
      if (fl) {
        const a = Math.max(0, 1 - fl.age / fl.life);
        ctx.save();
        ctx.globalAlpha = a * 0.7;
        drawDiamond(); ctx.fillStyle = fl.color; ctx.fill();
        ctx.globalAlpha = a;
        ctx.strokeStyle = "#ffffff"; ctx.lineWidth = 2.2;
        const r = 7 * cam.zoom;
        ctx.beginPath();
        ctx.moveTo(c.x - r, c.y - r * 0.55); ctx.lineTo(c.x + r, c.y + r * 0.55);
        ctx.moveTo(c.x + r, c.y - r * 0.55); ctx.lineTo(c.x - r, c.y + r * 0.55);
        ctx.stroke();
        ctx.restore();
      }

      if (isPending) {
        const pulse = reducedMotion ? 1 : 0.85 + Math.sin(animTime * 6) * 0.15;
        drawDiamond(); ctx.strokeStyle = `rgba(253, 224, 71, ${pulse.toFixed(3)})`; ctx.lineWidth = 2.8; ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(c.x, c.y - hh * 0.62); ctx.lineTo(c.x + hw * 0.62, c.y);
        ctx.lineTo(c.x, c.y + hh * 0.62); ctx.lineTo(c.x - hw * 0.62, c.y);
        ctx.closePath();
        ctx.strokeStyle = "#ffffff"; ctx.lineWidth = 1.4; ctx.stroke();
      } else if (isActiveTile) {
        drawDiamond(); ctx.strokeStyle = "#f2c94c"; ctx.lineWidth = 2.4; ctx.stroke();
      } else if (isHover && !isSolidMapTile(gx, gy)) {
        drawDiamond(); ctx.strokeStyle = "rgba(242, 201, 76, 0.85)"; ctx.lineWidth = 1.6; ctx.stroke();
      }
    }

    // Dynamic Occlusion Helper: checks if tall prop/wall overlaps any living unit behind it
    function computeOcclusionAlpha(propId, propDepth, px1, py1, px2, py2, unitBoxes, forceArchMatch = false) {
      let occluded = false;
      for (let i = 0; i < unitBoxes.length; i++) {
        const ub = unitBoxes[i];
        const inFront = forceArchMatch ? (ub.inArch || propDepth > ub.depth - 0.25) : (propDepth > ub.depth - 0.12);
        if (!inFront) continue;
        if (px1 < ub.x2 && px2 > ub.x1 && py1 < ub.y2 && py2 > ub.y1) {
          occluded = true;
          break;
        }
      }
      const targetAlpha = occluded ? 0.34 : 1.0;
      const prev = propAlphaMap.has(propId) ? propAlphaMap.get(propId) : 1.0;
      const next = reducedMotion
        ? targetAlpha
        : (prev + (targetAlpha - prev) * Math.min(1, lastFrameDt * 14));
      propAlphaMap.set(propId, Math.abs(next - targetAlpha) < 0.01 ? targetAlpha : next);
      return next;
    }

    function drawPropSprite(item, propDepth, unitBoxes) {
      const img = PACK_PROP_IMGS[item.key];
      if (!img || !img.complete || img.naturalWidth === 0) return false;
      const c = isoToScreen(item.gx, item.gy, item.elev);
      const meta = PROP_META[item.key];
      const dh = BASE_TILE_W * (item.scale || 1.35) * cam.zoom;
      const dw = dh * (img.naturalWidth / img.naturalHeight);

      let drawX, drawY, anchorY;
      if (meta && typeof meta.footAnchorX === "number" && typeof meta.footAnchorY === "number") {
        const sRatio = dh / (meta.height || img.naturalHeight);
        anchorY = c.y + BASE_TILE_H * (item.yOff ?? 0.16) * cam.zoom;
        drawX = c.x - meta.footAnchorX * sRatio;
        drawY = anchorY - meta.footAnchorY * sRatio;
      } else {
        anchorY = c.y + BASE_TILE_H * (item.yOff ?? 0.24) * cam.zoom;
        drawX = c.x - dw / 2;
        drawY = anchorY - dh;
      }

      if (drawX + dw < -90 || drawX > view.w + 90 || drawY + dh < -90 || drawY > view.h + 90) return true;

      let alpha = 1.0;
      if (item.occludable && item.propId) {
        alpha = computeOcclusionAlpha(item.propId, propDepth, drawX + dw * 0.12, drawY + dh * 0.05, drawX + dw * 0.88, drawY + dh * 0.94, unitBoxes);
      }

      ctx.save();
      ctx.globalAlpha = alpha;
      if (item.shadow !== false) {
        ctx.fillStyle = "rgba(5, 8, 14, 0.44)";
        ctx.beginPath();
        ctx.ellipse(c.x, anchorY - 2 * cam.zoom, Math.min(dw * 0.42, BASE_TILE_W * 0.62 * cam.zoom), BASE_TILE_H * 0.32 * cam.zoom, 0, 0, Math.PI * 2);
        ctx.fill();
      }
      if (item.glow) {
        const fl = reducedMotion ? 1 : 0.88 + Math.sin(animTime * 7.5 + item.gx * 1.7 + item.gy) * 0.14;
        const r = BASE_TILE_W * (item.flat ? 0.72 : 0.95) * cam.zoom * fl;
        const gyPos = item.flat ? anchorY : (anchorY - dh * 0.62);
        const g = ctx.createRadialGradient(c.x, gyPos, 2, c.x, gyPos, r);
        g.addColorStop(0, item.glow);
        g.addColorStop(1, "rgba(0,0,0,0)");
        ctx.fillStyle = g;
        ctx.beginPath(); ctx.arc(c.x, gyPos, r, 0, Math.PI * 2); ctx.fill();
      }
      ctx.drawImage(img, drawX, drawY, dw, dh);

      // Subtle architectural footprint outline when faded so wall/pillar position stays readable
      if (alpha < 0.92 && item.tileFootprint) {
        const hw = (BASE_TILE_W / 2) * cam.zoom * 0.82;
        const hh = (BASE_TILE_H / 2) * cam.zoom * 0.82;
        ctx.globalAlpha = 0.45;
        ctx.strokeStyle = "rgba(148, 163, 184, 0.72)";
        ctx.lineWidth = 1.2;
        ctx.setLineDash([4, 3]);
        ctx.beginPath();
        ctx.moveTo(c.x, c.y - hh); ctx.lineTo(c.x + hw, c.y);
        ctx.lineTo(c.x, c.y + hh); ctx.lineTo(c.x - hw, c.y);
        ctx.closePath();
        ctx.stroke();
      }
      ctx.restore();
      return true;
    }

    function drawPillar(p, depth, unitBoxes) {
      const key = p.variant || "pillar_stone";
      const pillarScale =
        key === "pillar_broken" ? 1.32 :
        key === "statue_knight" ? 1.66 :
        key === "blackstar_obelisk" ? 1.94 :
        key === "stigma_shrine" ? 2.02 :
        1.56;
      const pillarGlow =
        key === "blackstar_obelisk" ? "rgba(244, 63, 94, 0.36)" :
        key === "stigma_shrine" ? "rgba(56, 189, 248, 0.38)" :
        null;
      const drawn = drawPropSprite({
        key,
        propId: `pillar_${p.gx}_${p.gy}`,
        gx: p.gx,
        gy: p.gy,
        elev: safeElevAt(p.gx, p.gy),
        scale: pillarScale,
        yOff: (key === "blackstar_obelisk" || key === "stigma_shrine") ? 0.24 : 0.30,
        ...(pillarGlow ? { glow: pillarGlow } : {}),
        occludable: true,
        tileFootprint: true,
      }, depth, unitBoxes);
      if (drawn) return;

      const c = isoToScreen(p.gx, p.gy, safeElevAt(p.gx, p.gy));
      const hw = BASE_TILE_W * 0.34 * cam.zoom, hh = BASE_TILE_H * 0.34 * cam.zoom, h = BASE_TILE_W * 0.9 * cam.zoom;
      if (c.x + hw < -40 || c.x - hw > view.w + 40 || c.y + hh < -40 || c.y - h - hh > view.h + 40) return;
      const alpha = computeOcclusionAlpha(`pillar_${p.gx}_${p.gy}`, depth, c.x - hw, c.y - h - hh, c.x + hw, c.y + hh, unitBoxes);
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.beginPath(); ctx.moveTo(c.x - hw, c.y); ctx.lineTo(c.x, c.y + hh); ctx.lineTo(c.x, c.y + hh - h); ctx.lineTo(c.x - hw, c.y - h); ctx.closePath();
      ctx.fillStyle = "#2b323e"; ctx.fill(); ctx.strokeStyle = "rgba(201,155,66,0.22)"; ctx.lineWidth = 1; ctx.stroke();
      ctx.beginPath(); ctx.moveTo(c.x + hw, c.y); ctx.lineTo(c.x, c.y + hh); ctx.lineTo(c.x, c.y + hh - h); ctx.lineTo(c.x + hw, c.y - h); ctx.closePath();
      ctx.fillStyle = "#3a4352"; ctx.fill(); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(c.x, c.y - hh - h); ctx.lineTo(c.x + hw, c.y - h); ctx.lineTo(c.x, c.y + hh - h); ctx.lineTo(c.x - hw, c.y - h); ctx.closePath();
      ctx.fillStyle = "#4c5666"; ctx.fill(); ctx.strokeStyle = "rgba(255,232,179,0.26)"; ctx.stroke();
      ctx.restore();
    }

    function drawWallBlock(w, depth, unitBoxes) {
      const key = w.propKey || (w.orientation === "ne" ? "castle_wall_ne" : "castle_wall_nw");
      const wallScale =
        key === "bastion_corner_tower" ? 1.98 :
        key === "iron_portcullis_arch" ? 2.08 :
        (w.kind === "gate_arch" ? 1.85 : 1.62);
      const wallYOff =
        key === "iron_portcullis_arch" ? 0.14 :
        key === "bastion_corner_tower" ? 0.26 :
        0.24;
      const drawn = drawPropSprite({
        key,
        propId: `wall_${w.gx}_${w.gy}`,
        gx: w.gx,
        gy: w.gy,
        elev: safeElevAt(w.gx, w.gy),
        scale: wallScale,
        yOff: wallYOff,
        occludable: true,
        tileFootprint: true,
      }, depth, unitBoxes);
      if (drawn) return;

      const c = isoToScreen(w.gx, w.gy, safeElevAt(w.gx, w.gy));
      const hw = BASE_TILE_W * 0.48 * cam.zoom, hh = BASE_TILE_H * 0.48 * cam.zoom, h = BASE_TILE_W * 1.1 * cam.zoom;
      const alpha = computeOcclusionAlpha(`wall_${w.gx}_${w.gy}`, depth, c.x - hw, c.y - h - hh, c.x + hw, c.y + hh, unitBoxes);
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.fillStyle = "#242c38"; ctx.strokeStyle = "rgba(242,201,76,0.25)"; ctx.lineWidth = 1.1;
      ctx.beginPath(); ctx.moveTo(c.x - hw, c.y); ctx.lineTo(c.x, c.y + hh); ctx.lineTo(c.x, c.y + hh - h); ctx.lineTo(c.x - hw, c.y - h); ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.fillStyle = "#313b4b";
      ctx.beginPath(); ctx.moveTo(c.x + hw, c.y); ctx.lineTo(c.x, c.y + hh); ctx.lineTo(c.x, c.y + hh - h); ctx.lineTo(c.x + hw, c.y - h); ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.restore();
    }

    // Overhead Stone Gatehouse Arch Lintel spanning the Under-Gate Corridor (x=34..37, y=40)
    function drawUnderGateArchOverhead(depth, unitBoxes) {
      const leftC = isoToScreen(34, 40, 1);
      const rightC = isoToScreen(37, 40, 1);
      const midX = (leftC.x + rightC.x) / 2;
      const midY = (leftC.y + rightC.y) / 2;
      const spanW = Math.hypot(rightC.x - leftC.x, rightC.y - leftC.y) + BASE_TILE_W * 0.6 * cam.zoom;
      const archH = BASE_TILE_W * 1.48 * cam.zoom;
      if (midX + spanW < -80 || midX - spanW > view.w + 80 || midY + 40 < -80 || midY - archH > view.h + 80) return;

      const alpha = computeOcclusionAlpha(
        "south_gate_arch_lintel",
        depth,
        midX - spanW * 0.52, midY - archH, midX + spanW * 0.52, midY + 12 * cam.zoom,
        unitBoxes,
        true
      );

      ctx.save();
      ctx.globalAlpha = alpha * 0.92;
      const beamTopY = midY - archH;
      const beamH = 26 * cam.zoom;
      const angle = Math.atan2(rightC.y - leftC.y, rightC.x - leftC.x);
      ctx.translate(midX, beamTopY + beamH * 0.5);
      ctx.rotate(angle);

      // Battlement stone bridge lintel
      ctx.fillStyle = "#1d2431";
      ctx.strokeStyle = "rgba(242, 201, 76, 0.42)";
      ctx.lineWidth = Math.max(1.2, 1.8 * cam.zoom);
      ctx.fillRect(-spanW * 0.48, -beamH * 0.5, spanW * 0.96, beamH);
      ctx.strokeRect(-spanW * 0.48, -beamH * 0.5, spanW * 0.96, beamH);

      // Crenellations along top rim
      const teeth = 5;
      const tw = (spanW * 0.88) / (teeth * 2 - 1);
      ctx.fillStyle = "#2b3546";
      for (let i = 0; i < teeth; i++) {
        const tx = -spanW * 0.44 + i * tw * 2;
        ctx.fillRect(tx, -beamH * 0.5 - 8 * cam.zoom, tw, 8 * cam.zoom);
      }
      ctx.restore();
    }

    function drawDestructibleObstacle(obs, depth, unitBoxes, tables) {
      const elev = safeElevAt(obs.gx, obs.gy);
      const key = obs.propKey || obs.kind || "wood_fence";
      const isGate = obs.kind === "wood_gate";
      const isTallObs = isGate || obs.kind === "wood_fence" || obs.kind === "siege_shield_wall" || obs.kind === "blackstar_ward_crystal";
      const obsScale =
        isGate ? 1.56 :
        obs.kind === "wood_fence" ? 1.42 :
        obs.kind === "sandbag_wall" ? 1.14 :
        obs.kind === "cheval_de_frise" ? 1.30 :
        obs.kind === "siege_shield_wall" ? 1.54 :
        obs.kind === "alchemy_powder_keg" ? 1.18 :
        obs.kind === "blackstar_ward_crystal" ? 1.70 :
        1.24;
      const obsYOff =
        (obs.kind === "cheval_de_frise" || obs.kind === "siege_shield_wall") ? 0.14 :
        isGate ? 0.20 :
        0.24;
      const obsGlow =
        obs.kind === "alchemy_powder_keg" ? "rgba(251, 146, 60, 0.28)" :
        obs.kind === "blackstar_ward_crystal" ? "rgba(244, 63, 94, 0.36)" :
        null;
      const drawn = drawPropSprite({
        key,
        propId: `obs_${obs.id}`,
        gx: obs.gx,
        gy: obs.gy,
        elev,
        scale: obsScale,
        yOff: obsYOff,
        ...(obsGlow ? { glow: obsGlow } : {}),
        occludable: isTallObs,
        tileFootprint: true,
      }, depth, unitBoxes);

      const c = isoToScreen(obs.gx, obs.gy, elev);
      if (!drawn) {
        const hw = BASE_TILE_W * 0.38 * cam.zoom, hh = BASE_TILE_H * 0.34 * cam.zoom, h = BASE_TILE_W * 0.65 * cam.zoom;
        ctx.save();
        ctx.fillStyle = isGate ? "#5c3419" : "#784421";
        ctx.strokeStyle = "#d97706"; ctx.lineWidth = 1.3;
        ctx.beginPath(); ctx.moveTo(c.x - hw, c.y); ctx.lineTo(c.x, c.y + hh); ctx.lineTo(c.x, c.y + hh - h); ctx.lineTo(c.x - hw, c.y - h); ctx.closePath(); ctx.fill(); ctx.stroke();
        ctx.fillStyle = isGate ? "#6e3f1f" : "#8d5229";
        ctx.beginPath(); ctx.moveTo(c.x + hw, c.y); ctx.lineTo(c.x, c.y + hh); ctx.lineTo(c.x, c.y + hh - h); ctx.lineTo(c.x + hw, c.y - h); ctx.closePath(); ctx.fill(); ctx.stroke();
        ctx.restore();
      }

      // Show overhead HP bar on obstacle when damaged, hovered, or targetable!
      const idx = obs.gy * GRID_SIZE + obs.gx;
      const showHp = obs.hp < obs.maxHp || tables.directObsSet.has(idx) || tables.skillTargetSet.has(idx) || tables.activePreviewIdx === idx;
      if (showHp) {
        const barW = 38 * Math.max(0.7, cam.zoom);
        const barX = c.x - barW / 2;
        const barY = c.y - BASE_TILE_W * (isTallObs ? 1.28 : 1.06) * cam.zoom;
        const pct = clamp(obs.hp / Math.max(1, obs.maxHp), 0, 1);
        ctx.save();
        ctx.fillStyle = "rgba(8, 12, 18, 0.90)";
        ctx.fillRect(barX - 1, barY - 1, barW + 2, 6);
        ctx.fillStyle = pct <= 0.35 ? "#ef4444" : "#f59e0b";
        ctx.fillRect(barX, barY, barW * pct, 4);
        ctx.restore();
      }
    }

    function drawDestroyedRubble(obs) {
      const elev = safeElevAt(obs.gx, obs.gy);
      const drawn = drawPropSprite({
        key: "rubble_debris",
        gx: obs.gx,
        gy: obs.gy,
        elev,
        scale: 0.72,
        yOff: 0.04,
        shadow: false,
        occludable: false,
      }, obs.gx + obs.gy - 0.3, []);
      if (!drawn) {
        const c = isoToScreen(obs.gx, obs.gy, elev);
        ctx.save();
        ctx.fillStyle = "rgba(120, 72, 36, 0.65)";
        ctx.beginPath();
        ctx.ellipse(c.x, c.y, BASE_TILE_W * 0.28 * cam.zoom, BASE_TILE_H * 0.24 * cam.zoom, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
    }

    // Native-resolution cached 2-ring fluorescent silhouette (ZERO shadowBlur, 1 drawImage per frame!)
    function getCachedSilhouetteCanvas(sp, styleKey, outerColor, innerColor, outerRad = 7, innerRad = 3.5) {
      const cacheKey = `${sp.spriteKey}|${sp.key}|${styleKey}`;
      const hit = silhouetteCache.get(cacheKey);
      if (hit) return hit;

      const w = Math.max(1, sp.meta.width || sp.img.naturalWidth);
      const h = Math.max(1, sp.meta.height || sp.img.naturalHeight);
      const pad = SIL_PAD;

      // Bake solid tinted masks once per ring color
      const makeTint = (col) => {
        const c = document.createElement("canvas");
        c.width = w; c.height = h;
        const g = c.getContext("2d");
        g.drawImage(sp.img, 0, 0, w, h);
        g.globalCompositeOperation = "source-in";
        g.fillStyle = col;
        g.fillRect(0, 0, w, h);
        return c;
      };

      const outCanvas = document.createElement("canvas");
      outCanvas.width = w + pad * 2;
      outCanvas.height = h + pad * 2;
      const og = outCanvas.getContext("2d");

      const drawRing = (mask, r, alpha) => {
        const d = r * 0.72;
        const offs = [[r, 0], [-r, 0], [0, r], [0, -r], [d, d], [-d, d], [d, -d], [-d, -d]];
        og.globalAlpha = alpha;
        for (let i = 0; i < offs.length; i++) {
          og.drawImage(mask, pad + offs[i][0], pad + offs[i][1], w, h);
        }
      };

      const outerMask = makeTint(outerColor);
      drawRing(outerMask, outerRad, 0.34);
      const innerMask = innerColor === outerColor ? outerMask : makeTint(innerColor);
      drawRing(innerMask, innerRad, 0.96);

      if (silhouetteCache.size > 64) {
        const firstKey = silhouetteCache.keys().next().value;
        if (firstKey !== undefined) silhouetteCache.delete(firstKey);
      }
      silhouetteCache.set(cacheKey, outCanvas);
      return outCanvas;
    }

    function drawFluorescentSilhouette(sp, ax, ay, dw, dh, s, styleKey, outerColor, innerColor, alpha = 0.95) {
      const cached = getCachedSilhouetteCanvas(sp, styleKey, outerColor, innerColor);
      const padScaled = SIL_PAD * s;
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.drawImage(cached, -ax - padScaled, -ay - padScaled, dw + padScaled * 2, dh + padScaled * 2);
      ctx.restore();
    }

    function drawUnit(u, swappableIds, interceptIds, activeActorId) {
      const v = ensureUnitVis(u);
      const p = isoToScreen(v.rgx, v.rgy, bilinearElev(v.rgx, v.rgy));
      const s = ((BASE_TILE_W * 1.54) / 212) * cam.zoom;
      if (p.x < -140 || p.x > view.w + 140 || p.y < -140 || p.y > view.h + 150) return;

      const sp = resolveUnitSprite(u, v.pose);
      if (!sp.img || !sp.img.complete || sp.img.naturalWidth === 0) return;

      const dw = sp.meta.width * s, dh = sp.meta.height * s;
      const ax = sp.meta.footAnchorX * s, ay = sp.meta.footAnchorY * s;
      const lx = v.lungeX * cam.zoom, ly = v.lungeY * cam.zoom, oy = v.offsetY * cam.zoom;

      const isInspected = inspectedUnitId === u.id;
      const isActive = activeActorId === u.id;
      const isSpotlighted = spotlightUnitId === u.id && spotlightTimer > 0;
      const isSelectedEnemy = isInspected && u.team === "enemy";
      const isSelectedAlly = (isInspected && u.team === "ally") || (isActive && u.team === "ally");

      ctx.save();
      const shadowScale = 1 - Math.min(0.3, Math.abs(v.offsetY) * 0.025);
      ctx.fillStyle = "rgba(5,8,12,0.56)";
      ctx.beginPath();
      ctx.ellipse(p.x + lx, p.y + ly + 1, BASE_TILE_W * (u.isBoss ? 0.40 : 0.31) * cam.zoom * shadowScale, BASE_TILE_H * 0.28 * cam.zoom * shadowScale, 0, 0, Math.PI * 2);
      ctx.fill();

      // Selected Enemy CTB / Click Spotlight Shaft + Pulsing Beacon Ring
      if (isSelectedEnemy || isSpotlighted) {
        const pulse = reducedMotion ? 0.9 : 0.68 + Math.sin(animTime * 6.4) * 0.30;
        const shaftAlpha = isSpotlighted ? Math.min(0.42, (spotlightTimer / 2.8) * 0.45 + 0.12) : 0.16;
        const ringColor = u.team === "enemy" ? "#fbbf24" : "#22d3ee";
        const innerColor = u.team === "enemy" ? "#fb7185" : "#38bdf8";

        const shaftH = 148 * cam.zoom;
        const grad = ctx.createLinearGradient(p.x, p.y - shaftH, p.x, p.y + 8 * cam.zoom);
        grad.addColorStop(0, "rgba(0,0,0,0)");
        grad.addColorStop(0.55, u.team === "enemy" ? `rgba(251, 191, 36, ${(shaftAlpha * 0.65).toFixed(3)})` : `rgba(34, 211, 238, ${(shaftAlpha * 0.65).toFixed(3)})`);
        grad.addColorStop(1, u.team === "enemy" ? `rgba(251, 113, 133, ${shaftAlpha.toFixed(3)})` : `rgba(56, 189, 248, ${shaftAlpha.toFixed(3)})`);
        ctx.fillStyle = grad;
        ctx.fillRect(p.x - BASE_TILE_W * 0.34 * cam.zoom, p.y - shaftH, BASE_TILE_W * 0.68 * cam.zoom, shaftH + 6 * cam.zoom);

        ctx.strokeStyle = ringColor;
        ctx.globalAlpha = pulse;
        ctx.lineWidth = 2.8;
        ctx.beginPath();
        ctx.ellipse(p.x, p.y + 1, BASE_TILE_W * (0.48 + (1 - pulse) * 0.08) * cam.zoom, BASE_TILE_H * (0.44 + (1 - pulse) * 0.08) * cam.zoom, 0, 0, Math.PI * 2);
        ctx.stroke();

        ctx.strokeStyle = innerColor;
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.ellipse(p.x, p.y + 1, BASE_TILE_W * 0.37 * cam.zoom, BASE_TILE_H * 0.34 * cam.zoom, 0, 0, Math.PI * 2);
        ctx.stroke();
        ctx.globalAlpha = 1;
      }

      // Guard / Overwatch Hexagonal Shield Aura
      if (u.overwatchBonus) {
        const gp = reducedMotion ? 0.85 : 0.62 + Math.sin(animTime * 4.8) * 0.25;
        ctx.strokeStyle = `rgba(56, 189, 248, ${gp.toFixed(3)})`;
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        for (let k = 0; k < 6; k++) {
          const ang = (Math.PI / 3) * k;
          const hx = p.x + Math.cos(ang) * BASE_TILE_W * 0.44 * cam.zoom;
          const hy = p.y + 1 + Math.sin(ang) * BASE_TILE_H * 0.42 * cam.zoom;
          if (k === 0) ctx.moveTo(hx, hy); else ctx.lineTo(hx, hy);
        }
        ctx.closePath();
        ctx.stroke();
      } else if (isPhalanxShielded(u, battle) || u.guardTurns > 0) {
        ctx.strokeStyle = "rgba(56,189,248,0.55)"; ctx.lineWidth = 1.8;
        ctx.beginPath(); ctx.ellipse(p.x, p.y + 1, BASE_TILE_W * 0.4 * cam.zoom, BASE_TILE_H * 0.38 * cam.zoom, 0, 0, Math.PI * 2); ctx.stroke();
      }

      if (swappableIds && swappableIds.has(u.id)) {
        const pulse = reducedMotion ? 0.8 : 0.55 + Math.sin(animTime * 5.2) * 0.3;
        ctx.strokeStyle = `rgba(52, 211, 153, ${pulse.toFixed(3)})`; ctx.lineWidth = 2.4;
        ctx.beginPath(); ctx.ellipse(p.x, p.y + 1, BASE_TILE_W * 0.44 * cam.zoom, BASE_TILE_H * 0.42 * cam.zoom, 0, 0, Math.PI * 2); ctx.stroke();
      }
      if (interceptIds && interceptIds.has(u.id)) {
        const pulse = reducedMotion ? 0.9 : 0.6 + Math.sin(animTime * 6.5) * 0.32;
        ctx.strokeStyle = `rgba(245, 158, 11, ${pulse.toFixed(3)})`; ctx.lineWidth = 2.8;
        ctx.beginPath(); ctx.ellipse(p.x, p.y + 1, BASE_TILE_W * 0.47 * cam.zoom, BASE_TILE_H * 0.44 * cam.zoom, 0, 0, Math.PI * 2); ctx.stroke();
      }
      if (u.isBoss && battle.bossAwakened) {
        const aura = reducedMotion ? 0.45 : 0.35 + Math.sin(animTime * 4) * 0.14;
        ctx.strokeStyle = `rgba(239,68,68,${aura.toFixed(3)})`; ctx.lineWidth = 2.6;
        ctx.beginPath(); ctx.ellipse(p.x, p.y + 1, BASE_TILE_W * 0.46 * cam.zoom, BASE_TILE_H * 0.42 * cam.zoom, 0, 0, Math.PI * 2); ctx.stroke();
      }

      // Facing pip
      const fv = DIR_VEC[u.facing] || [0, 1];
      const batCol = battle.battalions?.[u.battalionId]?.color || battle.squads?.[u.squadId]?.color || "#f87171";
      ctx.fillStyle = u.team === "ally" ? "#f3ca6b" : batCol;
      ctx.beginPath();
      ctx.arc(p.x + (fv[0] - fv[1]) * (BASE_TILE_W * 0.32 * cam.zoom), p.y + (fv[0] + fv[1]) * (BASE_TILE_H * 0.32 * cam.zoom), 2.7 * cam.zoom, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      let breathSX = v.scaleX, breathSY = v.scaleY;
      if (v.pose === "idle" && !reducedMotion) {
        const b = Math.sin(animTime * 2.8 + u.gx * 1.1 + u.gy * 0.3);
        breathSY *= 1 + b * 0.018; breathSX *= 1 - b * 0.01;
      }

      ctx.save();
      ctx.translate(p.x + lx, p.y + ly + oy);
      ctx.scale(sp.flipX ? -breathSX : breathSX, breathSY);

      // Cached zero-shadowBlur Fluorescent Silhouette Outline (1 drawImage!) BEFORE sharp sprite
      if (isSelectedEnemy) {
        const pulseA = reducedMotion ? 0.95 : 0.82 + Math.sin(animTime * 6.0) * 0.16;
        drawFluorescentSilhouette(sp, ax, ay, dw, dh, s, "enemy_sel", "#fbbf24", "#fb7185", pulseA);
      } else if (isSelectedAlly) {
        const pulseA = reducedMotion ? 0.90 : 0.76 + Math.sin(animTime * 4.8) * 0.20;
        drawFluorescentSilhouette(sp, ax, ay, dw, dh, s, "ally_sel", "#22d3ee", "#67e8f9", pulseA);
      } else if (isActive && u.team === "enemy") {
        drawFluorescentSilhouette(sp, ax, ay, dw, dh, s, "enemy_act", "#f43f5e", "#fb7185", 0.90);
      }

      const isStandbyEnemy = u.team === "enemy" && battle.squads[u.squadId] && !battle.squads[u.squadId].alerted;
      if (isStandbyEnemy && !isSelectedEnemy) {
        ctx.globalAlpha = 0.88;
      }
      ctx.drawImage(sp.img, -ax, -ay, dw, dh);
      ctx.globalAlpha = 1;

      if (v.flashTimer > 0) {
        tintCanvas.width = Math.max(1, Math.ceil(dw)); tintCanvas.height = Math.max(1, Math.ceil(dh));
        tintCtx.clearRect(0, 0, tintCanvas.width, tintCanvas.height);
        tintCtx.globalCompositeOperation = "source-over"; tintCtx.drawImage(sp.img, 0, 0, dw, dh);
        tintCtx.globalCompositeOperation = "source-in"; tintCtx.fillStyle = "#ffffff";
        tintCtx.fillRect(0, 0, tintCanvas.width, tintCanvas.height);
        ctx.globalAlpha = Math.min(0.85, v.flashTimer * 6);
        ctx.drawImage(tintCanvas, -ax, -ay);
      }
      ctx.restore();

      // Overhead micro HP / SP bar + condition dot + Boss/Commander crown ONLY (NO static G1/G4 text!)
      const barW = (u.isBoss ? 56 : u.commandTier === 1 ? 46 : 38) * Math.max(0.7, cam.zoom);
      const barX = p.x + lx - barW / 2;
      const barY = p.y + ly - sp.idleMeta.height * s * 0.96 - 10 * cam.zoom;
      const band = getConditionBand(u);

      ctx.save();
      ctx.fillStyle = "rgba(8,12,18,0.88)";
      ctx.fillRect(barX - 1, barY - 1, barW + 2, u.team === "ally" ? 7 : 5);
      ctx.fillStyle = u.team === "ally" ? "#2ea885" : (u.isBoss ? "#f59e0b" : batCol);
      ctx.fillRect(barX, barY, barW * clamp(u.hp / Math.max(1, u.maxHp), 0, 1), 3.5);
      if (u.team === "ally") {
        ctx.fillStyle = u.sp >= 100 ? "#fde047" : "#38bdf8";
        ctx.fillRect(barX, barY + 3.5, barW * clamp((u.sp || 0) / Math.max(1, u.maxSp || 100), 0, 1), 2);
        if (interceptIds && interceptIds.has(u.id)) {
          ctx.fillStyle = "#fbbf24";
          ctx.font = "900 12px system-ui, sans-serif"; ctx.textAlign = "center";
          ctx.fillText("⚡", p.x + lx, barY - 4);
        } else if (swappableIds && swappableIds.has(u.id)) {
          ctx.fillStyle = "#34d399";
          ctx.font = "900 12px system-ui, sans-serif"; ctx.textAlign = "center";
          ctx.fillText("⇄", p.x + lx, barY - 4);
        }
      } else if (u.isBoss || u.commandTier === 1) {
        // Tiny leader crown / star icon ONLY (never static squad text!)
        ctx.fillStyle = u.isBoss ? "#fde047" : "#f59e0b";
        ctx.font = `900 ${Math.round(11 * Math.max(0.85, cam.zoom))}px system-ui, sans-serif`;
        ctx.textAlign = "center";
        ctx.fillText(u.isBoss ? "♛" : "★", p.x + lx, barY - 3);
      }

      // Condition dot beside overhead bar
      ctx.fillStyle = band.color;
      ctx.beginPath();
      ctx.arc(barX + barW + 4.5, barY + 2, 2.3, 0, Math.PI * 2);
      ctx.fill();

      if (u.isBoss && battle.telegraph && battle.telegraph.casterId === u.id) {
        const sy = barY - 18;
        ctx.fillStyle = "rgba(8,12,18,0.9)"; ctx.fillRect(barX - 1, sy - 1, barW + 2, 6);
        ctx.fillStyle = "#38bdf8"; ctx.fillRect(barX, sy, barW * clamp(battle.telegraph.chargeHp / battle.telegraph.maxChargeHp, 0, 1), 4);
        ctx.fillStyle = "#e0f2fe"; ctx.font = "700 10px ui-monospace, monospace"; ctx.textAlign = "center";
        ctx.fillText(`BREAK ${battle.telegraph.chargeHp}`, p.x, sy - 3);
      }
      ctx.restore();
    }

    function drawDirectAttackBrackets() {
      if (flow !== "player" || (uiMode !== "move" && uiMode !== "menu")) return;
      if (directAttackTargets.length === 0 && directAttackObstacles.length === 0) return;
      const pulse = reducedMotion ? 0 : Math.sin(animTime * 6.5) * 2.5 * cam.zoom;

      const drawBox = (px, cy, bw, bh, isHov, defaultColor) => {
        const arm = 7 * cam.zoom;
        ctx.save();
        ctx.strokeStyle = isHov ? "#fde047" : defaultColor;
        ctx.lineWidth = isHov ? 2.4 : 1.9;
        ctx.lineCap = "square";
        ctx.beginPath();
        ctx.moveTo(px - bw, cy - bh + arm); ctx.lineTo(px - bw, cy - bh); ctx.lineTo(px - bw + arm, cy - bh);
        ctx.moveTo(px + bw - arm, cy - bh); ctx.lineTo(px + bw, cy - bh); ctx.lineTo(px + bw, cy - bh + arm);
        ctx.moveTo(px + bw, cy + bh - arm); ctx.lineTo(px + bw, cy + bh); ctx.lineTo(px + bw - arm, cy + bh);
        ctx.moveTo(px - bw + arm, cy + bh); ctx.lineTo(px - bw, cy + bh); ctx.lineTo(px - bw, cy + bh - arm);
        ctx.stroke();
        ctx.restore();
      };

      for (const enemy of directAttackTargets) {
        const v = ensureUnitVis(enemy);
        const p = isoToScreen(v.rgx, v.rgy, bilinearElev(v.rgx, v.rgy));
        const bw = (enemy.isBoss ? 28 : 22) * cam.zoom + pulse;
        const bh = (enemy.isBoss ? 34 : 26) * cam.zoom + pulse * 0.6;
        const cy = p.y - (enemy.isBoss ? 36 : 28) * cam.zoom;
        const isHov = hoverTile && hoverTile.gx === enemy.gx && hoverTile.gy === enemy.gy;
        drawBox(p.x, cy, bw, bh, isHov, "#f43f5e");
      }

      for (const obs of directAttackObstacles) {
        if (obs.destroyed || obs.hp <= 0) continue;
        const p = isoToScreen(obs.gx, obs.gy, safeElevAt(obs.gx, obs.gy));
        const bw = 24 * cam.zoom + pulse;
        const bh = 24 * cam.zoom + pulse * 0.6;
        const cy = p.y - 24 * cam.zoom;
        const isHov = hoverTile && hoverTile.gx === obs.gx && hoverTile.gy === obs.gy;
        drawBox(p.x, cy, bw, bh, isHov, "#f59e0b");
      }
    }

    function drawHoverTileCostPill() {
      if (flow !== "player" || (uiMode !== "move" && uiMode !== "menu") || !hoverTile) return;
      const actor = getActiveUnit();
      if (!actor || actor.team !== "ally") return;
      const t = reachableTiles.find((r) => r.gx === hoverTile.gx && r.gy === hoverTile.gy);
      if (!t) return;

      const c = isoToScreen(t.gx, t.gy, safeElevAt(t.gx, t.gy));
      const dElev = safeElevAt(t.gx, t.gy) - safeElevAt(actor.gx, actor.gy);
      let label, fg, border;
      if (t.isBacktrack) {
        label = `+${Math.abs(t.deltaMv)} MV ↩`;
        fg = "#7dd3fc"; border = "#38bdf8";
      } else if (dElev > 0) {
        label = `-${t.deltaMv} MV ▲`;
        fg = "#fde047"; border = "#f59e0b";
      } else if (dElev < 0) {
        label = `-${t.deltaMv} MV ▼`;
        fg = "#6ee7b7"; border = "#10b981";
      } else {
        label = `-${t.deltaMv} MV`;
        fg = "#f1f5f9"; border = "rgba(148,163,184,0.7)";
      }

      ctx.save();
      ctx.font = "800 11px ui-monospace, SFMono-Regular, Menlo, monospace";
      const tw = ctx.measureText(label).width + 14;
      const th = 20;
      const px = Math.round(c.x - tw / 2);
      const py = Math.round(c.y - 26 * cam.zoom - th);
      ctx.fillStyle = "rgba(7, 11, 18, 0.92)";
      ctx.strokeStyle = border;
      ctx.lineWidth = 1.3;
      ctx.fillRect(px, py, tw, th);
      ctx.strokeRect(px, py, tw, th);
      ctx.fillStyle = fg;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(label, c.x, py + th / 2 + 0.5);
      ctx.restore();
    }

    function drawFacingArrows(u) {
      const p = isoToScreen(u.gx, u.gy, safeElevAt(u.gx, u.gy));
      const hw = (BASE_TILE_W / 2) * cam.zoom;
      const hh = (BASE_TILE_H / 2) * cam.zoom;
      const activeDir = facingHoverDir || u.facing;
      const bob = reducedMotion ? 0 : Math.sin(animTime * 7) * 2.5 * cam.zoom;

      ctx.save();
      ctx.strokeStyle = "rgba(242, 201, 76, 0.55)";
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.ellipse(p.x, p.y, hw * 0.48, hh * 0.48, 0, 0, Math.PI * 2);
      ctx.stroke();

      for (const dir of DIR_ORDER) {
        const fv = DIR_VEC[dir];
        const isActive = dir === activeDir;
        const ux = (fv[0] - fv[1]) * hw;
        const uy = (fv[0] + fv[1]) * hh;
        const len = Math.hypot(ux, uy) || 1;
        const nx = ux / len, ny = uy / len;
        const px = -ny, py = nx;

        const baseDist = len * (isActive ? 1.35 : 1.18) + (isActive ? bob : 0);
        const cx = p.x + nx * baseDist;
        const cy = p.y + ny * baseDist;
        const tipDist = (isActive ? 19 : 15) * cam.zoom;
        const backDist = (isActive ? 9 : 7) * cam.zoom;
        const wingW = (isActive ? 13 : 10.5) * cam.zoom;

        ctx.beginPath();
        ctx.moveTo(cx + nx * tipDist, cy + ny * tipDist);
        ctx.lineTo(cx - nx * backDist + px * wingW, cy - ny * backDist + py * wingW);
        ctx.lineTo(cx - nx * (backDist * 0.35), cy - ny * (backDist * 0.35));
        ctx.lineTo(cx - nx * backDist - px * wingW, cy - ny * backDist - py * wingW);
        ctx.closePath();

        if (isActive) {
          ctx.strokeStyle = "rgba(242, 201, 76, 0.45)";
          ctx.lineWidth = 5;
          ctx.stroke();
          ctx.fillStyle = "#fde047";
          ctx.strokeStyle = "#ffffff";
          ctx.lineWidth = 2;
        } else {
          ctx.fillStyle = "rgba(15, 23, 42, 0.84)";
          ctx.strokeStyle = "rgba(242, 201, 76, 0.78)";
          ctx.lineWidth = 1.5;
        }
        ctx.fill();
        ctx.stroke();
      }
      ctx.restore();
    }

    function drawSealedGapBarriers() {
      const links = [...getSealedGapLinks("ally", battle), ...getSealedGapLinks("enemy", battle)];
      if (links.length === 0) return;
      const pulse = reducedMotion ? 0.85 : 0.72 + Math.sin(animTime * 4.2) * 0.22;
      const alphaScale = showExclusionZones ? 1 : 0.65;
      ctx.save();
      for (const link of links) {
        const p1 = isoToScreen(link.u1.gx, link.u1.gy, safeElevAt(link.u1.gx, link.u1.gy));
        const p2 = isoToScreen(link.u2.gx, link.u2.gy, safeElevAt(link.u2.gx, link.u2.gy));
        const pm = isoToScreen(link.gx, link.gy, safeElevAt(link.gx, link.gy));
        if (pm.x < -80 || pm.x > view.w + 80 || pm.y < -80 || pm.y > view.h + 80) continue;

        const isAlly = link.team === "ally";
        const strokeCol = isAlly ? `rgba(56, 189, 248, ${(0.84 * pulse * alphaScale).toFixed(3)})` : `rgba(251, 146, 60, ${(0.88 * pulse * alphaScale).toFixed(3)})`;
        const glowCol = isAlly ? "rgba(56, 189, 248, 0.35)" : "rgba(249, 115, 22, 0.38)";

        ctx.strokeStyle = glowCol;
        ctx.lineWidth = Math.max(4, 6.5 * cam.zoom);
        ctx.lineCap = "round";
        ctx.beginPath();
        ctx.moveTo(p1.x, p1.y - 4 * cam.zoom);
        ctx.lineTo(pm.x, pm.y - 4 * cam.zoom);
        ctx.lineTo(p2.x, p2.y - 4 * cam.zoom);
        ctx.stroke();

        ctx.strokeStyle = strokeCol;
        ctx.lineWidth = Math.max(1.6, 2.4 * cam.zoom);
        ctx.beginPath();
        ctx.moveTo(p1.x, p1.y - 4 * cam.zoom);
        ctx.lineTo(pm.x, pm.y - 4 * cam.zoom);
        ctx.lineTo(p2.x, p2.y - 4 * cam.zoom);
        ctx.stroke();

        const r = Math.max(4.5, 6.5 * cam.zoom);
        ctx.fillStyle = isAlly ? "rgba(14, 116, 144, 0.92)" : "rgba(154, 52, 18, 0.92)";
        ctx.strokeStyle = isAlly ? "#7dd3fc" : "#fdba74";
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.moveTo(pm.x, pm.y - 4 * cam.zoom - r * 0.72);
        ctx.lineTo(pm.x + r, pm.y - 4 * cam.zoom);
        ctx.lineTo(pm.x, pm.y - 4 * cam.zoom + r * 0.72);
        ctx.lineTo(pm.x - r, pm.y - 4 * cam.zoom);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      }
      ctx.restore();
    }

    function drawVFX() {
      const toSc = (wx, wy) => ({ x: view.w / 2 + (wx - cam.x) * cam.zoom, y: view.h / 2 + (wy - cam.y) * cam.zoom });
      for (const fx of vfx) {
        const p = fx.age / fx.life; if (p >= 1) continue;
        const alpha = 1 - p;
        ctx.save();
        if (fx.kind === "slash") {
          const sc = toSc(fx.wx, fx.wy);
          ctx.translate(sc.x, sc.y); ctx.rotate(fx.angle); ctx.scale(1.15 * cam.zoom, 0.52 * cam.zoom); ctx.globalAlpha = Math.max(0, alpha);
          ctx.strokeStyle = fx.color; ctx.lineWidth = (1 - p * 0.7) * 11; ctx.lineCap = "round";
          ctx.beginPath(); ctx.arc(0, 0, fx.radius * (0.75 + p * 0.35), -1.5 + p * 1.1, 0.5 + p * 0.6); ctx.stroke();
          ctx.strokeStyle = "#ffffff"; ctx.lineWidth = (1 - p * 0.75) * 3.5; ctx.stroke();
        } else if (fx.kind === "arrow") {
          const s1 = toSc(fx.wx1, fx.wy1), s2 = toSc(fx.wx2, fx.wy2);
          const arc = Math.sin(p * Math.PI) * 26 * cam.zoom;
          const cx = s1.x + (s2.x - s1.x) * p, cy = s1.y + (s2.y - s1.y) * p - arc;
          const prevP = Math.max(0, p - 0.14);
          const px = s1.x + (s2.x - s1.x) * prevP, py = s1.y + (s2.y - s1.y) * prevP - Math.sin(prevP * Math.PI) * 26 * cam.zoom;
          ctx.strokeStyle = fx.color; ctx.lineWidth = 2.6; ctx.lineCap = "round";
          ctx.beginPath(); ctx.moveTo(px, py); ctx.lineTo(cx, cy); ctx.stroke();
          ctx.fillStyle = "#ffffff"; ctx.beginPath(); ctx.arc(cx, cy, 2.5, 0, Math.PI * 2); ctx.fill();
        } else if (fx.kind === "ice") {
          const sc = toSc(fx.wx, fx.wy);
          ctx.translate(sc.x, sc.y); ctx.scale(cam.zoom, cam.zoom); ctx.globalAlpha = Math.max(0, alpha);
          for (let i = -1; i <= 1; i++) {
            const ox = i * 12, drop = (1 - Math.min(1, p * 2.5)) * 40;
            ctx.fillStyle = i === 0 ? "#f8fafc" : (fx.color || "#38bdf8");
            ctx.beginPath(); ctx.moveTo(ox, -24 - drop); ctx.lineTo(ox + 6, 4 - drop); ctx.lineTo(ox, 14 - drop); ctx.lineTo(ox - 6, 4 - drop); ctx.closePath(); ctx.fill();
          }
        } else if (fx.kind === "heal") {
          const sc = toSc(fx.wx, fx.wy - p * 22);
          ctx.translate(sc.x, sc.y); ctx.scale(cam.zoom, cam.zoom); ctx.globalAlpha = Math.max(0, alpha);
          ctx.strokeStyle = fx.color || "#4ade80"; ctx.lineWidth = 2.2;
          ctx.beginPath(); ctx.ellipse(0, 0, 18 + p * 16, 8 + p * 7, 0, 0, Math.PI * 2); ctx.stroke();
        } else if (fx.kind === "guard") {
          const sc = toSc(fx.wx, fx.wy);
          ctx.translate(sc.x, sc.y); ctx.scale(cam.zoom, cam.zoom); ctx.globalAlpha = Math.max(0, alpha);
          const rad = 18 + p * 22;
          ctx.strokeStyle = "#38bdf8"; ctx.lineWidth = 3 * (1 - p * 0.5);
          ctx.beginPath();
          for (let k = 0; k < 6; k++) {
            const ang = (Math.PI / 3) * k - Math.PI / 6;
            const hx = Math.cos(ang) * rad, hy = Math.sin(ang) * rad * 0.85;
            if (k === 0) ctx.moveTo(hx, hy); else ctx.lineTo(hx, hy);
          }
          ctx.closePath(); ctx.stroke();
          ctx.strokeStyle = "#fde047"; ctx.lineWidth = 1.5;
          ctx.beginPath(); ctx.ellipse(0, 12, 22 + p * 14, 10 + p * 6, 0, 0, Math.PI * 2); ctx.stroke();
        } else if (fx.kind === "respawn_beam") {
          const sc = toSc(fx.wx, fx.wy);
          const beamW = (24 - p * 10) * cam.zoom;
          const beamH = 190 * cam.zoom;
          ctx.globalAlpha = Math.max(0, alpha * 0.85);
          const g = ctx.createLinearGradient(sc.x, sc.y - beamH, sc.x, sc.y);
          g.addColorStop(0, "rgba(253, 224, 71, 0)");
          g.addColorStop(0.6, "rgba(253, 224, 71, 0.55)");
          g.addColorStop(1, "rgba(255, 255, 255, 0.92)");
          ctx.fillStyle = g;
          ctx.fillRect(sc.x - beamW / 2, sc.y - beamH, beamW, beamH);
        } else if (fx.kind === "debris") {
          const sc = toSc(fx.wx, fx.wy);
          ctx.globalAlpha = Math.max(0, alpha);
          for (const ch of fx.chunks) {
            const dx = ch.vx * p * cam.zoom;
            const dy = (ch.vy * p + 72 * p * p) * cam.zoom;
            ctx.fillStyle = ch.col;
            ctx.fillRect(sc.x + dx, sc.y + dy, ch.size * cam.zoom, ch.size * 0.65 * cam.zoom);
          }
        } else if (fx.kind === "beam") {
          const s1 = toSc(fx.wx1, fx.wy1), s2 = toSc(fx.wx2, fx.wy2);
          ctx.globalAlpha = Math.max(0, alpha);
          ctx.strokeStyle = "#facc15"; ctx.lineWidth = (1 - p * 0.6) * 7 * cam.zoom;
          ctx.beginPath(); ctx.moveTo(s1.x, s1.y); ctx.lineTo(s2.x, s2.y); ctx.stroke();
          ctx.strokeStyle = "#ffffff"; ctx.lineWidth = (1 - p * 0.6) * 2 * cam.zoom; ctx.stroke();
        } else if (fx.kind === "shock") {
          const sc = toSc(fx.wx, fx.wy);
          ctx.translate(sc.x, sc.y); ctx.globalAlpha = Math.max(0, alpha);
          ctx.fillStyle = "rgba(239,68,68,0.45)";
          ctx.beginPath(); ctx.ellipse(0, 0, BASE_TILE_W * (0.28 + p * 0.35) * cam.zoom, BASE_TILE_H * (0.28 + p * 0.35) * cam.zoom, 0, 0, Math.PI * 2); ctx.fill();
          ctx.strokeStyle = "#fca5a5"; ctx.lineWidth = 2; ctx.stroke();
        } else if (fx.kind === "smoke") {
          const sc = toSc(fx.wx, fx.wy - p * 18);
          ctx.translate(sc.x, sc.y); ctx.globalAlpha = Math.max(0, alpha * 0.62);
          ctx.fillStyle = "#cbd5e1";
          ctx.beginPath();
          ctx.ellipse(-6 * cam.zoom, 0, (12 + p * 20) * cam.zoom, (7 + p * 10) * cam.zoom, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = "#94a3b8";
          ctx.beginPath();
          ctx.ellipse(8 * cam.zoom, -4 * cam.zoom, (10 + p * 18) * cam.zoom, (6 + p * 9) * cam.zoom, 0, 0, Math.PI * 2);
          ctx.fill();
        } else if (fx.kind === "dust") {
          const sc = toSc(fx.wx, fx.wy);
          ctx.translate(sc.x, sc.y); ctx.globalAlpha = Math.max(0, alpha * 0.45);
          ctx.fillStyle = "#cbd5e1";
          ctx.beginPath(); ctx.ellipse(0, 0, (6 + p * 8) * cam.zoom, (3 + p * 3.5) * cam.zoom, 0, 0, Math.PI * 2); ctx.fill();
        }
        ctx.restore();
      }
    }

    function drawMinimap() {
      const cell = miniCanvas.width / GRID_SIZE;
      mctx.drawImage(minimapBaseCanvas, 0, 0);

      // Intact destructible obstacles
      mctx.fillStyle = "#d97706";
      for (const obs of (battle.obstacles || [])) {
        if (!obs.destroyed && obs.hp > 0) {
          mctx.fillRect(obs.gx * cell, obs.gy * cell, cell + 0.5, cell + 0.5);
        }
      }

      if (flow === "deploy") {
        mctx.fillStyle = "rgba(56, 189, 248, 0.52)";
        for (const k of battle.deployZone) {
          const [gx, gy] = k.split(",").map(Number);
          mctx.fillRect(gx * cell, gy * cell, cell, cell);
        }
      }

      // Battalion alert pulses
      for (const bat of Object.values(battle.battalions || {})) {
        if (bat.cleared) continue;
        const members = battle.units.filter((u) => u.team === "enemy" && u.hp > 0 && u.placed && u.battalionId === bat.id);
        if (members.length === 0) continue;
        const leader = members.find((m) => m.isBoss || m.commandTier === 1) || members[0];
        const bx = (leader.gx + 0.5) * cell;
        const by = (leader.gy + 0.5) * cell;
        const isBossBat = bat.id === "b4";

        mctx.save();
        if (bat.alerted) {
          const pulse = reducedMotion ? 1 : (Math.sin(animTime * 5.2) + 1) * 0.5;
          mctx.strokeStyle = bat.color || "#f43f5e";
          mctx.globalAlpha = 0.5 + pulse * 0.45;
          mctx.lineWidth = 1.5;
          mctx.beginPath(); mctx.arc(bx, by, (3.2 + pulse * 2.0) * cell, 0, Math.PI * 2); mctx.stroke();
        } else {
          mctx.strokeStyle = isBossBat ? "#f2c94c" : (bat.color || "#94a3b8");
          mctx.globalAlpha = isBossBat ? 0.8 : 0.45;
          mctx.lineWidth = 1.1;
          const r = 3.0 * cell;
          mctx.beginPath();
          if (isBossBat) {
            mctx.moveTo(bx, by - r); mctx.lineTo(bx + r, by); mctx.lineTo(bx, by + r); mctx.lineTo(bx - r, by); mctx.closePath();
          } else {
            mctx.arc(bx, by, r, 0, Math.PI * 2);
          }
          mctx.stroke();
        }
        mctx.restore();
      }

      // Living units (9 allies + 46 enemies)
      for (const u of getLivingUnits(battle)) {
        const x = u.gx * cell, y = u.gy * cell;
        if (u.team === "ally") {
          mctx.fillStyle = u.id === battle.activeUnitId ? "#fde047" : "#34d399";
          mctx.fillRect(x - 0.6, y - 0.6, cell + 1.4, cell + 1.4);
        } else {
          const batCol = battle.battalions?.[u.battalionId]?.color || "#f43f5e";
          const alerted = Boolean(battle.squads?.[u.squadId]?.alerted);
          mctx.fillStyle = u.isBoss ? "#fde047" : (u.commandTier === 1 ? "#fb923c" : (alerted ? batCol : "rgba(248, 113, 113, 0.72)"));
          const pad = u.isBoss ? 1.4 : (u.commandTier === 1 ? 0.9 : 0.3);
          mctx.fillRect(x - pad, y - pad, cell + pad * 2, cell + pad * 2);
        }
        if (inspectedUnitId === u.id) {
          mctx.strokeStyle = "#ffffff";
          mctx.lineWidth = 1.4;
          mctx.beginPath();
          mctx.arc(x + cell * 0.5, y + cell * 0.5, 4.2, 0, Math.PI * 2);
          mctx.stroke();
        }
      }

      // Viewport frustum polygon
      const centerSum = cam.y / (BASE_TILE_H / 2) + (GRID_SIZE - 1);
      const centerDiff = cam.x / (BASE_TILE_W / 2);
      const cgx = (centerSum + centerDiff) / 2, cgy = (centerSum - centerDiff) / 2;
      const spanX = (view.w / cam.zoom) / BASE_TILE_W * 0.52;
      const spanY = (view.h / cam.zoom) / BASE_TILE_H * 0.52;
      mctx.strokeStyle = "rgba(255, 255, 255, 0.85)"; mctx.lineWidth = 1.2;
      mctx.beginPath();
      mctx.moveTo((cgx - spanY) * cell, (cgy - spanY) * cell);
      mctx.lineTo((cgx + spanX) * cell, (cgy - spanX) * cell);
      mctx.lineTo((cgx + spanY) * cell, (cgy + spanY) * cell);
      mctx.lineTo((cgx - spanX) * cell, (cgy + spanX) * cell);
      mctx.closePath(); mctx.stroke();
    }

    function draw() {
      ctx.save();
      ctx.scale(view.dpr, view.dpr);
      let sx = 0, sy = 0;
      if (shakeTimer > 0 && !reducedMotion) {
        sx = Math.sin(animTime * 95) * shakeMag; sy = Math.cos(animTime * 78) * shakeMag * 0.65;
      }
      ctx.translate(sx, sy);

      const bg = ctx.createRadialGradient(view.w * 0.5, view.h * 0.25, 30, view.w * 0.5, view.h * 0.55, Math.max(view.w, view.h) * 0.85);
      bg.addColorStop(0, "#1a2232"); bg.addColorStop(0.55, "#0d131f"); bg.addColorStop(1, "#05080f");
      ctx.fillStyle = bg; ctx.fillRect(-12, -12, view.w + 24, view.h + 24);

      // Build O(1) integer-indexed per-frame overlay lookup tables
      const activeU = getActiveUnit();
      const selectedAction = uiMode === "target" ? getSelectedAction() : null;
      const activePreview = pendingTarget || hoverTile;
      const activePreviewIdx = activePreview ? (activePreview.gy * GRID_SIZE + activePreview.gx) : -1;
      const pendingIdx = pendingTarget ? (pendingTarget.gy * GRID_SIZE + pendingTarget.gx) : -1;
      const activeUnitIdx = (activeU && activeU.placed) ? (activeU.gy * GRID_SIZE + activeU.gx) : -1;

      const allyExSet = new Set();
      const enemyExSet = new Set();
      if (showExclusionZones) {
        for (const t of getExclusionZoneTiles("ally", battle)) allyExSet.add(t.gy * GRID_SIZE + t.gx);
        for (const t of getExclusionZoneTiles("enemy", battle)) enemyExSet.add(t.gy * GRID_SIZE + t.gx);
      }

      const reachMap = new Map();
      for (const r of reachableTiles) reachMap.set(r.gy * GRID_SIZE + r.gx, r);

      const skillTargetSet = new Set();
      for (const t of skillTargetTiles) skillTargetSet.add(t.gy * GRID_SIZE + t.gx);

      const directEnemySet = new Set();
      const directObsSet = new Set();
      if (uiMode === "move" || uiMode === "menu") {
        for (const e of directAttackTargets) directEnemySet.add(e.gy * GRID_SIZE + e.gx);
        for (const o of directAttackObstacles) if (!o.destroyed && o.hp > 0) directObsSet.add(o.gy * GRID_SIZE + o.gx);
      }

      const telegraphSet = new Set();
      if (battle.telegraph && Array.isArray(battle.telegraph.tiles)) {
        for (const t of battle.telegraph.tiles) telegraphSet.add(t.gy * GRID_SIZE + t.gx);
      }

      const smokeSet = new Set();
      for (const z of (battle.smokeZones || [])) {
        if (z.turns > 0) smokeSet.add(z.gy * GRID_SIZE + z.gx);
      }

      const flashMap = new Map();
      for (const fl of tileFlashes) flashMap.set(fl.gy * GRID_SIZE + fl.gx, fl);

      const deployIntSet = new Set();
      if (flow === "deploy" || (flow === "map_editor" && studio?.getActiveMapBrush?.()?.type === "deploy")) {
        for (const k of battle.deployZone) {
          const sep = k.indexOf(",");
          deployIntSet.add(Number(k.slice(sep + 1)) * GRID_SIZE + Number(k.slice(0, sep)));
        }
      }

      const aoePreviewSet = new Set();
      let aoePreviewAction = null;
      if (activePreview && activeU) {
        const directHit = directEnemySet.has(activePreviewIdx) || directObsSet.has(activePreviewIdx);
        const act = uiMode === "target" ? selectedAction : (directHit ? activeU.skills[0] : null);
        if (act && (uiMode !== "target" || skillTargetSet.has(activePreviewIdx))) {
          aoePreviewAction = act;
          for (const t of getAoETiles(activeU, act, activePreview.gx, activePreview.gy)) {
            aoePreviewSet.add(t.gy * GRID_SIZE + t.gx);
          }
        }
      }

      const tables = {
        allyExSet, enemyExSet, reachMap, skillTargetSet, directEnemySet, directObsSet,
        telegraphSet, smokeSet, flashMap, deployIntSet, aoePreviewSet, aoePreviewAction,
        selectedAction, activePreviewIdx, pendingIdx, activeUnitIdx,
      };

      // Viewport-culled visible diagonal tile loop (only touches tiles inside camera frustum!)
      const wxMin = cam.x - (view.w / 2 + 120) / cam.zoom;
      const wxMax = cam.x + (view.w / 2 + 120) / cam.zoom;
      const wyMin = cam.y - (view.h / 2 + 140) / cam.zoom;
      const wyMax = cam.y + (view.h / 2 + 240) / cam.zoom;
      const minDiff = Math.floor(wxMin / (BASE_TILE_W / 2)) - 2;
      const maxDiff = Math.ceil(wxMax / (BASE_TILE_W / 2)) + 2;
      const minSum = Math.max(0, Math.floor(wyMin / (BASE_TILE_H / 2) + (GRID_SIZE - 1)) - 2);
      const maxSum = Math.min((GRID_SIZE - 1) * 2, Math.ceil((wyMax + 4 * BASE_ELEV_H) / (BASE_TILE_H / 2) + (GRID_SIZE - 1)) + 4);

      for (let sum = minSum; sum <= maxSum; sum++) {
        const minGx = Math.max(0, Math.floor((sum + minDiff) / 2), sum - (GRID_SIZE - 1));
        const maxGx = Math.min(GRID_SIZE - 1, Math.ceil((sum + maxDiff) / 2), sum);
        for (let gx = minGx; gx <= maxGx; gx++) {
          drawTile(gx, sum - gx, tables);
        }
      }

      // Draw destroyed obstacle rubble + flat ground sigils (e.g. stigma_sigil) flat on the ground BEFORE standing units!
      for (const obs of (battle.obstacles || [])) {
        if (obs.destroyed) drawDestroyedRubble(obs);
      }
      for (let i = 0; i < BATTLEFIELD_DECOR_V9.length; i++) {
        const d = BATTLEFIELD_DECOR_V9[i];
        if (d.flat || d.key === "stigma_sigil") {
          drawPropSprite({ ...d, shadow: false, occludable: false }, d.gx + d.gy - 0.4, []);
        }
      }

      drawSealedGapBarriers();

      if (dimLevel > 0.01) {
        ctx.fillStyle = `rgba(6, 9, 14, ${dimLevel.toFixed(3)})`;
        ctx.fillRect(-12, -12, view.w + 24, view.h + 24);
      }

      const swappableIds = (flow === "player" && activeU && activeU.team === "ally")
        ? new Set(getNearTieSwappableAllies(activeU, battle, 12).map((a) => a.id))
        : null;
      const interceptIds = (flow === "intercept" && pendingIntercept)
        ? new Set(pendingIntercept.allies.map((a) => a.id))
        : null;

      // Precompute living visible unit screen bboxes for dynamic wall/prop occlusion transparency + hover picking
      const livingUnits = getLivingUnits(battle);
      const unitBoxes = [];
      const unitSpriteScale = ((BASE_TILE_W * 1.54) / 212) * cam.zoom;
      for (const u of livingUnits) {
        const v = ensureUnitVis(u);
        const p = isoToScreen(v.rgx, v.rgy, bilinearElev(v.rgx, v.rgy));
        if (p.x < -140 || p.x > view.w + 140 || p.y < -140 || p.y > view.h + 150) continue;
        const sp = resolveUnitSprite(u, v.pose);
        const dw = sp.meta.width * unitSpriteScale;
        const dh = sp.meta.height * unitSpriteScale;
        const ax = sp.meta.footAnchorX * unitSpriteScale;
        const ay = sp.meta.footAnchorY * unitSpriteScale;
        const lx = v.lungeX * cam.zoom, ly = v.lungeY * cam.zoom, oy = v.offsetY * cam.zoom;
        const xLeft = sp.flipX ? (p.x + lx - (dw - ax)) : (p.x + lx - ax);
        const yTop = p.y + ly + oy - ay;
        const hitHalfW = Math.min(dw * 0.34, (u.isBoss ? 20 : 15) * cam.zoom);
        unitBoxes.push({
          id: u.id,
          depth: v.rgx + v.rgy + 0.05,
          x1: xLeft - 4,
          y1: yTop - 4,
          x2: xLeft + dw + 4,
          y2: yTop + dh + 2,
          hitX1: p.x + lx - hitHalfW,
          hitX2: p.x + lx + hitHalfW,
          hitY1: yTop + dh * 0.14,
          hitY2: p.y + ly + oy + 8 * cam.zoom,
          inArch: isArchTile(Math.round(v.rgx), Math.round(v.rgy)),
        });
      }
      unitBoxes.sort((a, b) => a.depth - b.depth);
      lastUnitBoxes = unitBoxes;

      // Gather depth-sorted entities (decor, braziers, pillars, walls, under-gate arch, living obstacles, units)
      const entities = [];
      for (let i = 0; i < BATTLEFIELD_DECOR_V9.length; i++) {
        const d = BATTLEFIELD_DECOR_V9[i];
        if (d.flat || d.key === "stigma_sigil") continue;
        const tall = Boolean(d.occludable) || d.key === "gate_iron" || d.key === "watchtower_mini" || d.key === "statue_knight" || d.key === "camp_tent" || d.key.startsWith("banner_") || d.key === "imperial_throne" || d.key === "iron_cage_gallows" || d.key === "siege_ballista" || d.key === "siege_catapult" || d.key === "supply_wagon";
        entities.push({
          depth: d.gx + d.gy + (d.gy < 4 ? -0.5 : (d.gy > 68 ? 0.5 : 0)),
          kind: "prop",
          obj: { ...d, propId: `decor_${i}`, occludable: tall },
        });
      }
      for (const b of BRAZIERS) {
        if (isSolidMapTile(b.gx, b.gy)) continue;
        const isBlue = b.variant === "brazier_blue";
        entities.push({
          depth: b.gx + b.gy - 0.02,
          kind: "prop",
          obj: {
            key: isBlue ? "brazier_blue" : "brazier_lit",
            gx: b.gx, gy: b.gy, elev: safeElevAt(b.gx, b.gy),
            scale: 1.08, yOff: 0.20,
            glow: isBlue ? "rgba(56, 189, 248, 0.36)" : "rgba(251, 146, 60, 0.36)",
          },
        });
      }
      for (const p of PILLARS) entities.push({ depth: p.gx + p.gy, kind: "pillar", obj: p });
      for (const w of WALL_BLOCKS) entities.push({ depth: w.gx + w.gy + 0.02, kind: "wall", obj: w });
      // Overhead South Gatehouse Arch spanning x=34..37, y=40 (drawn after units at y<=40 so it fades smoothly when units pass underneath!)
      if (ARCH_TILES.size > 0) {
        entities.push({ depth: 36 + 40 + 0.45, kind: "arch_lintel", obj: null });
      }

      for (const obs of (battle.obstacles || [])) {
        if (!obs.destroyed && obs.hp > 0) {
          entities.push({ depth: obs.gx + obs.gy + 0.03, kind: "obstacle", obj: obs });
        }
      }
      for (const u of livingUnits) {
        const v = ensureUnitVis(u);
        entities.push({ depth: v.rgx + v.rgy + 0.05, kind: "unit", obj: u });
      }
      entities.sort((a, b) => a.depth - b.depth);

      const activeActorId = activeU ? activeU.id : null;
      for (const e of entities) {
        if (e.kind === "pillar") drawPillar(e.obj, e.depth, unitBoxes);
        else if (e.kind === "wall") drawWallBlock(e.obj, e.depth, unitBoxes);
        else if (e.kind === "arch_lintel") drawUnderGateArchOverhead(e.depth, unitBoxes);
        else if (e.kind === "obstacle") drawDestructibleObstacle(e.obj, e.depth, unitBoxes, tables);
        else if (e.kind === "prop") drawPropSprite(e.obj, e.depth, unitBoxes);
        else drawUnit(e.obj, swappableIds, interceptIds, activeActorId);
      }

      drawDirectAttackBrackets();
      drawHoverTileCostPill();
      if (flow === "map_editor" && hoverTile && inBounds(hoverTile.gx, hoverTile.gy)) {
        const curElev = ELEV[hoverTile.gy][hoverTile.gx];
        const sc = isoToScreen(hoverTile.gx, hoverTile.gy, curElev >= 0 ? curElev : 0);
        const hw = (BASE_TILE_W / 2) * cam.zoom;
        const hh = (BASE_TILE_H / 2) * cam.zoom;
        const brush = studio?.getActiveMapBrush?.();
        const col = brush?.type === "erase" ? "#f43f5e" : (brush?.color || "#f2c94c");
        ctx.save();
        ctx.beginPath();
        ctx.moveTo(sc.x, sc.y - hh); ctx.lineTo(sc.x + hw, sc.y);
        ctx.lineTo(sc.x, sc.y + hh); ctx.lineTo(sc.x - hw, sc.y);
        ctx.closePath();
        ctx.fillStyle = brush?.type === "erase" ? "rgba(244, 63, 94, 0.24)" : "rgba(242, 201, 76, 0.22)";
        ctx.fill();
        ctx.strokeStyle = col;
        ctx.lineWidth = Math.max(1.8, 2.2 * cam.zoom);
        ctx.stroke();

        const elevTxt = curElev < 0 ? "공허" : `E${curElev}`;
        const label = `(${hoverTile.gx},${hoverTile.gy}) · ${elevTxt}${brush ? ` · ${brush.label}` : ""}`;
        ctx.font = "700 11px ui-monospace, SFMono-Regular, Menlo, monospace";
        const tw = ctx.measureText(label).width + 14;
        const px = clamp(sc.x - tw / 2, 8, view.w - tw - 8);
        const py = clamp(sc.y - hh - 26, 8, view.h - 24);
        ctx.fillStyle = "rgba(8, 13, 22, 0.92)";
        ctx.strokeStyle = col;
        ctx.lineWidth = 1.2;
        ctx.fillRect(px, py, tw, 20);
        ctx.strokeRect(px, py, tw, 20);
        ctx.fillStyle = "#f8fafc";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText(label, px + tw / 2, py + 10);
        ctx.restore();
      }
      if (flow === "player" && uiMode === "facing" && activeU && activeU.placed) {
        drawFacingArrows(activeU);
      }

      drawVFX();

      // Floating combat popups
      for (const pop of popups) {
        const p = pop.age / pop.life; if (p >= 1) continue;
        const alpha = p < 0.72 ? 1 : 1 - (p - 0.72) / 0.28;
        const scX = view.w / 2 + (pop.wx - cam.x) * cam.zoom;
        const scY = view.h / 2 + (pop.wy - cam.y) * cam.zoom - (reducedMotion ? 0 : p * 26);
        ctx.save(); ctx.globalAlpha = Math.max(0, alpha);
        ctx.font = pop.big ? "800 17px ui-monospace, SFMono-Regular, Menlo, monospace" : "700 13px ui-monospace, SFMono-Regular, Menlo, monospace";
        ctx.textAlign = "center"; ctx.lineWidth = 3.2; ctx.strokeStyle = "#06090e";
        ctx.strokeText(pop.text, scX, scY);
        ctx.fillStyle = pop.color; ctx.fillText(pop.text, scX, scY);
        ctx.restore();
      }
      ctx.restore();

      drawMinimap();
    }

    // ==================== Main RAF Loop ====================
    function tick(ts) {
      if (pausedByVisibility) { rafId = null; return; }
      if (!lastTs) lastTs = ts;
      const rawDt = Math.min(0.05, (ts - lastTs) / 1000);
      lastTs = ts;
      lastFrameDt = rawDt;

      if (hitStopTimer > 0) {
        hitStopTimer = Math.max(0, hitStopTimer - rawDt);
        draw(); rafId = requestAnimationFrame(tick); return;
      }

      const dt = rawDt, animDt = rawDt * speedMult;
      animTime += dt;
      if (spotlightTimer > 0) spotlightTimer = Math.max(0, spotlightTimer - dt);

      if (heldPanKeys.size > 0 && flow !== "dialogue" && !ui.isDetailModalOpen() && !(studio && studio.isAnyModalOpen())) {
        let px = 0, py = 0;
        if (heldPanKeys.has("KeyW") || heldPanKeys.has("ArrowUp")) py -= 1;
        if (heldPanKeys.has("KeyS") || heldPanKeys.has("ArrowDown")) py += 1;
        if (heldPanKeys.has("KeyA") || heldPanKeys.has("ArrowLeft")) px -= 1;
        if (heldPanKeys.has("KeyD") || heldPanKeys.has("ArrowRight")) px += 1;
        if (px !== 0 || py !== 0) {
          cam.panLerp = false;
          const spd = 540 / cam.zoom;
          const cl = clampCamera(cam.x + px * spd * dt, cam.y + py * spd * dt);
          cam.x = cl.x; cam.y = cl.y; cam.targetX = cl.x; cam.targetY = cl.y;
        }
      }

      if (cam.panLerp) {
        const k = Math.min(1, dt * 8);
        cam.x += (cam.targetX - cam.x) * k;
        cam.y += (cam.targetY - cam.y) * k;
        if (Math.hypot(cam.targetX - cam.x, cam.targetY - cam.y) < 1) {
          cam.x = cam.targetX; cam.y = cam.targetY; cam.panLerp = false;
        }
      }
      cam.zoom += (cam.targetZoom - cam.zoom) * Math.min(1, dt * 10);

      positionFloatingOverlays();

      if (flow === "dialogue" && dlgScript[dlgIdx]) {
        const full = dlgScript[dlgIdx].text;
        if (dlgCharCount < full.length) {
          dlgCharTimer += dt;
          if (dlgCharTimer >= 0.02) {
            dlgCharTimer = 0;
            dlgCharCount = Math.min(full.length, dlgCharCount + 2);
            dlgText.textContent = full.slice(0, dlgCharCount);
          }
        }
      }

      if (bannerTimer > 0) { bannerTimer -= dt; if (bannerTimer <= 0) phaseBanner.classList.add("phase-banner-hidden"); }
      if (shakeTimer > 0) { shakeTimer = Math.max(0, shakeTimer - dt); if (shakeTimer === 0) shakeMag = 0; }

      for (const id of Object.keys(unitVis)) {
        const v = unitVis[id];
        if (v.flashTimer > 0) v.flashTimer = Math.max(0, v.flashTimer - animDt);
        if (v.poseTimer > 0) { v.poseTimer = Math.max(0, v.poseTimer - animDt); if (v.poseTimer === 0) v.pose = "idle"; }
      }
      for (const fx of vfx) fx.age += animDt;
      vfx = vfx.filter((fx) => fx.age < fx.life);
      for (const fl of tileFlashes) fl.age += dt;
      tileFlashes = tileFlashes.filter((fl) => fl.age < fl.life);
      for (const pop of popups) pop.age += dt;
      popups = popups.filter((pop) => pop.age < pop.life);

      if (animQueue.length > 0) {
        const task = animQueue[0];
        task.elapsed += animDt;
        task.step(animDt, task.elapsed, task);
        if (task.elapsed >= task.dur) animQueue.shift();
      }

      draw();
      rafId = requestAnimationFrame(tick);
    }

    function startLoop() { if (rafId !== null || pausedByVisibility) return; lastTs = 0; rafId = requestAnimationFrame(tick); }
    function stopLoop() { if (rafId !== null) { cancelAnimationFrame(rafId); rafId = null; } }

    // ==================== Multi-Touch & Mouse Pointer Interaction ====================
    function triggerDirectBasicAttack(u, gx, gy, useTouchConfirm) {
      const basic = u.skills && u.skills[0];
      if (!basic || !canUseSkill(u, basic)) return;
      ui.closeHexMenu();
      if (useTouchConfirm) {
        selectedSkillId = basic.id;
        selectedItemId = null;
        uiMode = "target";
        pendingTarget = { gx, gy };
        hoverTile = { gx, gy };
        sfx.playTick(700, 0.04, 0.04); haptic(10);
        recomputeHighlights();
        updateHUD();
      } else {
        executeAction(u, basic, gx, gy);
      }
    }

    function handleCanvasTap(px, py, pointerType) {
      const useTouchConfirm = isTouchConfirmMode(pointerType);
      const u = getActiveUnit();

      // 1. In-Place 4-Way Isometric Facing Selection
      if (flow === "player" && uiMode === "facing" && u && u.team === "ally" && u.placed) {
        const sc = isoToScreen(u.gx, u.gy, safeElevAt(u.gx, u.gy));
        const dir = pickFacingDirectionFromOffset(px - sc.x, py - sc.y, 22 * Math.max(0.75, cam.zoom));
        commitWaitWithFacing(dir);
        return;
      }

      const resolved = resolvePointerTile(px, py, useTouchConfirm);
      const picked = resolved ? { gx: resolved.gx, gy: resolved.gy } : null;

      if (!picked) {
        if (flow === "player" && uiMode === "target") {
          pendingTarget = null; hoverTile = null; uiMode = "move";
          recomputeHighlights(); ui.openHexMenu("root"); updateHUD();
        } else if (flow === "player" && (ui.isHexOpen() || uiMode === "menu")) {
          ui.closeHexMenu(); updateHUD();
        } else if (inspectedUnitId) {
          clearInspectedUnit();
        }
        return;
      }

      // 2. Enemy Initiative Intercept Phase
      if (flow === "intercept" && pendingIntercept) {
        const clickedU = getUnitAt(battle, picked.gx, picked.gy);
        if (clickedU && pendingIntercept.allies.some((a) => a.id === clickedU.id)) {
          resolveEnemyIntercept(clickedU.id);
          return;
        }
        if (clickedU) {
          sfx.playTick(500, 0.04, 0.04); haptic(8);
          selectUnitForHud(clickedU.id, false, false);
        }
        return;
      }

      // 3. Deployment Phase (9 Heroes)
      if (flow === "deploy" && deployEditMode === "place") {
        const clickedU = getUnitAt(battle, picked.gx, picked.gy);
        const selU = getActiveUnit();
        if (clickedU && clickedU.team === "enemy") {
          sfx.playTick(420, 0.04, 0.04); haptic(8);
          selectUnitForHud(clickedU.id, false, false);
          return;
        }
        if (battle.deployZone.has(`${picked.gx},${picked.gy}`)) {
          if (clickedU && clickedU.team === "ally") {
            sfx.playTick(680, 0.04, 0.04); haptic(8);
            selectDeployUnit(clickedU.id, false);
            return;
          }
          if (selU && selU.team === "ally") {
            const wasUnplaced = !selU.placed;
            const ok = placeAllyUnit(battle, selU.id, picked.gx, picked.gy);
            if (ok) {
              syncAllVisPositions(); sfx.playStep(); haptic(12);
              if (wasUnplaced) {
                const nextUnplaced = getAllAllies(battle).find((a) => !a.placed);
                if (nextUnplaced) selectedUnitId = nextUnplaced.id;
              }
              updateHUD(); return;
            }
          }
        } else {
          if (inspectedUnitId) clearInspectedUnit();
          sfx.playTick(240, 0.05, 0.04); haptic(10);
          flashInvalidTile(picked.gx, picked.gy, "#f2c94c");
        }
        return;
      }

      if (flow !== "player") {
        const clickedU = getUnitAt(battle, picked.gx, picked.gy);
        if (clickedU) {
          sfx.playTick(460, 0.04, 0.04);
          selectUnitForHud(clickedU.id, false, false);
        }
        return;
      }

      // 4. Skill / Potion / Tool Targeting Mode (Units AND Destructible Obstacles!)
      if (uiMode === "target" && u && u.team === "ally") {
        const act = getSelectedAction();
        if (act && isValidActionTarget(u, act, picked.gx, picked.gy)) {
          if (useTouchConfirm) {
            if (pendingTarget && pendingTarget.gx === picked.gx && pendingTarget.gy === picked.gy) {
              executeAction(u, act, picked.gx, picked.gy);
              return;
            }
            pendingTarget = { gx: picked.gx, gy: picked.gy };
            hoverTile = { gx: picked.gx, gy: picked.gy };
            sfx.playTick(700, 0.04, 0.04); haptic(10);
            updateForecast();
            return;
          }
          executeAction(u, act, picked.gx, picked.gy);
          return;
        }
        pendingTarget = null; hoverTile = null; uiMode = "move";
        sfx.playTick(400, 0.035, 0.035);
        recomputeHighlights();
        ui.openHexMenu("root");
        updateHUD();
        return;
      }

      // 5. Move & Click-to-Open Hex Menu Mode
      if (u && u.team === "ally") {
        const hitDirectEnemy = directAttackTargets.some((e) => e.gx === picked.gx && e.gy === picked.gy);
        const hitDirectObs = directAttackObstacles.some((o) => o.gx === picked.gx && o.gy === picked.gy);
        if (hitDirectEnemy || hitDirectObs) {
          triggerDirectBasicAttack(u, picked.gx, picked.gy, useTouchConfirm);
          return;
        }
      }

      const clickedUnit = getUnitAt(battle, picked.gx, picked.gy);
      if (clickedUnit) {
        // Click active ally -> toggle Click-to-Open 6-Petal Hex Radial Menu!
        if (u && clickedUnit.id === u.id && u.team === "ally") {
          sfx.playTick(680, 0.04, 0.045); haptic(8);
          inspectedUnitId = u.id;
          spotlightUnitId = null;
          ui.toggleHexMenu("root");
          updateHUD();
          return;
        }
        // Click swappable near-tie ally -> lossless CTB turn swap!
        if (u && u.team === "ally" && clickedUnit.team === "ally") {
          const swappable = getNearTieSwappableAllies(u, battle, 12);
          if (swappable.some((a) => a.id === clickedUnit.id)) {
            handleAllyCTBSwapUI(clickedUnit.id);
            return;
          }
        }
        // Click any other ally or enemy -> select cleanly in bottom-left HUD + fluorescent silhouette + CTB highlight!
        sfx.playTick(clickedUnit.team === "ally" ? 680 : 440, 0.045, 0.05); haptic(8);
        ui.closeHexMenu();
        selectUnitForHud(clickedUnit.id, false, false);
        return;
      }

      // Click reachable emerald/cyan tile (works even while hex menu is open!)
      if (u && u.team === "ally") {
        const reachTile = reachableTiles.find((t) => t.gx === picked.gx && t.gy === picked.gy);
        if (reachTile) {
          const path = findPath(u.gx, u.gy, picked.gx, picked.gy, u, battle);
          if (path.length === 0) return;
          ui.closeHexMenu();
          ui.hideHoverTag();
          uiMode = "move";
          flow = "anim"; reachableTiles = []; directAttackTargets = []; directAttackObstacles = []; pendingTarget = null;
          haptic(10);
          updateHUD();
          enqueueWalk(u, path);
          enqueue({
            dur: 0.02, elapsed: 0,
            step(dt, t, task) {
              if (task._done) return;
              task._done = true;
              const mvRes = applyMoveOutcome(u, picked.gx, picked.gy, reachTile.anchorCost);
              if (mvRes.deltaMv > 0) clearSwapWindow(battle);
              if (mvRes.refunded > 0) {
                sfx.playTick(760, 0.05, 0.05);
                addPopup(u.gx, u.gy, `+${mvRes.refunded} MV ↩`, "#38bdf8", false, 0, -72);
              } else if (mvRes.deltaMv > 0) {
                addPopup(u.gx, u.gy, `-${mvRes.deltaMv} MV`, "#94a3b8", false, 0, -72);
              }
              flow = "player";
              handleCommandTransitions();
              recomputeHighlights();
              if (u.mv < 7 && canAffordAnyAction(u)) {
                ui.openHexMenu("root");
              }
              updateHUD();
              studio?.triggerAutoSave("move");
            },
          });
          return;
        }
        if (isHostileOrthogonalTile(picked.gx, picked.gy, u.team, battle) || isSealedFormationGap(picked.gx, picked.gy, u.team, battle)) {
          sfx.playTick(220, 0.06, 0.05); haptic(12);
          flashInvalidTile(picked.gx, picked.gy, "#f97316");
          return;
        }
        if (ui.isHexOpen() || uiMode === "menu") {
          sfx.playTick(440, 0.03, 0.03);
          ui.closeHexMenu();
          updateHUD();
        } else if (inspectedUnitId) {
          clearInspectedUnit();
        }
      }
    }

    canvas.addEventListener("contextmenu", (e) => {
      e.preventDefault();
      if (flow === "map_editor" && studio) {
        const rect = canvas.getBoundingClientRect();
        const picked = pickTileIncludeVoid(e.clientX - rect.left, e.clientY - rect.top);
        if (picked) studio.eraseMapTileDirect(picked.gx, picked.gy);
        return;
      }
      if (flow === "deploy" && deployEditMode === "place") {
        const rect = canvas.getBoundingClientRect();
        const picked = pickTile(e.clientX - rect.left, e.clientY - rect.top);
        if (!picked) return;
        const u = getUnitAt(battle, picked.gx, picked.gy);
        if (u && u.team === "ally") {
          unplaceAllyUnit(battle, u.id);
          syncAllVisPositions(); sfx.playTick(400, 0.04, 0.04);
          selectedUnitId = u.id; updateHUD();
        }
        return;
      }
      if (flow === "player") stepBackPlayerUI();
    });

    canvas.addEventListener("pointerdown", (e) => {
      sfx.unlock();
      if (e.pointerType === "mouse" && e.button === 2) return;
      if (e.pointerType === "mouse" && e.button !== 0) return;

      try { canvas.setPointerCapture(e.pointerId); } catch (_) {}
      activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY, pointerType: e.pointerType });

      if (activePointers.size === 2) {
        const pts = [...activePointers.values()];
        const rect = canvas.getBoundingClientRect();
        const midX = (pts[0].x + pts[1].x) / 2 - rect.left;
        const midY = (pts[0].y + pts[1].y) / 2 - rect.top;
        pinchStartDist = Math.max(8, Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y));
        pinchStartZoom = cam.zoom;
        pinchWorldX = (midX - view.w / 2) / cam.zoom + cam.x;
        pinchWorldY = (midY - view.h / 2) / cam.zoom + cam.y;
        isPinching = true; pinchSuppressedTap = true; isDraggingCam = false; paintDragVal = null; mapPaintActive = false; cam.panLerp = false;
        ui.hideHoverTag();
        return;
      }

      if (activePointers.size > 2) return;

      primaryPointerId = e.pointerId;
      isDraggingCam = false; pinchSuppressedTap = false; paintDragVal = null; mapPaintActive = false; mapPaintLastKey = "";
      dragStartX = e.clientX; dragStartY = e.clientY;
      camStartX = cam.x; camStartY = cam.y;

      if (flow === "map_editor" && studio) {
        const brush = studio.getActiveMapBrush();
        if (brush && brush.type !== "pan") {
          const rect = canvas.getBoundingClientRect();
          const picked = pickTileIncludeVoid(e.clientX - rect.left, e.clientY - rect.top);
          if (picked) {
            hoverTile = picked;
            studio.applyMapBrushAt(picked.gx, picked.gy, true);
            mapPaintLastKey = `${picked.gx},${picked.gy}`;
            mapPaintActive = true;
          }
        }
        return;
      }

      if (flow === "deploy" && deployEditMode === "zone" && zoneBrushAction !== "pan") {
        const rect = canvas.getBoundingClientRect();
        const picked = pickTile(e.clientX - rect.left, e.clientY - rect.top, e.pointerType !== "mouse");
        paintDragVal = zoneBrushAction === "add";
        if (picked && isValidCustomDeployPaintTile(picked.gx, picked.gy, battle)) {
          const k = `${picked.gx},${picked.gy}`;
          if (battle.deployZone.has(k) !== paintDragVal) {
            toggleCustomDeployTile(battle, picked.gx, picked.gy, paintDragVal);
            battle.zonePreset = "custom";
            syncAllVisPositions(); sfx.playTick(paintDragVal ? 680 : 420, 0.03, 0.035); haptic(6);
            updateHUD();
          }
        }
      }
    });

    canvas.addEventListener("pointermove", (e) => {
      const rect = canvas.getBoundingClientRect();
      const px = e.clientX - rect.left, py = e.clientY - rect.top;

      if (activePointers.has(e.pointerId)) {
        activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY, pointerType: e.pointerType });
      }

      if (isPinching && activePointers.size >= 2) {
        const pts = [...activePointers.values()];
        const curDist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
        const midX = (pts[0].x + pts[1].x) / 2 - rect.left;
        const midY = (pts[0].y + pts[1].y) / 2 - rect.top;
        const next = computePinchCameraState(
          pinchStartZoom, pinchWorldX, pinchWorldY,
          pinchStartDist, curDist, midX, midY, view.w, view.h, MIN_ZOOM, MAX_ZOOM
        );
        const cl = clampCamera(next.x, next.y);
        cam.zoom = next.zoom; cam.targetZoom = next.zoom;
        cam.x = cl.x; cam.y = cl.y; cam.targetX = cl.x; cam.targetY = cl.y;
        cam.panLerp = false;
        return;
      }

      if (primaryPointerId === e.pointerId && !pinchSuppressedTap) {
        if (flow === "map_editor" && studio && mapPaintActive) {
          const brush = studio.getActiveMapBrush();
          if (brush && brush.continuous) {
            const picked = pickTileIncludeVoid(px, py);
            if (picked) {
              hoverTile = picked;
              const key = `${picked.gx},${picked.gy}`;
              if (key !== mapPaintLastKey) {
                mapPaintLastKey = key;
                studio.applyMapBrushAt(picked.gx, picked.gy, false);
              }
            }
          }
          return;
        }
        if (flow === "deploy" && deployEditMode === "zone" && paintDragVal !== null) {
          const picked = pickTile(px, py, e.pointerType !== "mouse");
          if (picked && isValidCustomDeployPaintTile(picked.gx, picked.gy, battle)) {
            const k = `${picked.gx},${picked.gy}`;
            if (battle.deployZone.has(k) !== paintDragVal) {
              toggleCustomDeployTile(battle, picked.gx, picked.gy, paintDragVal);
              battle.zonePreset = "custom"; syncAllVisPositions(); updateHUD();
            }
          }
          return;
        }
        const dragThreshold = e.pointerType === "mouse" ? 7 : 11;
        const dist = Math.hypot(e.clientX - dragStartX, e.clientY - dragStartY);
        if (dist > dragThreshold && !isDraggingCam) {
          isDraggingCam = true;
          ui.hideHoverTag();
          updateCanvasCursor();
        }
        if (isDraggingCam) {
          cam.panLerp = false;
          const cl = clampCamera(camStartX - (e.clientX - dragStartX) / cam.zoom, camStartY - (e.clientY - dragStartY) / cam.zoom);
          cam.x = cl.x; cam.y = cl.y; cam.targetX = cl.x; cam.targetY = cl.y;
          return;
        }
      }

      if (flow === "map_editor" && e.pointerType === "mouse" && px >= 0 && py >= 0 && px <= rect.width && py <= rect.height) {
        hoverTile = pickTileIncludeVoid(px, py);
        return;
      }

      if (flow === "player" && uiMode === "facing" && e.pointerType === "mouse" && !isDraggingCam) {
        const u = getActiveUnit();
        if (u && u.placed) {
          const sc = isoToScreen(u.gx, u.gy, safeElevAt(u.gx, u.gy));
          const dir = pickFacingDirectionFromOffset(px - sc.x, py - sc.y, 22 * Math.max(0.75, cam.zoom));
          if (dir !== "center") {
            facingHoverDir = dir;
            u.facing = dir;
          }
        }
        return;
      }

      // v9 Hover ONLY updates hover nameplate, forecast preview & weapon-matched SVG cursor — NEVER auto-opens Hex Menu!
      if (e.pointerType === "mouse" && !pendingTarget && px >= 0 && py >= 0 && px <= rect.width && py <= rect.height) {
        const resolved = resolvePointerTile(px, py, false);
        const picked = resolved ? { gx: resolved.gx, gy: resolved.gy } : null;
        const changed = picked?.gx !== hoverTile?.gx || picked?.gy !== hoverTile?.gy;
        hoverTile = picked;
        if (changed) {
          updateForecast();
          updateCanvasCursor();
        }
        updateHoverNameplate(px, py);
      }
    });

    canvas.addEventListener("pointerleave", () => {
      if (!pendingTarget && hoverTile) {
        hoverTile = null;
        updateForecast();
      }
      hoveredEntity = null;
      ui.hideHoverTag();
      updateCanvasCursor();
    });

    function finishCanvasPointer(e, canceled = false) {
      try { if (canvas.hasPointerCapture(e.pointerId)) canvas.releasePointerCapture(e.pointerId); } catch (_) {}
      activePointers.delete(e.pointerId);
      if (activePointers.size < 2) isPinching = false;

      if (e.pointerId !== primaryPointerId) {
        if (activePointers.size === 0) pinchSuppressedTap = false;
        return;
      }

      const wasDrag = isDraggingCam;
      const wasPaint = paintDragVal !== null || mapPaintActive;
      const wasPinch = pinchSuppressedTap;
      primaryPointerId = null; isDraggingCam = false; paintDragVal = null; mapPaintActive = false; mapPaintLastKey = "";
      if (activePointers.size === 0) pinchSuppressedTap = false;
      updateCanvasCursor();

      if (canceled || wasDrag || wasPaint || wasPinch || flow === "map_editor") return;
      if (e.pointerType === "mouse" && e.button !== 0) return;

      const rect = canvas.getBoundingClientRect();
      const px = e.clientX - rect.left, py = e.clientY - rect.top;
      if (px < 0 || py < 0 || px > rect.width || py > rect.height) return;
      if (e.pointerType !== "mouse") lastCanvasTouchTapAt = performance.now();
      handleCanvasTap(px, py, e.pointerType);
    }

    canvas.addEventListener("pointerup", (e) => finishCanvasPointer(e, false));
    canvas.addEventListener("pointercancel", (e) => finishCanvasPointer(e, true));
    // Suppress synthetic mobile compatibility click events generated by canvas touch taps
    canvas.addEventListener("touchend", (e) => {
      if (e.cancelable) e.preventDefault();
    }, { passive: false });

    // Capture-phase ghost-click guard on #hex-radial-menu: drops delayed synthetic click from the canvas tap
    // that opened the menu while immediately allowing any genuine subsequent tap (which fires pointerdown first).
    const hexMenuEl = document.getElementById("hex-radial-menu");
    if (hexMenuEl) {
      hexMenuEl.addEventListener("pointerdown", () => { hexSawOwnPointerDown = true; }, true);
      hexMenuEl.addEventListener("click", (e) => {
        if (!hexSawOwnPointerDown && performance.now() - hexTouchOpenedAt < 450) {
          e.preventDefault();
          e.stopImmediatePropagation();
        }
      }, true);
    }

    canvas.addEventListener("wheel", (e) => {
      e.preventDefault();
      setZoom(cam.targetZoom + (e.deltaY < 0 ? 0.12 : -0.12));
    }, { passive: false });

    // Interactive 72x72 Minimap Drag
    function jumpFromMinimap(e) {
      const rect = miniCanvas.getBoundingClientRect();
      const gx = clamp(((e.clientX - rect.left) / rect.width) * GRID_SIZE, 0, GRID_SIZE - 1);
      const gy = clamp(((e.clientY - rect.top) / rect.height) * GRID_SIZE, 0, GRID_SIZE - 1);
      focusCameraOnTile(gx, gy, true);
    }
    miniCanvas.addEventListener("pointerdown", (e) => {
      e.stopPropagation(); sfx.unlock();
      miniDragging = true; miniPointerId = e.pointerId;
      try { miniCanvas.setPointerCapture(e.pointerId); } catch (_) {}
      jumpFromMinimap(e);
    });
    miniCanvas.addEventListener("pointermove", (e) => { if (miniDragging && e.pointerId === miniPointerId) jumpFromMinimap(e); });
    function endMiniDrag(e) {
      if (e.pointerId !== miniPointerId) return;
      miniDragging = false; miniPointerId = null;
      try { if (miniCanvas.hasPointerCapture(e.pointerId)) miniCanvas.releasePointerCapture(e.pointerId); } catch (_) {}
    }
    miniCanvas.addEventListener("pointerup", endMiniDrag);
    miniCanvas.addEventListener("pointercancel", endMiniDrag);

    // ==================== Controls & Keyboard Bindings ====================
    function stepBackPlayerUI() {
      if (ui.isDetailModalOpen()) {
        sfx.playTick(420, 0.035, 0.04);
        ui.closeDetailModal();
        return;
      }
      if (flow !== "player") return;
      if (uiMode === "facing") {
        sfx.playTick(420, 0.035, 0.04);
        cancelFacingSelection();
      } else if (uiMode === "target") {
        sfx.playTick(420, 0.035, 0.04);
        pendingTarget = null; hoverTile = null; uiMode = "move";
        recomputeHighlights();
        ui.openHexMenu("root");
        updateHUD();
      } else if (ui.isHexOpen() || uiMode === "menu") {
        sfx.playTick(420, 0.035, 0.04);
        if (ui.getHexRing() !== "root") ui.switchHexRing("root");
        else { ui.closeHexMenu(); updateHUD(); }
      } else if (inspectedUnitId) {
        sfx.playTick(420, 0.035, 0.04);
        clearInspectedUnit();
      }
    }

    btnInterceptPass.addEventListener("click", (e) => {
      e.stopPropagation(); sfx.unlock();
      sfx.playTick(440, 0.04, 0.04); haptic(8);
      resolveEnemyIntercept(null);
    });

    activeActorChip.addEventListener("click", (e) => {
      if (e.target.closest("#btn-open-detail-modal")) return;
      e.stopPropagation(); sfx.unlock(); sfx.playTick(620, 0.035, 0.035); haptic(6);
      const shown = getSelectedHudUnit();
      if (shown && shown.placed) focusCameraOnTile(shown.gx, shown.gy, false);
    });

    btnCancelAction.addEventListener("click", (e) => {
      e.stopPropagation(); sfx.unlock(); haptic(8);
      stepBackPlayerUI();
    });

    btnFcConfirm.addEventListener("click", (e) => {
      e.stopPropagation(); sfx.unlock();
      const u = getActiveUnit();
      const act = uiMode === "target" ? getSelectedAction() : (u ? u.skills[0] : null);
      if (flow === "player" && u && act && pendingTarget) {
        if (uiMode !== "target" || isValidActionTarget(u, act, pendingTarget.gx, pendingTarget.gy)) {
          executeAction(u, act, pendingTarget.gx, pendingTarget.gy);
        }
      }
    });
    btnFcCancel.addEventListener("click", (e) => {
      e.stopPropagation(); sfx.unlock(); sfx.playTick(400, 0.04, 0.04);
      pendingTarget = null; hoverTile = null;
      const act = getSelectedAction();
      if (act && act.minRange === 0 && act.maxRange === 0) {
        uiMode = "move"; recomputeHighlights(); ui.openHexMenu("root"); updateHUD();
      } else {
        updateForecast();
      }
    });

    btnMinimapToggle.addEventListener("click", () => {
      sfx.unlock(); sfx.playTick(600, 0.04, 0.04); haptic(8);
      mobileMinimapOpen = !mobileMinimapOpen;
      syncMinimapDrawer();
    });
    btnMinimapClose.addEventListener("click", () => { mobileMinimapOpen = false; syncMinimapDrawer(); });

    dialogueOverlay.addEventListener("click", advanceDialogue);
    btnDlgSkip.addEventListener("click", (e) => { e.stopPropagation(); sfx.unlock(); finishDialogue(); });

    function rotateSelected(delta) {
      const u = getActiveUnit();
      if ((flow !== "player" && flow !== "deploy") || !u || u.team !== "ally" || !u.placed) return;
      sfx.unlock(); u.facing = rotateFacing(u.facing, delta);
      if (uiMode === "facing") facingHoverDir = u.facing;
      sfx.playTick(600, 0.035, 0.04); haptic(8); updateHUD();
    }

    btnDeployRot.addEventListener("click", (e) => { e.stopPropagation(); rotateSelected(1); });
    btnDeployUnplace.addEventListener("click", (e) => {
      e.stopPropagation();
      if (flow !== "deploy") return;
      const u = getActiveUnit();
      if (!u || u.team !== "ally" || !u.placed) return;
      sfx.unlock(); unplaceAllyUnit(battle, u.id);
      syncAllVisPositions(); sfx.playTick(400, 0.04, 0.04); haptic(10);
      updateHUD();
    });

    btnToggleBrush.addEventListener("click", () => {
      if (flow !== "deploy") return;
      sfx.unlock(); sfx.playTick(600, 0.04, 0.04); haptic(8);
      deployEditMode = deployEditMode === "zone" ? "place" : "zone";
      updateHUD();
    });
    btnBrushAdd.addEventListener("click", () => { zoneBrushAction = "add"; haptic(8); updateHUD(); });
    btnBrushErase.addEventListener("click", () => { zoneBrushAction = "erase"; haptic(8); updateHUD(); });
    btnBrushPan.addEventListener("click", () => { zoneBrushAction = "pan"; haptic(8); updateHUD(); });
    document.querySelectorAll("[data-zone]").forEach((btn) => {
      btn.addEventListener("click", () => {
        if (flow !== "deploy") return;
        sfx.unlock(); sfx.playTick(640, 0.04, 0.05); haptic(8);
        battle.zonePreset = btn.dataset.zone;
        battle.deployZone = buildZonePreset(battle.zonePreset);
        for (const a of getAllAllies(battle)) {
          if (a.placed && !battle.deployZone.has(`${a.gx},${a.gy}`)) unplaceAllyUnit(battle, a.id);
        }
        syncAllVisPositions();
        focusCameraOnZone(battle.zonePreset);
        updateHUD();
      });
    });
    btnQuickPlace.addEventListener("click", () => {
      if (flow !== "deploy") return;
      sfx.unlock(); sfx.playStep(); haptic(12);
      deployEditMode = "place";
      autoFillDeployment(battle); syncAllVisPositions(); updateHUD();
    });
    btnClearPlace.addEventListener("click", () => {
      if (flow !== "deploy") return;
      sfx.unlock(); sfx.playTick(400, 0.04, 0.04); haptic(10);
      for (const a of getAllAllies(battle)) unplaceAllyUnit(battle, a.id);
      selectedUnitId = "shield"; syncAllVisPositions(); updateHUD();
    });
    btnStartBattle.addEventListener("click", startBattleFromDeploy);

    btnZoomOut.addEventListener("click", () => setZoom(cam.targetZoom - 0.16));
    btnZoomIn.addEventListener("click", () => setZoom(cam.targetZoom + 0.16));
    btnCamAllies.addEventListener("click", () => {
      haptic(8);
      const act = getActiveUnit();
      if (act && act.placed) focusCameraOnTile(act.gx, act.gy, false);
      else {
        const placed = getLivingUnits(battle, "ally");
        if (placed.length > 0) focusCameraOnTile(placed[0].gx, placed[0].gy, false);
        else focusCameraOnZone(battle.zonePreset);
      }
    });

    btnZoc.addEventListener("click", () => { showExclusionZones = !showExclusionZones; haptic(8); updateHUD(); });
    btnSpeed.addEventListener("click", () => { speedMult = speedMult === 1 ? 2 : speedMult === 2 ? 3 : 1; haptic(8); updateHUD(); });
    btnDiffStd.addEventListener("click", () => resetGame("standard"));
    btnDiffTac.addEventListener("click", () => resetGame("tactical"));
    btnBgm.addEventListener("click", () => { sfx.unlock(); sfx.toggleBgm(); updateHUD(); });
    btnAudio.addEventListener("click", () => { sfx.unlock(); sfx.toggleSfx(); updateHUD(); });
    btnRestart.addEventListener("click", () => resetGame(difficulty));
    btnRetry.addEventListener("click", () => resetGame(difficulty));
    btnEndTurn.addEventListener("click", () => {
      sfx.unlock();
      if (flow !== "player") return;
      sfx.playTick(540, 0.05, 0.05); haptic(10);
      if (uiMode === "facing") commitWaitWithFacing("center");
      else enterFacingSelection();
    });

    document.addEventListener("touchstart", () => sfx.unlock(), { once: true, passive: true });

    const PAN_CODES = new Set(["KeyW", "KeyA", "KeyS", "KeyD", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"]);
    window.addEventListener("keydown", (e) => {
      if (e.isComposing) return;
      const activeTag = document.activeElement?.tagName;
      if (activeTag === "INPUT" || activeTag === "TEXTAREA" || activeTag === "SELECT") return;
      if (studio && studio.isAnyModalOpen()) return;
      if (ui.isDetailModalOpen()) {
        if (e.code === "KeyI") { e.preventDefault(); ui.closeDetailModal(); }
        return;
      }
      if (PAN_CODES.has(e.code) && flow !== "dialogue") {
        e.preventDefault(); heldPanKeys.add(e.code); return;
      }
      if (flow === "map_editor" && studio) {
        if ((e.ctrlKey || e.metaKey) && e.code === "KeyZ") {
          e.preventDefault(); studio.undoMapEdit(); return;
        }
        if (e.code === "Escape") {
          e.preventDefault(); exitMapEditorMode(false); return;
        }
      }
      if (flow === "dialogue") {
        if (e.code === "Enter" || e.code === "Space") { e.preventDefault(); advanceDialogue(); }
        return;
      }
      if (e.code === "Equal" || e.code === "NumpadAdd") { setZoom(cam.targetZoom + 0.14); return; }
      if (e.code === "Minus" || e.code === "NumpadSubtract") { setZoom(cam.targetZoom - 0.14); return; }
      if (flow === "intercept") {
        if (e.code === "Escape" || e.code === "Space" || e.code === "Enter") {
          e.preventDefault(); resolveEnemyIntercept(null);
        }
        return;
      }
      if (flow === "deploy") {
        if (e.code === "KeyQ") rotateSelected(-1);
        else if (e.code === "KeyR") rotateSelected(1);
        else if (e.code === "Escape" && inspectedUnitId) clearInspectedUnit();
        return;
      }
      if (flow !== "player") return;
      if (e.code === "Escape") { stepBackPlayerUI(); }
      else if (e.code === "KeyI") {
        const shown = getSelectedHudUnit();
        if (shown) ui.openDetailModal(shown);
      } else if (e.code === "KeyG") {
        executeGuardStance();
      } else if (e.code === "KeyE") {
        if (uiMode === "facing") commitWaitWithFacing("center");
        else enterFacingSelection();
      } else if (e.code === "KeyQ") rotateSelected(-1);
      else if (e.code === "KeyR") rotateSelected(1);
      else if (["Digit1", "Digit2", "Digit3", "Digit4", "Digit5"].includes(e.code)) {
        const u = getActiveUnit();
        if (!u || u.team !== "ally") return;
        const sk = (u.skills || [])[Number(e.code.slice(-1)) - 1];
        if (sk && canUseSkill(u, sk)) {
          sfx.unlock(); sfx.playTick(720, 0.04, 0.05);
          if (uiMode === "target" && selectedSkillId === sk.id) {
            uiMode = "move"; recomputeHighlights(); ui.openHexMenu("root"); updateHUD();
          } else {
            enterActionTargeting(sk);
          }
        }
      }
    });
    window.addEventListener("keyup", (e) => heldPanKeys.delete(e.code));
    window.addEventListener("blur", () => {
      heldPanKeys.clear();
      activePointers.clear();
      primaryPointerId = null; isDraggingCam = false; isPinching = false; pinchSuppressedTap = false; paintDragVal = null; mapPaintActive = false;
      miniDragging = false; miniPointerId = null;
    });

    // Synchronous localStorage safety auto-save on tab refresh / close so progress is NEVER wiped!
    window.addEventListener("pagehide", () => { studio?.triggerAutoSave("pagehide", true); });
    window.addEventListener("beforeunload", () => { studio?.triggerAutoSave("beforeunload", true); });

    document.addEventListener("visibilitychange", () => {
      sfx.setHidden(document.hidden || pausedByVisibility);
      if (document.hidden) studio?.triggerAutoSave("hidden", true);
    });
    window.matchMedia("(prefers-reduced-motion: reduce)").addEventListener("change", (ev) => { reducedMotion = ev.matches; });

    if ("contentVisibility" in document.documentElement.style) {
      stageWrapper.addEventListener("contentvisibilityautostatechange", (event) => {
        pausedByVisibility = Boolean(event.skipped);
        sfx.setHidden(document.hidden || pausedByVisibility);
        if (pausedByVisibility) stopLoop(); else startLoop();
      });
    } else {
      new IntersectionObserver((entries) => {
        for (const entry of entries) {
          pausedByVisibility = !entry.isIntersecting;
          sfx.setHidden(document.hidden || pausedByVisibility);
          if (pausedByVisibility) stopLoop(); else startLoop();
        }
      }, { rootMargin: "200px" }).observe(stageWrapper);
    }

    new ResizeObserver(resizeCanvas).observe(canvas.parentElement);

    // Expose read-only inspection helpers for automated browser verification
    window.__V9_RUNTIME__ = {
      getState: () => battle,
      getFlow: () => flow,
      getUiMode: () => uiMode,
      getActiveUnit,
      getSelectedHudUnit,
      getInspectedUnitId: () => inspectedUnitId,
      resolvePortraitUrl,
      resolveCutinUrl,
      resolveUnitSprite,
      isoToScreen,
      focusCameraOnTile,
      setZoom,
      cloud,
      studio,
      getPropOcclusionCount: () => {
        let n = 0;
        for (const a of propAlphaMap.values()) if (a < 0.7) n++;
        return n;
      },
      getAssetRegistrySummary: () => ({
        spriteSets: Object.keys(SPRITE_IMGS),
        props: Object.keys(PACK_PROP_IMGS),
        bakedTiles: Object.keys(BAKED_TILE_TEX),
      }),
    };

    // ==================== Bootstrap ====================
    initVisuals();
    resizeCanvas();
    if (view.w < 540) { cam.zoom = 0.78; cam.targetZoom = 0.78; }
    syncMinimapDrawer();
    focusCameraOnTile(35.5, 58, true);
    startDialogue(DIALOGUES.opening, () => enterDeployPhase());
    studio?.refreshResumeButtons();
    if (cloud) {
      cloud.init().then(() => {
        studio?.refreshResumeButtons();
      }).catch(() => {});
    }
    startLoop();
  })();
}
