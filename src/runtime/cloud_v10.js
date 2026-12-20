/*
 * 성흔의 잔영 — 흑성 대요새 공성전 (v10 Cloud Persistence & Firebase Auth Bridge)
 * Dual-layer persistence:
 *   1) Instant synchronous localStorage persistence (zero refresh loss even offline/flaky mobile)
 *   2) Cloud Firestore (asia-northeast3) + Firebase Auth (Anonymous + Email/Password + Google Sign-In)
 * Strictly honors firestore.rules hasOnly allowlists & immutability invariants.
 */

(function attachCloudV10() {
  const FIREBASE_WEB_CONFIG = {
    projectId: "gen-lang-client-0873385758",
    appId: "1:263926410623:web:71ec62a6c73a28f42fbe4a",
    storageBucket: "gen-lang-client-0873385758.firebasestorage.app",
    apiKey: "AIzaSyAMXmcI5RkKJeMOIKxMEf7UJsRw94pWxBE",
    authDomain: "gen-lang-client-0873385758.firebaseapp.com",
    messagingSenderId: "263926410623",
  };

  const SDK_VER = "11.6.1";
  const LS_KEYS = {
    saves: "ros_v10_saves_v1",
    maps: "ros_v10_maps_v1",
    rosters: "ros_v10_rosters_v1",
    profile: "ros_v10_profile_v1",
  };

  const ALLOWED_FIELDS = {
    profile: ["displayName", "activeMapId", "activeRosterId", "updatedAt"],
    maps: ["name", "gridSize", "mapJson", "updatedAt", "version", "description", "playableTiles", "enemyCount", "obstacleCount"],
    rosters: ["name", "rosterJson", "updatedAt", "version", "description", "editedCount"],
    saves: ["name", "turn", "phase", "stateJson", "updatedAt", "version", "difficulty", "mapId", "rosterId", "aliveAllies", "aliveEnemies", "summary"],
  };

  function sanitizeDocId(raw, fallback = "slot_1") {
    const cleaned = String(raw || "")
      .trim()
      .replace(/[^a-zA-Z0-9_-]/g, "_")
      .replace(/^_+|_+$/g, "")
      .slice(0, 64);
    if (!cleaned || cleaned === "." || cleaned === "..") return fallback;
    return cleaned;
  }

  function pickAllowedFields(kind, obj) {
    const allowed = ALLOWED_FIELDS[kind] || [];
    const out = {};
    for (const k of allowed) {
      if (obj && obj[k] !== undefined && obj[k] !== null) {
        out[k] = obj[k];
      }
    }
    return out;
  }

  function translateAuthError(err) {
    const code = err?.code || "";
    if (code === "auth/invalid-email") return "올바른 이메일 형식이 아닙니다.";
    if (code === "auth/user-disabled") return "비활성화된 계정입니다.";
    if (code === "auth/user-not-found" || code === "auth/wrong-password" || code === "auth/invalid-credential") {
      return "이메일 또는 비밀번호가 올바르지 않습니다.";
    }
    if (code === "auth/email-already-in-use") return "이미 사용 중인 이메일입니다. 로그인으로 진행해 주세요.";
    if (code === "auth/weak-password") return "비밀번호는 6자 이상이어야 합니다.";
    if (code === "auth/popup-closed-by-user" || code === "auth/cancelled-popup-request") {
      return "로그인 팝업이 닫혔습니다.";
    }
    if (code === "auth/popup-blocked") return "브라우저 팝업이 차단되었습니다. 팝업을 허용해 주세요.";
    if (code === "auth/unauthorized-domain") {
      return "현재 도메인에서는 Google 팝업 로그인이 제한됩니다. 배포 도메인(.web.app)을 이용해 주세요.";
    }
    if (code === "auth/network-request-failed") return "네트워크 연결을 확인해 주세요.";
    return err?.message || "인증 처리 중 오류가 발생했습니다.";
  }

  function createCloudV10Client(options = {}) {
    const storage = options.storage || (typeof window !== "undefined" ? window.localStorage : null);
    const listeners = new Set();

    let fb = null; // { app, auth, db, mods: { authMod, fsMod } }
    let currentUser = null;
    let status = "initializing"; // "initializing" | "cloud_guest" | "cloud_user" | "local_only" | "syncing"
    let lastError = null;
    let initPromise = null;
    let saveDebounceTimers = new Map();

    const readBucket = (key) => {
      if (!storage) return {};
      try {
        const raw = storage.getItem(LS_KEYS[key]);
        if (!raw) return {};
        const parsed = JSON.parse(raw);
        return (parsed && typeof parsed === "object") ? parsed : {};
      } catch (_) {
        return {};
      }
    };

    const writeBucket = (key, data) => {
      if (!storage) return false;
      try {
        storage.setItem(LS_KEYS[key], JSON.stringify(data));
        return true;
      } catch (_) {
        return false;
      }
    };

    const getAuthSnapshot = () => {
      const isCloudReady = Boolean(fb && fb.db && currentUser);
      const isAnon = currentUser ? Boolean(currentUser.isAnonymous) : true;
      return {
        status,
        isCloudReady,
        uid: currentUser ? currentUser.uid : null,
        isAnonymous: isAnon,
        email: currentUser ? (currentUser.email || "") : "",
        displayName: currentUser ? (currentUser.displayName || "") : "",
        providerIds: currentUser ? (currentUser.providerData || []).map((p) => p.providerId) : [],
        lastError,
      };
    };

    const emitChange = (reason = "update") => {
      const snap = getAuthSnapshot();
      for (const fn of listeners) {
        try { fn(snap, reason); } catch (_) {}
      }
    };

    const subscribe = (fn) => {
      if (typeof fn !== "function") return () => {};
      listeners.add(fn);
      return () => listeners.delete(fn);
    };

    const computeReadyStatus = () => {
      if (!fb || !fb.db || !currentUser) return "local_only";
      return currentUser.isAnonymous ? "cloud_guest" : "cloud_user";
    };

    // ---- Cloud Firestore Low-Level Operations ----
    async function pushDocToCloud(colName, docId, payload) {
      if (!fb || !fb.db || !currentUser) return false;
      const cleanId = sanitizeDocId(docId);
      const sanitized = pickAllowedFields(colName, payload);
      const { doc, setDoc } = fb.mods.fsMod;
      try {
        status = "syncing";
        emitChange("sync_start");
        await setDoc(doc(fb.db, "users", currentUser.uid, colName, cleanId), sanitized);
        status = computeReadyStatus();
        lastError = null;
        emitChange("sync_ok");
        return true;
      } catch (err) {
        lastError = err?.message || String(err);
        status = computeReadyStatus();
        emitChange("sync_error");
        return false;
      }
    }

    async function deleteDocFromCloud(colName, docId) {
      if (!fb || !fb.db || !currentUser) return false;
      const cleanId = sanitizeDocId(docId);
      const { doc, deleteDoc } = fb.mods.fsMod;
      try {
        await deleteDoc(doc(fb.db, "users", currentUser.uid, colName, cleanId));
        return true;
      } catch (err) {
        lastError = err?.message || String(err);
        return false;
      }
    }

    async function syncCollectionFromCloud(colName) {
      if (!fb || !fb.db || !currentUser) return readBucket(colName);
      const { collection, getDocs, doc, setDoc } = fb.mods.fsMod;
      const localMap = readBucket(colName);
      try {
        const snap = await getDocs(collection(fb.db, "users", currentUser.uid, colName));
        const cloudMap = {};
        snap.forEach((d) => {
          const data = d.data() || {};
          const updatedAtMs = typeof data.updatedAt === "number"
            ? data.updatedAt
            : (typeof data.updatedAt?.toMillis === "function" ? data.updatedAt.toMillis() : 0);
          cloudMap[d.id] = { ...data, updatedAt: updatedAtMs, id: d.id };
        });

        const merged = { ...localMap };
        for (const [id, cItem] of Object.entries(cloudMap)) {
          const lItem = merged[id];
          if (!lItem || (cItem.updatedAt || 0) >= (lItem.updatedAt || 0)) {
            merged[id] = cItem;
          }
        }
        writeBucket(colName, merged);

        // Push any newer local items up to cloud cleanly
        for (const [id, lItem] of Object.entries(localMap)) {
          const cItem = cloudMap[id];
          if (!cItem || (lItem.updatedAt || 0) > (cItem.updatedAt || 0) + 1000) {
            const sanitized = pickAllowedFields(colName, lItem);
            if (sanitized.updatedAt) {
              setDoc(doc(fb.db, "users", currentUser.uid, colName, sanitizeDocId(id)), sanitized).catch(() => {});
            }
          }
        }
        return merged;
      } catch (err) {
        lastError = err?.message || String(err);
        return localMap;
      }
    }

    async function syncAllFromCloud() {
      if (!fb || !fb.db || !currentUser) return false;
      status = "syncing";
      emitChange("sync_all_start");
      await Promise.all([
        syncCollectionFromCloud("saves"),
        syncCollectionFromCloud("maps"),
        syncCollectionFromCloud("rosters"),
      ]);
      // Touch user profile doc cleanly
      try {
        const { doc, setDoc } = fb.mods.fsMod;
        const prof = pickAllowedFields("profile", {
          displayName: (currentUser.displayName || currentUser.email || "게스트 지휘관").slice(0, 80),
          updatedAt: Date.now(),
        });
        await setDoc(doc(fb.db, "users", currentUser.uid), prof, { merge: true });
      } catch (_) {}
      status = computeReadyStatus();
      emitChange("sync_all_done");
      return true;
    }

    // ---- Firebase SDK Lazy Dynamic Import & Auth Initialization ----
    async function init() {
      if (initPromise) return initPromise;
      initPromise = (async () => {
        if (options.disableNetwork || typeof window === "undefined") {
          status = "local_only";
          emitChange("init_local");
          return getAuthSnapshot();
        }
        try {
          const withTimeout = (p, ms = 6500) => Promise.race([
            p,
            new Promise((_, rej) => setTimeout(() => rej(new Error("Firebase SDK load timeout")), ms)),
          ]);
          const [appMod, authMod, fsMod] = await withTimeout(Promise.all([
            import(`https://www.gstatic.com/firebasejs/${SDK_VER}/firebase-app.js`),
            import(`https://www.gstatic.com/firebasejs/${SDK_VER}/firebase-auth.js`),
            import(`https://www.gstatic.com/firebasejs/${SDK_VER}/firebase-firestore.js`),
          ]));

          const app = appMod.getApps().length > 0
            ? appMod.getApp()
            : appMod.initializeApp(FIREBASE_WEB_CONFIG);
          const auth = authMod.getAuth(app);
          const db = fsMod.getFirestore(app);
          fb = { app, auth, db, mods: { appMod, authMod, fsMod } };

          await new Promise((resolve) => {
            let resolved = false;
            const finish = () => {
              if (!resolved) { resolved = true; resolve(); }
            };
            const timer = setTimeout(finish, 4500);
            authMod.onAuthStateChanged(auth, async (user) => {
              if (!user) {
                try {
                  const cred = await authMod.signInAnonymously(auth);
                  currentUser = cred.user;
                } catch (anonErr) {
                  currentUser = null;
                  lastError = translateAuthError(anonErr);
                }
              } else {
                currentUser = user;
              }
              status = computeReadyStatus();
              emitChange("auth_changed");
              if (currentUser) {
                syncAllFromCloud().catch(() => {});
              }
              clearTimeout(timer);
              finish();
            });
          });
        } catch (err) {
          fb = null;
          currentUser = null;
          status = "local_only";
          lastError = err?.message || "오프라인 로컬 저장 모드";
          emitChange("init_fallback");
        }
        return getAuthSnapshot();
      })();
      return initPromise;
    }

    // ---- Auth Flows (Google Sign-In & Email/Password with Seamless Anonymous Account Linking!) ----
    async function signInWithGoogle() {
      await init();
      if (!fb) return { ok: false, error: "클라우드 연결이 오프라인 상태입니다." };
      const { GoogleAuthProvider, linkWithPopup, signInWithPopup } = fb.mods.authMod;
      const provider = new GoogleAuthProvider();
      provider.setCustomParameters({ prompt: "select_account" });
      try {
        if (currentUser && currentUser.isAnonymous) {
          try {
            const res = await linkWithPopup(currentUser, provider);
            currentUser = res.user;
          } catch (linkErr) {
            if (linkErr?.code === "auth/credential-already-in-use" || linkErr?.code === "auth/email-already-in-use") {
              const res = await signInWithPopup(fb.auth, provider);
              currentUser = res.user;
            } else {
              throw linkErr;
            }
          }
        } else {
          const res = await signInWithPopup(fb.auth, provider);
          currentUser = res.user;
        }
        status = computeReadyStatus();
        lastError = null;
        await syncAllFromCloud();
        emitChange("google_signin");
        return { ok: true, user: getAuthSnapshot() };
      } catch (err) {
        const msg = translateAuthError(err);
        lastError = msg;
        emitChange("auth_error");
        return { ok: false, error: msg };
      }
    }

    async function signUpWithEmail(email, password) {
      await init();
      if (!fb) return { ok: false, error: "클라우드 연결이 오프라인 상태입니다." };
      const cleanEmail = String(email || "").trim();
      const cleanPass = String(password || "");
      if (!cleanEmail || !cleanEmail.includes("@")) return { ok: false, error: "유효한 이메일을 입력해 주세요." };
      if (cleanPass.length < 6) return { ok: false, error: "비밀번호는 6자 이상이어야 합니다." };

      const { EmailAuthProvider, linkWithCredential, createUserWithEmailAndPassword } = fb.mods.authMod;
      try {
        if (currentUser && currentUser.isAnonymous) {
          const cred = EmailAuthProvider.credential(cleanEmail, cleanPass);
          const res = await linkWithCredential(currentUser, cred);
          currentUser = res.user;
        } else {
          const res = await createUserWithEmailAndPassword(fb.auth, cleanEmail, cleanPass);
          currentUser = res.user;
        }
        status = computeReadyStatus();
        lastError = null;
        await syncAllFromCloud();
        emitChange("email_signup");
        return { ok: true, user: getAuthSnapshot() };
      } catch (err) {
        const msg = translateAuthError(err);
        lastError = msg;
        emitChange("auth_error");
        return { ok: false, error: msg };
      }
    }

    async function signInWithEmail(email, password) {
      await init();
      if (!fb) return { ok: false, error: "클라우드 연결이 오프라인 상태입니다." };
      const cleanEmail = String(email || "").trim();
      const cleanPass = String(password || "");
      if (!cleanEmail || !cleanPass) return { ok: false, error: "이메일과 비밀번호를 입력해 주세요." };

      const { signInWithEmailAndPassword } = fb.mods.authMod;
      try {
        const res = await signInWithEmailAndPassword(fb.auth, cleanEmail, cleanPass);
        currentUser = res.user;
        status = computeReadyStatus();
        lastError = null;
        await syncAllFromCloud();
        emitChange("email_signin");
        return { ok: true, user: getAuthSnapshot() };
      } catch (err) {
        const msg = translateAuthError(err);
        lastError = msg;
        emitChange("auth_error");
        return { ok: false, error: msg };
      }
    }

    async function signOutToGuest() {
      await init();
      if (!fb) return { ok: true };
      const { signOut } = fb.mods.authMod;
      try {
        await signOut(fb.auth);
        emitChange("signout");
        return { ok: true };
      } catch (err) {
        return { ok: false, error: translateAuthError(err) };
      }
    }

    // ---- Battle Saves CRUD ("auto", "slot_1".."slot_5") ----
    function saveBattleSlot(slotId, docPayload, opts = {}) {
      const cleanId = sanitizeDocId(slotId, "auto");
      const sanitized = pickAllowedFields("saves", docPayload);
      const record = { ...sanitized, id: cleanId };
      const bucket = readBucket("saves");
      bucket[cleanId] = record;
      writeBucket("saves", bucket);

      if (opts.syncOnlyLocal) {
        emitChange("save_local");
        return Promise.resolve({ ok: true, id: cleanId, cloud: false });
      }

      if (opts.debounceMs > 0) {
        const prev = saveDebounceTimers.get(cleanId);
        if (prev) clearTimeout(prev);
        return new Promise((resolve) => {
          const t = setTimeout(async () => {
            saveDebounceTimers.delete(cleanId);
            const cloudOk = await pushDocToCloud("saves", cleanId, sanitized);
            resolve({ ok: true, id: cleanId, cloud: cloudOk });
          }, opts.debounceMs);
          saveDebounceTimers.set(cleanId, t);
        });
      }

      return pushDocToCloud("saves", cleanId, sanitized).then((cloudOk) => ({
        ok: true,
        id: cleanId,
        cloud: cloudOk,
      }));
    }

    function listBattleSavesSync() {
      const bucket = readBucket("saves");
      return Object.values(bucket).sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
    }

    async function listBattleSaves(refreshCloud = false) {
      if (refreshCloud && fb && currentUser) await syncCollectionFromCloud("saves");
      return listBattleSavesSync();
    }

    function getBattleSaveSync(slotId) {
      const bucket = readBucket("saves");
      return bucket[sanitizeDocId(slotId, "auto")] || null;
    }

    async function deleteBattleSlot(slotId) {
      const cleanId = sanitizeDocId(slotId, "slot_1");
      const bucket = readBucket("saves");
      delete bucket[cleanId];
      writeBucket("saves", bucket);
      const cloudOk = await deleteDocFromCloud("saves", cleanId);
      emitChange("save_deleted");
      return { ok: true, cloud: cloudOk };
    }

    // ---- Custom Maps CRUD ----
    function saveCustomMap(mapId, docPayload) {
      const cleanId = sanitizeDocId(mapId, `map_${Date.now().toString(36)}`);
      const sanitized = pickAllowedFields("maps", docPayload);
      const record = { ...sanitized, id: cleanId };
      const bucket = readBucket("maps");
      bucket[cleanId] = record;
      writeBucket("maps", bucket);
      emitChange("map_saved");
      return pushDocToCloud("maps", cleanId, sanitized).then((cloudOk) => ({
        ok: true,
        id: cleanId,
        cloud: cloudOk,
      }));
    }

    function listCustomMapsSync() {
      const bucket = readBucket("maps");
      return Object.values(bucket).sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
    }

    async function listCustomMaps(refreshCloud = false) {
      if (refreshCloud && fb && currentUser) await syncCollectionFromCloud("maps");
      return listCustomMapsSync();
    }

    function getCustomMapSync(mapId) {
      const bucket = readBucket("maps");
      return bucket[sanitizeDocId(mapId)] || null;
    }

    async function deleteCustomMap(mapId) {
      const cleanId = sanitizeDocId(mapId);
      const bucket = readBucket("maps");
      delete bucket[cleanId];
      writeBucket("maps", bucket);
      const cloudOk = await deleteDocFromCloud("maps", cleanId);
      emitChange("map_deleted");
      return { ok: true, cloud: cloudOk };
    }

    // ---- Custom Rosters CRUD ----
    function saveCustomRoster(rosterId, docPayload) {
      const cleanId = sanitizeDocId(rosterId, `roster_${Date.now().toString(36)}`);
      const sanitized = pickAllowedFields("rosters", docPayload);
      const record = { ...sanitized, id: cleanId };
      const bucket = readBucket("rosters");
      bucket[cleanId] = record;
      writeBucket("rosters", bucket);
      emitChange("roster_saved");
      return pushDocToCloud("rosters", cleanId, sanitized).then((cloudOk) => ({
        ok: true,
        id: cleanId,
        cloud: cloudOk,
      }));
    }

    function listCustomRostersSync() {
      const bucket = readBucket("rosters");
      return Object.values(bucket).sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
    }

    async function listCustomRosters(refreshCloud = false) {
      if (refreshCloud && fb && currentUser) await syncCollectionFromCloud("rosters");
      return listCustomRostersSync();
    }

    function getCustomRosterSync(rosterId) {
      const bucket = readBucket("rosters");
      return bucket[sanitizeDocId(rosterId)] || null;
    }

    async function deleteCustomRoster(rosterId) {
      const cleanId = sanitizeDocId(rosterId);
      const bucket = readBucket("rosters");
      delete bucket[cleanId];
      writeBucket("rosters", bucket);
      const cloudOk = await deleteDocFromCloud("rosters", cleanId);
      emitChange("roster_deleted");
      return { ok: true, cloud: cloudOk };
    }

    return {
      init,
      subscribe,
      getAuthSnapshot,
      syncAllFromCloud,
      signInWithGoogle,
      signUpWithEmail,
      signInWithEmail,
      signOutToGuest,
      saveBattleSlot,
      listBattleSavesSync,
      listBattleSaves,
      getBattleSaveSync,
      deleteBattleSlot,
      saveCustomMap,
      listCustomMapsSync,
      listCustomMaps,
      getCustomMapSync,
      deleteCustomMap,
      saveCustomRoster,
      listCustomRostersSync,
      listCustomRosters,
      getCustomRosterSync,
      deleteCustomRoster,
      sanitizeDocId,
      pickAllowedFields,
    };
  }

  const EXPORTS = {
    FIREBASE_WEB_CONFIG,
    ALLOWED_FIELDS,
    sanitizeDocId,
    pickAllowedFields,
    createCloudV10Client,
  };

  if (typeof globalThis !== "undefined") globalThis.__V10_CLOUD__ = EXPORTS;
  if (typeof window !== "undefined") window.createCloudV10Client = createCloudV10Client;
  if (typeof module !== "undefined" && module.exports) module.exports = EXPORTS;
})();
