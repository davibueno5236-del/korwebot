/* KorweBot — atendente da loja (widget incorporável).
   Uso no site da loja, antes de </body>:
   <script src="https://korwebot.pages.dev/loja-widget.js" data-loja="CODIGO" defer></script>
   Responde só com as informações cadastradas pela loja; o que não
   está cadastrado passa para o WhatsApp da loja. */
(function () {
  "use strict";
  var script = document.currentScript;
  var token = script && script.getAttribute("data-loja");
  if (!token || document.getElementById("korwe-loja-btn")) return;
  var css = document.createElement("style");
  css.textContent =
    "#korwe-loja-btn{position:fixed;right:16px;bottom:16px;z-index:99999;background:#0b3d66;color:#fff;" +
    "border:2px solid #59d7ff;border-radius:999px;padding:12px 18px;font:600 15px Arial,sans-serif;cursor:pointer;box-shadow:0 4px 18px rgba(0,0,0,.35)}" +
    "#korwe-loja-box{position:fixed;right:16px;bottom:76px;z-index:99999;width:min(340px,calc(100vw - 32px));" +
    "background:#fff;color:#14202e;border-radius:16px;box-shadow:0 8px 32px rgba(0,0,0,.35);font:15px Arial,sans-serif;overflow:hidden}" +
    "#korwe-loja-box header{background:#0b3d66;color:#fff;padding:12px 14px;font-weight:700}" +
    "#korwe-loja-msgs{max-height:300px;overflow:auto;padding:12px;display:flex;flex-direction:column;gap:8px}" +
    ".korwe-loja-msg{padding:8px 11px;border-radius:12px;max-width:88%;line-height:1.4}" +
    ".korwe-loja-eu{align-self:flex-end;background:#d9efff}.korwe-loja-ela{align-self:flex-start;background:#eef2f6}" +
    "#korwe-loja-form{display:flex;gap:6px;padding:10px;border-top:1px solid #dde5ec}" +
    "#korwe-loja-input{flex:1;padding:10px;border:1px solid #b9c9d6;border-radius:10px;font-size:15px}" +
    "#korwe-loja-form button{background:#0b3d66;color:#fff;border:0;border-radius:10px;padding:10px 14px;cursor:pointer}" +
    ".korwe-loja-wa{display:inline-block;margin-top:6px;background:#128c4a;color:#fff!important;padding:8px 12px;border-radius:10px;text-decoration:none;font-weight:700}";
  document.head.appendChild(css);
  var btn = document.createElement("button");
  btn.id = "korwe-loja-btn"; btn.type = "button"; btn.textContent = "Perguntar à loja";
  var box = document.createElement("div");
  box.id = "korwe-loja-box"; box.hidden = true;
  box.innerHTML = "<header>Atendente da loja</header>" +
    '<div id="korwe-loja-msgs"><div class="korwe-loja-msg korwe-loja-ela">' +
    "Olá! Pergunte sobre uma peça, preço, pagamento ou entrega. " +
    "Se eu não tiver a informação, passo você para o WhatsApp da loja.</div></div>" +
    '<form id="korwe-loja-form"><input id="korwe-loja-input" placeholder="Escreva sua pergunta" autocomplete="off">' +
    "<button type=\"submit\">Enviar</button></form>";
  document.body.appendChild(btn); document.body.appendChild(box);
  btn.addEventListener("click", function () {
    box.hidden = !box.hidden;
    if (!box.hidden) document.getElementById("korwe-loja-input").focus();
  });
  function add(text, mine, whatsapp) {
    var msgs = document.getElementById("korwe-loja-msgs");
    var d = document.createElement("div");
    d.className = "korwe-loja-msg " + (mine ? "korwe-loja-eu" : "korwe-loja-ela");
    d.textContent = text;
    if (whatsapp) {
      var a = document.createElement("a");
      a.className = "korwe-loja-wa"; a.href = whatsapp; a.target = "_blank"; a.rel = "noopener";
      a.textContent = "Falar no WhatsApp da loja";
      d.appendChild(document.createElement("br")); d.appendChild(a);
    }
    msgs.appendChild(d); msgs.scrollTop = msgs.scrollHeight;
  }
  document.getElementById("korwe-loja-form").addEventListener("submit", function (e) {
    e.preventDefault();
    var input = document.getElementById("korwe-loja-input");
    var q = input.value.trim(); if (!q) return;
    input.value = ""; add(q, true);
    fetch("https://korwebot.pages.dev/api/juliana", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "shop-ask", shopToken: token, question: q })
    }).then(function (r) { return r.json(); }).then(function (j) {
      if (j && j.success) add(j.answer, false, j.escalate ? j.whatsapp : "");
      else add("Não consegui responder agora. Tente de novo em instantes.");
    }).catch(function () { add("Sem conexão agora. Tente de novo em instantes."); });
  });
})();
