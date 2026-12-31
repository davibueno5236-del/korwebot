// ============================================================
// KorweBot — camada de NUVEM WEB (atrás de configuração)
// ============================================================
// Sem window.KORWE_CONFIG.firebase = {apiKey, projectId, ...},
// tudo aqui é no-op e o comportamento local atual fica intacto:
// nenhuma chamada de rede é feita.
//
// Com configuração:
// - Firebase Auth via REST (Identity Toolkit): e-mail/senha com
//   confirmação de e-mail, redefinição de senha e Google (Google
//   Identity Services -> id_token -> signInWithIdp). Sem SDK.
// - Firestore via REST: users/{uid}, users/{uid}/data/profile,
//   users/{uid}/data/secrets, users/{uid}/conversations/{id},
//   documentos {json:string, updatedAt:number, schema:1}.
// - Perfil canônico v1 (ver firebase/NUVEM.md): settings sem
//   segredos, conversas separadas, coleções por id, lápides.
// - Segredos (chaves próprias, chaves de voz, token do Gmail,
//   código do rastreador) só sobem cifrados: PBKDF2-SHA256 210k
//   + AES-256-GCM, mesmo formato do backup cifrado. A senha fica
//   só em memória (senha da conta ou senha de sincronização).
// - Trial/Plus/dono continuam na API /api/tech-trial; aqui só
//   fornecemos o ID token para o servidor ligar ao uid.
(function () {
  "use strict";

  var SESSION_KEY = "korwe_cloud_session";
  var PENDING_KEY = "korwe_cloud_pending";
  var PUSHED_KEY = "korwe_cloud_pushed";
  var SCHEMA = 1;
  var MAX_DOC_BYTES = 900000;      // teto seguro abaixo de 1 MiB / regra 950k
  var MAX_FILE_CONTENT = 200000;   // conteúdo de arquivo só até 200 KB
  var SECRET_FIELDS = ["keys", "voiceKeys", "gmailToken", "trackerCode"];
  var EPHEMERAL_FIELDS = ["techOwner", "techTrialStart", "serverRemaining"];
  var COLLECTIONS = ["memories", "savedLinks", "youtubeMusics",
    "whatsappContacts", "scheduledEvents", "voices", "files", "events"];

  // ---------------- utilidades ----------------
  function clone(o) {
    if (o == null) return o;
    return JSON.parse(JSON.stringify(o));
  }
  function isObj(o) { return !!o && typeof o === "object" && !Array.isArray(o); }
  function byteLen(s) {
    // Tamanho aproximado em bytes UTF-8 sem alocar o buffer inteiro.
    var n = 0;
    for (var i = 0; i < s.length; i++) {
      var c = s.charCodeAt(i);
      n += c < 0x80 ? 1 : c < 0x800 ? 2 : (c >= 0xd800 && c <= 0xdbff) ? 4 : 3;
      if (c >= 0xd800 && c <= 0xdbff) i++;
    }
    return n;
  }
  function jsonBytes(o) { try { return byteLen(JSON.stringify(o) || ""); } catch (e) { return Infinity; } }
  function hashStr(s) {
    var h = 0x811c9dc5;
    for (var i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
    return h.toString(16) + ":" + s.length;
  }
  function b64encode(buf) {
    var bytes = new Uint8Array(buf), s = "";
    for (var i = 0; i < bytes.length; i += 0x8000)
      s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
    if (typeof btoa === "function") return btoa(s);
    return Buffer.from(bytes).toString("base64"); // Node (testes)
  }
  function b64decode(str) {
    if (typeof atob === "function") {
      var bin = atob(str), bytes = new Uint8Array(bin.length);
      for (var i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
      return bytes;
    }
    return new Uint8Array(Buffer.from(String(str), "base64")); // Node
  }
  function storage() {
    try { return window.localStorage || null; } catch (e) { return null; }
  }
  function lsGet(key) {
    var ls = storage(); if (!ls) return null;
    try { var v = ls.getItem(key); return v ? JSON.parse(v) : null; } catch (e) { return null; }
  }
  function lsSet(key, val) {
    var ls = storage(); if (!ls) return;
    try {
      if (val == null) ls.removeItem(key);
      else ls.setItem(key, JSON.stringify(val));
    } catch (e) {}
  }

  // ---------------- configuração ----------------
  function config() {
    var c = (typeof window !== "undefined" && window.KORWE_CONFIG) || {};
    var f = c.firebase;
    return isObj(f) ? f : null;
  }
  function configured() {
    var f = config();
    return !!(f && String(f.apiKey || "").trim() && String(f.projectId || "").trim());
  }
  function googleConfigured() {
    var f = config();
    return configured() && !!String(f.webClientId || "").trim();
  }

  // ---------------- estado ----------------
  var hooks = {};            // {getProfile, applyProfile, currentEmail,
                             //  hasTrialOrPlan, displayName, saveMeta, onStatus}
  var session = null;        // {uid,email,provider,emailVerified,refreshToken,idToken,idTokenExp}
  var secretsPassword = "";  // só em memória, nunca gravada
  var statusState = "off";   // off|signed-out|unverified|syncing|synced|pending|error|secrets-locked|needs-sync-password
  var statusDetail = "";
  var lastSyncAt = 0;
  var truncatedCount = 0;
  var secretsLocked = false;       // envelope da nuvem não abriu com a senha atual
  var secretsNeedPassword = false; // há segredos e nenhuma senha em memória
  var allowOverwriteCloudSecrets = false;
  var syncing = false, syncQueued = false, syncTimer = null, currentSync = null;
  var snapshot = null;       // {email, convIds, settingsJson, collectionsJson, secretsJson}
  var statusListeners = [];

  function loadSession() {
    if (session) return session;
    var s = lsGet(SESSION_KEY);
    if (s && s.uid && s.refreshToken) session = s;
    return session;
  }
  function saveSession() { lsSet(SESSION_KEY, session); }
  function publicSession() {
    var s = loadSession();
    if (!s) return null;
    return { uid: s.uid, email: s.email || "", provider: s.provider || "password",
             emailVerified: !!s.emailVerified };
  }
  function pendingInfo() { return lsGet(PENDING_KEY); }
  function markPending() {
    var s = loadSession();
    lsSet(PENDING_KEY, { at: Date.now(), uid: s ? s.uid : null });
  }
  function clearPending() { lsSet(PENDING_KEY, null); }

  function statusText() {
    if (!configured()) return "Nuvem desligada nesta instalação.";
    var s = loadSession();
    if (!s) return "Sem login na nuvem. Seus dados ficam neste aparelho/navegador.";
    if (statusState === "syncing") return "Sincronizando com a nuvem…";
    if (!sessionMatchesLocal())
      return "A conta da nuvem (" + (s.email || "") + ") é diferente da conta " +
        "aberta neste aparelho, então nada foi misturado. Entre neste aparelho " +
        "com a mesma conta da nuvem para sincronizar; seus dados daqui continuam guardados.";
    if (s.provider === "password" && !s.emailVerified && !lastSyncAt)
      return "Sincronizando com a nuvem… Confirme também seu e-mail pelo link " +
        "enviado para " + (s.email || "seu e-mail") + " (a sincronização não espera isso).";
    if (secretsLocked)
      return "Conversas e configurações sincronizam, mas os segredos guardados na nuvem " +
        "não abriram com a senha atual (a senha pode ter sido redefinida). Nada foi sobrescrito: " +
        "informe a senha certa ou confirme substituir os segredos da nuvem pelos deste aparelho.";
    if (secretsNeedPassword)
      return (s.provider === "google"
        ? "Defina uma senha de sincronização para suas chaves subirem cifradas. "
        : "Entre de novo com sua senha para suas chaves sincronizarem cifradas. ") +
        "Conversas e configurações já sincronizam.";
    if (statusState === "pending" || pendingInfo())
      return "Sincronização pendente (sem conexão?). Ela continua sozinha quando a internet voltar.";
    if (statusState === "error")
      return "Erro na sincronização" + (statusDetail ? ": " + statusDetail : "") +
        ". Seus dados locais estão intactos e a tentativa continua depois.";
    if (lastSyncAt) {
      var d = new Date(lastSyncAt);
      var hh = ("0" + d.getHours()).slice(-2), mm = ("0" + d.getMinutes()).slice(-2);
      return "Tudo sincronizado às " + hh + ":" + mm + "." +
        (s.provider === "password" && !s.emailVerified ? " Confirme seu e-mail pelo link enviado para " + (s.email || "seu e-mail") + " quando puder." : "") +
        (truncatedCount ? " " + truncatedCount + " conversa(s) muito grande(s) subiram truncadas (mensagens mais recentes); o original completo continua neste aparelho." : "");
    }
    return "Logado na nuvem como " + (s.email || "") + ".";
  }
  function status() {
    return {
      configured: configured(),
      googleConfigured: googleConfigured(),
      state: !configured() ? "off" : !loadSession() ? "signed-out" : statusState,
      text: statusText(),
      session: publicSession(),
      lastSyncAt: lastSyncAt || null,
      pending: !!pendingInfo(),
      secretsLocked: secretsLocked,
      secretsNeedPassword: secretsNeedPassword,
      hasSecretsPassword: !!secretsPassword,
      truncatedCount: truncatedCount
    };
  }
  function emitStatus() {
    var st = status();
    statusListeners.slice().forEach(function (cb) { try { cb(st); } catch (e) {} });
    if (hooks.onStatus) { try { hooks.onStatus(st); } catch (e) {} }
    return st;
  }
  function setState(state, detail) {
    statusState = state;
    if (detail != null) statusDetail = detail;
    emitStatus();
  }

  // ============================================================
  // Funções PURAS (testáveis, sem rede nem localStorage)
  // ============================================================
  function isSecretFieldName(name) {
    if (SECRET_FIELDS.indexOf(name) >= 0) return true;
    return /(token|password|passwd|secret|apikey|api_key)$/i.test(name) &&
      name !== "techEntryMusic";
  }

  // Remove anexos embutidos (dataUrl) de qualquer lugar da conversa,
  // mantendo só nome/tipo/tamanho. Anexos nunca sobem para a nuvem.
  function stripAttachments(conv) {
    var c = clone(conv) || {};
    (function walk(o) {
      if (!o || typeof o !== "object") return;
      if (Array.isArray(o)) { o.forEach(walk); return; }
      Object.keys(o).forEach(function (k) {
        var v = o[k];
        if (k === "dataUrl" || k === "data_url" || k === "base64") { delete o[k]; return; }
        if (typeof v === "string" && /^data:[^;]+;base64,/i.test(v)) {
          o[k] = ""; return;
        }
        walk(v);
      });
    })(c);
    if (Array.isArray(c.messages)) {
      c.messages.forEach(function (m) {
        if (m && Array.isArray(m.attachments)) {
          m.attachments = m.attachments.map(function (a) {
            if (!a || typeof a !== "object") return { name: String(a || "anexo") };
            return { name: a.name || "anexo", type: a.type || a.mime || "",
                     mime: a.mime || a.type || "", size: a.size || null };
          });
        }
      });
    }
    return c;
  }

  // Conversa acima do teto do documento: mantém as mensagens mais
  // recentes que cabem e marca truncated. O original local não muda.
  function truncateConversation(conv, maxBytes) {
    var limit = maxBytes || MAX_DOC_BYTES;
    var c = stripAttachments(conv);
    if (jsonBytes(c) <= limit) return { conversation: c, truncated: false };
    var msgs = Array.isArray(c.messages) ? c.messages : [];
    var base = clone(c); base.messages = []; base.truncated = true;
    base.originalMessageCount = msgs.length;
    var budget = limit - jsonBytes(base) - 64;
    var kept = [], used = 0;
    for (var i = msgs.length - 1; i >= 0; i--) {
      var size = jsonBytes(msgs[i]) + 1;
      if (used + size > budget && kept.length) break;
      if (used + size > budget && !kept.length) {
        // Uma única mensagem gigante: corta o texto dela.
        var m = clone(msgs[i]);
        if (typeof m.content === "string") {
          var room = Math.max(0, budget - 256);
          m.content = m.content.slice(-room);
          m.contentTruncated = true;
        }
        kept.unshift(m);
        break;
      }
      kept.unshift(msgs[i]); used += size;
    }
    base.messages = kept;
    return { conversation: base, truncated: true };
  }

  function cleanFile(f) {
    if (!f || typeof f !== "object") return null;
    var out = clone(f);
    delete out.dataUrl; delete out.data_url; delete out.base64;
    if (typeof out.content === "string" && byteLen(out.content) > MAX_FILE_CONTENT) {
      out.content = "";
      out.contentOmitted = true; // sobe só metadados
    }
    return out;
  }

  function normalizeTombstones(t) {
    var out = {};
    function add(kind, id, at) {
      if (!kind || id == null || id === "") return;
      if (!out[kind]) out[kind] = {};
      var prev = out[kind][String(id)] || 0;
      out[kind][String(id)] = Math.max(prev, Number(at) || 0);
    }
    if (Array.isArray(t)) {
      t.forEach(function (x) {
        if (x && typeof x === "object") add(x.kind || x.collection, x.id, x.deletedAt || x.at);
      });
    } else if (isObj(t)) {
      Object.keys(t).forEach(function (kind) {
        var v = t[kind];
        if (isObj(v)) Object.keys(v).forEach(function (id) { add(kind, id, v[id]); });
        else if (Array.isArray(v)) v.forEach(function (x) {
          if (x && typeof x === "object") add(kind, x.id, x.deletedAt || x.at);
          else add(kind, x, 0);
        });
      });
    }
    return out;
  }
  function mergeTombstones(a, b) {
    var out = normalizeTombstones(a), other = normalizeTombstones(b);
    Object.keys(other).forEach(function (kind) {
      if (!out[kind]) out[kind] = {};
      Object.keys(other[kind]).forEach(function (id) {
        out[kind][id] = Math.max(out[kind][id] || 0, other[kind][id] || 0);
      });
    });
    return out;
  }

  // Perfil local -> {canonical, secrets}. Canonical v1 conforme
  // NUVEM.md; segredos separados para o envelope cifrado.
  function splitProfile(profile) {
    var p = isObj(profile) ? profile : {};
    var settingsIn = isObj(p.settings) ? p.settings : {};
    var meta = isObj(p.cloudMeta) ? p.cloudMeta : {};
    var settings = {}, secrets = { extra: {} };
    Object.keys(settingsIn).forEach(function (k) {
      if (k === "voices" || k === "deviceId") return; // vão separados
      if (EPHEMERAL_FIELDS.indexOf(k) >= 0) return;
      if (isSecretFieldName(k)) {
        if (SECRET_FIELDS.indexOf(k) >= 0) secrets[k] = clone(settingsIn[k]);
        else secrets.extra[k] = clone(settingsIn[k]);
        return;
      }
      settings[k] = clone(settingsIn[k]);
    });
    SECRET_FIELDS.forEach(function (k) {
      if (!(k in secrets)) secrets[k] = k === "keys" || k === "voiceKeys" ? {} : "";
    });
    if (!Object.keys(secrets.extra).length) delete secrets.extra;

    var canonical = {
      schema: SCHEMA,
      settings: settings,
      personCode: settingsIn.deviceId || "",
      conversations: (Array.isArray(p.conversations) ? p.conversations : [])
        .map(stripAttachments),
      activeId: p.activeId || null,
      mode: p.mode === "code" ? "code" : "chat",
      settingsUpdatedAt: Number(meta.settingsUpdatedAt) || 0,
      collectionsUpdatedAt: clone(meta.collectionsUpdatedAt || {}),
      tombstones: normalizeTombstones(meta.tombstones)
    };
    COLLECTIONS.forEach(function (name) {
      var list;
      if (name === "voices") list = Array.isArray(settingsIn.voices) ? settingsIn.voices : [];
      else list = Array.isArray(p[name]) ? p[name] : [];
      canonical[name] = list.map(function (item) {
        return name === "files" ? cleanFile(item) : clone(item);
      }).filter(Boolean);
    });
    return { canonical: canonical, secrets: secrets };
  }

  function itemStamp(item) {
    if (!item || typeof item !== "object") return 0;
    return Number(item.updatedAt || item.ts || item.createdAt || item.lastNotifiedAt) || 0;
  }
  function itemKey(item) {
    if (item && typeof item === "object" && item.id != null && item.id !== "")
      return "id:" + String(item.id);
    return "json:" + hashStr(JSON.stringify(item || null));
  }

  // Une duas listas por id: vence updatedAt maior; sem carimbo por
  // item, conflito é decidido pelo carimbo da coleção; lápide apaga
  // (salvo item local recriado depois da lápide, pelo carimbo da
  // coleção dele).
  function mergeList(kind, localList, remoteList, tomb, localStamp, remoteStamp) {
    var byKey = {}, order = [];
    function put(item, side) {
      var key = itemKey(item);
      if (!byKey[key]) { byKey[key] = {}; order.push(key); }
      byKey[key][side] = item;
    }
    (localList || []).forEach(function (i) { put(i, "local"); });
    (remoteList || []).forEach(function (i) { put(i, "remote"); });
    var out = [];
    order.forEach(function (key) {
      var pair = byKey[key], winner;
      if (pair.local && pair.remote) {
        var ls = itemStamp(pair.local), rs = itemStamp(pair.remote);
        if (ls !== rs) winner = ls > rs ? pair.local : pair.remote;
        else if (JSON.stringify(pair.local) === JSON.stringify(pair.remote)) winner = pair.local;
        else winner = (remoteStamp || 0) > (localStamp || 0) ? pair.remote : pair.local;
      } else {
        winner = pair.local || pair.remote;
      }
      var id = winner && winner.id != null ? String(winner.id) : null;
      var deletedAt = id && tomb && tomb[kind] ? Number(tomb[kind][id]) || 0 : 0;
      if (deletedAt) {
        var stamp = itemStamp(winner);
        var sideStamp = pair.local && !pair.remote ? (localStamp || 0)
          : pair.remote && !pair.local ? (remoteStamp || 0) : 0;
        // Apaga se a lápide é posterior ao item e à última mudança
        // conhecida do lado que só ele tem o item.
        if (deletedAt >= stamp && deletedAt >= sideStamp) return;
        if (pair.local && pair.remote && deletedAt >= stamp) return;
      }
      out.push(clone(winner));
    });
    return out;
  }

  // Mescla canonical local + remoto. Nada local é apagado fora
  // lápides. opts.localHasTrialOrPlan protege o código da pessoa
  // local quando trial/plano já estão ligados a ele.
  function mergeCanonical(local, remote, tombstones, opts) {
    opts = opts || {};
    var L = isObj(local) ? local : {}, R = isObj(remote) ? remote : {};
    var tomb = mergeTombstones(mergeTombstones(L.tombstones, R.tombstones), tombstones);
    var lSetAt = Number(L.settingsUpdatedAt) || 0;
    var rSetAt = Number(R.settingsUpdatedAt) || 0;
    var remoteSettingsWin = rSetAt > lSetAt;
    // Vencedor por cima; campos que só o outro lado conhece ficam.
    var settings = Object.assign({},
      clone(remoteSettingsWin ? (L.settings || {}) : (R.settings || {})),
      clone(remoteSettingsWin ? (R.settings || {}) : (L.settings || {})));
    // Campo vazio do lado vencedor não apaga o preenchido do outro
    // (aparelho novo com configurações padrão não zera as do PC).
    var loserSettings = remoteSettingsWin ? (L.settings || {}) : (R.settings || {});
    Object.keys(loserSettings).forEach(function (k) {
      var v = settings[k], lv = loserSettings[k];
      var empty = v == null || v === "" ||
        (Array.isArray(v) && !v.length) ||
        (isObj(v) && !Object.keys(v).length);
      var loserHas = !(lv == null || lv === "" ||
        (Array.isArray(lv) && !lv.length) ||
        (isObj(lv) && !Object.keys(lv).length));
      if (empty && loserHas) settings[k] = clone(lv);
    });
    // Migração única do nome da IA do dono: o lado com versão maior
    // manda no nome, mesmo se o bloco antigo tiver timestamp maior.
    var lWakeVer = Number((L.settings || {}).ownerWakeNameVersion) || 0;
    var rWakeVer = Number((R.settings || {}).ownerWakeNameVersion) || 0;
    if (lWakeVer !== rWakeVer) {
      var wakeWin = lWakeVer > rWakeVer ? (L.settings || {}) : (R.settings || {});
      settings.ownerWakeNameVersion = Math.max(lWakeVer, rWakeVer);
      if (wakeWin.wakeName) settings.wakeName = wakeWin.wakeName;
    }
    // 1.0.391: migracao "minha chave, sem servidor" do dono nao
    // pode ser desfeita pela nuvem: se um lado ja migrou
    // (keysModeFix391 + usageMode keys) e o outro nao escolheu o
    // servidor na mao depois disso, vale o lado migrado.
    var lMig = (L.settings || {}).keysModeFix391 && (L.settings || {}).usageMode === "keys";
    var rMig = (R.settings || {}).keysModeFix391 && (R.settings || {}).usageMode === "keys";
    if (lMig !== rMig) {
      var migWin = lMig ? (L.settings || {}) : (R.settings || {});
      var migLose = lMig ? (R.settings || {}) : (L.settings || {});
      var loseAt = lMig ? rSetAt : lSetAt, winAt = lMig ? lSetAt : rSetAt;
      if (!(migLose.usageModeManualServer && loseAt > winAt)) {
        settings.usageMode = "keys";
        if (migWin.provider) settings.provider = migWin.provider;
        settings.keysModeFix390 = true; settings.keysModeFix391 = true;
        settings.usageModeManualServer = false;
      }
    }
    // Sistema de vozes removido (1.0.183): limpa escolha antiga
    // vinda da nuvem para ninguém ficar preso nela.
    delete settings.mordomoVoice;
    // Estudo do histórico removido a pedido do Davi (1.0.221):
    // o aprendido não volta da nuvem; histórico/configurações ficam.
    delete settings.ownerAutoLearnEnabled; delete settings.ownerAutoLearned;
    delete settings.ownerAutoLearnBlocked; delete settings.ownerAutoLearnStats;
    SECRET_FIELDS.concat(EPHEMERAL_FIELDS).forEach(function (k) { delete settings[k]; });
    delete settings.voices; delete settings.deviceId;

    var lColl = L.collectionsUpdatedAt || {}, rColl = R.collectionsUpdatedAt || {};
    var merged = {
      schema: SCHEMA,
      settings: settings,
      personCode: "",
      conversations: mergeList("conversations", L.conversations, R.conversations,
        tomb, 0, 0),
      activeId: null,
      mode: (remoteSettingsWin ? R.mode : L.mode) === "code" ? "code" : "chat",
      settingsUpdatedAt: Math.max(lSetAt, rSetAt),
      collectionsUpdatedAt: {},
      tombstones: tomb
    };
    COLLECTIONS.forEach(function (name) {
      merged[name] = mergeList(name, L[name], R[name], tomb,
        Number(lColl[name]) || 0, Number(rColl[name]) || 0);
      merged.collectionsUpdatedAt[name] =
        Math.max(Number(lColl[name]) || 0, Number(rColl[name]) || 0);
    });
    // Conversas: mais recentes primeiro, como a interface espera.
    merged.conversations.sort(function (a, b) {
      return (Number(b.updatedAt) || 0) - (Number(a.updatedAt) || 0);
    });
    var ids = {};
    merged.conversations.forEach(function (c) { if (c && c.id) ids[c.id] = 1; });
    var preferred = remoteSettingsWin ? [R.activeId, L.activeId] : [L.activeId, R.activeId];
    merged.activeId = preferred.filter(function (id) { return id && ids[id]; })[0] ||
      (merged.conversations[0] ? merged.conversations[0].id : null);
    // Código da pessoa: mantém o local se trial/plano já estão
    // nele; senão adota o da nuvem (recupera trial/plano).
    if (opts.localHasTrialOrPlan && L.personCode) merged.personCode = L.personCode;
    else merged.personCode = R.personCode || L.personCode || "";
    return merged;
  }

  // Canonical (+ segredos opcionais) aplicado sobre o perfil local:
  // preserva campos efêmeros locais (trial/dono) e segredos locais
  // quando nenhum segredo remoto vencedor é passado.
  function canonicalToProfile(canonical, baseProfile, secrets) {
    var c = isObj(canonical) ? canonical : {};
    var base = isObj(baseProfile) ? clone(baseProfile) : {};
    var baseSettings = isObj(base.settings) ? base.settings : {};
    var settings = Object.assign({}, baseSettings, clone(c.settings || {}));
    // Efêmeros e segredos locais nunca são apagados pela nuvem.
    EPHEMERAL_FIELDS.forEach(function (k) {
      if (k in baseSettings) settings[k] = baseSettings[k]; else delete settings[k];
    });
    SECRET_FIELDS.forEach(function (k) {
      if (secrets && k in secrets) settings[k] = clone(secrets[k]);
      else if (k in baseSettings) settings[k] = baseSettings[k];
    });
    if (secrets && isObj(secrets.extra)) {
      Object.keys(secrets.extra).forEach(function (k) { settings[k] = clone(secrets.extra[k]); });
    }
    settings.voices = clone(c.voices || baseSettings.voices || []);
    settings.deviceId = c.personCode || baseSettings.deviceId || "";
    var out = Object.assign({}, base, {
      settings: settings,
      conversations: clone(c.conversations || []),
      activeId: c.activeId || null,
      mode: c.mode === "code" ? "code" : "chat",
      cloudMeta: {
        settingsUpdatedAt: Number(c.settingsUpdatedAt) || 0,
        collectionsUpdatedAt: clone(c.collectionsUpdatedAt || {}),
        tombstones: normalizeTombstones(c.tombstones),
        secretsUpdatedAt: Number((base.cloudMeta || {}).secretsUpdatedAt) || 0
      }
    });
    COLLECTIONS.forEach(function (name) {
      if (name === "voices") return;
      out[name] = clone(c[name] || base[name] || []);
    });
    return out;
  }

  function hasAnySecret(secrets) {
    if (!secrets) return false;
    var found = false;
    (function walk(o) {
      if (found || o == null) return;
      if (typeof o === "string") { if (o.trim()) found = true; return; }
      if (typeof o === "object") Object.keys(o).forEach(function (k) { walk(o[k]); });
    })(secrets);
    return found;
  }
  // Segredo remoto preenche lacunas locais sem apagar o que a
  // pessoa já tem neste aparelho (quando o lado vencedor é o local,
  // o envelope empurrado é o local; ver motor de sync).
  function fillSecrets(localSecrets, remoteSecrets) {
    var out = clone(localSecrets || {});
    if (!isObj(remoteSecrets)) return out;
    ["keys", "voiceKeys"].forEach(function (k) {
      out[k] = Object.assign({}, clone(remoteSecrets[k] || {}), clone(out[k] || {}));
      Object.keys(out[k]).forEach(function (name) {
        if (!String(out[k][name] || "").trim() && remoteSecrets[k] && remoteSecrets[k][name])
          out[k][name] = remoteSecrets[k][name];
      });
    });
    ["gmailToken", "trackerCode"].forEach(function (k) {
      if (!String(out[k] || "").trim() && remoteSecrets[k]) out[k] = remoteSecrets[k];
    });
    if (isObj(remoteSecrets.extra)) {
      out.extra = Object.assign({}, clone(remoteSecrets.extra), clone(out.extra || {}));
    }
    return out;
  }

  // Perfil (sem conversas) precisa caber no documento: retira o
  // conteúdo dos arquivos maiores até caber (metadados ficam).
  function fitProfileDoc(canonicalWithoutConvs, maxBytes) {
    var limit = maxBytes || MAX_DOC_BYTES;
    var doc = clone(canonicalWithoutConvs);
    if (jsonBytes(doc) <= limit) return { doc: doc, droppedFileContents: 0 };
    var dropped = 0;
    var files = (doc.files || []).slice().sort(function (a, b) {
      return byteLen(String(b.content || "")) - byteLen(String(a.content || ""));
    });
    for (var i = 0; i < files.length && jsonBytes(doc) > limit; i++) {
      if (files[i].content) {
        files[i].content = ""; files[i].contentOmitted = true; dropped++;
      }
    }
    doc.files = files;
    return { doc: doc, droppedFileContents: dropped };
  }

  // ---------------- envelope cifrado (mesmo formato do backup) ----------------
  function subtle() {
    var c = (typeof window !== "undefined" && window.crypto) ||
      (typeof crypto !== "undefined" ? crypto : null);
    return c && c.subtle ? c : null;
  }
  function deriveKey(password, salt, iterations) {
    var c = subtle();
    if (!c) return Promise.reject(new Error("Criptografia indisponível (precisa de https ou localhost)."));
    return c.subtle.importKey("raw", new TextEncoder().encode(password),
      "PBKDF2", false, ["deriveKey"]).then(function (base) {
        return c.subtle.deriveKey(
          { name: "PBKDF2", salt: salt, iterations: iterations || 210000, hash: "SHA-256" },
          base, { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
      });
  }
  function encryptSecrets(secrets, password) {
    var c = subtle();
    if (!c) return Promise.reject(new Error("Criptografia indisponível (precisa de https ou localhost)."));
    if (!password) return Promise.reject(new Error("Sem senha para cifrar os segredos."));
    var salt = c.getRandomValues(new Uint8Array(16));
    var iv = c.getRandomValues(new Uint8Array(12));
    var payload = { app: "KorweBot", kind: "cloud-secrets", version: 1,
      exportedAt: new Date().toISOString(), secrets: secrets || {} };
    return deriveKey(password, salt, 210000).then(function (key) {
      return c.subtle.encrypt({ name: "AES-GCM", iv: iv }, key,
        new TextEncoder().encode(JSON.stringify(payload)));
    }).then(function (cipher) {
      return { format: "korwebot-cloud-secrets", version: 1,
        kdf: "PBKDF2-SHA256", iterations: 210000, cipher: "AES-256-GCM",
        salt: b64encode(salt), iv: b64encode(iv), data: b64encode(cipher) };
    });
  }
  function decryptSecrets(envelope, password) {
    var c = subtle();
    if (!c) return Promise.reject(new Error("Criptografia indisponível (precisa de https ou localhost)."));
    if (!envelope || !envelope.salt || !envelope.iv || !envelope.data)
      return Promise.reject(new Error("Envelope de segredos inválido."));
    if (!password) return Promise.reject(new Error("Sem senha para abrir os segredos."));
    return deriveKey(password, b64decode(envelope.salt), envelope.iterations || 210000)
      .then(function (key) {
        return c.subtle.decrypt({ name: "AES-GCM", iv: b64decode(envelope.iv) },
          key, b64decode(envelope.data));
      }).then(function (plain) {
        var payload = JSON.parse(new TextDecoder().decode(plain));
        return payload.secrets || payload;
      }).catch(function () {
        var err = new Error("Não foi possível abrir os segredos da nuvem com esta senha.");
        err.code = "SECRETS_DECRYPT_FAILED";
        throw err;
      });
  }

  // ============================================================
  // Firebase Auth REST
  // ============================================================
  var AUTH_ERRORS = {
    EMAIL_EXISTS: "Já existe uma conta na nuvem com esse e-mail. Use a aba Entrar.",
    EMAIL_NOT_FOUND: "E-mail ou senha incorretos.",
    INVALID_PASSWORD: "E-mail ou senha incorretos.",
    INVALID_LOGIN_CREDENTIALS: "E-mail ou senha incorretos.",
    INVALID_EMAIL: "Escreva um e-mail válido.",
    MISSING_EMAIL: "Escreva seu e-mail.",
    MISSING_PASSWORD: "Escreva sua senha.",
    WEAK_PASSWORD: "A senha precisa de pelo menos 6 caracteres.",
    USER_DISABLED: "Esta conta foi desativada.",
    USER_NOT_FOUND: "Conta não encontrada na nuvem.",
    TOO_MANY_ATTEMPTS_TRY_LATER: "Muitas tentativas. Espere um pouco e tente de novo.",
    OPERATION_NOT_ALLOWED: "Este tipo de login ainda não foi ativado no KorweBot.",
    CREDENTIAL_TOO_OLD_LOGIN_AGAIN: "Por segurança, entre de novo na sua conta para continuar.",
    TOKEN_EXPIRED: "Sua sessão da nuvem expirou. Entre de novo.",
    INVALID_ID_TOKEN: "Sua sessão da nuvem expirou. Entre de novo.",
    INVALID_REFRESH_TOKEN: "Sua sessão da nuvem expirou. Entre de novo.",
    NETWORK: "Sem conexão com a nuvem agora. Confira a internet e tente de novo."
  };
  function authError(code, fallback) {
    var key = String(code || "").split(" :")[0].trim();
    var err = new Error(AUTH_ERRORS[key] || fallback || "Não consegui falar com a nuvem agora. Tente de novo.");
    err.code = key || "UNKNOWN";
    err.isNetwork = key === "NETWORK";
    return err;
  }
  function requireConfigured() {
    if (!configured()) {
      var err = new Error("Nuvem desligada nesta instalação.");
      err.code = "CLOUD_OFF";
      throw err;
    }
  }
  function postJson(url, body, headers) {
    return fetch(url, {
      method: "POST",
      headers: Object.assign({ "Content-Type": "application/json" }, headers || {}),
      body: typeof body === "string" ? body : JSON.stringify(body)
    }).catch(function () { throw authError("NETWORK"); });
  }
  function readJson(r) {
    return r.text().then(function (t) {
      var j = null;
      try { j = t ? JSON.parse(t) : null; } catch (e) {}
      return { status: r.status, ok: r.ok, json: j };
    });
  }
  function identityUrl(action) {
    return "https://identitytoolkit.googleapis.com/v1/accounts:" + action +
      "?key=" + encodeURIComponent(config().apiKey);
  }
  function identityCall(action, body) {
    if (!configured()) {
      var off = new Error("Nuvem desligada nesta instalação.");
      off.code = "CLOUD_OFF";
      return Promise.reject(off);
    }
    return postJson(identityUrl(action), body).then(readJson).then(function (res) {
      if (!res.ok) {
        var code = res.json && res.json.error && res.json.error.message;
        throw authError(code);
      }
      return res.json || {};
    });
  }
  function adoptAuthResponse(j, provider, emailFallback) {
    session = {
      uid: j.localId || (session && session.uid) || "",
      email: String(j.email || emailFallback || "").toLowerCase(),
      provider: provider || (session && session.provider) || "password",
      emailVerified: !!j.emailVerified,
      refreshToken: j.refreshToken || (session && session.refreshToken) || "",
      idToken: j.idToken || "",
      idTokenExp: Date.now() + (Number(j.expiresIn) || 3600) * 1000
    };
    saveSession();
    return publicSession();
  }
  function refreshIdToken() {
    var s = loadSession();
    if (!configured() || !s || !s.refreshToken) return Promise.resolve(null);
    if (s.idToken && s.idTokenExp && s.idTokenExp > Date.now() + 60000)
      return Promise.resolve(s.idToken);
    var body = "grant_type=refresh_token&refresh_token=" + encodeURIComponent(s.refreshToken);
    return postJson("https://securetoken.googleapis.com/v1/token?key=" +
      encodeURIComponent(config().apiKey), body,
      { "Content-Type": "application/x-www-form-urlencoded" })
      .then(readJson).then(function (res) {
        if (!res.ok) {
          var code = res.json && res.json.error && res.json.error.message;
          throw authError(code);
        }
        var j = res.json || {};
        s.idToken = j.id_token || "";
        s.refreshToken = j.refresh_token || s.refreshToken;
        s.uid = j.user_id || s.uid;
        s.idTokenExp = Date.now() + (Number(j.expires_in) || 3600) * 1000;
        session = s; saveSession();
        return s.idToken;
      });
  }
  // ID token para a API /api/tech-trial ligar trial/plano/dono ao
  // uid verificado. Sem nuvem/login: null, fluxo atual intacto.
  function idToken() {
    if (!configured() || !loadSession()) return Promise.resolve(null);
    return refreshIdToken().catch(function () { return null; });
  }
  function lookup() {
    var s = loadSession();
    if (!s) return Promise.resolve(null);
    return refreshIdToken().then(function (tok) {
      if (!tok) return null;
      return identityCall("lookup", { idToken: tok });
    }).then(function (j) {
      var user = j && j.users && j.users[0];
      if (user && session) {
        session.emailVerified = !!user.emailVerified;
        if (user.email) session.email = String(user.email).toLowerCase();
        saveSession(); emitStatus();
      }
      return user || null;
    });
  }
  function signUp(email, password, displayName) {
    return identityCall("signUp", {
      email: String(email || "").trim().toLowerCase(),
      password: password, returnSecureToken: true
    }).then(function (j) {
      secretsPassword = password || "";
      var pub = adoptAuthResponse(j, "password", email);
      var after = Promise.resolve(pub);
      if (displayName) {
        after = identityCall("update", {
          idToken: session.idToken, displayName: String(displayName).slice(0, 80),
          returnSecureToken: false
        }).then(function () { return pub; }, function () { return pub; });
      }
      return after.then(function () {
        return sendVerification().then(function () { return pub; },
          function () { return pub; }); // conta criada mesmo se o e-mail falhar
      });
    });
  }
  function signIn(email, password) {
    return identityCall("signInWithPassword", {
      email: String(email || "").trim().toLowerCase(),
      password: password, returnSecureToken: true
    }).then(function (j) {
      secretsPassword = password || "";
      secretsLocked = false;
      var pub = adoptAuthResponse(j, "password", email);
      return lookup().then(function () { return publicSession(); },
        function () { return pub; });
    });
  }
  function sendVerification() {
    var s = loadSession();
    if (!s) return Promise.reject(authError("USER_NOT_FOUND"));
    return refreshIdToken().then(function (tok) {
      return identityCall("sendOobCode", { requestType: "VERIFY_EMAIL", idToken: tok });
    }).then(function () { return true; });
  }
  function sendPasswordReset(email) {
    return identityCall("sendOobCode", {
      requestType: "PASSWORD_RESET",
      email: String(email || "").trim().toLowerCase()
    }).then(function () { return true; });
  }
  function signInWithGoogleIdToken(googleIdToken) {
    var origin = (typeof location !== "undefined" && location.origin) || "";
    return identityCall("signInWithIdp", {
      postBody: "id_token=" + encodeURIComponent(googleIdToken) + "&providerId=google.com",
      requestUri: origin,
      returnIdpCredential: true,
      returnSecureToken: true
    }).then(function (j) {
      var pub = adoptAuthResponse(j, "google", j.email);
      if (j.emailVerified != null && session) {
        session.emailVerified = !!j.emailVerified; saveSession();
      }
      return lookup().then(function () { return publicSession(); },
        function () { return pub; });
    });
  }
  // Google Identity Services carregado sob demanda.
  var gisLoading = null;
  function loadGis() {
    if (typeof window !== "undefined" && window.google && window.google.accounts)
      return Promise.resolve(window.google);
    if (gisLoading) return gisLoading;
    gisLoading = new Promise(function (resolve, reject) {
      var script = document.createElement("script");
      script.src = "https://accounts.google.com/gsi/client";
      script.async = true; script.defer = true;
      script.onload = function () { resolve(window.google); };
      script.onerror = function () {
        gisLoading = null;
        reject(authError("NETWORK", "Não consegui carregar o login do Google."));
      };
      document.head.appendChild(script);
    });
    return gisLoading;
  }
  function initGoogleButton(element, onSuccess, onError) {
    if (!googleConfigured() || !element) return Promise.resolve(false);
    return loadGis().then(function (google) {
      google.accounts.id.initialize({
        client_id: config().webClientId,
        callback: function (resp) {
          if (!resp || !resp.credential) {
            if (onError) onError(authError("UNKNOWN", "Login do Google cancelado."));
            return;
          }
          signInWithGoogleIdToken(resp.credential)
            .then(function (pub) { if (onSuccess) onSuccess(pub); })
            .catch(function (e) { if (onError) onError(e); });
        }
      });
      google.accounts.id.renderButton(element,
        { theme: "outline", size: "large", text: "signin_with", locale: "pt-BR" });
      return true;
    }).catch(function (e) { if (onError) onError(e); return false; });
  }
  function signInGoogle() {
    if (!googleConfigured())
      return Promise.reject(authError("OPERATION_NOT_ALLOWED"));
    return loadGis().then(function (google) {
      return new Promise(function (resolve, reject) {
        google.accounts.id.initialize({
          client_id: config().webClientId,
          callback: function (resp) {
            if (!resp || !resp.credential) {
              reject(authError("UNKNOWN", "Login do Google cancelado."));
              return;
            }
            signInWithGoogleIdToken(resp.credential).then(resolve, reject);
          }
        });
        google.accounts.id.prompt(function (notification) {
          if (notification && (notification.isNotDisplayed() || notification.isSkippedMoment()))
            reject(authError("UNKNOWN",
              "O login do Google não abriu. Use o botão “Entrar com Google” na tela de login."));
        });
      });
    });
  }
  function signOutCloud() {
    session = null;
    secretsPassword = "";
    secretsLocked = false;
    secretsNeedPassword = false;
    allowOverwriteCloudSecrets = false;
    lsSet(SESSION_KEY, null);
    clearPending();
    setState("signed-out", "");
    return status();
  }
  function setSyncPassword(password) {
    secretsPassword = String(password || "");
    if (secretsPassword) secretsNeedPassword = false;
    emitStatus();
    return !!secretsPassword;
  }

  // ============================================================
  // Firestore REST
  // ============================================================
  function fsBase() {
    var s = loadSession();
    return "https://firestore.googleapis.com/v1/projects/" +
      encodeURIComponent(config().projectId) +
      "/databases/(default)/documents/users/" + encodeURIComponent(s.uid);
  }
  function fsFetch(path, options, retried) {
    return refreshIdToken().then(function (tok) {
      if (!tok) throw authError("TOKEN_EXPIRED");
      var opts = Object.assign({}, options || {});
      opts.headers = Object.assign({ Authorization: "Bearer " + tok }, opts.headers || {});
      return fetch(fsBase() + path, opts).catch(function () { throw authError("NETWORK"); });
    }).then(readJson).then(function (res) {
      if (res.status === 401 && !retried) {
        // Token pode ter expirado entre o refresh e a chamada:
        // força um refresh e tenta uma única vez.
        if (session) { session.idTokenExp = 0; saveSession(); }
        return fsFetch(path, options, true);
      }
      return res;
    });
  }
  function fsError(res, fallback) {
    var st = res.json && res.json.error && res.json.error.status;
    if (res.status === 403 || st === "PERMISSION_DENIED") {
      var denied = new Error("A nuvem recusou o acesso aos dados (permissão negada). " +
        "Seus dados locais estão intactos; a sincronização tenta de novo depois.");
      denied.code = "PERMISSION_DENIED";
      return denied;
    }
    var err = authError("UNKNOWN", fallback);
    if (st) err.code = st;
    return err;
  }
  function parseSyncDoc(doc) {
    if (!doc || !doc.fields) return null;
    var f = doc.fields;
    var json = f.json && f.json.stringValue;
    if (typeof json !== "string") return null;
    var parsed = null;
    try { parsed = JSON.parse(json); } catch (e) { return null; }
    return {
      data: parsed,
      updatedAt: Number(f.updatedAt && (f.updatedAt.integerValue || f.updatedAt.doubleValue)) || 0,
      schema: Number(f.schema && f.schema.integerValue) || SCHEMA
    };
  }
  function fsGet(path) {
    return fsFetch(path, { method: "GET" }).then(function (res) {
      if (res.status === 404) return null;
      if (!res.ok) throw fsError(res, "Não consegui ler seus dados da nuvem.");
      return parseSyncDoc(res.json);
    });
  }
  function fsPut(path, data) {
    var now = Date.now();
    var body = { fields: {
      json: { stringValue: JSON.stringify(data) },
      updatedAt: { integerValue: String(now) },
      schema: { integerValue: String(SCHEMA) }
    } };
    return fsFetch(path, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body)
    }).then(function (res) {
      if (!res.ok) throw fsError(res, "Não consegui salvar na nuvem agora.");
      return now;
    });
  }
  function fsDelete(path) {
    return fsFetch(path, { method: "DELETE" }).then(function (res) {
      if (!res.ok && res.status !== 404)
        throw fsError(res, "Não consegui apagar dados da nuvem.");
      return true;
    });
  }
  function fsListConversations() {
    var out = [];
    function page(pageToken) {
      var path = "/conversations?pageSize=100" +
        (pageToken ? "&pageToken=" + encodeURIComponent(pageToken) : "");
      return fsFetch(path, { method: "GET" }).then(function (res) {
        if (res.status === 404) return out;
        if (!res.ok) throw fsError(res, "Não consegui ler suas conversas da nuvem.");
        var docs = (res.json && res.json.documents) || [];
        docs.forEach(function (doc) {
          var parsed = parseSyncDoc(doc);
          if (!parsed || !parsed.data) return;
          var name = String(doc.name || "");
          var id = decodeURIComponent(name.slice(name.lastIndexOf("/") + 1));
          if (!parsed.data.id) parsed.data.id = id;
          out.push(parsed.data);
        });
        var next = res.json && res.json.nextPageToken;
        return next ? page(next) : out;
      });
    }
    return page(null);
  }

  // ============================================================
  // Motor de sincronização
  // ============================================================
  function currentEmail() {
    try { return String((hooks.currentEmail && hooks.currentEmail()) || "").toLowerCase(); }
    catch (e) { return ""; }
  }
  function sessionMatchesLocal() {
    var s = loadSession();
    if (!s) return false;
    var email = currentEmail();
    // Sem hook de e-mail (testes), confia na sessão. Com hook, só
    // sincroniza a conta local que é a mesma da nuvem: convidado ou
    // outra conta nunca mistura dados.
    return !email || email === String(s.email || "").toLowerCase();
  }
  function takeSnapshot(profile) {
    var split = splitProfile(profile);
    snapshot = {
      email: currentEmail(),
      convIds: (profile.conversations || []).map(function (c) { return String(c.id); }),
      settingsJson: JSON.stringify(split.canonical.settings),
      collectionsJson: {},
      secretsJson: JSON.stringify(split.secrets)
    };
    COLLECTIONS.forEach(function (name) {
      snapshot.collectionsJson[name] = JSON.stringify(split.canonical[name]);
    });
    return split;
  }
  // Detecta exclusões (lápides) e mudanças de configurações/coleções
  // comparando com o último retrato conhecido; carimba cloudMeta.
  function detectLocalChanges(profile) {
    if (!profile || typeof profile !== "object") return false;
    if (!snapshot || snapshot.email !== currentEmail()) { takeSnapshot(profile); return false; }
    if (!isObj(profile.cloudMeta)) profile.cloudMeta = {};
    var meta = profile.cloudMeta;
    if (!isObj(meta.collectionsUpdatedAt)) meta.collectionsUpdatedAt = {};
    var split = splitProfile(profile);
    var changed = false, now = Date.now();
    var idsNow = (profile.conversations || []).map(function (c) { return String(c.id); });
    var gone = snapshot.convIds.filter(function (id) { return idsNow.indexOf(id) < 0; });
    if (gone.length) {
      var tomb = normalizeTombstones(meta.tombstones);
      if (!tomb.conversations) tomb.conversations = {};
      gone.forEach(function (id) { tomb.conversations[id] = now; });
      meta.tombstones = tomb;
      changed = true;
    }
    if (JSON.stringify(split.canonical.settings) !== snapshot.settingsJson) {
      meta.settingsUpdatedAt = now; changed = true;
    }
    COLLECTIONS.forEach(function (name) {
      if (JSON.stringify(split.canonical[name]) !== snapshot.collectionsJson[name]) {
        meta.collectionsUpdatedAt[name] = now; changed = true;
      }
    });
    if (JSON.stringify(split.secrets) !== snapshot.secretsJson) {
      meta.secretsUpdatedAt = now; changed = true;
    }
    takeSnapshot(profile);
    if (changed && hooks.saveMeta) { try { hooks.saveMeta(); } catch (e) {} }
    return changed;
  }
  function scheduleSync() {
    if (!configured() || !loadSession() || !sessionMatchesLocal()) return false;
    var profile = hooks.getProfile ? hooks.getProfile() : null;
    if (profile) detectLocalChanges(profile);
    markPending();
    if (syncing) syncQueued = true; // mudou durante a sync: roda de novo ao terminar
    if (statusState !== "syncing") setState("pending", "");
    if (syncTimer) clearTimeout(syncTimer);
    syncTimer = setTimeout(function () {
      syncTimer = null;
      syncNow().catch(function () {});
    }, 2500);
    return true;
  }
  function pushedHashes() {
    var s = loadSession();
    return lsGet(PUSHED_KEY + ":" + (s ? s.uid : "")) || {};
  }
  function savePushedHashes(h) {
    var s = loadSession();
    lsSet(PUSHED_KEY + ":" + (s ? s.uid : ""), h);
  }
  function loadLastSync() {
    var s = loadSession();
    if (s) lastSyncAt = Number(lsGet("korwe_cloud_last_sync:" + s.uid)) || 0;
  }

  function syncNow() {
    if (!configured()) return Promise.resolve({ skipped: "off" });
    var s = loadSession();
    if (!s) { setState("signed-out", ""); return Promise.resolve({ skipped: "signed-out" }); }
    if (!sessionMatchesLocal()) return Promise.resolve({ skipped: "other-account" });
    if (syncing && currentSync) return currentSync;
    syncing = true;
    setState("syncing", "");
    currentSync = doSync().then(function (result) {
      syncing = false; currentSync = null;
      if (syncQueued) { syncQueued = false; return syncNow(); }
      return result;
    }, function (err) {
      syncing = false; currentSync = null;
      if (err && err.isNetwork) { markPending(); setState("pending", ""); }
      else setState("error", err && err.message ? err.message : "");
      syncQueued = false;
      throw err;
    });
    return currentSync;
  }
  // pull + merge + push. Primeiro login = migração: mescla o local
  // (inclusive convidado adotado na conta espelho) com a nuvem e
  // sobe o resultado; nada local é apagado fora lápides.
  function pullMergePush() { return syncNow(); }

  function doSync() {
    var s = loadSession();
    // 1.0.124: confirmação de e-mail NÃO bloqueia mais a
    // sincronização (era a causa de "entrei na mesma conta e não
    // veio nada": o PC subia nada enquanto o e-mail não era
    // confirmado). As regras do Firestore já isolam cada conta;
    // confirmar o e-mail continua recomendado e avisado na tela.
    if (s.provider === "password" && !s.emailVerified)
      lookup().catch(function () {});
    return Promise.resolve(true).then(function () {
      var profile = hooks.getProfile ? hooks.getProfile() : null;
      if (!profile) return { skipped: "no-profile" };
      detectLocalChanges(profile);
      return Promise.all([
        fsGet(""), fsGet("/data/profile"), fsGet("/data/secrets"),
        fsListConversations()
      ]).then(function (parts) {
        var userDoc = parts[0], profileDoc = parts[1],
            secretsDoc = parts[2], remoteConvs = parts[3];
        var local = splitProfile(profile);
        var remote = null;
        if (profileDoc && isObj(profileDoc.data)) {
          remote = profileDoc.data;
          remote.conversations = remoteConvs || [];
          if (!remote.personCode && userDoc && userDoc.data)
            remote.personCode = userDoc.data.personCode || "";
        } else if ((remoteConvs || []).length || (userDoc && userDoc.data)) {
          remote = { schema: SCHEMA, settings: {}, conversations: remoteConvs || [],
            personCode: (userDoc && userDoc.data && userDoc.data.personCode) || "",
            settingsUpdatedAt: 0, collectionsUpdatedAt: {}, tombstones: {} };
          COLLECTIONS.forEach(function (n) { remote[n] = []; });
        }
        var hasTrial = false;
        try { hasTrial = !!(hooks.hasTrialOrPlan && hooks.hasTrialOrPlan(profile)); }
        catch (e) {}
        var merged = remote
          ? mergeCanonical(local.canonical, remote, null,
              { localHasTrialOrPlan: hasTrial })
          : local.canonical;

        // ---- segredos ----
        var localSecrets = local.secrets;
        var localSecretsAt = Number((profile.cloudMeta || {}).secretsUpdatedAt) || 0;
        var secretsToApply = null;   // segredos vencedores p/ perfil local
        var secretsToPush = null;    // segredos p/ envelope (null = não mexer)
        var secretsStep = Promise.resolve();
        if (secretsDoc && isObj(secretsDoc.data)) {
          if (secretsPassword) {
            secretsStep = decryptSecrets(secretsDoc.data, secretsPassword)
              .then(function (remoteSecrets) {
                secretsLocked = false; secretsNeedPassword = false;
                if (allowOverwriteCloudSecrets) {
                  secretsToPush = localSecrets;
                  allowOverwriteCloudSecrets = false;
                } else if (localSecretsAt > (secretsDoc.updatedAt || 0) &&
                           hasAnySecret(localSecrets)) {
                  // Local mais novo vence, mas lacunas são preenchidas
                  // pelo remoto antes de subir de novo.
                  secretsToApply = fillSecrets(localSecrets, remoteSecrets);
                  secretsToPush = secretsToApply;
                } else {
                  secretsToApply = fillSecrets(localSecrets, remoteSecrets);
                  // Só re-sobe se o preenchimento mudou algo.
                  if (JSON.stringify(secretsToApply) !== JSON.stringify(remoteSecrets) &&
                      hasAnySecret(secretsToApply))
                    secretsToPush = secretsToApply;
                }
              }, function () {
                // Não abriu: status honesto, sem sobrescrever nem o
                // local nem o envelope da nuvem.
                secretsLocked = true; secretsNeedPassword = false;
                if (allowOverwriteCloudSecrets) {
                  secretsToPush = localSecrets;
                  secretsLocked = false;
                  allowOverwriteCloudSecrets = false;
                }
              });
          } else {
            secretsNeedPassword = true;
            if (allowOverwriteCloudSecrets) {
              // Sem senha não dá para cifrar: continua bloqueado.
              allowOverwriteCloudSecrets = false;
            }
          }
        } else if (hasAnySecret(localSecrets)) {
          if (secretsPassword) { secretsToPush = localSecrets; secretsNeedPassword = false; }
          else secretsNeedPassword = true;
        } else {
          secretsNeedPassword = false;
        }

        return secretsStep.then(function () {
          // 1.0.140: o que a pessoa salvou DURANTE a sincronização
          // (ex.: música do YouTube nas Configurações) não pode ser
          // apagado ao aplicar o mesclado: relê o perfil atual e
          // mescla de novo antes de aplicar/subir. União por id —
          // lista vazia/antiga nunca apaga item salvo.
          var current = hooks.getProfile ? hooks.getProfile() : null;
          if (current && current !== profile) {
            detectLocalChanges(current);
            merged = mergeCanonical(splitProfile(current).canonical, merged,
              null, { localHasTrialOrPlan: hasTrial });
            profile = current;
          } else if (current) {
            detectLocalChanges(current);
            merged = mergeCanonical(splitProfile(current).canonical, merged,
              null, { localHasTrialOrPlan: hasTrial });
          }
          // Aplica o mesclado no perfil local (sem disparar novo sync).
          var applied = canonicalToProfile(merged, profile, secretsToApply);
          if (secretsToApply && profile.cloudMeta)
            applied.cloudMeta.secretsUpdatedAt = Math.max(localSecretsAt,
              secretsDoc ? secretsDoc.updatedAt || 0 : 0);
          if (hooks.applyProfile) hooks.applyProfile(applied);
          else if (hooks.getProfile) {
            var target = hooks.getProfile();
            Object.keys(applied).forEach(function (k) { target[k] = applied[k]; });
          }
          takeSnapshot(applied);

          // ---- push ----
          var displayName = "";
          try { displayName = String((hooks.displayName && hooks.displayName()) || ""); }
          catch (e) {}
          var profileOnly = clone(merged); delete profileOnly.conversations;
          var fit = fitProfileDoc(profileOnly);
          var hashes = pushedHashes();
          var jobs = [
            fsPut("", { personCode: merged.personCode || "",
                        displayName: displayName, schema: SCHEMA }),
            fsPut("/data/profile", fit.doc)
          ];
          truncatedCount = 0;
          var aliveIds = {};
          (merged.conversations || []).forEach(function (conv) {
            if (!conv || !conv.id) return;
            aliveIds[String(conv.id)] = 1;
            var t = truncateConversation(conv);
            if (t.truncated) truncatedCount++;
            var json = JSON.stringify(t.conversation);
            var h = hashStr(json);
            if (hashes[conv.id] === h) return; // já subiu igual
            jobs.push(fsPut("/conversations/" + encodeURIComponent(conv.id),
              t.conversation).then(function () { hashes[conv.id] = h; }));
          });
          // Lápides: apaga o documento da conversa excluída.
          var tombConvs = (merged.tombstones && merged.tombstones.conversations) || {};
          Object.keys(tombConvs).forEach(function (id) {
            if (aliveIds[id]) return;
            delete hashes[id];
            jobs.push(fsDelete("/conversations/" + encodeURIComponent(id)));
          });
          if (secretsToPush && secretsPassword) {
            jobs.push(encryptSecrets(secretsToPush, secretsPassword)
              .then(function (envelope) { return fsPut("/data/secrets", envelope); }));
          }
          return Promise.all(jobs).then(function () {
            savePushedHashes(hashes);
            clearPending();
            lastSyncAt = Date.now();
            lsSet("korwe_cloud_last_sync:" + s.uid, lastSyncAt);
            setState(secretsLocked ? "secrets-locked"
              : secretsNeedPassword ? "needs-sync-password" : "synced", "");
            return { ok: true, at: lastSyncAt, truncated: truncatedCount,
                     secretsLocked: secretsLocked,
                     secretsNeedPassword: secretsNeedPassword };
          });
        });
      });
    });
  }

  // Apaga conversas, perfil, segredos, documento do usuário e a
  // conta Auth. Reautentica com a senha se o Firebase pedir login
  // recente. Dados locais continuam no aparelho.
  function deleteCloudAccount(passwordForReauth) {
    if (!configured()) {
      var off = new Error("Nuvem desligada nesta instalação.");
      off.code = "CLOUD_OFF";
      return Promise.reject(off);
    }
    var s = loadSession();
    if (!s) return Promise.reject(authError("USER_NOT_FOUND"));
    return fsListConversations().then(function (convs) {
      var jobs = convs.map(function (c) {
        return fsDelete("/conversations/" + encodeURIComponent(c.id));
      });
      return Promise.all(jobs);
    }).then(function () {
      return fsDelete("/data/profile");
    }).then(function () {
      return fsDelete("/data/secrets");
    }).then(function () {
      return fsDelete("");
    }).then(function () {
      return refreshIdToken();
    }).then(function (tok) {
      return identityCall("delete", { idToken: tok });
    }).catch(function (err) {
      if (err && err.code === "CREDENTIAL_TOO_OLD_LOGIN_AGAIN" &&
          passwordForReauth && s.email) {
        return signIn(s.email, passwordForReauth).then(function () {
          return refreshIdToken();
        }).then(function (tok) {
          return identityCall("delete", { idToken: tok });
        });
      }
      throw err;
    }).then(function () {
      lsSet(PUSHED_KEY, null);
      signOutCloud();
      return true;
    });
  }
  function confirmOverwriteCloudSecrets() {
    allowOverwriteCloudSecrets = true;
    return syncNow();
  }
  function onAppOpen() {
    if (!configured() || !loadSession() || !sessionMatchesLocal())
      return Promise.resolve({ skipped: "off" });
    if (Date.now() - lastSyncAt < 30000 && !pendingInfo())
      return Promise.resolve({ skipped: "recent" });
    return syncNow().catch(function () { return { error: true }; });
  }
  function init(h) {
    hooks = h || {};
    if (!configured()) { setState("off", ""); return status(); }
    loadSession();
    loadLastSync();
    var profile = hooks.getProfile ? hooks.getProfile() : null;
    if (profile && sessionMatchesLocal()) takeSnapshot(profile);
    if (typeof window !== "undefined" && window.addEventListener) {
      window.addEventListener("online", function () {
        if (loadSession() && sessionMatchesLocal()) syncNow().catch(function () {});
      });
      // Voltar para a aba/janela baixa o que o outro aparelho enviou.
      window.addEventListener("focus", function () { onAppOpen(); });
      if (typeof document !== "undefined" && document.addEventListener)
        document.addEventListener("visibilitychange", function () {
          if (!document.hidden) onAppOpen();
        });
      // Com a aba aberta, confere a nuvem de tempos em tempos para
      // o que foi feito no outro aparelho aparecer sozinho.
      if (typeof setInterval === "function") setInterval(function () {
        if (loadSession() && sessionMatchesLocal() &&
            (typeof document === "undefined" || !document.hidden))
          syncNow().catch(function () {});
      }, 45000);
    }
    setState(loadSession() ? (pendingInfo() ? "pending" : "synced") : "signed-out", "");
    return status();
  }
  function onStatus(cb) {
    if (typeof cb === "function") statusListeners.push(cb);
    return status();
  }

  window.KorweCloud = {
    configured: configured,
    googleConfigured: googleConfigured,
    init: init,
    status: status,
    onStatus: onStatus,
    session: publicSession,
    idToken: idToken,
    signUp: signUp,
    signIn: signIn,
    signInGoogle: signInGoogle,
    initGoogleButton: initGoogleButton,
    sendVerification: sendVerification,
    sendPasswordReset: sendPasswordReset,
    signOutCloud: signOutCloud,
    setSyncPassword: setSyncPassword,
    scheduleSync: scheduleSync,
    syncNow: syncNow,
    pullMergePush: pullMergePush,
    onAppOpen: onAppOpen,
    markPending: markPending,
    confirmOverwriteCloudSecrets: confirmOverwriteCloudSecrets,
    deleteCloudAccount: deleteCloudAccount,
    _pure: {
      splitProfile: splitProfile,
      mergeCanonical: mergeCanonical,
      canonicalToProfile: canonicalToProfile,
      stripAttachments: stripAttachments,
      truncateConversation: truncateConversation,
      normalizeTombstones: normalizeTombstones,
      mergeTombstones: mergeTombstones,
      fitProfileDoc: fitProfileDoc,
      fillSecrets: fillSecrets,
      hasAnySecret: hasAnySecret,
      encryptSecrets: encryptSecrets,
      decryptSecrets: decryptSecrets
    }
  };
})();
