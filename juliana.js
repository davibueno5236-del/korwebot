"use strict";
const $ = (id) => document.getElementById(id);
let data = null;
function esc(t){return String(t||"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]))}
async function api(action, extra){
  const idToken = window.KorweCloud ? await KorweCloud.idToken().catch(()=>null) : null;
  const r = await fetch("/api/juliana",{method:"POST",headers:{"Content-Type":"application/json"},
    body:JSON.stringify({action,idToken,...(extra||{})})});
  const j = await r.json().catch(()=>null);
  if(!j) throw new Error("sem resposta do servidor");
  return j;
}
async function copyText(t, el){
  try{ await navigator.clipboard.writeText(t); el.textContent="Copiado."; }
  catch{ el.textContent="Não consegui copiar sozinho: selecione o texto e copie."; }
}
function pieceRow(p){
  const d=document.createElement("div"); d.className="peca";
  d.innerHTML=`<label>Nome da peça <input data-k="name" maxlength="80" value="${esc(p.name)}"></label>
  <label>Preço <input data-k="price" maxlength="40" value="${esc(p.price)}" placeholder="Ex.: R$ 189,90"></label>
  <label>Material <input data-k="material" maxlength="120" value="${esc(p.material)}"></label>
  <label>Tamanho <input data-k="size" maxlength="80" value="${esc(p.size)}"></label>
  <label>Descrição <textarea data-k="desc" rows="2">${esc(p.desc)}</textarea></label>
  <button type="button" data-del>Remover peça</button>`;
  d.querySelector("[data-del]").onclick=()=>d.remove();
  return d;
}
function readPieces(){
  return [...$("pecas").querySelectorAll(".peca")].map(d=>{
    const o={}; d.querySelectorAll("[data-k]").forEach(i=>o[i.dataset.k]=i.value.trim()); return o;
  }).filter(p=>p.name);
}
function collect(secret){
  return { store:{ name:$("loja-nome").value.trim(), whatsapp:$("loja-whats").value.trim(),
      payment:$("loja-pagamento").value.trim(), delivery:$("loja-entrega").value.trim(),
      hours:$("loja-horario").value.trim(), pieces:readPieces() },
    clients:data?data.clients:[],
    lamps:{ region:$("lamp-regiao").value, clientId:$("lamp-client").value.trim(),
      secret:secret||"", salaId:$("lamp-sala").value.trim(), cozinhaId:$("lamp-cozinha").value.trim() } };
}
async function save(secret, estadoEl){
  const j = await api("save",{data:collect(secret)});
  if(!j.success) throw new Error(j.error||"não salvou");
  data=j.data; renderWidget();
  if(estadoEl) estadoEl.textContent="Salvo na sua conta.";
  return j;
}
function renderWidget(){
  const token=data&&data.shopToken;
  $("widget-codigo").value = token
    ? `<script src="https://korwebot.pages.dev/loja-widget.js" data-loja="${token}" defer><\/script>`
    : "Salve a loja uma vez para gerar o código.";
}
function renderClients(){
  const today=new Date().toISOString().slice(0,10);
  const list=(data&&data.clients)||[];
  const due=list.filter(c=>c.status==="aguardando"&&c.remindAt&&c.remindAt<=today);
  const row=(c,hot)=>{
    const d=document.createElement("div"); d.className="cliente"+(hot?" vencido":"");
    const phone=String(c.phone||"").replace(/\D/g,"");
    const msg=`Olá, ${c.name}! Aqui é da loja. Você tinha pedido orçamento${c.piece?` da peça ${c.piece}`:""}. Quer que eu te passe os detalhes?`;
    d.innerHTML=`<strong>${esc(c.name)}</strong> — ${esc(c.piece||"orçamento")}<br>
      Pediu em ${esc(c.date||"-")} · chamar em ${esc(c.remindAt||"-")} · ${esc(c.status)}
      <div class="linha">
      ${phone?`<a class="botao secundario" target="_blank" rel="noopener" href="https://wa.me/${phone}?text=${encodeURIComponent(msg)}">Abrir WhatsApp com texto pronto</a>`:"<span class='alerta'>Sem WhatsApp cadastrado.</span>"}
      <select data-status>${["aguardando","respondeu","fechou","desistiu"].map(s=>`<option ${s===c.status?"selected":""}>${s}</option>`).join("")}</select>
      <button type="button" data-del>Excluir</button></div>`;
    d.querySelector("[data-status]").onchange=async e=>{c.status=e.target.value;
      try{await save("",$("cli-estado"));renderClients();}catch(err){$("cli-estado").textContent=err.message;}};
    d.querySelector("[data-del]").onclick=async()=>{data.clients=data.clients.filter(x=>x!==c);
      try{await save("",$("cli-estado"));renderClients();}catch(err){$("cli-estado").textContent=err.message;}};
    return d;
  };
  $("cli-vencidas").innerHTML=due.length?"":"<p class='ajuda'>Ninguém para chamar hoje.</p>";
  due.forEach(c=>$("cli-vencidas").appendChild(row(c,true)));
  $("cli-lista").innerHTML=list.length?"":"<p class='ajuda'>Nenhuma cliente registrada ainda.</p>";
  list.forEach(c=>$("cli-lista").appendChild(row(c,false)));
}
function dictate(input, estadoEl){
  const SR=window.SpeechRecognition||window.webkitSpeechRecognition;
  if(!SR){ estadoEl.textContent="Este navegador não ouve ditado aqui. Escreva o texto."; return; }
  const rec=new SR(); rec.lang="pt-BR"; rec.interimResults=false;
  estadoEl.textContent="Ouvindo… fale agora.";
  rec.onresult=e=>{ const t=e.results[0][0].transcript;
    input.value=(input.value?input.value+" ":"")+t; estadoEl.textContent="Ouvi: "+t; };
  rec.onerror=()=>{ estadoEl.textContent="Não consegui ouvir. Confira a permissão do microfone ou escreva."; };
  rec.start();
}
// Parser do comando das lâmpadas (puro, testável).
function parseLampCommand(text){
  const q=String(text||"").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g,"");
  const room=q.includes("cozinha")?"cozinha":"sala";
  const color=["vermelho","verde","azul","amarelo","rosa","roxo","laranja","branco"].find(c=>q.includes(c));
  const bright=q.match(/brilho\D{0,12}(\d{1,3})/);
  if(bright) return {room,command:"brightness",value:Math.min(100,Number(bright[1]))};
  if(color) return {room,command:"color",color};
  if(/(apaga|desliga|desligar|apagar)/.test(q)) return {room,command:"off"};
  if(/(acende|liga|ligar|acender)/.test(q)) return {room,command:"on"};
  return null;
}
window.__korweParseLampCommand=parseLampCommand;
async function sendLamp(cmd){
  const el=$("lamp-estado");
  if(!cmd){ el.textContent="Não entendi. Diga por exemplo: acende a sala, apaga a cozinha, sala azul, cozinha brilho 50."; return; }
  el.textContent="Enviando comando…";
  try{
    const j=await api("lamp",cmd);
    el.textContent=j.success
      ? `Pronto: ${cmd.room} — comando confirmado pela lâmpada.`
      : (j.error||"A lâmpada não confirmou o comando.");
  }catch(e){ el.textContent="Falhou: "+e.message; }
}
function bind(){
  $("peca-add").onclick=()=>$("pecas").appendChild(pieceRow({}));
  $("loja-salvar").onclick=async()=>{ try{await save("",$("loja-estado"));}
    catch(e){$("loja-estado").textContent="Não salvou: "+e.message;} };
  $("widget-copiar").onclick=()=>copyText($("widget-codigo").value,$("loja-estado"));
  $("teste-enviar").onclick=async()=>{
    const el=$("teste-resposta"); el.textContent="Perguntando…";
    try{
      if(!data||!data.shopToken) await save("",$("loja-estado"));
      const r=await fetch("/api/juliana",{method:"POST",headers:{"Content-Type":"application/json"},
        body:JSON.stringify({action:"shop-ask",shopToken:data.shopToken,question:$("teste-pergunta").value})});
      const j=await r.json();
      el.textContent=j.success?j.answer+(j.escalate?" (passaria para o seu WhatsApp)":""):(j.error||"Falhou.");
    }catch(e){ el.textContent="Falhou: "+e.message; }
  };
  $("cat-foto").onchange=e=>{ const f=e.target.files[0]; if(!f)return;
    const img=$("cat-previa"); img.src=URL.createObjectURL(f); img.style.display="block"; };
  $("cat-falar").onclick=()=>dictate($("cat-desc"),$("cat-falta"));
  $("cat-gerar").onclick=()=>{
    const nome=$("cat-nome").value.trim(),preco=$("cat-preco").value.trim(),
      material=$("cat-material").value.trim(),tamanho=$("cat-tamanho").value.trim(),
      desc=$("cat-desc").value.trim();
    const falta=[!nome&&"nome da peça",!preco&&"preço",!material&&"material"].filter(Boolean);
    $("cat-falta").textContent=falta.length
      ? "Falta informar: "+falta.join(", ")+". Não inventei nada: complete e gere de novo, ou use assim mesmo sem esses dados."
      : "";
    const loja=($("loja-nome").value.trim()||"nossa loja");
    const linhas=[nome||"Peça nova",desc,material&&("Material: "+material),
      tamanho&&("Tamanho: "+tamanho),preco&&("Preço: "+preco)].filter(Boolean);
    $("cat-saida-desc").value=linhas.join("\n");
    $("cat-saida-legenda").value=[(nome||"Novidade")+" ✨",desc,
      [material,tamanho].filter(Boolean).join(" · "),preco&&("Por "+preco),
      "Chama no WhatsApp da "+loja+" para garantir a sua 💬"].filter(Boolean).join("\n");
  };
  $("cat-copiar-desc").onclick=()=>copyText($("cat-saida-desc").value,$("cat-falta"));
  $("cat-copiar-legenda").onclick=()=>copyText($("cat-saida-legenda").value,$("cat-falta"));
  $("cat-para-loja").onclick=()=>{
    $("pecas").appendChild(pieceRow({name:$("cat-nome").value,price:$("cat-preco").value,
      material:$("cat-material").value,size:$("cat-tamanho").value,desc:$("cat-desc").value}));
    $("cat-falta").textContent="Peça adicionada na lista da loja. Toque em Salvar loja para guardar.";
    window.scrollTo({top:0,behavior:"smooth"});
  };
  const today=new Date().toISOString().slice(0,10);
  $("cli-data").value=today; $("cli-lembrete").value=today;
  $("cli-add").onclick=async()=>{
    const nome=$("cli-nome").value.trim();
    if(!nome){$("cli-estado").textContent="Escreva o nome da cliente.";return;}
    data.clients.push({id:Date.now().toString(36),name:nome,phone:$("cli-fone").value.trim(),
      piece:$("cli-peca").value.trim(),date:$("cli-data").value,remindAt:$("cli-lembrete").value,
      status:"aguardando",note:""});
    try{ await save("",$("cli-estado")); renderClients();
      $("cli-nome").value=$("cli-fone").value=$("cli-peca").value="";
    }catch(e){ $("cli-estado").textContent="Não salvou: "+e.message; }
  };
  $("lamp-salvar").onclick=async()=>{
    try{ await save($("lamp-secret").value.trim(),$("lamp-estado"));
      $("lamp-secret").value="";
      $("lamp-estado").textContent="Lâmpadas salvas. Segredo guardado cifrado no servidor.";
    }catch(e){ $("lamp-estado").textContent="Não salvou: "+e.message; }
  };
  $("lamp-enviar").onclick=()=>sendLamp(parseLampCommand($("lamp-comando").value));
  $("lamp-falar").onclick=()=>{
    const SR=window.SpeechRecognition||window.webkitSpeechRecognition;
    if(!SR){$("lamp-estado").textContent="Este navegador não ouve aqui. Escreva o comando.";return;}
    const rec=new SR(); rec.lang="pt-BR";
    $("lamp-estado").textContent="Ouvindo… diga o comando da lâmpada.";
    rec.onresult=e=>{ const t=e.results[0][0].transcript; $("lamp-comando").value=t;
      sendLamp(parseLampCommand(t)); };
    rec.onerror=()=>{$("lamp-estado").textContent="Não consegui ouvir. Confira o microfone ou escreva.";};
    rec.start();
  };
  document.querySelectorAll("[data-lamp]").forEach(b=>b.onclick=()=>{
    const [room,command]=b.dataset.lamp.split(":"); sendLamp({room,command}); });
}
(async function init(){
  try{
    const j=await api("get");
    if(!j.success||!j.julianaTools) throw new Error(j.error||"sem acesso");
    data=j.data;
    $("gate").innerHTML="<span class='ok'>Conta confirmada. Estas ferramentas são só suas.</span>";
    $("ferramentas").hidden=false;
    $("loja-nome").value=data.store.name||""; $("loja-whats").value=data.store.whatsapp||"";
    $("loja-pagamento").value=data.store.payment||""; $("loja-entrega").value=data.store.delivery||"";
    $("loja-horario").value=data.store.hours||"";
    (data.store.pieces||[]).forEach(p=>$("pecas").appendChild(pieceRow(p)));
    if(!(data.store.pieces||[]).length) $("pecas").appendChild(pieceRow({}));
    $("lamp-regiao").value=data.lamps.region||"us"; $("lamp-client").value=data.lamps.clientId||"";
    $("lamp-sala").value=data.lamps.salaId||""; $("lamp-cozinha").value=data.lamps.cozinhaId||"";
    if(data.lamps.secretSaved) $("lamp-secret").placeholder="Segredo já salvo. Deixe vazio para manter.";
    renderWidget(); renderClients(); bind();
  }catch(e){
    $("gate").textContent="Esta área é só da conta verificada da Juliana. "+
      "Entre no KorweBot com a conta dela e volte aqui. ("+e.message+")";
  }
})();
