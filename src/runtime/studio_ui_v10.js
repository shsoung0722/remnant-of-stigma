/*
 * 성흔의 잔영 — 흑성 대요새 공성전 (v10 Cloud Studio UI Controller)
 * Owns:
 *  - Visual 72x72 Map Editor Palette & Undo Stack (terrain, stairs, arches, walls, pillars, destructibles, props, enemies, deploy zone, erase, pan)
 *  - Character Stat, Armor, Equipment & Trait Editor Modal (<dialog id="char-editor-modal">) with real-time derived profile preview
 *  - Cloud Save/Load, Custom Maps, Custom Rosters & Firebase Auth Account Modal (<dialog id="save-load-modal">)
 */

(function attachStudioUIV10() {
  function escHtml(v) {
    return String(v ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function formatRelativeTime(ts) {
    if (!ts) return "-";
    const d = new Date(ts);
    const mm = String(d.getMonth() + 1).padStart(2, "0");
    const dd = String(d.getDate()).padStart(2, "0");
    const hh = String(d.getHours()).padStart(2, "0");
    const mi = String(d.getMinutes()).padStart(2, "0");
    return `${mm}/${dd} ${hh}:${mi}`;
  }

  function createStudioUIController(opts = {}) {
    const doc = opts.document || (typeof document !== "undefined" ? document : null);
    const ENG = opts.engine || (typeof window !== "undefined" ? window.V9Engine : globalThis.__V9_ENGINE__);
    const cloud = opts.cloud || null;
    if (!doc || !ENG) return null;

    const $ = (id) => doc.getElementById(id);

    const dom = {
      btnMapEditor:      $("btn-map-editor"),
      btnCharEditor:     $("btn-char-editor"),
      btnSaveLoad:       $("btn-save-load"),
      cloudSyncDot:      $("cloud-sync-dot"),
      btnDetailToEditor: $("btn-detail-to-editor"),
      btnDlgResume:      $("btn-dlg-resume"),

      // Map Editor Dock
      meTopbar:          $("map-editor-topbar"),
      meConnBadge:       $("me-conn-badge"),
      meStatsLabel:      $("me-stats-label"),
      meBtnUndo:         $("me-btn-undo"),
      meBtnReset:        $("me-btn-reset"),
      meBtnMapsModal:    $("me-btn-maps-modal"),
      meBtnPlay:         $("me-btn-play"),
      meBtnExit:         $("me-btn-exit"),
      meDock:            $("map-editor-dock"),
      meBtnCollapse:     $("me-btn-collapse"),
      meCatTabs:         $("me-cat-tabs"),
      meSquadWrap:       $("me-squad-wrap"),
      meSquadSelect:     $("me-squad-select"),
      meBrushGrid:       $("me-brush-grid"),
      meActiveHint:      $("me-active-hint"),

      // Character Editor Modal
      ceModal:           $("char-editor-modal"),
      btnCeClose:        $("btn-ce-close"),
      ceTabAllies:       $("ce-tab-allies"),
      ceTabEnemies:      $("ce-tab-enemies"),
      ceUnitList:        $("ce-unit-list"),
      ceUnitPortrait:    $("ce-unit-portrait"),
      ceUnitNameInput:   $("ce-unit-name-input"),
      ceUnitSubtitle:    $("ce-unit-subtitle"),
      ceArmorPills:      $("ce-armor-pills"),
      ceCoreBars:        $("ce-core-bars"),
      ceStatsSliders:    $("ce-stats-sliders"),
      ceEquipWeapon:     $("ce-equip-weapon"),
      ceEquipArmor:      $("ce-equip-armor"),
      ceEquipRelic:      $("ce-equip-relic"),
      ceTraitsGrid:      $("ce-traits-grid"),
      ceDerivedPreview:  $("ce-derived-preview"),
      ceRosterNameInput: $("ce-roster-name-input"),
      ceBtnSaveRoster:   $("ce-btn-save-roster"),
      ceBtnOpenRosters:  $("ce-btn-open-rosters"),
      ceBtnResetUnit:    $("ce-btn-reset-unit"),
      ceBtnResetAll:     $("ce-btn-reset-all"),
      ceBtnApply:        $("ce-btn-apply"),

      // Save/Load & Account Modal
      slModal:           $("save-load-modal"),
      btnSlClose:        $("btn-sl-close"),
      slAuthBadge:       $("sl-auth-badge"),
      slAuthUser:        $("sl-auth-user"),
      slBtnGoogle:       $("sl-btn-google"),
      slBtnEmailToggle:  $("sl-btn-email-toggle"),
      slBtnSignout:      $("sl-btn-signout"),
      slEmailForm:       $("sl-email-form"),
      slEmailInput:      $("sl-email-input"),
      slPassInput:       $("sl-pass-input"),
      slBtnEmailLogin:   $("sl-btn-email-login"),
      slBtnEmailSignup:  $("sl-btn-email-signup"),
      slAuthError:       $("sl-auth-error"),
      slTabSaves:        $("sl-tab-saves"),
      slTabMaps:         $("sl-tab-maps"),
      slTabRosters:      $("sl-tab-rosters"),
      slPanelSaves:      $("sl-panel-saves"),
      slAutosaveCard:    $("sl-autosave-card"),
      slSlotsList:       $("sl-slots-list"),
      slPanelMaps:       $("sl-panel-maps"),
      slMapNameInput:    $("sl-map-name-input"),
      slBtnSaveMap:      $("sl-btn-save-map"),
      slBtnExportMap:    $("sl-btn-export-map"),
      slBtnImportMap:    $("sl-btn-import-map"),
      slImportMapFile:   $("sl-import-map-file"),
      slMapsList:        $("sl-maps-list"),
      slPanelRosters:    $("sl-panel-rosters"),
      slRosterNameInput: $("sl-roster-name-input"),
      slBtnSaveRoster:   $("sl-btn-save-roster"),
      slRostersList:     $("sl-rosters-list"),

      // Toast
      toast:             $("studio-toast"),
      toastText:         $("studio-toast-text"),
    };

    // ==================== Shared Studio State ====================
    let toastTimer = null;
    let customMapActive = false;
    let activeMapId = "";
    let activeRosterId = "";

    // Map Editor State
    let meCategory = "terrain"; // "terrain" | "walls" | "obstacles" | "props" | "enemies" | "tools"
    let meBrush = { type: "elev", value: 1, label: "고도 1 (회랑)", continuous: true };
    let meSquadId = "g1_shield";
    let meCollapsed = false;
    let meUndoStack = [];
    const MAX_UNDO = 30;

    // Character Editor State
    let ceTeamTab = "ally"; // "ally" | "enemy"
    let ceSelectedUnitId = "hero";
    let ceDraft = null; // deep clone draft of unit being edited

    // Save/Load Modal State
    let slActiveTab = "saves"; // "saves" | "maps" | "rosters"

    const sfx = (kind, ...args) => { if (typeof opts.playSfx === "function") opts.playSfx(kind, ...args); };
    const haptic = (ms = 8) => { if (typeof opts.haptic === "function") opts.haptic(ms); };

    function showToast(msg, tone = "gold") {
      if (!dom.toast || !dom.toastText) return;
      dom.toastText.textContent = msg;
      const border = tone === "error" ? "#f43f5e" : tone === "emerald" ? "#10b981" : "#f2c94c";
      dom.toast.style.borderColor = border;
      dom.toast.classList.remove("toast-hidden");
      if (toastTimer) clearTimeout(toastTimer);
      toastTimer = setTimeout(() => dom.toast.classList.add("toast-hidden"), 2300);
    }

    // Progressive MWG <dialog> close with outside-click fallback (Safari <18)
    function bindDialogBackdropClose(dialogEl, closeFn) {
      if (!dialogEl) return;
      dialogEl.addEventListener("click", (e) => {
        if (e.target === dialogEl) closeFn();
      });
    }

    function openDialog(dialogEl) {
      if (!dialogEl) return;
      dialogEl.removeAttribute("data-closing");
      if (!dialogEl.open) {
        try { dialogEl.showModal(); } catch (_) { dialogEl.setAttribute("open", ""); }
      }
    }

    function closeDialog(dialogEl) {
      if (!dialogEl || !dialogEl.open) return;
      dialogEl.setAttribute("data-closing", "");
      setTimeout(() => {
        dialogEl.removeAttribute("data-closing");
        try { dialogEl.close(); } catch (_) { dialogEl.removeAttribute("open"); }
      }, 150);
    }

    function isAnyModalOpen() {
      return Boolean((dom.ceModal && dom.ceModal.open) || (dom.slModal && dom.slModal.open));
    }

    function closeAllStudioModals() {
      closeDialog(dom.ceModal);
      closeDialog(dom.slModal);
    }

    // ==================== Map Editor Brush Catalog ====================
    const MAP_BRUSH_CATALOG = {
      terrain: [
        { id: "elev_-1", type: "elev", value: -1, label: "해자 / 공허", sub: "이동불가", color: "#0ea5e9", continuous: true },
        { id: "elev_0",  type: "elev", value: 0,  label: "고도 0 (평지)", sub: "외곽·본진", color: "#64748b", continuous: true },
        { id: "elev_1",  type: "elev", value: 1,  label: "고도 1 (회랑)", sub: "성채 중정", color: "#94a3b8", continuous: true },
        { id: "elev_2",  type: "elev", value: 2,  label: "고도 2 (고지)", sub: "중앙 단상", color: "#cbd5e1", continuous: true },
        { id: "elev_3",  type: "elev", value: 3,  label: "고도 3 (성벽)", sub: "망루·성가퀴", color: "#eab308", continuous: true },
        { id: "elev_4",  type: "elev", value: 4,  label: "고도 4 (성소)", sub: "보스 왕좌", color: "#f2c94c", continuous: true },
        { id: "stair",   type: "stair", label: "계단 토글", sub: "타일 계단화", color: "#38bdf8", continuous: false },
        { id: "arch",    type: "arch",  label: "아치 통로", sub: "성문 하부", color: "#a855f7", continuous: false },
        { id: "dep_add", type: "deploy", value: true,  label: "배치 구역 ＋", sub: "출진 타일", color: "#3b82f6", continuous: true },
        { id: "dep_del", type: "deploy", value: false, label: "배치 구역 －", sub: "출진 해제", color: "#fb7185", continuous: true },
      ],
      walls: [
        { id: "wall_ne",        type: "wall",   kind: "wall",      orientation: "ne", previewKey: "castle_wall_ne",       label: "성벽 (북동)",        sub: "고정 차폐",      color: "#cbd5e1", continuous: false },
        { id: "wall_nw",        type: "wall",   kind: "wall",      orientation: "nw", previewKey: "castle_wall_nw",       label: "성벽 (북서)",        sub: "고정 차폐",      color: "#cbd5e1", continuous: false },
        { id: "wall_bastion",   type: "wall",   kind: "wall",      orientation: "ne", propKey: "bastion_corner_tower", previewKey: "bastion_corner_tower", label: "성채 모서리 망루탑", sub: "요새 거점 탑",   color: "#e2e8f0", continuous: false },
        { id: "wall_portcullis",type: "wall",   kind: "gate_arch", orientation: "nw", propKey: "iron_portcullis_arch", previewKey: "iron_portcullis_arch", label: "흑철 성문 아치",     sub: "강철 격자 관문", color: "#f2c94c", continuous: false },
        { id: "gate_ne",        type: "wall",   kind: "gate_arch", orientation: "ne", previewKey: "castle_wall_ne",       label: "성문 교각 NE",       sub: "대형 성벽",      color: "#f2c94c", continuous: false },
        { id: "gate_nw",        type: "wall",   kind: "gate_arch", orientation: "nw", previewKey: "castle_wall_nw",       label: "성문 교각 NW",       sub: "대형 성벽",      color: "#f2c94c", continuous: false },
        { id: "pil_obelisk",    type: "pillar", variant: "blackstar_obelisk", previewKey: "blackstar_obelisk",            label: "흑성 저주 오벨리스크", sub: "제국 주술 석주", color: "#f43f5e", continuous: false },
        { id: "pil_shrine",     type: "pillar", variant: "stigma_shrine",     previewKey: "stigma_shrine",                label: "성흔 수호 제단",     sub: "성흔 기사단 성물", color: "#38bdf8", continuous: false },
        { id: "pil_st",         type: "pillar", variant: "pillar_stone",      previewKey: "pillar_stone",                 label: "석주 기둥",          sub: "차폐 기둥",      color: "#94a3b8", continuous: false },
        { id: "pil_br",         type: "pillar", variant: "pillar_broken",     previewKey: "pillar_broken",                label: "파손 석주",          sub: "폐허 기둥",      color: "#64748b", continuous: false },
        { id: "pil_kn",         type: "pillar", variant: "statue_knight",     previewKey: "statue_knight",                label: "기사 석상",          sub: "광장 석상",      color: "#e2e8f0", continuous: false },
      ],
      obstacles: [
        { id: "obs_fence",   type: "obstacle", kind: "wood_fence",             previewKey: "wood_fence",             label: "목책",              sub: "HP 110 · 방어 8",  color: "#f59e0b", continuous: false },
        { id: "obs_cheval",  type: "obstacle", kind: "cheval_de_frise",        previewKey: "cheval_de_frise",        label: "철가시 거마창",      sub: "HP 135 · 대기병책", color: "#fb923c", continuous: false },
        { id: "obs_sandbag", type: "obstacle", kind: "sandbag_wall",           previewKey: "sandbag_wall",           label: "야전 토낭 방벽",     sub: "HP 140 · 방어 12", color: "#eab308", continuous: false },
        { id: "obs_bar",     type: "obstacle", kind: "barricade_wood",         previewKey: "barricade_wood",         label: "목재 바리케이드",    sub: "HP 160 · 방어 14", color: "#ea580c", continuous: false },
        { id: "obs_pavise",  type: "obstacle", kind: "siege_shield_wall",      previewKey: "siege_shield_wall",      label: "제국 공성 파비스",   sub: "HP 195 · 방패벽",  color: "#f43f5e", continuous: false },
        { id: "obs_gate",    type: "obstacle", kind: "wood_gate",              previewKey: "wood_gate",              label: "성문 목책문",        sub: "HP 240 · 방어 18", color: "#dc2626", continuous: false },
        { id: "obs_keg",     type: "obstacle", kind: "alchemy_powder_keg",     previewKey: "alchemy_powder_keg",     label: "연금 화약통 적재",   sub: "HP 75 · 화약 적재", color: "#f97316", continuous: false },
        { id: "obs_ward",    type: "obstacle", kind: "blackstar_ward_crystal", previewKey: "blackstar_ward_crystal", label: "흑성 결계 수정탑",   sub: "HP 180 · 결계석",  color: "#e11d48", continuous: false },
      ],
      props: [
        { id: "pr_ballista", type: "prop", key: "siege_ballista",         previewKey: "siege_ballista",         label: "제국 공성 노포",     sub: "공성 병기 (SW)",  color: "#f59e0b", continuous: false },
        { id: "pr_catapult", type: "prop", key: "siege_catapult",         previewKey: "siege_catapult",         label: "공성 투석기",        sub: "공성 병기 (SW)",  color: "#d97706", continuous: false },
        { id: "pr_cmdtbl",   type: "prop", key: "war_command_table",      previewKey: "war_command_table",      label: "작전 지도 탁자",     sub: "야전 본진 소품",  color: "#fbbf24", continuous: false },
        { id: "pr_wagon",    type: "prop", key: "supply_wagon",           previewKey: "supply_wagon",           label: "군수 보급 마차",     sub: "성흔 보급대",     color: "#38bdf8", continuous: false },
        { id: "pr_throne",   type: "prop", key: "imperial_throne",        previewKey: "imperial_throne",        label: "흑갑 패왕의 옥좌",   sub: "보스 왕좌 성소",  color: "#f43f5e", continuous: false },
        { id: "pr_memorial", type: "prop", key: "fallen_knight_memorial", previewKey: "fallen_knight_memorial", label: "전사자의 검무덤",    sub: "성흔 추모 비석",  color: "#38bdf8", continuous: false },
        { id: "pr_cage",     type: "prop", key: "iron_cage_gallows",      previewKey: "iron_cage_gallows",      label: "흑성 철제 감옥대",   sub: "성채 처형장",     color: "#94a3b8", continuous: false },
        { id: "pr_sigil",    type: "prop", key: "stigma_sigil",           previewKey: "stigma_sigil",           label: "고대 성흔 마법진",   sub: "바닥 각인 (통행)", color: "#38bdf8", continuous: false },
        { id: "pr_brz",      type: "prop", key: "brazier_lit",            previewKey: "brazier_lit",            label: "화로 (화염)",        sub: "조명 프롭",       color: "#fb923c", continuous: false },
        { id: "pr_brzb",     type: "prop", key: "brazier_blue",           previewKey: "brazier_blue",           label: "청화 화로",          sub: "아군 본진",       color: "#38bdf8", continuous: false },
        { id: "pr_tower",    type: "prop", key: "watchtower_mini",        previewKey: "watchtower_mini",        label: "소형 망루",          sub: "대형 장식",       color: "#cbd5e1", continuous: false },
        { id: "pr_tent",     type: "prop", key: "camp_tent",              previewKey: "camp_tent",              label: "야영 천막",          sub: "본진 장식",       color: "#38bdf8", continuous: false },
        { id: "pr_bblk",     type: "prop", key: "banner_blackstar",       previewKey: "banner_blackstar",       label: "흑성 군기",          sub: "제국 깃발",       color: "#f43f5e", continuous: false },
        { id: "pr_bally",    type: "prop", key: "banner_ally",            previewKey: "banner_ally",            label: "아군 군기",          sub: "성흔 깃발",       color: "#38bdf8", continuous: false },
        { id: "pr_crate",    type: "prop", key: "supply_crates",          previewKey: "supply_crates",          label: "보급 상자",          sub: "진지 소품",       color: "#d97706", continuous: false },
        { id: "pr_rack",     type: "prop", key: "weapon_rack",            previewKey: "weapon_rack",            label: "무기 거치대",        sub: "진지 소품",       color: "#94a3b8", continuous: false },
        { id: "pr_core",     type: "prop", key: "obsidian_core",          previewKey: "obsidian_core",          label: "흑요석 핵",          sub: "왕좌 성물",       color: "#f43f5e", continuous: false },
        { id: "pr_gatei",    type: "prop", key: "gate_iron",              previewKey: "gate_iron",              label: "철제 성문",          sub: "북쪽 배경문",     color: "#f2c94c", continuous: false },
      ],
      enemies: Object.keys(ENG.ENEMY_CLASS_TEMPLATES || {}).map((ck) => {
        const cls = ENG.CLASS_DEFS?.[ck];
        const tpl = ENG.ENEMY_CLASS_TEMPLATES[ck];
        return {
          id: `en_${ck}`,
          type: "enemy",
          classKey: ck,
          portraitKey: tpl.portraitKey,
          label: cls?.label || ck,
          sub: `HP ${tpl.hp} · ${ENG.ARMOR_DEFS?.[tpl.armor]?.label || tpl.armor}`,
          color: ck === "overlord" ? "#f2c94c" : ck === "battalion_captain" ? "#fb7185" : "#f43f5e",
          continuous: false,
        };
      }),
      tools: [
        { id: "tool_erase", type: "erase", label: "지우개", sub: "벽·방책·프롭·적 제거", color: "#f43f5e", continuous: true },
        { id: "tool_pan",   type: "pan",   label: "화면 이동", sub: "드래그로 시점 탐색", color: "#38bdf8", continuous: false },
      ],
    };

    function getActiveMapBrush() {
      return meBrush;
    }

    function pushMapUndoSnapshot() {
      const battle = opts.getState();
      const snap = ENG.exportMapData(battle);
      meUndoStack.push(snap);
      if (meUndoStack.length > MAX_UNDO) meUndoStack.shift();
      syncMapEditorStatus();
    }

    function undoMapEdit() {
      if (meUndoStack.length === 0) return false;
      const prev = meUndoStack.pop();
      const battle = opts.getState();
      ENG.applyMapData(prev, battle, battle.difficulty);
      customMapActive = true;
      opts.rebakeMinimap?.();
      opts.syncAllVisPositions?.();
      opts.updateHUD?.();
      syncMapEditorStatus();
      sfx("tick", 480, 0.04, 0.04);
      showToast("직전 편집을 되돌렸습니다.");
      return true;
    }

    function applyMapBrushAt(gx, gy, isStrokeStart = false) {
      const battle = opts.getState();
      if (!battle || !ENG.inBounds(gx, gy)) return false;
      if (meBrush.type === "pan") return false;
      if (isStrokeStart) pushMapUndoSnapshot();

      let changed = false;
      if (meBrush.type === "elev") {
        changed = ENG.editMapElevation(gx, gy, meBrush.value, battle);
      } else if (meBrush.type === "stair") {
        changed = ENG.editMapToggleStair(gx, gy);
      } else if (meBrush.type === "arch") {
        changed = ENG.editMapToggleArch(gx, gy);
      } else if (meBrush.type === "deploy") {
        if (!ENG.isVoidTile(gx, gy) && !ENG.isSolidMapTile(gx, gy)) {
          const k = `${gx},${gy}`;
          if (meBrush.value && !battle.deployZone.has(k)) {
            battle.deployZone.add(k);
            battle.zonePreset = "custom";
            changed = true;
          } else if (!meBrush.value && battle.deployZone.has(k)) {
            battle.deployZone.delete(k);
            battle.zonePreset = "custom";
            changed = true;
          }
        }
      } else if (meBrush.type === "wall") {
        changed = ENG.editMapPlaceWall(gx, gy, meBrush.kind, meBrush.orientation, battle, meBrush.propKey || null);
      } else if (meBrush.type === "pillar") {
        changed = ENG.editMapPlacePillar(gx, gy, meBrush.variant, battle);
      } else if (meBrush.type === "obstacle") {
        changed = ENG.editMapPlaceDestructible(gx, gy, meBrush.kind, battle);
      } else if (meBrush.type === "prop") {
        changed = ENG.editMapPlaceProp(gx, gy, meBrush.key);
      } else if (meBrush.type === "enemy") {
        const added = ENG.editMapPlaceEnemy(gx, gy, meBrush.classKey, meSquadId, battle);
        changed = Boolean(added);
      } else if (meBrush.type === "erase") {
        changed = ENG.editMapEraseTile(gx, gy, battle);
      }

      if (changed) {
        customMapActive = true;
        opts.rebakeMinimap?.();
        opts.syncAllVisPositions?.();
        syncMapEditorStatus();
        if (isStrokeStart) {
          sfx("tick", meBrush.type === "erase" ? 360 : 660, 0.035, 0.04);
          haptic(6);
        }
      } else if (isStrokeStart && meUndoStack.length > 0) {
        // Pop unused undo snapshot if nothing actually changed
        meUndoStack.pop();
        syncMapEditorStatus();
      }
      return changed;
    }

    function eraseMapTileDirect(gx, gy) {
      const battle = opts.getState();
      if (!battle || !ENG.inBounds(gx, gy)) return false;
      pushMapUndoSnapshot();
      const changed = ENG.editMapEraseTile(gx, gy, battle);
      if (changed) {
        customMapActive = true;
        opts.rebakeMinimap?.();
        opts.syncAllVisPositions?.();
        syncMapEditorStatus();
        sfx("tick", 360, 0.04, 0.04);
      } else if (meUndoStack.length > 0) {
        meUndoStack.pop();
        syncMapEditorStatus();
      }
      return changed;
    }

    function syncMapEditorStatus() {
      const battle = opts.getState();
      const isEditing = opts.getFlow?.() === "map_editor";
      if (dom.meTopbar) dom.meTopbar.classList.toggle("hidden", !isEditing);
      if (dom.meDock) dom.meDock.classList.toggle("hidden", !isEditing);
      if (dom.btnMapEditor) {
        dom.btnMapEditor.classList.toggle("border-[#f2c94c]", isEditing);
        dom.btnMapEditor.classList.toggle("bg-[#f2c94c]/20", isEditing);
      }
      if (!isEditing) return;

      const summary = ENG.computeMapSummaryStats(battle);
      if (dom.meConnBadge) {
        const ok = summary.connectivity.ok;
        dom.meConnBadge.textContent = ok
          ? "연결 OK"
          : `경로 단절 (${summary.connectivity.unreachable.length})`;
        dom.meConnBadge.className = ok
          ? "px-2 py-0.5 text-[11px] font-extrabold tac-chamfer bg-emerald-950/85 border border-emerald-500/70 text-emerald-300 whitespace-nowrap"
          : "px-2 py-0.5 text-[11px] font-extrabold tac-chamfer bg-rose-950/90 border border-rose-500/75 text-rose-200 whitespace-nowrap";
      }
      if (dom.meStatsLabel) {
        dom.meStatsLabel.textContent = `타일 ${summary.playableTiles} · 적 ${summary.enemyCount} · 방책 ${summary.obstacleCount}`;
      }
      if (dom.meBtnUndo) {
        dom.meBtnUndo.disabled = meUndoStack.length === 0;
        dom.meBtnUndo.textContent = meUndoStack.length > 0 ? `되돌리기 (${meUndoStack.length})` : "되돌리기";
      }
      if (dom.meActiveHint) {
        dom.meActiveHint.textContent = meBrush.type === "pan"
          ? "드래그로 시점 이동"
          : `${meBrush.label} · 클릭/드래그 배치 · 우클릭 지우기`;
      }
    }

    function renderMapEditorPalette() {
      if (!dom.meCatTabs || !dom.meBrushGrid) return;
      const cats = [
        { id: "terrain", label: "지형" },
        { id: "walls", label: "성벽" },
        { id: "obstacles", label: "방책" },
        { id: "props", label: "프롭" },
        { id: "enemies", label: "적군" },
        { id: "tools", label: "도구" },
      ];
      dom.meCatTabs.innerHTML = cats.map((c) => {
        const active = c.id === meCategory;
        return `<button type="button" data-me-cat="${c.id}" class="tac-btn tac-chamfer px-2 py-1 text-[11px] font-bold cursor-pointer ${active ? "bg-[#f2c94c]/25 border border-[#f2c94c] text-[#fde047]" : "bg-slate-900/80 border border-slate-700 text-slate-300"}">${c.label}</button>`;
      }).join("");

      if (dom.meSquadWrap) {
        dom.meSquadWrap.classList.toggle("hidden", meCategory !== "enemies");
      }
      if (dom.meSquadSelect && dom.meSquadSelect.options.length === 0) {
        dom.meSquadSelect.innerHTML = (ENG.SQUAD_DEFS || []).map((sq) => {
          const bat = (ENG.BATTALION_DEFS || []).find((b) => b.id === sq.battalionId);
          return `<option value="${escHtml(sq.id)}">${escHtml(bat?.shortName || "")} · ${escHtml(sq.name)}</option>`;
        }).join("");
        dom.meSquadSelect.value = meSquadId;
      }

      const items = MAP_BRUSH_CATALOG[meCategory] || [];
      dom.meBrushGrid.innerHTML = items.map((it) => {
        const active = meBrush.id === it.id;
        const portrait = it.portraitKey && typeof opts.resolvePortraitUrl === "function"
          ? opts.resolvePortraitUrl(it.portraitKey)
          : "";
        const propThumb = !portrait && it.previewKey && typeof opts.resolvePropUrl === "function"
          ? opts.resolvePropUrl(it.previewKey)
          : "";
        return `
          <button type="button" data-me-brush="${escHtml(it.id)}"
            class="tac-btn tac-chamfer text-left p-1.5 flex items-center gap-2 border cursor-pointer ${active ? "bg-[#f2c94c]/20 border-[#f2c94c] text-white" : "bg-[#0c1423]/90 border-slate-700/80 text-slate-200"}">
            ${portrait
              ? `<img src="${escHtml(portrait)}" alt="" class="w-8 h-9 object-cover object-top tac-chamfer border border-slate-600/80 shrink-0 bg-slate-900" />`
              : propThumb
                ? `<div class="w-9 h-9 tac-chamfer border border-slate-700/80 bg-[#09101c] flex items-center justify-center shrink-0 overflow-hidden p-0.5"><img src="${escHtml(propThumb)}" alt="" loading="lazy" class="w-full h-full object-contain" /></div>`
                : `<span class="w-3 h-7 shrink-0 tac-chamfer" style="background:${escHtml(it.color)}"></span>`}
            <div class="min-w-0 flex-1">
              <div class="text-xs font-extrabold truncate leading-tight">${escHtml(it.label)}</div>
              <div class="text-[10px] text-slate-400 truncate mt-0.5">${escHtml(it.sub)}</div>
            </div>
          </button>`;
      }).join("");
    }

    // ==================== Character Stat & Equipment Editor Modal ====================
    function makeDraftFromUnit(unit) {
      if (!unit) return null;
      return {
        id: unit.id,
        team: unit.team,
        classKey: unit.classKey,
        classLabelKo: unit.classLabelKo,
        portraitKey: unit.portraitKey,
        name: unit.name,
        role: unit.role,
        armor: unit.armor || "leather",
        hp: unit.hp,
        maxHp: unit.maxHp,
        atk: unit.atk,
        mag: unit.mag,
        def: unit.def,
        mv: unit.mv,
        maxMv: unit.maxMv,
        ap: unit.ap,
        maxAp: unit.maxAp,
        sp: unit.sp,
        maxSp: unit.maxSp,
        condBase: unit.condBase,
        stats: { ...ENG.normalizeUnitStats(unit) },
        equip: {
          weapon: unit.equip?.weapon || null,
          armor: unit.equip?.armor || null,
          relic: unit.equip?.relic || null,
        },
        traits: Array.isArray(unit.traits) ? [...unit.traits] : [],
      };
    }

    function openCharEditor(focusUnitId = null) {
      const battle = opts.getState();
      if (!battle) return;
      if (focusUnitId) {
        const u = ENG.getUnitById(battle, focusUnitId);
        if (u) {
          ceTeamTab = u.team === "enemy" ? "enemy" : "ally";
          ceSelectedUnitId = u.id;
        }
      }
      const selected = ENG.getUnitById(battle, ceSelectedUnitId)
        || battle.units.find((u) => u.team === ceTeamTab)
        || battle.units[0];
      if (!selected) return;
      ceSelectedUnitId = selected.id;
      ceTeamTab = selected.team === "enemy" ? "enemy" : "ally";
      ceDraft = makeDraftFromUnit(selected);
      renderCharEditorFull();
      openDialog(dom.ceModal);
      sfx("tick", 640, 0.04, 0.04);
    }

    function renderCharEditorUnitList() {
      const battle = opts.getState();
      if (!battle || !dom.ceUnitList) return;
      if (dom.ceTabAllies && dom.ceTabEnemies) {
        dom.ceTabAllies.className = `tac-btn tac-chamfer px-3 py-1 text-xs font-bold cursor-pointer ${ceTeamTab === "ally" ? "bg-[#38bdf8]/25 border border-[#38bdf8] text-[#7dd3fc]" : "bg-slate-900/80 border border-slate-700 text-slate-300"}`;
        dom.ceTabEnemies.className = `tac-btn tac-chamfer px-3 py-1 text-xs font-bold cursor-pointer ${ceTeamTab === "enemy" ? "bg-rose-950/80 border border-rose-500 text-rose-200" : "bg-slate-900/80 border border-slate-700 text-slate-300"}`;
      }
      const list = battle.units.filter((u) => u.team === ceTeamTab);
      dom.ceUnitList.innerHTML = list.map((u) => {
        const active = u.id === ceSelectedUnitId;
        const src = opts.resolvePortraitUrl ? opts.resolvePortraitUrl(u) : "";
        return `
          <button type="button" data-ce-unit="${escHtml(u.id)}"
            class="tac-btn tac-chamfer shrink-0 px-2 py-1 flex items-center gap-1.5 border cursor-pointer ${active ? "bg-[#f2c94c]/20 border-[#f2c94c] text-white" : "bg-[#0c1422]/90 border-slate-700/80 text-slate-300"}">
            <img src="${escHtml(src)}" alt="" class="w-7 h-8 object-cover object-top tac-chamfer bg-slate-900 shrink-0" />
            <span class="text-[11px] font-bold whitespace-nowrap">${escHtml(u.name)}</span>
          </button>`;
      }).join("");
    }

    function renderCharEditorDerivedPreview() {
      const battle = opts.getState();
      if (!battle || !ceDraft || !dom.ceDerivedPreview) return;
      const origUnit = ENG.getUnitById(battle, ceDraft.id);
      const profNew = ENG.computeUnitDerivedProfile(ceDraft, battle);
      const profOrig = origUnit ? ENG.computeUnitDerivedProfile(origUnit, battle) : profNew;

      const deltaBadge = (cur, base, suffix = "", invert = false) => {
        const diff = Number((cur - base).toFixed(2));
        if (Math.abs(diff) < 0.005) return "";
        const good = invert ? diff < 0 : diff > 0;
        const sign = diff > 0 ? "+" : "";
        return `<span class="ml-1 text-[10px] font-extrabold ${good ? "text-emerald-400" : "text-rose-400"}">${sign}${diff}${suffix}</span>`;
      };

      const rows = [
        { k: "물리방어 / 감쇄", v: `${profNew.physDef} (${Math.round(profNew.physMitigation * 100)}%)`, d: deltaBadge(profNew.physDef, profOrig.physDef) },
        { k: "마법저항 / 감쇄", v: `${profNew.magRes} (${Math.round(profNew.magMitigation * 100)}%)`, d: deltaBadge(profNew.magRes, profOrig.magRes) },
        { k: "정신저항 / 감쇄", v: `${profNew.mentalRes} (${Math.round(profNew.mentalMitigation * 100)}%)`, d: deltaBadge(profNew.mentalRes, profOrig.mentalRes) },
        { k: "방어 관통", v: `${Math.round(profNew.armorPen * 100)}%`, d: deltaBadge(Math.round(profNew.armorPen * 100), Math.round(profOrig.armorPen * 100), "%") },
        { k: "치명률 / 배수", v: `${profNew.critRate}% · ×${profNew.critMult.toFixed(2)}`, d: deltaBadge(profNew.critRate, profOrig.critRate, "%") },
        { k: "회피율", v: `${profNew.evadeRate}%`, d: deltaBadge(profNew.evadeRate, profOrig.evadeRate, "%") },
        { k: "피로 저항", v: `${profNew.fatigueResistPct >= 0 ? "+" : ""}${profNew.fatigueResistPct}%`, d: deltaBadge(profNew.fatigueResistPct, profOrig.fatigueResistPct, "%") },
        { k: "CT 행동 속도", v: `${profNew.ctRate.toFixed(1)}`, d: deltaBadge(profNew.ctRate, profOrig.ctRate) },
        { k: "기동력 MV", v: `${profNew.maxMv} (+${profNew.mvRegen}/T)`, d: deltaBadge(profNew.maxMv, profOrig.maxMv) },
        { k: "행동력 AP", v: `${profNew.maxAp} (+${profNew.apRegen}/T)`, d: deltaBadge(profNew.maxAp, profOrig.maxAp) },
        { k: "성흔 SP 회복", v: `+${profNew.spRegen}/T`, d: deltaBadge(profNew.spRegen, profOrig.spRegen) },
      ];
      if (ceDraft.team === "ally" && profNew.respawnTurns) {
        rows.push({ k: "본진 복귀 턴", v: `${profNew.respawnTurns}라운드`, d: deltaBadge(profNew.respawnTurns, profOrig.respawnTurns || profNew.respawnTurns, "T", true) });
      }

      dom.ceDerivedPreview.innerHTML = rows.map((r) => `
        <div class="flex items-center justify-between gap-2 py-1.5 border-b border-slate-800/80 last:border-b-0">
          <span class="text-[11px] text-slate-400 font-semibold">${escHtml(r.k)}</span>
          <span class="font-mono text-xs font-bold text-slate-100 tabular-nums">${escHtml(r.v)}${r.d}</span>
        </div>`).join("");
    }

    function renderCharEditorFull() {
      if (!ceDraft) return;
      renderCharEditorUnitList();

      if (dom.ceUnitPortrait) {
        dom.ceUnitPortrait.src = opts.resolvePortraitUrl ? opts.resolvePortraitUrl(ceDraft) : "";
      }
      if (dom.ceUnitNameInput) dom.ceUnitNameInput.value = ceDraft.name || "";
      if (dom.ceUnitSubtitle) {
        const clsLabel = ceDraft.classLabelKo || ENG.CLASS_DEFS?.[ceDraft.classKey]?.label || ceDraft.classKey;
        const armLabel = ENG.ARMOR_DEFS?.[ceDraft.armor]?.label || ceDraft.armor;
        dom.ceUnitSubtitle.textContent = `${ceDraft.team === "ally" ? "아군 영웅" : "제국군"} · ${clsLabel} · ${armLabel}`;
      }

      // Armor Material Pills
      if (dom.ceArmorPills) {
        dom.ceArmorPills.innerHTML = Object.values(ENG.ARMOR_DEFS || {}).map((a) => {
          const active = ceDraft.armor === a.key;
          return `<button type="button" data-ce-armor="${escHtml(a.key)}" class="tac-btn tac-chamfer px-2.5 py-1 text-xs font-bold cursor-pointer ${active ? "bg-[#f2c94c]/25 border border-[#f2c94c] text-[#fde047]" : "bg-slate-900/85 border border-slate-700 text-slate-300"}">${escHtml(a.label)}</button>`;
        }).join("");
      }

      // Core Combat Numbers (HP / ATK / MAG / DEF)
      if (dom.ceCoreBars) {
        const coreSpecs = [
          { key: "maxHp", label: "최대 HP", min: 80, max: 2000, step: 10, color: "#10b981" },
          { key: "atk",   label: "물리 ATK", min: 10, max: 200,  step: 1,  color: "#f97316" },
          { key: "mag",   label: "마법 MAG", min: 5,  max: 200,  step: 1,  color: "#38bdf8" },
          { key: "def",   label: "기본 DEF", min: 5,  max: 120,  step: 1,  color: "#94a3b8" },
        ];
        dom.ceCoreBars.innerHTML = coreSpecs.map((sp) => {
          const val = ceDraft[sp.key] ?? sp.min;
          return `
            <div class="bg-[#0b1220] border border-slate-800 p-2 tac-chamfer">
              <div class="flex items-center justify-between text-[11px] mb-1">
                <label for="ce-core-${sp.key}" class="font-bold" style="color:${sp.color}">${sp.label}</label>
                <span id="ce-core-val-${sp.key}" class="font-mono font-extrabold text-white tabular-nums">${val}</span>
              </div>
              <input id="ce-core-${sp.key}" type="range" data-ce-core="${sp.key}" min="${sp.min}" max="${sp.max}" step="${sp.step}" value="${val}" class="studio-range w-full" />
            </div>`;
        }).join("");
      }

      // 8 Core Stats Sliders + Steppers
      if (dom.ceStatsSliders) {
        dom.ceStatsSliders.innerHTML = (ENG.STAT_META || []).map((st) => {
          const val = ceDraft.stats[st.key] ?? 12;
          return `
            <div class="bg-[#0b1220] border border-slate-800 p-2 tac-chamfer">
              <div class="flex items-center justify-between gap-1 text-[11px] mb-1">
                <label for="ce-stat-${st.key}" class="font-extrabold flex items-center gap-1" style="color:${st.color}">
                  <span>${st.short}</span><span class="text-slate-300 font-semibold">${st.label}</span>
                </label>
                <div class="flex items-center gap-1">
                  <button type="button" data-ce-step="${st.key}" data-delta="-1" aria-label="${st.label} 감소" class="w-6 h-6 flex items-center justify-center bg-slate-900 border border-slate-700 text-slate-200 text-xs font-bold cursor-pointer">－</button>
                  <span id="ce-stat-val-${st.key}" class="font-mono font-black text-white w-6 text-center tabular-nums">${val}</span>
                  <button type="button" data-ce-step="${st.key}" data-delta="1" aria-label="${st.label} 증가" class="w-6 h-6 flex items-center justify-center bg-slate-900 border border-slate-700 text-slate-200 text-xs font-bold cursor-pointer">＋</button>
                </div>
              </div>
              <input id="ce-stat-${st.key}" type="range" data-ce-stat="${st.key}" min="1" max="40" step="1" value="${val}" class="studio-range w-full" />
            </div>`;
        }).join("");
      }

      // Equipment Selects
      const fillEquipSelect = (selEl, slot) => {
        if (!selEl) return;
        const items = Object.values(ENG.EQUIP_DEFS || {}).filter((it) => it.slot === slot);
        selEl.innerHTML = `<option value="">(장착 해제)</option>` + items.map((it) =>
          `<option value="${escHtml(it.id)}">${escHtml(it.name)} — ${escHtml(it.desc)}</option>`
        ).join("");
        selEl.value = ceDraft.equip?.[slot] || "";
      };
      fillEquipSelect(dom.ceEquipWeapon, "weapon");
      fillEquipSelect(dom.ceEquipArmor, "armor");
      fillEquipSelect(dom.ceEquipRelic, "relic");

      // Traits Multi-Toggle (up to 4)
      if (dom.ceTraitsGrid) {
        const selectedSet = new Set(ceDraft.traits || []);
        dom.ceTraitsGrid.innerHTML = Object.entries(ENG.TRAIT_DEFS || {}).map(([tk, td]) => {
          const active = selectedSet.has(tk);
          return `<button type="button" data-ce-trait="${escHtml(tk)}" class="px-2 py-1 text-[11px] font-bold tac-chamfer border cursor-pointer ${active ? "bg-[#f2c94c]/25 border-[#f2c94c] text-[#fde047]" : "bg-slate-900/80 border-slate-700/80 text-slate-400"}">${escHtml(td.label)}</button>`;
        }).join("");
      }

      renderCharEditorDerivedPreview();
    }

    function applyCharEditorDraftToBattle() {
      const battle = opts.getState();
      if (!battle || !ceDraft) return false;
      const target = ENG.getUnitById(battle, ceDraft.id);
      if (!target) return false;
      ENG.applyUnitEdit(target, {
        name: ceDraft.name,
        maxHp: ceDraft.maxHp,
        atk: ceDraft.atk,
        mag: ceDraft.mag,
        def: ceDraft.def,
        armor: ceDraft.armor,
        stats: ceDraft.stats,
        equip: ceDraft.equip,
        traits: ceDraft.traits,
      }, battle);
      opts.updateHUD?.();
      opts.triggerAutoSave?.("char_edit");
      sfx("tick", 780, 0.05, 0.06);
      haptic(12);
      showToast(`${target.name} 능력치·장비가 전투에 즉시 반영되었습니다.`, "emerald");
      renderCharEditorDerivedPreview();
      return true;
    }

    // ==================== Save / Load & Cloud Account Modal ====================
    function renderAuthSection() {
      if (!cloud) return;
      const snap = cloud.getAuthSnapshot();
      const dotColor = snap.status === "cloud_user"
        ? "#10b981"
        : snap.status === "cloud_guest"
          ? "#38bdf8"
          : snap.status === "syncing"
            ? "#f2c94c"
            : "#64748b";
      if (dom.cloudSyncDot) dom.cloudSyncDot.style.backgroundColor = dotColor;

      if (dom.slAuthBadge) {
        const label = snap.status === "cloud_user"
          ? "클라우드 계정 동기화"
          : snap.status === "cloud_guest"
            ? "게스트 클라우드 저장"
            : snap.status === "syncing"
              ? "동기화 중…"
              : "로컬 저장 모드";
        dom.slAuthBadge.textContent = label;
        dom.slAuthBadge.style.borderColor = dotColor;
        dom.slAuthBadge.style.color = dotColor;
      }

      if (dom.slAuthUser) {
        if (snap.status === "cloud_user") {
          dom.slAuthUser.textContent = snap.email || snap.displayName || "로그인됨";
        } else if (snap.status === "cloud_guest" && snap.uid) {
          dom.slAuthUser.textContent = `게스트 #${snap.uid.slice(0, 6)} · 로그인하면 PC/모바일 연동`;
        } else {
          dom.slAuthUser.textContent = "이 브라우저에 자동 저장됨";
        }
      }

      const isSignedInAccount = snap.status === "cloud_user";
      if (dom.slBtnGoogle) dom.slBtnGoogle.classList.toggle("hidden", isSignedInAccount);
      if (dom.slBtnEmailToggle) dom.slBtnEmailToggle.classList.toggle("hidden", isSignedInAccount);
      if (dom.slBtnSignout) dom.slBtnSignout.classList.toggle("hidden", !isSignedInAccount);
      if (isSignedInAccount && dom.slEmailForm) dom.slEmailForm.classList.add("hidden");
    }

    function refreshResumeButtons() {
      if (!cloud) return;
      const autoSave = cloud.getBattleSaveSync("auto");
      const hasValid = Boolean(autoSave && autoSave.stateJson && autoSave.phase !== "result");
      if (dom.btnDlgResume) {
        dom.btnDlgResume.classList.toggle("hidden", !hasValid);
        if (hasValid) {
          dom.btnDlgResume.textContent = `이어하기 (T${autoSave.turn || 1})`;
        }
      }
    }

    function renderSaveLoadModal() {
      renderAuthSection();
      refreshResumeButtons();

      const setTabBtn = (el, active) => {
        if (!el) return;
        el.className = `tac-btn tac-chamfer px-3 py-1.5 text-xs font-extrabold cursor-pointer ${active ? "bg-[#f2c94c]/25 border border-[#f2c94c] text-[#fde047]" : "bg-slate-900/80 border border-slate-700 text-slate-300"}`;
      };
      setTabBtn(dom.slTabSaves, slActiveTab === "saves");
      setTabBtn(dom.slTabMaps, slActiveTab === "maps");
      setTabBtn(dom.slTabRosters, slActiveTab === "rosters");

      if (dom.slPanelSaves) dom.slPanelSaves.classList.toggle("hidden", slActiveTab !== "saves");
      if (dom.slPanelMaps) dom.slPanelMaps.classList.toggle("hidden", slActiveTab !== "maps");
      if (dom.slPanelRosters) dom.slPanelRosters.classList.toggle("hidden", slActiveTab !== "rosters");

      if (!cloud) return;

      // 1) Saves Panel
      if (dom.slAutosaveCard) {
        const auto = cloud.getBattleSaveSync("auto");
        if (auto && auto.stateJson) {
          dom.slAutosaveCard.innerHTML = `
            <div class="flex flex-wrap items-center justify-between gap-2">
              <div class="min-w-0">
                <div class="flex items-center gap-1.5">
                  <span class="px-1.5 py-0.5 text-[10px] font-black bg-[#f2c94c] text-[#070b12] tac-chamfer">자동 저장</span>
                  <span class="text-xs font-extrabold text-white truncate">${escHtml(auto.summary || auto.name)}</span>
                </div>
                <div class="text-[11px] text-slate-400 mt-0.5 tabular-nums">마지막 저장: ${escHtml(formatRelativeTime(auto.updatedAt))}</div>
              </div>
              <button type="button" data-sl-load-save="auto" class="tac-btn tac-chamfer px-3.5 py-1.5 bg-[#f2c94c] text-[#070b12] font-extrabold text-xs cursor-pointer">이어하기</button>
            </div>`;
        } else {
          dom.slAutosaveCard.innerHTML = `<div class="text-xs text-slate-400">아직 자동 저장된 전투가 없습니다. 출진 후 턴이 진행되면 자동 저장됩니다.</div>`;
        }
      }

      if (dom.slSlotsList) {
        const slots = ["slot_1", "slot_2", "slot_3", "slot_4", "slot_5"];
        dom.slSlotsList.innerHTML = slots.map((sid, idx) => {
          const item = cloud.getBattleSaveSync(sid);
          return `
            <div class="bg-[#0b1220] border border-slate-700/80 tac-chamfer p-2.5 flex flex-wrap items-center justify-between gap-2">
              <div class="min-w-0 flex-1">
                <div class="flex items-center gap-1.5">
                  <span class="font-mono text-[10px] font-bold text-[#38bdf8] border border-[#38bdf8]/45 px-1.5 py-0.5">SLOT ${idx + 1}</span>
                  <span class="text-xs font-bold text-white truncate">${item ? escHtml(item.name) : "비어 있는 슬롯"}</span>
                </div>
                <div class="text-[11px] text-slate-400 mt-0.5 tabular-nums">
                  ${item ? `${escHtml(item.summary || "")} · ${escHtml(formatRelativeTime(item.updatedAt))}` : "현재 진행 상황을 이 슬롯에 보관합니다."}
                </div>
              </div>
              <div class="flex items-center gap-1.5 shrink-0">
                <button type="button" data-sl-write-save="${sid}" class="tac-btn tac-chamfer px-2.5 py-1 bg-emerald-950/80 border border-emerald-500/60 text-emerald-200 text-xs font-bold cursor-pointer">저장</button>
                <button type="button" data-sl-load-save="${sid}" ${item ? "" : "disabled"} class="tac-btn tac-chamfer px-2.5 py-1 bg-sky-950/80 border border-sky-500/60 text-sky-200 text-xs font-bold cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed">불러오기</button>
                ${item ? `<button type="button" data-sl-del-save="${sid}" aria-label="슬롯 삭제" class="tac-btn tac-chamfer px-2 py-1 bg-rose-950/75 border border-rose-500/50 text-rose-300 text-xs font-bold cursor-pointer">✕</button>` : ""}
              </div>
            </div>`;
        }).join("");
      }

      // 2) Custom Maps Panel
      if (dom.slMapsList) {
        const maps = cloud.listCustomMapsSync();
        if (maps.length === 0) {
          dom.slMapsList.innerHTML = `<div class="text-xs text-slate-400 py-4 text-center border border-dashed border-slate-700/80 tac-chamfer">저장된 커스텀 맵이 없습니다. 맵 에디터에서 지형과 성벽을 꾸민 뒤 저장해 보세요!</div>`;
        } else {
          dom.slMapsList.innerHTML = maps.map((m) => `
            <div class="bg-[#0b1220] border border-slate-700/80 tac-chamfer p-2.5 flex flex-wrap items-center justify-between gap-2">
              <div class="min-w-0 flex-1">
                <div class="text-xs font-extrabold text-white truncate">${escHtml(m.name)}</div>
                <div class="text-[11px] text-slate-400 mt-0.5 tabular-nums">타일 ${m.playableTiles || "-"} · 적 ${m.enemyCount ?? "-"} · 방책 ${m.obstacleCount ?? "-"} · ${escHtml(formatRelativeTime(m.updatedAt))}</div>
              </div>
              <div class="flex items-center gap-1.5 shrink-0">
                <button type="button" data-sl-load-map="${escHtml(m.id)}" class="tac-btn tac-chamfer px-2.5 py-1 bg-[#f2c94c]/20 border border-[#f2c94c]/70 text-[#fde047] text-xs font-bold cursor-pointer">플레이</button>
                <button type="button" data-sl-edit-map="${escHtml(m.id)}" class="tac-btn tac-chamfer px-2.5 py-1 bg-sky-950/80 border border-sky-500/60 text-sky-200 text-xs font-bold cursor-pointer">편집</button>
                <button type="button" data-sl-del-map="${escHtml(m.id)}" aria-label="맵 삭제" class="tac-btn tac-chamfer px-2 py-1 bg-rose-950/75 border border-rose-500/50 text-rose-300 text-xs font-bold cursor-pointer">✕</button>
              </div>
            </div>`).join("");
        }
      }

      // 3) Custom Rosters Panel
      if (dom.slRostersList) {
        const rosters = cloud.listCustomRostersSync();
        if (rosters.length === 0) {
          dom.slRostersList.innerHTML = `<div class="text-xs text-slate-400 py-4 text-center border border-dashed border-slate-700/80 tac-chamfer">저장된 캐릭터 프리셋이 없습니다. 캐릭터 편집기에서 스탯·장비를 수정한 뒤 저장해 보세요!</div>`;
        } else {
          dom.slRostersList.innerHTML = rosters.map((r) => `
            <div class="bg-[#0b1220] border border-slate-700/80 tac-chamfer p-2.5 flex flex-wrap items-center justify-between gap-2">
              <div class="min-w-0 flex-1">
                <div class="text-xs font-extrabold text-white truncate">${escHtml(r.name)}</div>
                <div class="text-[11px] text-slate-400 mt-0.5 tabular-nums">수정 유닛 ${r.editedCount ?? 0}명 · ${escHtml(formatRelativeTime(r.updatedAt))}</div>
              </div>
              <div class="flex items-center gap-1.5 shrink-0">
                <button type="button" data-sl-load-roster="${escHtml(r.id)}" class="tac-btn tac-chamfer px-2.5 py-1 bg-emerald-950/80 border border-emerald-500/60 text-emerald-200 text-xs font-bold cursor-pointer">적용</button>
                <button type="button" data-sl-del-roster="${escHtml(r.id)}" aria-label="프리셋 삭제" class="tac-btn tac-chamfer px-2 py-1 bg-rose-950/75 border border-rose-500/50 text-rose-300 text-xs font-bold cursor-pointer">✕</button>
              </div>
            </div>`).join("");
        }
      }
    }

    function openSaveLoadModal(tab = "saves") {
      slActiveTab = tab;
      renderSaveLoadModal();
      openDialog(dom.slModal);
      sfx("tick", 620, 0.04, 0.04);
      if (cloud) {
        cloud.syncAllFromCloud().then(() => {
          if (dom.slModal && dom.slModal.open) renderSaveLoadModal();
        }).catch(() => {});
      }
    }

    function loadBattleSaveById(slotId) {
      if (!cloud) return false;
      const item = cloud.getBattleSaveSync(slotId);
      if (!item || !item.stateJson) {
        showToast("불러올 저장 데이터가 없습니다.", "error");
        return false;
      }
      try {
        const res = ENG.deserializeBattleState(item.stateJson);
        customMapActive = res.customMapActive;
        activeMapId = res.mapId || "";
        activeRosterId = res.rosterId || "";
        opts.restoreBattleState?.(res.state);
        closeDialog(dom.slModal);
        sfx("tick", 780, 0.05, 0.06);
        haptic(14);
        showToast(`${item.name || "저장 슬롯"} 불러오기 완료 (T${res.state.turn})`, "emerald");
        return true;
      } catch (err) {
        showToast(`불러오기 실패: ${err?.message || "손상된 데이터"}`, "error");
        return false;
      }
    }

    function triggerAutoSave(reason = "turn", syncOnlyLocal = false) {
      const battle = opts.getState?.();
      if (!cloud || !battle) return;
      const flow = opts.getFlow?.();
      if (flow === "dialogue" || flow === "map_editor") return;
      // Avoid overwriting a real battle auto-save with an unplaced 0/9 empty deploy screen on fresh boot
      if (battle.phase === "deploy" && ENG.getLivingUnits(battle, "ally").length === 0 && !customMapActive && reason !== "manual") {
        return;
      }
      const docPayload = ENG.buildSaveDocPayload(battle, "자동 저장", {
        customMapActive,
        mapId: activeMapId,
        rosterId: activeRosterId,
      });
      cloud.saveBattleSlot("auto", docPayload, {
        syncOnlyLocal,
        debounceMs: syncOnlyLocal ? 0 : 900,
      });
      refreshResumeButtons();
    }

    // ==================== Event Bindings ====================
    function bindEvents() {
      // Top-right entry buttons
      dom.btnMapEditor?.addEventListener("click", () => {
        sfx("tick", 640, 0.04, 0.04);
        if (opts.getFlow?.() === "map_editor") {
          opts.exitMapEditor?.(false);
        } else {
          closeAllStudioModals();
          opts.enterMapEditor?.();
          renderMapEditorPalette();
          syncMapEditorStatus();
        }
      });

      dom.btnCharEditor?.addEventListener("click", () => {
        closeDialog(dom.slModal);
        const sel = opts.getSelectedHudUnit?.();
        openCharEditor(sel ? sel.id : "hero");
      });

      dom.btnSaveLoad?.addEventListener("click", () => {
        closeDialog(dom.ceModal);
        openSaveLoadModal("saves");
      });

      dom.btnDetailToEditor?.addEventListener("click", () => {
        const sel = opts.getSelectedHudUnit?.();
        opts.closeDetailModal?.();
        openCharEditor(sel ? sel.id : "hero");
      });

      dom.btnDlgResume?.addEventListener("click", (e) => {
        e.stopPropagation();
        loadBattleSaveById("auto");
      });

      // Map Editor Controls
      dom.meBtnUndo?.addEventListener("click", () => undoMapEdit());
      dom.meBtnReset?.addEventListener("click", () => {
        const battle = opts.getState();
        pushMapUndoSnapshot();
        ENG.resetDefaultMapData(battle, battle.difficulty);
        customMapActive = false;
        activeMapId = "";
        opts.rebakeMinimap?.();
        opts.syncAllVisPositions?.();
        opts.updateHUD?.();
        syncMapEditorStatus();
        showToast("기본 72×72 흑성 대성채 맵으로 초기화했습니다.");
      });
      dom.meBtnMapsModal?.addEventListener("click", () => openSaveLoadModal("maps"));
      dom.meBtnPlay?.addEventListener("click", () => {
        const battle = opts.getState();
        const summary = ENG.computeMapSummaryStats(battle);
        if (!summary.connectivity.ok) {
          showToast(`경고: 도달 불가 목표 ${summary.connectivity.unreachable.length}곳 있음 (출진 가능)`, "gold");
        }
        opts.exitMapEditor?.(true);
        triggerAutoSave("custom_map_play");
      });
      dom.meBtnExit?.addEventListener("click", () => opts.exitMapEditor?.(false));

      dom.meBtnCollapse?.addEventListener("click", () => {
        meCollapsed = !meCollapsed;
        const body = dom.meDock?.querySelector("[data-me-body]");
        if (body) body.classList.toggle("hidden", meCollapsed);
        if (dom.meBtnCollapse) dom.meBtnCollapse.textContent = meCollapsed ? "펼치기 ▴" : "접기 ▾";
      });

      dom.meCatTabs?.addEventListener("click", (e) => {
        const btn = e.target.closest("[data-me-cat]");
        if (!btn) return;
        meCategory = btn.dataset.meCat;
        const first = (MAP_BRUSH_CATALOG[meCategory] || [])[0];
        if (first) meBrush = first;
        renderMapEditorPalette();
        syncMapEditorStatus();
        sfx("tick", 600, 0.035, 0.04);
      });

      dom.meSquadSelect?.addEventListener("change", (e) => {
        meSquadId = e.target.value;
      });

      dom.meBrushGrid?.addEventListener("click", (e) => {
        const btn = e.target.closest("[data-me-brush]");
        if (!btn) return;
        const found = (MAP_BRUSH_CATALOG[meCategory] || []).find((b) => b.id === btn.dataset.meBrush);
        if (!found) return;
        meBrush = found;
        renderMapEditorPalette();
        syncMapEditorStatus();
        sfx("tick", 660, 0.035, 0.04);
      });

      // Character Editor Events
      dom.btnCeClose?.addEventListener("click", () => closeDialog(dom.ceModal));
      bindDialogBackdropClose(dom.ceModal, () => closeDialog(dom.ceModal));

      dom.ceTabAllies?.addEventListener("click", () => {
        ceTeamTab = "ally";
        const first = opts.getState()?.units.find((u) => u.team === "ally");
        if (first) { ceSelectedUnitId = first.id; ceDraft = makeDraftFromUnit(first); }
        renderCharEditorFull();
      });
      dom.ceTabEnemies?.addEventListener("click", () => {
        ceTeamTab = "enemy";
        const first = opts.getState()?.units.find((u) => u.team === "enemy");
        if (first) { ceSelectedUnitId = first.id; ceDraft = makeDraftFromUnit(first); }
        renderCharEditorFull();
      });

      dom.ceUnitList?.addEventListener("click", (e) => {
        const btn = e.target.closest("[data-ce-unit]");
        if (!btn) return;
        const u = ENG.getUnitById(opts.getState(), btn.dataset.ceUnit);
        if (!u) return;
        ceSelectedUnitId = u.id;
        ceDraft = makeDraftFromUnit(u);
        renderCharEditorFull();
        sfx("tick", 620, 0.03, 0.04);
      });

      dom.ceUnitNameInput?.addEventListener("input", (e) => {
        if (ceDraft) ceDraft.name = e.target.value;
      });

      dom.ceArmorPills?.addEventListener("click", (e) => {
        const btn = e.target.closest("[data-ce-armor]");
        if (!btn || !ceDraft) return;
        ceDraft.armor = btn.dataset.ceArmor;
        renderCharEditorFull();
        sfx("tick", 640, 0.03, 0.04);
      });

      dom.ceCoreBars?.addEventListener("input", (e) => {
        const key = e.target.dataset?.ceCore;
        if (!key || !ceDraft) return;
        const val = Number(e.target.value);
        ceDraft[key] = val;
        const valEl = $(`ce-core-val-${key}`);
        if (valEl) valEl.textContent = String(val);
        renderCharEditorDerivedPreview();
      });

      dom.ceStatsSliders?.addEventListener("input", (e) => {
        const key = e.target.dataset?.ceStat;
        if (!key || !ceDraft) return;
        const val = Math.max(1, Math.min(40, Number(e.target.value)));
        ceDraft.stats[key] = val;
        const valEl = $(`ce-stat-val-${key}`);
        if (valEl) valEl.textContent = String(val);
        renderCharEditorDerivedPreview();
      });

      dom.ceStatsSliders?.addEventListener("click", (e) => {
        const btn = e.target.closest("[data-ce-step]");
        if (!btn || !ceDraft) return;
        const key = btn.dataset.ceStep;
        const delta = Number(btn.dataset.delta || 0);
        const next = Math.max(1, Math.min(40, (ceDraft.stats[key] ?? 12) + delta));
        ceDraft.stats[key] = next;
        const slider = $(`ce-stat-${key}`);
        const valEl = $(`ce-stat-val-${key}`);
        if (slider) slider.value = String(next);
        if (valEl) valEl.textContent = String(next);
        renderCharEditorDerivedPreview();
        sfx("tick", delta > 0 ? 700 : 520, 0.025, 0.03);
      });

      const bindEquipChange = (selEl, slot) => {
        selEl?.addEventListener("change", (e) => {
          if (!ceDraft) return;
          ceDraft.equip[slot] = e.target.value || null;
          renderCharEditorDerivedPreview();
        });
      };
      bindEquipChange(dom.ceEquipWeapon, "weapon");
      bindEquipChange(dom.ceEquipArmor, "armor");
      bindEquipChange(dom.ceEquipRelic, "relic");

      dom.ceTraitsGrid?.addEventListener("click", (e) => {
        const btn = e.target.closest("[data-ce-trait]");
        if (!btn || !ceDraft) return;
        const tk = btn.dataset.ceTrait;
        const idx = ceDraft.traits.indexOf(tk);
        if (idx >= 0) {
          ceDraft.traits.splice(idx, 1);
        } else {
          if (ceDraft.traits.length >= 4) {
            showToast("고유 특성은 최대 4개까지 선택할 수 있습니다.", "gold");
            return;
          }
          ceDraft.traits.push(tk);
        }
        renderCharEditorFull();
      });

      dom.ceBtnApply?.addEventListener("click", () => {
        applyCharEditorDraftToBattle();
      });

      dom.ceBtnResetUnit?.addEventListener("click", () => {
        const battle = opts.getState();
        if (!battle || !ceDraft) return;
        ENG.resetUnitToDefault(battle, ceDraft.id);
        const refreshed = ENG.getUnitById(battle, ceDraft.id);
        if (refreshed) ceDraft = makeDraftFromUnit(refreshed);
        opts.updateHUD?.();
        renderCharEditorFull();
        showToast("해당 캐릭터를 기본값으로 되돌렸습니다.");
      });

      dom.ceBtnResetAll?.addEventListener("click", () => {
        const battle = opts.getState();
        if (!battle) return;
        ENG.resetUnitToDefault(battle, null);
        const refreshed = ENG.getUnitById(battle, ceSelectedUnitId);
        if (refreshed) ceDraft = makeDraftFromUnit(refreshed);
        activeRosterId = "";
        opts.updateHUD?.();
        renderCharEditorFull();
        showToast("전원 스탯·장비를 기본값으로 초기화했습니다.");
      });

      dom.ceBtnSaveRoster?.addEventListener("click", async () => {
        applyCharEditorDraftToBattle();
        const battle = opts.getState();
        if (!cloud || !battle) return;
        const name = (dom.ceRosterNameInput?.value || "").trim() || `커스텀 편성 ${formatRelativeTime(Date.now())}`;
        const docPayload = ENG.buildRosterDocPayload(name, "", battle);
        const rosterId = `roster_${Date.now().toString(36)}`;
        activeRosterId = rosterId;
        const res = await cloud.saveCustomRoster(rosterId, docPayload);
        showToast(res.cloud ? `"${name}" 클라우드 저장 완료!` : `"${name}" 로컬 저장 완료!`, "emerald");
      });

      dom.ceBtnOpenRosters?.addEventListener("click", () => {
        closeDialog(dom.ceModal);
        openSaveLoadModal("rosters");
      });

      // Save/Load & Account Modal Events
      dom.btnSlClose?.addEventListener("click", () => closeDialog(dom.slModal));
      bindDialogBackdropClose(dom.slModal, () => closeDialog(dom.slModal));

      dom.slTabSaves?.addEventListener("click", () => { slActiveTab = "saves"; renderSaveLoadModal(); });
      dom.slTabMaps?.addEventListener("click", () => { slActiveTab = "maps"; renderSaveLoadModal(); });
      dom.slTabRosters?.addEventListener("click", () => { slActiveTab = "rosters"; renderSaveLoadModal(); });

      dom.slBtnGoogle?.addEventListener("click", async () => {
        if (!cloud) return;
        if (dom.slAuthError) dom.slAuthError.classList.add("hidden");
        const res = await cloud.signInWithGoogle();
        if (!res.ok) {
          if (dom.slAuthError) { dom.slAuthError.textContent = res.error; dom.slAuthError.classList.remove("hidden"); }
        } else {
          showToast("Google 계정 동기화가 완료되었습니다!", "emerald");
          renderSaveLoadModal();
        }
      });

      dom.slBtnEmailToggle?.addEventListener("click", () => {
        dom.slEmailForm?.classList.toggle("hidden");
        if (dom.slAuthError) dom.slAuthError.classList.add("hidden");
      });

      dom.slBtnSignout?.addEventListener("click", async () => {
        if (!cloud) return;
        await cloud.signOutToGuest();
        showToast("로그아웃 후 게스트 세션으로 전환했습니다.");
        renderSaveLoadModal();
      });

      const handleEmailAuth = async (mode) => {
        if (!cloud) return;
        const email = dom.slEmailInput?.value || "";
        const pass = dom.slPassInput?.value || "";
        if (dom.slAuthError) dom.slAuthError.classList.add("hidden");
        const res = mode === "signup"
          ? await cloud.signUpWithEmail(email, pass)
          : await cloud.signInWithEmail(email, pass);
        if (!res.ok) {
          if (dom.slAuthError) { dom.slAuthError.textContent = res.error; dom.slAuthError.classList.remove("hidden"); }
        } else {
          showToast(mode === "signup" ? "계정 연동 및 가입 완료!" : "클라우드 계정 로그인 완료!", "emerald");
          if (dom.slPassInput) dom.slPassInput.value = "";
          renderSaveLoadModal();
        }
      };

      dom.slEmailForm?.addEventListener("submit", (e) => {
        e.preventDefault();
        handleEmailAuth("login");
      });
      dom.slEmailInput?.addEventListener("keydown", (e) => { if (e.isComposing) return; });
      dom.slPassInput?.addEventListener("keydown", (e) => { if (e.isComposing) return; });
      dom.slBtnEmailLogin?.addEventListener("click", () => handleEmailAuth("login"));
      dom.slBtnEmailSignup?.addEventListener("click", () => handleEmailAuth("signup"));

      // Save Slot Clicks (Delegate on panel)
      dom.slPanelSaves?.addEventListener("click", async (e) => {
        const writeBtn = e.target.closest("[data-sl-write-save]");
        if (writeBtn && cloud) {
          const sid = writeBtn.dataset.slWriteSave;
          const battle = opts.getState();
          const idx = sid.replace("slot_", "");
          const payload = ENG.buildSaveDocPayload(battle, `슬롯 ${idx} · T${battle.turn}`, {
            customMapActive,
            mapId: activeMapId,
            rosterId: activeRosterId,
          });
          const res = await cloud.saveBattleSlot(sid, payload);
          renderSaveLoadModal();
          sfx("tick", 760, 0.045, 0.05);
          showToast(res.cloud ? `슬롯 ${idx} 클라우드 저장 완료!` : `슬롯 ${idx} 로컬 저장 완료!`, "emerald");
          return;
        }
        const loadBtn = e.target.closest("[data-sl-load-save]");
        if (loadBtn) {
          loadBattleSaveById(loadBtn.dataset.slLoadSave);
          return;
        }
        const delBtn = e.target.closest("[data-sl-del-save]");
        if (delBtn && cloud) {
          await cloud.deleteBattleSlot(delBtn.dataset.slDelSave);
          renderSaveLoadModal();
          showToast("저장 슬롯을 삭제했습니다.");
        }
      });

      // Custom Maps Actions
      dom.slBtnSaveMap?.addEventListener("click", async () => {
        const battle = opts.getState();
        if (!cloud || !battle) return;
        const name = (dom.slMapNameInput?.value || "").trim() || `커스텀 흑성 ${formatRelativeTime(Date.now())}`;
        const docPayload = ENG.buildMapDocPayload(name, "", battle);
        const mapId = `map_${Date.now().toString(36)}`;
        activeMapId = mapId;
        customMapActive = true;
        const res = await cloud.saveCustomMap(mapId, docPayload);
        if (dom.slMapNameInput) dom.slMapNameInput.value = "";
        renderSaveLoadModal();
        showToast(res.cloud ? `맵 "${name}" 클라우드 저장 완료!` : `맵 "${name}" 로컬 저장 완료!`, "emerald");
      });

      dom.slBtnExportMap?.addEventListener("click", () => {
        const battle = opts.getState();
        const data = ENG.exportMapData(battle);
        const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
        const url = URL.createObjectURL(blob);
        const a = doc.createElement("a");
        a.href = url;
        a.download = `remnant_map_${Date.now()}.json`;
        a.click();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
        showToast("맵 JSON 파일을 다운로드했습니다.");
      });

      dom.slBtnImportMap?.addEventListener("click", () => dom.slImportMapFile?.click());
      dom.slImportMapFile?.addEventListener("change", (e) => {
        const file = e.target.files?.[0];
        if (!file) return;
        const reader = new FileReader();
        reader.onload = () => {
          try {
            const parsed = JSON.parse(String(reader.result || "{}"));
            const battle = opts.getState();
            ENG.applyMapData(parsed, battle, battle.difficulty);
            customMapActive = true;
            opts.rebakeMinimap?.();
            opts.syncAllVisPositions?.();
            opts.updateHUD?.();
            syncMapEditorStatus();
            closeDialog(dom.slModal);
            showToast("JSON 커스텀 맵을 불러왔습니다!", "emerald");
          } catch (err) {
            showToast("유효하지 않은 맵 JSON 파일입니다.", "error");
          }
          e.target.value = "";
        };
        reader.readAsText(file);
      });

      dom.slMapsList?.addEventListener("click", async (e) => {
        const loadBtn = e.target.closest("[data-sl-load-map]");
        const editBtn = e.target.closest("[data-sl-edit-map]");
        const delBtn = e.target.closest("[data-sl-del-map]");
        if ((loadBtn || editBtn) && cloud) {
          const id = (loadBtn || editBtn).dataset.slLoadMap || (loadBtn || editBtn).dataset.slEditMap;
          const item = cloud.getCustomMapSync(id);
          if (!item || !item.mapJson) return;
          try {
            const mapObj = JSON.parse(item.mapJson);
            const battle = opts.getState();
            ENG.applyMapData(mapObj, battle, battle.difficulty);
            customMapActive = true;
            activeMapId = id;
            opts.rebakeMinimap?.();
            opts.syncAllVisPositions?.();
            closeDialog(dom.slModal);
            if (editBtn) {
              opts.enterMapEditor?.();
              renderMapEditorPalette();
              syncMapEditorStatus();
              showToast(`"${item.name}" 맵을 에디터에서 열었습니다.`);
            } else {
              opts.startCustomMapDeploy?.();
              showToast(`"${item.name}" 맵으로 출진 배치를 시작합니다!`, "emerald");
            }
          } catch (_) {
            showToast("맵 데이터를 불러오는 중 오류가 발생했습니다.", "error");
          }
          return;
        }
        if (delBtn && cloud) {
          await cloud.deleteCustomMap(delBtn.dataset.slDelMap);
          renderSaveLoadModal();
          showToast("커스텀 맵을 삭제했습니다.");
        }
      });

      // Custom Rosters Actions
      dom.slBtnSaveRoster?.addEventListener("click", async () => {
        const battle = opts.getState();
        if (!cloud || !battle) return;
        const name = (dom.slRosterNameInput?.value || "").trim() || `커스텀 편성 ${formatRelativeTime(Date.now())}`;
        const docPayload = ENG.buildRosterDocPayload(name, "", battle);
        const rosterId = `roster_${Date.now().toString(36)}`;
        activeRosterId = rosterId;
        const res = await cloud.saveCustomRoster(rosterId, docPayload);
        if (dom.slRosterNameInput) dom.slRosterNameInput.value = "";
        renderSaveLoadModal();
        showToast(res.cloud ? `편성 "${name}" 클라우드 저장 완료!` : `편성 "${name}" 로컬 저장 완료!`, "emerald");
      });

      dom.slRostersList?.addEventListener("click", async (e) => {
        const loadBtn = e.target.closest("[data-sl-load-roster]");
        const delBtn = e.target.closest("[data-sl-del-roster]");
        if (loadBtn && cloud) {
          const id = loadBtn.dataset.slLoadRoster;
          const item = cloud.getCustomRosterSync(id);
          if (!item || !item.rosterJson) return;
          try {
            const rosterObj = JSON.parse(item.rosterJson);
            const battle = opts.getState();
            const count = ENG.applyRosterOverrides(battle, rosterObj);
            activeRosterId = id;
            opts.updateHUD?.();
            triggerAutoSave("roster_load");
            closeDialog(dom.slModal);
            showToast(`"${item.name}" 편성 적용 (${count}명 반영)`, "emerald");
          } catch (_) {
            showToast("프리셋 적용 중 오류가 발생했습니다.", "error");
          }
          return;
        }
        if (delBtn && cloud) {
          await cloud.deleteCustomRoster(delBtn.dataset.slDelRoster);
          renderSaveLoadModal();
          showToast("캐릭터 프리셋을 삭제했습니다.");
        }
      });

      // Subscribe to cloud auth/sync changes
      if (cloud) {
        cloud.subscribe(() => {
          renderAuthSection();
          refreshResumeButtons();
          if (dom.slModal && dom.slModal.open) renderSaveLoadModal();
        });
      }
    }

    bindEvents();
    renderAuthSection();
    refreshResumeButtons();

    return {
      getActiveMapBrush,
      applyMapBrushAt,
      eraseMapTileDirect,
      undoMapEdit,
      syncMapEditorStatus,
      renderMapEditorPalette,
      openCharEditor,
      openSaveLoadModal,
      loadBattleSaveById,
      triggerAutoSave,
      refreshResumeButtons,
      isAnyModalOpen,
      closeAllStudioModals,
      showToast,
      isCustomMapActive: () => customMapActive,
      setCustomMapActive: (v) => { customMapActive = Boolean(v); },
    };
  }

  const EXPORTS = { createStudioUIController };
  if (typeof globalThis !== "undefined") globalThis.__V10_STUDIO_UI__ = EXPORTS;
  if (typeof window !== "undefined") window.createStudioUIController = createStudioUIController;
  if (typeof module !== "undefined" && module.exports) module.exports = EXPORTS;
})();
