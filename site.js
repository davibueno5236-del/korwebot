// Site institucional do KorweBot: versão/download via version.json
// e formulário de ajuda/feedback/denúncia.
(function () {
  "use strict";

  // Atualiza versão e link de download a partir do manifesto.
  // Se fetch falhar (ex.: abrir via file://), ficam os valores do HTML.
  fetch("version.json", { cache: "no-cache" })
    .then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); })
    .then(function (v) {
      if (v.latestVersion) {
        document.querySelectorAll("[data-version]").forEach(function (el) {
          el.textContent = v.latestVersion;
        });
      }
      if (v.downloadUrl) {
        document.querySelectorAll("[data-download]").forEach(function (el) {
          el.setAttribute("href", v.downloadUrl);
        });
      }
      if (v.notes) {
        document.querySelectorAll("[data-notes]").forEach(function (el) {
          el.textContent = " — " + v.notes;
        });
      }
    })
    .catch(function () { /* mantém padrões do HTML */ });

  // Prova social honesta: só elogios reais, autorizados e aprovados.
  // Sem nenhum aprovado, a seção continua escondida.
  (function () {
    var section = document.getElementById("elogios");
    var grid = document.getElementById("elogios-grid");
    var media = document.getElementById("elogios-media");
    if (!section || !grid) return;
    fetch("/api/feedback?public=testimonials", { headers: { "Accept": "application/json" } })
      .then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); })
      .then(function (data) {
        var items = (data && data.testimonials) || [];
        if (!items.length) return;
        var lang = (document.documentElement.lang || "pt").toLowerCase();
        if (data.ratingAverage && data.ratingCount) {
          var avg = String(data.ratingAverage).replace(".", ",");
          media.textContent = lang.indexOf("en") === 0
            ? "Average " + data.ratingAverage + " out of 5 in " + data.ratingCount + " real rating(s) shown below."
            : lang.indexOf("es") === 0
              ? "Promedio de " + avg + " de 5 en " + data.ratingCount + " calificación(es) real(es) mostrada(s) abajo."
              : lang.indexOf("ko") === 0
                ? "아래에 표시된 실제 평가 " + data.ratingCount + "개의 평균은 5점 만점에 " + data.ratingAverage + "점입니다."
                : "Média de " + avg + " de 5 em " + data.ratingCount + " avaliação(ões) real(is) mostrada(s) abaixo.";
        } else {
          media.textContent = "";
        }
        items.forEach(function (item) {
          var card = document.createElement("div");
          card.className = "card";
          if (item.rating) {
            var stars = document.createElement("p");
            stars.textContent = "★★★★★".slice(0, item.rating) + "☆☆☆☆☆".slice(0, 5 - item.rating);
            stars.setAttribute("aria-label", item.rating + "/5");
            card.appendChild(stars);
          }
          var quote = document.createElement("p");
          quote.textContent = "“" + item.text + "”";
          card.appendChild(quote);
          if (item.displayName) {
            var who = document.createElement("p");
            var strong = document.createElement("strong");
            strong.textContent = item.displayName;
            who.appendChild(strong);
            card.appendChild(who);
          }
          grid.appendChild(card);
        });
        section.hidden = false;
      })
      .catch(function () { /* sem elogios aprovados: seção escondida */ });
  })();

  var form = document.getElementById("help-form");
  if (!form || !window.KorweFeedback) return;
  var status = document.getElementById("help-status");
  var copyBtn = document.getElementById("help-copy");
  var lastMessage = "";

  function show(kind, text) {
    status.className = "status show " + kind;
    status.textContent = text;
  }

  var typeSel = document.getElementById("help-type");
  var consentWrap = document.getElementById("help-consent-wrap");
  function syncConsent() {
    if (consentWrap) consentWrap.hidden = !(typeSel && typeSel.value === "feedback");
  }
  if (typeSel) typeSel.addEventListener("change", syncConsent);
  syncConsent();

  copyBtn.addEventListener("click", function () {
    if (!lastMessage) return;
    KorweFeedback.copyText(lastMessage).then(function () {
      show("ok", "Mensagem copiada. Você pode colá-la onde quiser (e-mail, WhatsApp, etc.) para enviar ao desenvolvedor.");
    });
  });

  form.addEventListener("submit", function (ev) {
    ev.preventDefault();
    var type = document.getElementById("help-type").value;
    var text = document.getElementById("help-text").value.trim();
    var contact = document.getElementById("help-contact").value.trim();
    var mode = (form.querySelector('input[name="help-mode"]:checked') || {}).value || "desenvolvedor";
    copyBtn.hidden = true;
    if (!text) { show("err", "Descreva o problema ou a mensagem antes de enviar."); return; }

    if (mode === "agora") {
      if (type !== "dificuldade") {
        show("warn", "A resposta imediata é só para dificuldades. Para bug, feedback ou denúncia, escolha “Enviar para o desenvolvedor”.");
        return;
      }
      show("info", "Resposta automática de ajuda:\n\n" + KorweFeedback.localGuidance(text) +
        "\n\nSe não resolver, envie para o desenvolvedor escolhendo a outra opção.");
      return;
    }

    show("info", "Enviando…");
    var consentEl = document.getElementById("help-publish-consent");
    var nameEl = document.getElementById("help-display-name");
    KorweFeedback.submit({ type: type, text: text, contact: contact,
      publishConsent: type === "feedback" && !!(consentEl && consentEl.checked),
      displayName: nameEl ? nameEl.value.trim() : "",
      source: "site", appVersion: (document.querySelector("[data-version]") || {}).textContent || "web", platform: "web" })
      .then(function (res) {
        lastMessage = res.message;
        if (res.sent) {
          show("ok", "Enviado para o desenvolvedor. Obrigado!" +
            (contact ? " A resposta vai para o contato informado." : ""));
          form.reset();
        } else {
          copyBtn.hidden = false;
          show("warn", "O canal de envio ainda não está ligado neste site, então sua mensagem NÃO foi enviada ainda. " +
            "Ela ficou guardada neste navegador. Toque em “Copiar mensagem” e envie ao desenvolvedor pelo canal que você tiver.");
        }
      });
  });
})();
