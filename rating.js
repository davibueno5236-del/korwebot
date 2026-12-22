// KorweBot — avaliação do site (1.0.54)
// Depois de 5 minutos de uso do site (tempo acumulado entre as
// páginas, contando só com a aba visível), mostra uma notificação
// pedindo avaliação de 1 a 5 estrelas, com comentário opcional.
// Aparece uma vez só por pessoa/navegador: se avaliar ou dispensar,
// nunca mais aparece (guardado no localStorage). A avaliação vai
// pelo mesmo sistema de feedback (POST /api/feedback, tipo
// "avaliacao", com nota e comentário) e chega ao desenvolvedor.
(function () {
  "use strict";
  var DONE_KEY = "korwebot_avaliacao_v1";   // avaliou ou dispensou
  var TIME_KEY = "korwebot_avaliacao_tempo_v1"; // ms acumulados no site
  var LIMIT_MS = 5 * 60 * 1000; // 5 minutos

  function storeGet(key) {
    try { return localStorage.getItem(key); } catch (e) { return null; }
  }
  function storeSet(key, value) {
    try { localStorage.setItem(key, value); } catch (e) {}
  }
  if (storeGet(DONE_KEY)) return; // já avaliou ou dispensou: nunca mais

  var STRINGS = {
    pt: {
      title: "Como você avalia o KorweBot?",
      sub: "Sua avaliação ajuda a melhorar o KorweBot.",
      comment: "Comentário (opcional)",
      placeholder: "Conte o que achou…",
      send: "Enviar avaliação",
      later: "Agora não",
      pick: "Escolha de 1 a 5 estrelas.",
      sending: "Enviando…",
      thanks: "Obrigado pela avaliação!",
      consent: "Autorizo mostrar meu elogio na página inicial",
      consentHint: "Só elogios autorizados e aprovados aparecem. Seu e-mail/contato nunca é mostrado.",
      displayName: "Nome para exibição (opcional)",
      queued: "Avaliação guardada neste aparelho; ela será enviada quando houver conexão.",
      star: function (n) { return n + (n === 1 ? " estrela" : " estrelas"); },
      text: function (n, c) {
        return "Avaliação: " + n + "/5 estrelas" + (c ? "\nComentário: " + c : "\nComentário: (sem comentário)");
      }
    },
    en: {
      title: "How do you rate KorweBot?",
      sub: "Your rating helps improve KorweBot.",
      comment: "Comment (optional)",
      placeholder: "Tell us what you think…",
      send: "Send rating",
      later: "Not now",
      pick: "Pick 1 to 5 stars.",
      sending: "Sending…",
      thanks: "Thanks for your rating!",
      consent: "I allow my praise to be shown on the home page",
      consentHint: "Only authorized and approved praise is shown. Your email/contact is never shown.",
      displayName: "Display name (optional)",
      queued: "Rating saved on this device; it will be sent when there is a connection.",
      star: function (n) { return n + (n === 1 ? " star" : " stars"); },
      text: function (n, c) {
        return "Avaliação: " + n + "/5 estrelas" + (c ? "\nComentário: " + c : "\nComentário: (sem comentário)");
      }
    },
    es: {
      title: "¿Cómo calificas KorweBot?",
      sub: "Tu calificación ayuda a mejorar KorweBot.",
      comment: "Comentario (opcional)",
      placeholder: "Cuéntanos qué te pareció…",
      send: "Enviar calificación",
      later: "Ahora no",
      pick: "Elige de 1 a 5 estrellas.",
      sending: "Enviando…",
      thanks: "¡Gracias por tu calificación!",
      consent: "Autorizo mostrar mi elogio en la página inicial",
      consentHint: "Solo se muestran elogios autorizados y aprobados. Tu correo/contacto nunca se muestra.",
      displayName: "Nombre para mostrar (opcional)",
      queued: "Calificación guardada en este dispositivo; se enviará cuando haya conexión.",
      star: function (n) { return n + (n === 1 ? " estrella" : " estrellas"); },
      text: function (n, c) {
        return "Avaliação: " + n + "/5 estrelas" + (c ? "\nComentário: " + c : "\nComentário: (sem comentário)");
      }
    },
    ko: {
      title: "KorweBot을 어떻게 평가하시나요?",
      sub: "평가해 주시면 KorweBot 개선에 도움이 됩니다.",
      comment: "댓글 (선택 사항)",
      placeholder: "의견을 남겨 주세요…",
      send: "평가 보내기",
      later: "나중에",
      pick: "별 1개에서 5개 중 선택하세요.",
      sending: "보내는 중…",
      thanks: "평가해 주셔서 감사합니다!",
      consent: "홈페이지에 제 칭찬을 표시하는 것을 허용합니다",
      consentHint: "허용되고 승인된 칭찬만 표시됩니다. 이메일/연락처는 절대 표시되지 않습니다.",
      displayName: "표시 이름 (선택 사항)",
      queued: "평가가 이 기기에 저장되었습니다. 연결되면 전송됩니다.",
      star: function (n) { return "별 " + n + "개"; },
      text: function (n, c) {
        return "Avaliação: " + n + "/5 estrelas" + (c ? "\nComentário: " + c : "\nComentário: (sem comentário)");
      }
    }
  };
  function lang() {
    var l = (document.documentElement.lang || navigator.language || "pt").toLowerCase();
    if (l.indexOf("en") === 0) return "en";
    if (l.indexOf("es") === 0) return "es";
    if (l.indexOf("ko") === 0) return "ko";
    return "pt";
  }

  var shown = false;
  function markDone(status) {
    storeSet(DONE_KEY, JSON.stringify({ status: status, at: new Date().toISOString() }));
  }

  function show() {
    if (shown || storeGet(DONE_KEY)) return;
    shown = true;
    var t = STRINGS[lang()];
    var selected = 0;

    var style = document.createElement("style");
    style.textContent =
      ".korwe-rate-backdrop{position:fixed;inset:0;background:rgba(5,2,12,.62);z-index:9998;" +
      "display:flex;align-items:flex-end;justify-content:center;padding:16px;box-sizing:border-box}" +
      "@media(min-width:640px){.korwe-rate-backdrop{align-items:center}}" +
      ".korwe-rate{background:#17102a;color:#f3efff;border:1px solid rgba(168,85,247,.45);border-radius:18px;" +
      "max-width:420px;width:100%;padding:22px;box-sizing:border-box;box-shadow:0 18px 50px rgba(0,0,0,.55);" +
      "font-family:inherit}" +
      ".korwe-rate h2{margin:0 0 6px;font-size:1.25rem}" +
      ".korwe-rate p{margin:0 0 14px;color:#c9bce8}" +
      ".korwe-rate-stars{display:flex;gap:6px;margin:0 0 14px}" +
      ".korwe-rate-stars button{background:none;border:0;cursor:pointer;font-size:2.1rem;line-height:1;" +
      "color:#4b3a75;padding:2px 4px}" +
      ".korwe-rate-stars button.on{color:#facc15}" +
      ".korwe-rate label{display:block;font-weight:700;margin-bottom:6px}" +
      ".korwe-rate textarea{width:100%;box-sizing:border-box;background:#0d0720;color:#f3efff;" +
      "border:1px solid rgba(168,85,247,.4);border-radius:12px;padding:.7rem .9rem;font:inherit;" +
      "min-height:76px;resize:vertical}" +
      ".korwe-rate-actions{display:flex;gap:10px;flex-wrap:wrap;margin-top:16px}" +
      ".korwe-rate-actions button{cursor:pointer;border-radius:999px;padding:.65rem 1.2rem;font:inherit;font-weight:700}" +
      ".korwe-rate-send{background:#9333ea;color:#fff;border:1px solid #9333ea}" +
      ".korwe-rate-send[disabled]{opacity:.45;cursor:default}" +
      ".korwe-rate-later{background:transparent;color:#c9bce8;border:1px solid rgba(168,85,247,.45)}" +
      ".korwe-rate-status{margin-top:12px;color:#c9bce8;min-height:1.2em}" +
      ".korwe-rate-consent{display:flex;gap:8px;align-items:flex-start;margin-top:14px;font-weight:400;cursor:pointer}" +
      ".korwe-rate-consent input{margin-top:3px}" +
      ".korwe-rate-hint{font-size:.85rem;color:#c9bce8;margin:4px 0 0 26px}" +
      ".korwe-rate-name{width:100%;box-sizing:border-box;background:#0d0720;color:#f3efff;border:1px solid rgba(168,85,247,.4);border-radius:12px;padding:.6rem .9rem;font:inherit;margin-top:10px}";
    document.head.appendChild(style);

    var backdrop = document.createElement("div");
    backdrop.className = "korwe-rate-backdrop";
    var box = document.createElement("div");
    box.className = "korwe-rate";
    box.setAttribute("role", "dialog");
    box.setAttribute("aria-modal", "true");
    box.setAttribute("aria-label", t.title);

    var h = document.createElement("h2"); h.textContent = t.title;
    var sub = document.createElement("p"); sub.textContent = t.sub;
    box.appendChild(h); box.appendChild(sub);

    var stars = document.createElement("div");
    stars.className = "korwe-rate-stars";
    var starBtns = [];
    function paint(upto) {
      starBtns.forEach(function (b, i) {
        b.className = i < upto ? "on" : "";
        b.setAttribute("aria-pressed", i + 1 === selected ? "true" : "false");
      });
    }
    for (var n = 1; n <= 5; n++) {
      (function (value) {
        var b = document.createElement("button");
        b.type = "button";
        b.textContent = "★";
        b.setAttribute("aria-label", t.star(value));
        b.addEventListener("click", function () {
          selected = value; paint(selected);
          sendBtn.disabled = false; status.textContent = "";
        });
        b.addEventListener("mouseenter", function () { paint(value); });
        b.addEventListener("mouseleave", function () { paint(selected); });
        b.addEventListener("focus", function () { paint(value); });
        b.addEventListener("blur", function () { paint(selected); });
        starBtns.push(b); stars.appendChild(b);
      })(n);
    }
    box.appendChild(stars);

    var label = document.createElement("label");
    label.textContent = t.comment;
    label.htmlFor = "korwe-rate-comment";
    var comment = document.createElement("textarea");
    comment.id = "korwe-rate-comment";
    comment.maxLength = 2000;
    comment.placeholder = t.placeholder;
    box.appendChild(label); box.appendChild(comment);

    var consentLabel = document.createElement("label");
    consentLabel.className = "korwe-rate-consent";
    var consent = document.createElement("input");
    consent.type = "checkbox"; consent.checked = false;
    consent.id = "korwe-rate-consent";
    var consentText = document.createElement("span");
    consentText.textContent = t.consent;
    consentLabel.appendChild(consent); consentLabel.appendChild(consentText);
    box.appendChild(consentLabel);
    var consentHint = document.createElement("p");
    consentHint.className = "korwe-rate-hint";
    consentHint.textContent = t.consentHint;
    box.appendChild(consentHint);
    var displayName = document.createElement("input");
    displayName.type = "text"; displayName.maxLength = 40;
    displayName.className = "korwe-rate-name";
    displayName.placeholder = t.displayName;
    displayName.setAttribute("aria-label", t.displayName);
    displayName.hidden = true;
    box.appendChild(displayName);
    consent.addEventListener("change", function () {
      displayName.hidden = !consent.checked;
    });

    var actions = document.createElement("div");
    actions.className = "korwe-rate-actions";
    var sendBtn = document.createElement("button");
    sendBtn.type = "button";
    sendBtn.className = "korwe-rate-send";
    sendBtn.textContent = t.send;
    sendBtn.disabled = true;
    var laterBtn = document.createElement("button");
    laterBtn.type = "button";
    laterBtn.className = "korwe-rate-later";
    laterBtn.textContent = t.later;
    actions.appendChild(sendBtn); actions.appendChild(laterBtn);
    box.appendChild(actions);

    var status = document.createElement("div");
    status.className = "korwe-rate-status";
    status.setAttribute("role", "status");
    status.setAttribute("aria-live", "polite");
    status.textContent = t.pick;
    box.appendChild(status);

    function close() {
      if (backdrop.parentNode) backdrop.parentNode.removeChild(backdrop);
    }
    function dismiss() { markDone("dispensada"); close(); }
    laterBtn.addEventListener("click", dismiss);
    backdrop.addEventListener("click", function (ev) {
      if (ev.target === backdrop) dismiss();
    });
    document.addEventListener("keydown", function onKey(ev) {
      if (ev.key === "Escape" && backdrop.parentNode) {
        document.removeEventListener("keydown", onKey);
        dismiss();
      }
    });

    sendBtn.addEventListener("click", function () {
      if (!selected) { status.textContent = t.pick; return; }
      sendBtn.disabled = true; laterBtn.disabled = true;
      status.textContent = t.sending;
      var versionEl = document.querySelector("[data-version]");
      var payload = {
        type: "avaliacao",
        category: selected + "-estrelas",
        rating: selected,
        text: t.text(selected, comment.value.trim()),
        contact: "",
        publishConsent: consent.checked && selected >= 4,
        displayName: consent.checked ? displayName.value.trim().slice(0, 40) : "",
        source: location.pathname.indexOf("app.html") >= 0 ? "web-app" : "site",
        appVersion: versionEl ? versionEl.textContent.trim() : "1.0.65",
        platform: "web"
      };
      function done(sent) {
        markDone("avaliada");
        status.textContent = sent ? t.thanks : t.queued;
        setTimeout(close, 1800);
      }
      if (window.KorweFeedback && window.KorweFeedback.submit) {
        window.KorweFeedback.submit(payload).then(function (r) {
          done(!!(r && r.sent));
        }).catch(function () { done(false); });
      } else {
        // Sem feedback.js na página: envia direto ao mesmo endpoint.
        var url = (window.KORWE_CONFIG && window.KORWE_CONFIG.feedbackEndpoint) ||
          "/api/feedback";
        fetch(url, {
          method: "POST",
          headers: { "Content-Type": "application/json", "Accept": "application/json" },
          body: JSON.stringify({
            subject: "KorweBot — Avaliação (" + payload.source + ")",
            type: payload.type, category: payload.category, rating: payload.rating,
            text: payload.text, contact: "", publishConsent: payload.publishConsent,
            displayName: payload.displayName, source: payload.source,
            createdAt: new Date().toISOString(), app: "KorweBot",
            appVersion: payload.appVersion, platform: "web",
            userAgent: navigator.userAgent
          })
        }).then(function (r) { done(r.ok); }).catch(function () { done(false); });
      }
    });

    backdrop.appendChild(box);
    document.body.appendChild(backdrop);
    if (starBtns[4]) starBtns[4].focus();
  }

  // Conta o tempo no site (acumulado entre páginas, só aba visível).
  var accumulated = parseInt(storeGet(TIME_KEY) || "0", 10) || 0;
  if (accumulated >= LIMIT_MS) { show(); return; }
  var last = Date.now();
  var timer = setInterval(function () {
    var now = Date.now();
    if (!document.hidden) {
      accumulated += now - last;
      storeSet(TIME_KEY, String(accumulated));
      if (accumulated >= LIMIT_MS) {
        clearInterval(timer);
        show();
      }
    }
    last = now;
  }, 1000);
})();
