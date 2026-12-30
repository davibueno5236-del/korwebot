// Painel Família — SÓ na conta verificada do Davi (flag posta pelo
// webapp após autorização do servidor; visitante/outro usuário/e-mail
// digitado nunca veem). Não muda versão pública nem a da Juliana.
(function(){
"use strict";
var montado=false;
// Pedido do Davi (2026-12-19): painel da família SÓ na janela
// principal. Nas janelas separadas (app.html?janela=...&tech=1, ex.:
// mapa, Funções, Biblioteca) ele NÃO aparece de jeito nenhum: nem
// lista, nem notificação, nem cadastro. Se a principal fechar, o
// painel não é promovido para uma separada; volta quando a
// principal abrir de novo.
function janelaSeparada(){
  try{
    var p=new URLSearchParams(location.search);
    if(p.get("janela"))return true;
    if(document.body&&document.body.classList.contains("tech-child"))return true;
  }catch(e){}
  return false;
}
function css(){
  // Visual dele no site: profissional com toque levemente futurista
  // (painel azul limpo, brilho discreto, linhas técnicas leves),
  // ZERO animação, nada se mexendo sozinho, leve no notebook de 4 GB.
  // Botões todos visíveis e letras grandes.
  var s=document.createElement("style");
  s.textContent=
  "#familia-painel{position:fixed;right:12px;bottom:12px;width:380px;max-width:94vw;max-height:84vh;overflow:auto;color:#eaf4ff;border:1px solid rgba(96,200,255,.75);border-radius:16px;padding:16px;z-index:99999;font-size:18px;line-height:1.4;background:linear-gradient(160deg,rgba(7,26,48,.97),rgba(4,16,32,.97));box-shadow:0 0 0 1px rgba(30,110,190,.35),0 0 22px rgba(40,150,255,.28),0 14px 34px rgba(0,0,0,.55)}"+
  "#familia-painel *,#fam-notificacoes *{animation:none!important;transition:none!important}"+
  "#familia-painel h2{margin:2px 0 8px;font-size:26px;letter-spacing:.4px;color:#bfe6ff;text-shadow:0 0 10px rgba(80,190,255,.45)}"+
  "#familia-painel small{color:#9fc6e8;font-size:14px}"+
  "#familia-painel label{font-weight:600;color:#cfeaff}"+
  "#familia-painel input{width:100%;font-size:18px;padding:11px;margin:6px 0 12px;border-radius:10px;border:1px solid rgba(96,200,255,.65);background:rgba(8,30,54,.92);color:#f2faff;box-sizing:border-box}"+
  "#familia-painel input:focus{outline:2px solid #57c8ff;outline-offset:1px}"+
  "#familia-painel button,.fam-notificacao button{font-size:17px;font-weight:600;padding:11px 15px;margin:4px;border-radius:10px;border:1px solid rgba(120,215,255,.55);background:linear-gradient(180deg,#1668b8,#0f4f92);color:#fff;cursor:pointer;min-height:48px}"+
  "#familia-painel.fam-min{width:auto;padding:8px}"+
  "#familia-painel.fam-min #familia-raiz,#familia-painel.fam-min #familia-arrastar{display:none}"+
  "#familia-painel .fam-topo{display:flex;flex-wrap:wrap;align-items:center;gap:6px;border-bottom:1px solid rgba(96,200,255,.35);padding-bottom:10px;margin-bottom:10px}"+
  "#familia-painel .fam-topo b{font-size:22px;color:#bfe6ff;margin-right:auto;letter-spacing:.3px}"+
  "#familia-painel #fam-eu{background:rgba(20,70,120,.35);border:1px solid rgba(96,200,255,.35);border-radius:12px;padding:10px 12px}"+
  "#familia-painel .fam-contato-linha{display:flex;flex-wrap:wrap;gap:6px;align-items:stretch;margin:8px 0}"+
  "#familia-painel .fam-contato{flex:1 1 180px;display:block;width:auto;text-align:left;font-size:21px;padding:14px;background:rgba(16,58,102,.65)}"+
  "#familia-painel .fam-nomes,#familia-painel .fam-sons{margin-top:14px;border-top:1px solid rgba(96,200,255,.3);padding-top:12px}"+
  "#familia-painel #fam-msgs{max-height:300px;overflow:auto;margin:10px 0;padding:8px;background:rgba(3,14,28,.55);border:1px solid rgba(96,200,255,.3);border-radius:14px}"+
  "#familia-painel .fam-msg{background:rgba(18,54,94,.85);border:1px solid rgba(96,200,255,.35);border-radius:14px;border-bottom-left-radius:4px;padding:9px 11px;margin:7px 0;max-width:88%;direction:ltr;text-align:left;word-wrap:break-word}"+
  "#familia-painel .fam-msg.minha{background:rgba(10,84,62,.85);border-color:rgba(90,230,170,.45);margin-left:auto;border-bottom-left-radius:14px;border-bottom-right-radius:4px;text-align:left}"+
  "#familia-painel .fam-msg span{opacity:.72;font-size:14px}"+
  "#familia-painel .fam-msg .fam-texto{direction:ltr;unicode-bidi:normal}"+
  "#familia-painel .fam-apagar{background:rgba(70,20,28,.85);border-color:rgba(255,140,140,.5);font-size:15px;padding:8px 12px;min-height:42px}"+
  "#familia-painel .fam-enviar{display:flex;flex-wrap:wrap;gap:6px}#familia-painel .fam-enviar input{flex:1 1 150px;margin:0;direction:ltr;text-align:left}"+
  "#familia-painel #fam-remoto{width:100%;border-radius:12px;background:#000;border:1px solid rgba(96,200,255,.5)}"+
  "#familia-painel #fam-local{width:120px;border-radius:12px;background:#000;border:1px solid rgba(96,200,255,.5)}"+
  "#familia-painel #fam-chamada{background:rgba(10,38,70,.6);border:1px solid rgba(96,200,255,.4);border-radius:14px;padding:12px;margin:10px 0}"+
  "#familia-painel #fam-chamada-texto{font-size:21px;font-weight:700;color:#dff2ff}"+
  ".fam-notificacao{background:linear-gradient(160deg,rgba(7,26,48,.98),rgba(4,16,32,.98))!important;color:#eaf4ff!important;border:1px solid rgba(96,200,255,.75)!important;border-left:6px solid #57c8ff!important;box-shadow:0 0 18px rgba(40,150,255,.3),0 12px 30px rgba(0,0,0,.55)!important}"+
  ".fam-notificacao input{font-size:17px;padding:10px;border-radius:10px;border:1px solid rgba(96,200,255,.65);background:rgba(8,30,54,.95);color:#f2faff;box-sizing:border-box}";
  document.head.appendChild(s);
}

// Painel do Voxcall móvel (pedido do Davi): arrastar pela barra
// de cima para qualquer lugar, posição salva neste navegador e
// restaurada ao recarregar, sem sair da tela.
function tornarMovel(d){
  var chave="korwe.panelPos.voxcall";
  function aplicar(x,y){
    var w=d.offsetWidth||380;
    x=Math.max(0,Math.min(window.innerWidth-Math.min(w,120),x));
    y=Math.max(0,Math.min(window.innerHeight-48,y));
    d.style.left=x+"px";d.style.top=y+"px";
    d.style.right="auto";d.style.bottom="auto";
  }
  try{
    var salvo=JSON.parse(localStorage.getItem(chave)||"null");
    if(salvo&&isFinite(salvo.x)&&isFinite(salvo.y))aplicar(salvo.x,salvo.y);
  }catch(e){}
  var barra=d.querySelector("#familia-arrastar");
  if(!barra)return;
  barra.addEventListener("pointerdown",function(ev){
    ev.preventDefault();
    var r=d.getBoundingClientRect();
    var dx=ev.clientX-r.left,dy=ev.clientY-r.top;
    barra.style.cursor="grabbing";
    function mover(e){aplicar(e.clientX-dx,e.clientY-dy);}
    function soltar(){
      document.removeEventListener("pointermove",mover);
      document.removeEventListener("pointerup",soltar);
      barra.style.cursor="grab";
      var r2=d.getBoundingClientRect();
      try{localStorage.setItem(chave,
        JSON.stringify({x:Math.round(r2.left),y:Math.round(r2.top)}));}catch(e){}
    }
    document.addEventListener("pointermove",mover);
    document.addEventListener("pointerup",soltar);
  });
  window.addEventListener("resize",function(){
    if(d.style.left){var r=d.getBoundingClientRect();aplicar(r.left,r.top);}
  });
}
function tentar(){
  // 1.0.360 (ordem do Davi): Voxcall fora do modo simples — só
  // aparece no Modo Tecnologia. Fora dele o painel é removido
  // de verdade (não escondido atrás de gesto).
  var noTech=document.body&&document.body.classList.contains("tech");
  if(!noTech){
    var velho=document.getElementById("familia-painel");
    if(velho)velho.remove();
    montado=false;return;
  }
  if(montado)return;
  if(janelaSeparada())return; // família só na janela principal
  if(window.__familiaDavi!==true)return; // só conta verificada do Davi
  montado=true;css();
  var d=document.createElement("div");d.id="familia-painel";
  // 1.0.245: Voxcall fechado por padrão (botãozinho no canto);
  // abre no clique e sozinho quando chega chamada.
  d.className="fam-min";
  d.innerHTML='<button type="button" id="familia-toggle" '+
    'title="Abrir/fechar o painel do Voxcall">Voxcall</button>'+
    '<div id="familia-arrastar" title="Segure e arraste para mover o painel do Voxcall" '+
    'style="cursor:grab;font-size:14px;opacity:.8;padding:2px 0 8px;user-select:none">⠿ arrastar painel</div>'+
    '<div id="familia-raiz"></div>';
  d.querySelector("#familia-toggle").addEventListener("click",function(){
    d.classList.toggle("fam-min");
  });
  setInterval(function(){
    var c=document.getElementById("fam-chamada");
    if(c&&c.style.display!=="none")d.classList.remove("fam-min");
  },1000);
  document.body.appendChild(d);
  tornarMovel(d);
  window.FAMILIA_MODO="davi";
  if(!window.__familiaCoreCarregado){window.__familiaCoreCarregado=true;var sc=document.createElement("script");sc.src="familia-core.js?v=20261226g";document.body.appendChild(sc);}
}
setInterval(tentar,1500);tentar();
})();
