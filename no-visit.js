// KorweBot — exclusão do registro de visitas/downloads (1.0.54)
// Contas da equipe/desenvolvimento não entram nos avisos de
// visitas/downloads. Os e-mails NÃO ficam em texto puro no site:
// só hashes SHA-256 (com prefixo) são comparados localmente.
// Quando uma conta excluída é detectada neste navegador (sessão ou
// conta salva da versão web), gravamos um cookie genérico
// korwe_no_visit=1; o servidor (_worker.js) ignora visita/download
// de quem traz esse cookie. O cookie não contém e-mail nenhum.
(function () {
  "use strict";
  var EXCLUDED_HASHES = ["d19e1dba158fb12b196c14ef437fef331e3327672b4dcee6876a9bf4ccafd169", "f37ca4e04f12fbceb68df91b01d26bfea4f354f4a6c1f25ee516ec2e8b406b8a", "16d401a0b9ace07d83516999aeffcfb58c3d99413639f24fcd95ff177062bb6a"];
  function normalize(email) {
    return String(email || "").replace(/\s+/g, "").toLowerCase();
  }
  function markExcluded() {
    try { localStorage.setItem("korwe_no_visit", "1"); } catch (e) {}
    var secure = location.protocol === "https:" ? "; Secure" : "";
    document.cookie = "korwe_no_visit=1; Path=/; Max-Age=31536000; SameSite=Lax" + secure;
  }
  function isMarked() {
    try { if (localStorage.getItem("korwe_no_visit") === "1") return true; } catch (e) {}
    return /(?:^|;\s*)korwe_no_visit=1(?:;|$)/.test(document.cookie || "");
  }
  function checkEmail(email) {
    var normalized = normalize(email);
    if (!normalized || normalized.indexOf("@") < 0) return Promise.resolve(false);
    if (!(window.crypto && crypto.subtle && window.TextEncoder)) return Promise.resolve(false);
    return crypto.subtle.digest("SHA-256", new TextEncoder().encode("korwe-no-visit:" + normalized))
      .then(function (buf) {
        var hex = Array.from(new Uint8Array(buf)).map(function (b) {
          return b.toString(16).padStart(2, "0");
        }).join("");
        if (EXCLUDED_HASHES.indexOf(hex) >= 0) { markExcluded(); return true; }
        return false;
      }).catch(function () { return false; });
  }
  function collectEmails() {
    var emails = [];
    try {
      var store = JSON.parse(localStorage.getItem("korwebot_web_v1") || "null");
      if (store && typeof store === "object") {
        if (store.session && store.session.email) emails.push(store.session.email);
        if (store.accounts && typeof store.accounts === "object") {
          Object.keys(store.accounts).forEach(function (key) {
            emails.push(key);
            var acc = store.accounts[key];
            if (acc && acc.email) emails.push(acc.email);
            var gmail = acc && acc.profile && acc.profile.settings && acc.profile.settings.gmailAppEmail;
            if (gmail) emails.push(gmail);
          });
        }
        var guestGmail = store.guest && store.guest.settings && store.guest.settings.gmailAppEmail;
        if (guestGmail) emails.push(guestGmail);
      }
    } catch (e) {}
    return emails;
  }
  function checkStoredAccounts() {
    if (isMarked()) { markExcluded(); return Promise.resolve(true); }
    var emails = collectEmails();
    var chain = Promise.resolve(false);
    emails.forEach(function (email) {
      chain = chain.then(function (found) { return found ? true : checkEmail(email); });
    });
    return chain;
  }
  window.KorweNoVisit = { checkEmail: checkEmail, checkStoredAccounts: checkStoredAccounts, markExcluded: markExcluded };
  checkStoredAccounts();
})();
