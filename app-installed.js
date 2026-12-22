// Esconde a opção de baixar o app Android quando ele já está instalado.
//
// Como a detecção funciona (melhor aproximação possível na web):
// 1. navigator.getInstalledRelatedApps() (Chrome no Android): o site
//    declara o app em manifest.webmanifest (related_applications,
//    com.korwe.bot) e a ligação é verificada por
//    /.well-known/assetlinks.json + asset_statements no app (1.0.32+).
//    Só funciona depois que o site com esses arquivos for publicado e
//    com o app 1.0.32+ instalado; navegadores sem essa API não detectam.
// 2. Se a página foi aberta a partir do próprio app
//    (referrer android-app://com.korwe.bot), também esconde.
// 3. Alternativa manual: tocar em "abrir o KorweBot" (korwebot://open);
//    se a página ficar oculta (o app abriu), guardamos isso neste
//    navegador e escondemos o download nas próximas visitas.
// Quem não tem o app continua vendo o download normalmente.
(function () {
  "use strict";
  var KEY = "korwe_app_installed";

  function apply(installed) {
    if (!installed) return;
    document.querySelectorAll("[data-android-download]").forEach(function (el) {
      el.hidden = true;
    });
    document.querySelectorAll("[data-app-installed]").forEach(function (el) {
      el.hidden = false;
    });
  }

  function remember() {
    try { localStorage.setItem(KEY, "1"); } catch (e) { /* sem armazenamento */ }
    apply(true);
  }

  // 2. Aberto a partir do app.
  if ((document.referrer || "").indexOf("android-app://com.korwe.bot") === 0) {
    remember();
    return;
  }
  // 3. Já confirmou antes neste navegador.
  try {
    if (localStorage.getItem(KEY) === "1") { apply(true); return; }
  } catch (e) { /* segue para a detecção */ }

  // 1. Detecção oficial do Chrome/Android.
  if (navigator.getInstalledRelatedApps) {
    navigator.getInstalledRelatedApps()
      .then(function (apps) {
        var found = (apps || []).some(function (a) { return a.id === "com.korwe.bot"; });
        if (found) remember();
      })
      .catch(function () { /* sem detecção: mantém o download visível */ });
  }

  // 3. Toque manual em "abrir o app": se a página sumir, o app abriu.
  document.querySelectorAll("[data-open-app]").forEach(function (el) {
    el.addEventListener("click", function () {
      var timer = setTimeout(function () {
        document.removeEventListener("visibilitychange", onVis);
      }, 2500);
      function onVis() {
        if (document.hidden) {
          clearTimeout(timer);
          document.removeEventListener("visibilitychange", onVis);
          remember();
        }
      }
      document.addEventListener("visibilitychange", onVis);
    });
  });
})();
