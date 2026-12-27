// Voxcall — núcleo (app Android e painel do Davi).
// Conversas INDIVIDUAIS, igual WhatsApp: lista de parentes, cada conversa
// e cada ligação é só entre duas pessoas. Segurança: além do código da
// família, cada pessoa tem um código pessoal só dela, do qual nasce sua
// chave individual (ECDH P-256). A chave de cada conversa é derivada só
// das chaves das duas pessoas: outro parente com o código da família não
// consegue abrir a conversa nem a sinalização da ligação dos outros.
// Mesmo código pessoal no celular e no PC = mesma pessoa, mesma conversa.
// Servidor só guarda texto cifrado. Sem anúncios, sem marca KorweBot.
(function(){
"use strict";
var API="https://korwebot.pages.dev/api/familia";
var LOGO_VOXCALL="data:image/png;base64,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";
var modo=window.FAMILIA_MODO||"app";
// Família SÓ na janela principal do Davi: se este núcleo for carregado
// numa janela separada do site (?janela=...), não monta nada, não
// notifica e não toca som. No app do celular não há esse parâmetro.
if(modo==="davi"){
  try{
    var __jp=new URLSearchParams(location.search);
    if(__jp.get("janela")||(document.body&&document.body.classList.contains("tech-child")))return;
  }catch(e){}
}
var nome=localStorage.getItem("familia-nome")||"";
var codigo=localStorage.getItem("familia-codigo")||"";
var pessoal=localStorage.getItem("familia-pessoal")||"";
var usandoGoogle=localStorage.getItem("familia-google")==="1";
var googleEmail=localStorage.getItem("familia-google-email")||"";
// Sessão da conta Google verificada pelo servidor. Só a conta Google
// do Davi recebe admin do servidor e vê o botão de excluir pessoa;
// mesmo se alguém forjar a tela, o servidor recusa sem a sessão dele.
var sessaoGoogle=localStorage.getItem("familia-google-sessao")||"";
var souAdmin=usandoGoogle&&localStorage.getItem("familia-admin")==="1"&&!!sessaoGoogle;

// --- Visual futurista SÓ para o Davi, SÓ no app Android ---
// Identificação: souAdmin, que só nasce da sessão da conta Google dele
// verificada pelo servidor (mesma do excluir pessoa) e é reconferida
// ao entrar (vincular-google). Nunca por nome digitado. Sem a conta
// dele, ou no painel do site, nada muda: interface simples normal.
var sonsDadosLigados=localStorage.getItem("familia-sons-dados")!=="0";
var filtroCianoLigado=localStorage.getItem("familia-filtro-ciano")!=="0";
function visualFuturista(){return modo==="app"&&souAdmin}
var CSS_FUTURISTA=
"body.fam-davi-futurista{background:#04121f!important;color:#d8f6ff}"+
".fam-davi-futurista *{animation:none!important;transition:none!important}"+
".fam-davi-futurista h2,.fam-davi-futurista .fam-topo b{color:#37e6ff;text-shadow:0 0 8px rgba(55,230,255,.55);letter-spacing:.04em}"+
".fam-davi-futurista small,.fam-davi-futurista .fam-vazio{color:#8fd8ea}"+
".fam-davi-futurista #fam-login,.fam-davi-futurista #fam-chat,.fam-davi-futurista #fam-chamada,.fam-davi-futurista #fam-modvoz-painel{background:#072033!important;border:1px solid #18b7d6!important;border-radius:14px;box-shadow:0 0 0 1px rgba(55,230,255,.18),0 0 18px rgba(24,183,214,.22)}"+
".fam-davi-futurista input{background:#041826!important;color:#e6fbff!important;border:1px solid #18b7d6!important;border-radius:10px}"+
".fam-davi-futurista input:focus{outline:2px solid #37e6ff}"+
".fam-davi-futurista button{background:#0a3550!important;color:#c9f6ff!important;border:1px solid #18b7d6!important;border-radius:10px;box-shadow:inset 0 0 12px rgba(55,230,255,.12)}"+
".fam-davi-futurista button:active{background:#0e4a6e!important}"+
".fam-davi-futurista #fam-desligar{background:#5c1220!important;border-color:#ff5a76!important;color:#ffe3e8!important}"+
".fam-davi-futurista #fam-atender{background:#063d2e!important;border-color:#2ee6a8!important;color:#dcfff2!important}"+
".fam-davi-futurista .fam-topo{border-bottom:1px solid rgba(55,230,255,.4)}"+
".fam-davi-futurista #fam-eu{background:#06283d!important;border:1px solid rgba(55,230,255,.35);color:#d8f6ff}"+
".fam-davi-futurista .fam-contato{background:#06283d!important;color:#e6fbff!important;border:1px solid rgba(55,230,255,.45)!important}"+
".fam-davi-futurista #fam-msgs{background:#041826!important;border:1px solid rgba(55,230,255,.35)}"+
".fam-davi-futurista .fam-msg{background:#0a2c44!important;border-color:rgba(55,230,255,.4);color:#e6fbff}"+
".fam-davi-futurista .fam-msg.minha{background:#0b4258!important;border-color:#18b7d6}"+
".fam-davi-futurista .fam-notificacao{background:#072033!important;color:#e6fbff!important;border:1px solid #18b7d6!important;border-left:6px solid #37e6ff!important;box-shadow:0 0 18px rgba(24,183,214,.35)}"+
".fam-davi-futurista #fam-remoto,.fam-davi-futurista #fam-local{border:2px solid #18b7d6;box-shadow:0 0 16px rgba(55,230,255,.45)}"+
".fam-davi-futurista.fam-filtro-ciano #fam-remoto,.fam-davi-futurista.fam-filtro-ciano #fam-local{filter:grayscale(.25) sepia(.65) hue-rotate(148deg) saturate(2.4) brightness(1.06) contrast(1.05)}";
function aplicarVisualDavi(){
  var ativo=visualFuturista();
  try{
    document.body.classList.toggle("fam-davi-futurista",ativo);
    document.body.classList.toggle("fam-filtro-ciano",ativo&&filtroCianoLigado);
    if(ativo&&!document.getElementById("fam-css-futurista")){
      var st=document.createElement("style");st.id="fam-css-futurista";st.textContent=CSS_FUTURISTA;
      document.head.appendChild(st);
    }
  }catch(e){}
  var bSons=document.getElementById("fam-sons-dados");
  if(bSons){bSons.style.display=ativo?"inline-block":"none";
    bSons.textContent=sonsDadosLigados?"🔊 Sons de dados: LIGADOS (toque para desligar)":"🔇 Sons de dados: DESLIGADOS (toque para ligar)";}
  var bFiltro=document.getElementById("fam-filtro-ciano");
  if(bFiltro){bFiltro.style.display=ativo?"inline-block":"none";
    bFiltro.textContent=filtroCianoLigado?"🩵 Filtro azul ciano do vídeo: LIGADO (toque para desligar)":"🩵 Filtro azul ciano do vídeo: DESLIGADO (toque para ligar)";}
  if(!ativo)pararProcessando();
}
// --- Barulhinhos de dados: gerados no aparelho, curtos e baixinhos ---
var ctxDados=null,processandoN=0,timerProcessando=null,ultimoCliqueSom=0;
function somDados(freq,dur,vol,quando){
  if(!visualFuturista()||!sonsDadosLigados)return;
  try{
    if(!ctxDados)ctxDados=new (window.AudioContext||window.webkitAudioContext)();
    if(ctxDados.state==="suspended")ctxDados.resume();
    var t=ctxDados.currentTime+(quando||0);
    var o=ctxDados.createOscillator(),g=ctxDados.createGain();
    o.type="square";o.frequency.setValueAtTime(freq,t);
    o.frequency.exponentialRampToValueAtTime(Math.max(60,freq*0.62),t+dur);
    g.gain.setValueAtTime(vol,t);
    g.gain.exponentialRampToValueAtTime(0.0001,t+dur);
    o.connect(g);g.connect(ctxDados.destination);
    o.start(t);o.stop(t+dur+0.02);
  }catch(e){}
}
function somCliqueDados(){
  var agora=Date.now();if(agora-ultimoCliqueSom<70)return;ultimoCliqueSom=agora;
  somDados(1560+Math.random()*700,0.055,0.028,0);
  somDados(2350+Math.random()*600,0.04,0.018,0.045);
}
function somProcessandoDados(){
  // Durante a ligação conectada não apita por cima da voz da pessoa.
  if(typeof pc!=="undefined"&&pc&&pc.connectionState==="connected")return;
  var base=880+Math.random()*500;
  somDados(base,0.05,0.016,0);
  somDados(base*1.5,0.045,0.012,0.07);
  somDados(base*2.1,0.04,0.009,0.14);
}
function iniciarProcessando(){
  if(!visualFuturista()||!sonsDadosLigados)return;
  processandoN++;
  if(timerProcessando)return;
  somProcessandoDados();
  timerProcessando=setInterval(somProcessandoDados,420);
}
function pararProcessando(){
  processandoN=Math.max(0,processandoN-1);
  if(processandoN>0)return;
  if(timerProcessando){clearInterval(timerProcessando);timerProcessando=null}
}
async function comProcessando(promessa){
  iniciarProcessando();
  try{return await promessa}finally{pararProcessando()}
}
var apelidos={};try{apelidos=JSON.parse(localStorage.getItem("familia-apelidos")||"{}")}catch(e){}
var pins={};try{pins=JSON.parse(localStorage.getItem("familia-pins")||"{}")}catch(e){}
var meuId="", minhaChavePriv=null, minhaPub=null, chaveFamilia=null, minhaPrivJwk=null;
var adicionados={};try{adicionados=JSON.parse(localStorage.getItem("familia-adicionados")||"{}")}catch(e){}
function salvarAdicionados(){localStorage.setItem("familia-adicionados",JSON.stringify(adicionados))}
// Contatos embutidos no sistema do Davi (só modo dele no site): nome,
// e apelido ficam salvos neste computador e a lista já aparece
// sem recadastrar/adicionar de novo, mesmo com a pessoa offline. Nunca
// aparece para visitante/outro usuário/Juliana: o painel inteiro só
// monta na conta verificada dele (familia-davi.js).
var embutidos={};try{embutidos=JSON.parse(localStorage.getItem("familia-contatos-embutidos")||"{}")}catch(e){}
function salvarContatoEmbutido(c){
  if(modo!=="davi"||!c||!c.id||!c.pub)return;
  embutidos[c.id]={id:c.id,nome:c.nome,pub:c.pub};
  try{localStorage.setItem("familia-contatos-embutidos",JSON.stringify(embutidos))}catch(e){}
}
async function restaurarContatosEmbutidos(){
  if(modo!=="davi")return;
  try{embutidos=JSON.parse(localStorage.getItem("familia-contatos-embutidos")||"{}")}catch(e){}
  var ids=Object.keys(embutidos);
  for(var i=0;i<ids.length;i++){
    var e=embutidos[ids[i]];
    if(!e||e.id===meuId||!e.pub||!e.pub.x||!e.pub.y)continue;
    var assinatura=e.pub.x+"."+e.pub.y;
    if(pins[e.id]&&pins[e.id]!==assinatura)continue;
    if(!contatos[e.id])contatos[e.id]={id:e.id,nome:e.nome||"Parente",pub:e.pub,chavePar:null,canal:null,msgs:[],ultimoTs:0,naoLidas:0};
    adicionados[e.id]=1;
    await chaveDoPar(contatos[e.id]);
  }
  salvarAdicionados();
}
var contatos={}; // id -> {id,nome,pub,chavePar,canal,msgs:[],naoLidas}
var aberto=null; // id do contato aberto
var apagadasLocais={};try{apagadasLocais=JSON.parse(localStorage.getItem("familia-apagadas-locais")||"{}")}catch(e){}
var ultimoSinal=Date.now()-120000, vistos={}, pc=null, streamLocal=null, chamada=null, tocando=null;
var acaoPendente=null;
window.__familiaAcao=function(acao){
  if(acao==="atender"&&chamada&&chamada.oferta)atender();
  else if(acao==="recusar"&&chamada&&chamada.oferta)recusar();
  else{acaoPendente=acao;checarSinais()}
};
var minhaInstancia="i"+Date.now().toString(36)+Math.random().toString(36).slice(2,10);
var primeiraCarga=true;
var carregandoMensagens=false,recarregarMensagens=false;
var $=function(id){return document.getElementById(id)};
function esc(s){return String(s||"").replace(/[&<>"']/g,function(c){return{"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]})}
function nomeExibido(c){return apelidos[c.id]||c.nome}
function b64(buf){var s="";new Uint8Array(buf).forEach(function(b){s+=String.fromCharCode(b)});return btoa(s)}
function b64url(bytes){return b64(bytes).replace(/\+/g,"-").replace(/\//g,"_").replace(/=+$/,"")}
function unb64(s){var bin=atob(s),a=new Uint8Array(bin.length);for(var i=0;i<bin.length;i++)a[i]=bin.charCodeAt(i);return a}
async function sha256hex(txt){
  var buf=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(txt));
  return [...new Uint8Array(buf)].map(function(b){return b.toString(16).padStart(2,"0")}).join("");
}
async function cifrarCom(chave,obj){
  var iv=crypto.getRandomValues(new Uint8Array(12));
  var ct=await crypto.subtle.encrypt({name:"AES-GCM",iv:iv},chave,new TextEncoder().encode(JSON.stringify(obj)));
  return {iv:b64(iv),ct:b64(ct)};
}
async function decifrarCom(chave,pacote){
  try{
    var pt=await crypto.subtle.decrypt({name:"AES-GCM",iv:unb64(pacote.iv)},chave,unb64(pacote.ct));
    return JSON.parse(new TextDecoder().decode(pt));
  }catch(e){return null}
}
async function apiGet(q){var r=await fetch(API+q);return r.json()}
async function apiPost(body,keepalive){var r=await fetch(API,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(body),keepalive:!!keepalive});return r.json()}
// Login Google repete sozinho com espera quando o servidor está
// ocupado (rajada no banco): erro na tela só se falhar de verdade
// depois das repetições. Usado no login do site e no retorno ao app.
async function apiPostComRetry(body,tentativas){
  var ultimo=null;
  for(var i=0;i<(tentativas||6);i++){
    try{
      ultimo=await apiPost(body);
      if(ultimo&&ultimo.success)return ultimo;
      if(!ultimo||(!ultimo.retryable&&!ultimo.retryAfter))return ultimo;
    }catch(e){ultimo=null}
    if(i<(tentativas||6)-1)await new Promise(function(r){setTimeout(r,Math.min(8000,1000*Math.pow(2,i)))}); 
  }
  return ultimo;
}

// --- Identidade individual a partir do código pessoal (P-256) ---
var P=BigInt("0xffffffff00000001000000000000000000000000ffffffffffffffffffffffff");
var B=BigInt("0x5ac635d8aa3a93e7b3ebbd55769886bc651d06b0cc53b0f63bce3c3e27d2604b");
var GX=BigInt("0x6b17d1f2e12c4247f8bce6e563a440f277037d812deb33a0f4a13945d898c296");
var GY=BigInt("0x4fe342e2fe1a7f9b8ee7eb4a7c0f9e162bce33576b315ececbb6406837bf51f5");
var N=BigInt("0xffffffff00000000ffffffffffffffffbce6faada7179e84f3b9cac2fc632551");
function mod(a){a%=P;return a<0n?a+P:a}
function inv(a){var e=P-2n,r=1n,x=mod(a);while(e>0n){if(e&1n)r=mod(r*x);x=mod(x*x);e>>=1n}return r}
function somar(p1,p2){
  if(!p1)return p2;if(!p2)return p1;
  var l;
  if(p1.x===p2.x){if(mod(p1.y+p2.y)===0n)return null;l=mod((3n*p1.x*p1.x-3n)*inv(2n*p1.y))}
  else l=mod((p2.y-p1.y)*inv(p2.x-p1.x));
  var x=mod(l*l-p1.x-p2.x);
  return {x:x,y:mod(l*(p1.x-x)-p1.y)};
}
function multiplicar(k){
  var r=null,ponto={x:GX,y:GY};
  while(k>0n){if(k&1n)r=somar(r,ponto);ponto=somar(ponto,ponto);k>>=1n}
  return r;
}
function bytes32(n){var a=new Uint8Array(32);for(var i=31;i>=0;i--){a[i]=Number(n&255n);n>>=8n}return a}
// Registro da identidade: a chave individual fica cifrada no servidor
// com o código secreto. Trocar o código secreto só troca a fechadura:
// a pessoa continua a mesma (mesmo id, contatos e conversas), o código
// antigo vira "trocado" e não entra mais, e o código novo abre a mesma
// pessoa no celular e no site.
async function chavesRegistro(codPessoal){
  var base=await crypto.subtle.importKey("raw",new TextEncoder().encode(codPessoal.toUpperCase()),"PBKDF2",false,["deriveBits"]);
  var bits=await crypto.subtle.deriveBits(
    {name:"PBKDF2",salt:new TextEncoder().encode("conversa-familia-registro-v1:"+codigo.toUpperCase()),iterations:120000,hash:"SHA-256"},base,256);
  var lookupBuf=await crypto.subtle.digest("SHA-256",bits);
  var lookup=[...new Uint8Array(lookupBuf)].map(function(b){return b.toString(16).padStart(2,"0")}).join("");
  var chave=await crypto.subtle.importKey("raw",bits,{name:"AES-GCM"},false,["encrypt","decrypt"]);
  return {lookup:lookup,chave:chave};
}
async function pacoteRegistro(chave){
  return cifrarCom(chave,{d:minhaPrivJwk.d,x:minhaPub.x,y:minhaPub.y,id:meuId,nome:nome});
}
async function criarIdentidade(){
  var baseFam=await crypto.subtle.importKey("raw",new TextEncoder().encode(codigo.toUpperCase()),"PBKDF2",false,["deriveKey"]);
  chaveFamilia=await crypto.subtle.deriveKey(
    {name:"PBKDF2",salt:new TextEncoder().encode("conversa-familia-v1"),iterations:120000,hash:"SHA-256"},
    baseFam,{name:"AES-GCM",length:256},false,["encrypt","decrypt"]);
  var reg=await chavesRegistro(pessoal);
  var existente=null;
  try{existente=await apiGet("?codigo="+encodeURIComponent(codigo)+"&registro="+reg.lookup)}catch(e){}
  if(existente&&existente.success&&existente.trocado){
    var erro=new Error("codigo-trocado");erro.codigoTrocado=true;throw erro;
  }
  var identidade=null;
  if(existente&&existente.success&&existente.pacote)
    identidade=await decifrarCom(reg.chave,existente.pacote);
  if(identidade&&identidade.d&&identidade.x&&identidade.y&&identidade.id){
    minhaPub={x:identidade.x,y:identidade.y};
    meuId=identidade.id;
    minhaPrivJwk={d:identidade.d,x:identidade.x,y:identidade.y};
  }else{
    // Primeira vez (e compatível com quem já usava): identidade nasce
    // do código pessoal e o registro cifrado é publicado.
    var hash=await sha256hex("conversa-familia-pessoal-v2:"+pessoal.toUpperCase());
    var d=(BigInt("0x"+hash)%(N-1n))+1n;
    var pub=multiplicar(d);
    minhaPub={x:b64url(bytes32(pub.x)),y:b64url(bytes32(pub.y))};
    meuId=(await sha256hex("familia-id:"+minhaPub.x+"."+minhaPub.y)).slice(0,16);
    minhaPrivJwk={d:b64url(bytes32(d)),x:minhaPub.x,y:minhaPub.y};
    try{await apiPost({acao:"registro",codigo:codigo,lookup:reg.lookup,pacote:await pacoteRegistro(reg.chave)})}catch(e){}
  }
  localStorage.setItem("familia-meuid",meuId);
  minhaChavePriv=await crypto.subtle.importKey("jwk",
    {kty:"EC",crv:"P-256",d:minhaPrivJwk.d,x:minhaPub.x,y:minhaPub.y},
    {name:"ECDH",namedCurve:"P-256"},false,["deriveBits"]);
}
// Mudar nome de usuário e código secreto juntos, sem virar outra pessoa.
async function mudarNomeECodigo(novoNome,novoPessoal){
  novoNome=(novoNome||"").trim().slice(0,40);
  novoPessoal=(novoPessoal||"").trim().toUpperCase();
  if(!novoNome)return "Escreva seu nome.";
  var trocouCodigo=novoPessoal&&novoPessoal!==pessoal;
  if(usandoGoogle&&trocouCodigo)return "Você entrou com a conta do Google, então seu código secreto é a sua conta. Para virar outra pessoa, toque em Trocar conta Google e escolha outra conta: ela aparece como um contato novo.";
  if(trocouCodigo){
    if(!/^[A-Z0-9-]{8,24}$/.test(novoPessoal))return "O código secreto novo precisa ter pelo menos 8 letras ou algarismos.";
    if(novoPessoal===codigo)return "O código secreto tem que ser diferente do código da família.";
    if(!confirm("Trocar seu código secreto? Guarde o código novo: sem ele você não entra como você mesmo. O código antigo deixa de valer, e nos seus outros aparelhos você vai precisar digitar o código novo. Você continua a mesma pessoa, sem perder contatos nem conversas."))return "cancelado";
    var regAntigo=await chavesRegistro(pessoal);
    var regNovo=await chavesRegistro(novoPessoal);
    nome=novoNome;
    var r=await apiPost({acao:"trocar-registro",codigo:codigo,lookupAntigo:regAntigo.lookup,lookupNovo:regNovo.lookup,pacote:await pacoteRegistro(regNovo.chave)});
    if(!r||r.success===false)return (r&&r.error)||"Não consegui trocar o código secreto agora. Nada foi mudado.";
    pessoal=novoPessoal;
    localStorage.setItem("familia-pessoal",pessoal);
  }else{
    nome=novoNome;
    try{
      var reg=await chavesRegistro(pessoal);
      await apiPost({acao:"atualizar-registro",codigo:codigo,lookup:reg.lookup,pacote:await pacoteRegistro(reg.chave)});
    }catch(e){}
  }
  localStorage.setItem("familia-nome",nome);
  await publicarPresenca();
  var eu=$("fam-eu");if(eu)eu.innerHTML="Você aparece para sua família como: <b>"+esc(nome)+"</b>";
  desenharMensagens();
  return null;
}
async function chaveDoPar(contato){
  if(contato.chavePar)return contato.chavePar;
  var pubOutro=await crypto.subtle.importKey("jwk",
    {kty:"EC",crv:"P-256",x:contato.pub.x,y:contato.pub.y},
    {name:"ECDH",namedCurve:"P-256"},false,[]);
  var segredo=await crypto.subtle.deriveBits({name:"ECDH",public:pubOutro},minhaChavePriv,256);
  var hkdf=await crypto.subtle.importKey("raw",segredo,"HKDF",false,["deriveKey"]);
  var par=[meuId,contato.id].sort().join(":");
  contato.chavePar=await crypto.subtle.deriveKey(
    {name:"HKDF",hash:"SHA-256",salt:new TextEncoder().encode(par),info:new TextEncoder().encode("conversa-familia-par-v2")},
    hkdf,{name:"AES-GCM",length:256},false,["encrypt","decrypt"]);
  contato.canal=(await sha256hex("familia-canal:"+par)).slice(0,32);
  return contato.chavePar;
}

// --- MP3 escolhidos (só modo Davi): IndexedDB local ---
function idb(){return new Promise(function(res,rej){var q=indexedDB.open("familia-sons",1);q.onupgradeneeded=function(){q.result.createObjectStore("sons")};q.onsuccess=function(){res(q.result)};q.onerror=rej})}
async function guardarSom(tipo,file){var db=await idb();return new Promise(function(res){var tx=db.transaction("sons","readwrite");tx.objectStore("sons").put(file,tipo);tx.oncomplete=res})}
async function lerSom(tipo){try{var db=await idb();return await new Promise(function(res){var q=db.transaction("sons").objectStore("sons").get(tipo);q.onsuccess=function(){res(q.result||null)};q.onerror=function(){res(null)}})}catch(e){return null}}
function somDesligado(tipo){try{return localStorage.getItem("familia-som-off-"+tipo)==="1"}catch(e){return false}}
async function tocarSom(tipo,loop){
  if(somDesligado(tipo))return;
  pararSom();
  var blob=await lerSom(tipo);
  if(blob){tocando=new Audio(URL.createObjectURL(blob));tocando.loop=!!loop;tocando.play().catch(function(){});return}
  try{var ctx=new (window.AudioContext||window.webkitAudioContext)();var o=ctx.createOscillator(),g=ctx.createGain();o.frequency.value=tipo==="ligacao"?880:(tipo==="ligando"?740:(tipo==="enviar"?980:660));g.gain.value=0.15;o.connect(g);g.connect(ctx.destination);o.start();setTimeout(function(){o.stop();ctx.close()},loop?2500:500);if(loop)tocando={pause:function(){try{o.stop()}catch(e){}}}}catch(e){}
}
function pararSom(){if(tocando){try{tocando.pause()}catch(e){} tocando=null}}
// Só uma janela avisa: a primeira que registrar a chave mostra a notificação.
function reivindicar(chave){
  try{
    var k="familia-aviso-"+chave, agora=Date.now(), antes=Number(localStorage.getItem(k)||0);
    if(agora-antes<120000)return false;
    localStorage.setItem(k,String(agora));return true;
  }catch(e){return true}
}
// --- Notificação na tela (site do Davi e app): só o nome, responder, áudio ---
function caixaNotificacoes(){
  var cx=$("fam-notificacoes");
  if(!cx){cx=document.createElement("div");cx.id="fam-notificacoes";
    cx.style.cssText="position:fixed;top:12px;right:12px;z-index:100000;display:flex;flex-direction:column;gap:10px;width:340px;max-width:94vw";
    document.body.appendChild(cx);}
  return cx;
}
// Só avisa mensagem RECEBIDA de verdade nesta conversa individual:
// remetente tem que ser o contato, nunca eu mesmo (nem outro id, nem
// sem remetente, nem id gerado neste aparelho na caixa de saída).
// Antes bastava de!==meuId, então eco/identidade diferente/histórico
// recontado disparava "[Nome] te mandou" logo depois de eu enviar.
// Ids já vistos neste navegador (persistente): histórico recontado,
// primeira carga parcial ou contato recriado nunca vira aviso de novo.
var idsVistos={};try{idsVistos=JSON.parse(localStorage.getItem("familia-ids-vistos")||"{}")}catch(e){}
function marcarVistos(msgs){
  var mudou=false;
  (msgs||[]).forEach(function(m){if(m&&m.id&&!idsVistos[m.id]){idsVistos[m.id]=m.ts||Date.now();mudou=true}});
  if(!mudou)return;
  var ids=Object.keys(idsVistos);
  if(ids.length>2000){ids.sort(function(a,b){return idsVistos[a]-idsVistos[b]});
    ids.slice(0,ids.length-2000).forEach(function(id){delete idsVistos[id]})}
  try{localStorage.setItem("familia-ids-vistos",JSON.stringify(idsVistos))}catch(e){}
}
function ehMensagemRecebidaNova(m,c,meuIdAtual,idsProprios,ultimoTs,agora){
  // Janela de 30 min: mensagem antiga que só apareceu agora (carga
  // parcial, histórico) não avisa; recebida de verdade com a página
  // aberta chega em segundos. Relógio do outro aparelho pode adiantar.
  var recente=m&&m.ts>(agora||Date.now())-30*60*1000;
  return !!m&&!!c&&m.tipo!=="apagar"&&!m.apagada&&m.de===c.id&&
    m.de!==meuIdAtual&&!(idsProprios&&idsProprios[m.id])&&
    !idsVistos[m.id]&&m.ts>ultimoTs&&recente;
}
function notificarMensagem(c,ultima){
  if(!ultima||ultima.de===meuId||ultima.de!==c.id)return;
  var card=document.createElement("div");
  card.className="fam-notificacao";
  card.style.cssText="background:#ffffff;color:#14231a;border:1px solid #cfe3d4;border-left:6px solid #1f9d55;border-radius:16px;padding:14px;font-size:17px;line-height:1.35;box-shadow:0 10px 28px rgba(20,40,25,.22)";
  var ehAudio=!!(ultima&&ultima.tipo==="audio");
  var previa=ehAudio?"":esc((ultima&&ultima.texto)||"");
  // Igual notificação do WhatsApp, trocando a frase: áudio avisa
  // "[Nome] te mandou um áudio", texto avisa "[Nome] te mandou uma
  // mensagem", sem confundir os dois.
  card.innerHTML='<b>'+(ehAudio?"🎤 ":"💬 ")+esc(nomeExibido(c))+(ehAudio?" te mandou um áudio":" te mandou uma mensagem")+'</b>'+(previa?"<br>"+previa:"")+
  '<div style="display:flex;gap:6px;margin-top:8px"><input class="fam-notif-texto" placeholder="Responder aqui" style="flex:1;font-size:16px;padding:9px;border-radius:9px;border:1px solid #3fa9f5;box-sizing:border-box">'+
  '<button class="fam-notif-enviar">Enviar</button></div>'+
  '<div style="margin-top:6px"><button class="fam-notif-audio">🎤 Mandar áudio</button> <button class="fam-notif-abrir">Abrir conversa</button> <button class="fam-notif-fechar">Fechar</button></div>';
  caixaNotificacoes().appendChild(card);
  var inp=card.querySelector(".fam-notif-texto");
  function fechar(){card.remove()}
  card.querySelector(".fam-notif-fechar").onclick=fechar;
  card.querySelector(".fam-notif-abrir").onclick=function(){abrirConversa(c.id);fechar()};
  card.querySelector(".fam-notif-enviar").onclick=async function(){
    var t=inp.value.trim();if(!t)return;inp.value="";
    await enviarPara(c,{nome:nome,texto:t,de:meuId});fechar();
  };
  inp.addEventListener("keydown",function(e){if(e.key==="Enter")card.querySelector(".fam-notif-enviar").click()});
  card.querySelector(".fam-notif-audio").onclick=function(){gravarAudio(c,this,fechar)};
  setTimeout(function(){if(card.parentNode)card.remove()},60000);
}
function notificarLigacao(c,midia){
  var card=document.createElement("div");
  card.id="fam-notif-ligacao";card.className="fam-notificacao";
  card.style.cssText="background:#ffffff;color:#14231a;border:1px solid #cfe3d4;border-left:6px solid #1f9d55;border-radius:16px;padding:14px;font-size:18px;line-height:1.35;box-shadow:0 10px 28px rgba(20,40,25,.22)";
  card.innerHTML='<b>'+(midia==="video"?"🎥":"📞")+' '+esc(nomeExibido(c))+'</b><br>está ligando ('+(midia==="video"?"vídeo":"voz")+')'+
  '<div style="margin-top:8px"><button class="fam-notif-atender">✅ Atender</button> <button class="fam-notif-recusar">❌ Recusar</button></div>';
  caixaNotificacoes().appendChild(card);
  card.querySelector(".fam-notif-atender").onclick=function(){card.remove();atender()};
  card.querySelector(".fam-notif-recusar").onclick=function(){card.remove();recusar()};
}
function fecharNotifLigacao(){var n=$("fam-notif-ligacao");if(n)n.remove()}
function recusar(){if(chamada){sinal("recusar",chamada.contato,chamada.callId,chamada.midia,null);sinalParaMim("recusar")}encerrar(false)}
// --- Comandos de voz SÓ durante notificação/ligação da família ---
// Escuta leve e limitada: atende/recusa/desliga. Não é conversa com a
// Víck no site (isso continua no Víck Voz PC) e nunca age sem ele pedir.
var comandosLigados=localStorage.getItem("familia-comandos-voz")!=="0";
var reconhecimento=null;
function normalizar(t){return String(t||"").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g,"")}
function comandoDeVoz(texto){
  var t=" "+normalizar(texto).replace(/[^a-z ]/g," ")+" ";
  if(/ (atende|atender|aceita|aceitar) /.test(t))return "atender";
  if(/ (recusa|recusar|rejeita|rejeitar) /.test(t))return "recusar";
  if(/ (desliga|desligar|encerra|encerrar|termina|terminar) /.test(t))return "desligar";
  return null;
}
// === PEDIDO-IA-INICIO ===
// Pedido para a IA mandar mensagem por ele. Função pura e testável:
// recebe o texto do pedido e os contatos embutidos dele
// [{id,nome,apelido}] e decide SEM enviar nada:
//  - {acao:"enviar"}    pedido claro, contato único e certo
//  - {acao:"confirmar"} dúvida (contato parecido/ambíguo ou texto
//                       incerto): mostrar o que entendeu e pedir
//                       autorização antes de enviar
//  - {acao:"nao-achei"} contato não existe nos contatos dele
//  - {acao:"nao-entendi"} falta o texto ou o pedido está confuso
//  - null               não é pedido de mandar mensagem
function analisarPedidoMensagem(pedido,lista,confianca){
  var original=String(pedido||"").trim();
  var t=original.replace(/^(v[ií]ck|vicki|vic)\b[\s,:-]*/i,"");
  var m=t.match(/^(manda|mande|envia|envie|escreve|escreva)\s+(uma\s+)?mensagem\s+(pra|para|pro)\s+(.+)$/i)
      ||t.match(/^(manda|mande|envia|envie)\s+(pra|para|pro)\s+(.+)$/i);
  if(!m)return null;
  var resto=m[m.length-1].trim();
  var alvo="",texto="";
  var corte=resto.match(/^(.+?)\s+(dizendo|falando|avisando)\s+(que\s+)?(.+)$/i)
         ||resto.match(/^(.+?)\s*[:,-]\s*(.+)$/)
         ||resto.match(/^(.+?)\s+que\s+(.+)$/i);
  if(corte){alvo=corte[1].trim();texto=corte[corte.length-1].trim()}
  else alvo=resto;
  texto=texto.replace(/^que\s+/i,"").trim();
  var alvoLimpo=normalizar(alvo).replace(/^(minha|meu|a|o)\s+/,"").trim();
  var exatos=[],parecidos=[];
  (lista||[]).forEach(function(c){
    var nomes=[c.apelido,c.nome].filter(Boolean).map(function(n){return normalizar(n).trim()});
    if(nomes.indexOf(alvoLimpo)>=0){exatos.push(c);return}
    var primeiro=nomes.map(function(n){return n.split(" ")[0]});
    if(alvoLimpo&&primeiro.indexOf(alvoLimpo)>=0){exatos.push(c);return}
    var parecido=nomes.some(function(n){
      return alvoLimpo.length>=3&&(n.indexOf(alvoLimpo)>=0||alvoLimpo.indexOf(n)>=0);
    });
    if(parecido)parecidos.push(c);
  });
  if(!exatos.length&&!parecidos.length)
    return {acao:"nao-achei",alvo:alvo,texto:texto};
  if(!texto)
    return {acao:"nao-entendi",alvo:alvo,texto:"",candidatos:exatos.concat(parecidos),
            motivo:"faltou o texto da mensagem"};
  var incerto=/\b(acho que|talvez|nao sei|qualquer coisa|sei la)\b/.test(normalizar(texto))
    ||(typeof confianca==="number"&&confianca>0&&confianca<0.6);
  if(exatos.length===1&&!incerto)
    return {acao:"enviar",contato:exatos[0],texto:texto};
  var candidatos=exatos.length?exatos:parecidos;
  return {acao:"confirmar",contato:candidatos.length===1?candidatos[0]:null,
          candidatos:candidatos,texto:texto,alvo:alvo,
          motivo:exatos.length>1?"tem mais de um contato com esse nome"
                :incerto?"não entendi direito o texto"
                :"o nome é parecido com um contato seu"};
}
// === PEDIDO-IA-FIM ===
function listaParaPedido(){
  return Object.keys(contatos).map(function(id){
    var c=contatos[id];
    return {id:c.id,nome:c.nome,apelido:apelidos[c.id]||""};
  });
}
var pedidoPendente=null; // {contato,texto} aguardando autorização dele
function cartaoPedido(html){
  var antigo=$("fam-pedido-cartao");if(antigo)antigo.remove();
  var card=document.createElement("div");
  card.id="fam-pedido-cartao";card.className="fam-notificacao";
  card.style.cssText="background:#ffffff;color:#14231a;border:1px solid #cfe3d4;border-left:6px solid #1f9d55;border-radius:16px;padding:14px;font-size:17px;line-height:1.35;box-shadow:0 10px 28px rgba(20,40,25,.22)";
  card.innerHTML=html;
  caixaNotificacoes().appendChild(card);
  return card;
}
async function enviarPedidoConfirmado(){
  if(!pedidoPendente)return;
  var p=pedidoPendente;pedidoPendente=null;
  var c=contatos[p.contato.id];
  if(!c)return;
  await enviarPara(c,{nome:nome,texto:p.texto,de:meuId});
  cartaoPedido('✅ <b>Mensagem enviada</b> para '+esc(nomeExibido(c))+'<br>“'+esc(p.texto)+'”<div style="margin-top:8px"><button id="fam-pedido-ok">Fechar</button></div>');
  $("fam-pedido-ok").onclick=function(){var x=$("fam-pedido-cartao");if(x)x.remove()};
}
function cancelarPedido(){
  pedidoPendente=null;
  var x=$("fam-pedido-cartao");if(x)x.remove();
}
function pedirAutorizacao(r){
  pedidoPendente=r.contato?{contato:r.contato,texto:r.texto}:null;
  var botoes="";
  if(r.candidatos&&r.candidatos.length>1){
    botoes=r.candidatos.map(function(c,i){
      return '<button class="fam-pedido-candidato" data-i="'+i+'">É '+esc(c.apelido||c.nome)+'</button>';
    }).join(" ");
  }
  var para=r.contato?esc(r.contato.apelido||r.contato.nome):esc(r.alvo||"");
  var card=cartaoPedido('🤔 <b>Não entendi direito</b> ('+esc(r.motivo||"dúvida")+').<br>Entendi assim:<br>Para: <b>'+para+'</b><br>Mensagem: “'+esc(r.texto)+'”<br>Posso enviar exatamente assim? Fale <b>autorizo</b> ou <b>cancelar</b>, ou toque:'+
    '<div style="margin-top:8px">'+botoes+
    (r.contato?'<button id="fam-pedido-autorizo">✅ Autorizo</button>':"")+
    ' <button id="fam-pedido-cancelar">❌ Cancelar</button></div>');
  var ba=$("fam-pedido-autorizo");if(ba)ba.onclick=enviarPedidoConfirmado;
  $("fam-pedido-cancelar").onclick=cancelarPedido;
  card.querySelectorAll(".fam-pedido-candidato").forEach(function(b){
    b.onclick=function(){
      var c=r.candidatos[Number(b.getAttribute("data-i"))];
      pedirAutorizacao({acao:"confirmar",contato:c,candidatos:[c],texto:r.texto,motivo:"confirma a pessoa"});
    };
  });
  iniciarEscutaComandos(); // escuta autorizo/cancelar
}
async function processarPedidoMensagem(pedido,confianca){
  if(modo!=="davi"||!meuId)return false;
  var limpo=normalizar(pedido).trim();
  if(pedidoPendente&&/^(autorizo|autoriza|pode enviar|envia|sim)\b/.test(limpo)){
    if(pedidoPendente.contato){await enviarPedidoConfirmado();return true}
  }
  if(pedidoPendente&&/^(cancelar|cancela|nao|desiste)\b/.test(limpo)){cancelarPedido();return true}
  var r=analisarPedidoMensagem(pedido,listaParaPedido(),confianca);
  if(!r)return false;
  if(r.acao==="enviar"){
    pedidoPendente={contato:r.contato,texto:r.texto};
    await enviarPedidoConfirmado();
  }else if(r.acao==="confirmar"){
    pedirAutorizacao(r);
  }else if(r.acao==="nao-achei"){
    cartaoPedido('🔍 Não achei <b>'+esc(r.alvo)+'</b> nos seus contatos embutidos. Não enviei nada. Confira se ela já entrou no app com o mesmo código da família: quem entra aparece aqui pelo nome.<div style="margin-top:8px"><button id="fam-pedido-ok">Fechar</button></div>');
    $("fam-pedido-ok").onclick=cancelarPedido;
  }else{
    cartaoPedido('🤔 Não entendi direito: '+esc(r.motivo||"pedido confuso")+'. Não enviei nada. Repete assim: “Víck, manda mensagem pra minha mãe dizendo que já cheguei”.<div style="margin-top:8px"><button id="fam-pedido-ok">Fechar</button></div>');
    $("fam-pedido-ok").onclick=cancelarPedido;
  }
  return true;
}
function iniciarEscutaComandos(){
  if(modo!=="davi"||!comandosLigados||reconhecimento)return;
  var SR=window.SpeechRecognition||window.webkitSpeechRecognition;
  if(!SR)return;
  try{
    reconhecimento=new SR();
    reconhecimento.lang="pt-BR";reconhecimento.continuous=true;reconhecimento.interimResults=true;
    reconhecimento.onresult=function(e){
      for(var i=e.resultIndex;i<e.results.length;i++){
        if(!e.results[i].isFinal)continue;
        var fala=e.results[i][0].transcript;
        var conf=e.results[i][0].confidence;
        // Mandar mensagem por ele: só com o nome dela na frente
        // ("Víck, manda mensagem pra..."), para não pegar conversa
        // comum. Autorizo/cancelar só com pedido aguardando.
        if(/^\s*(v[ií]ck|vicki|vic)\b/i.test(fala)||pedidoPendente){
          processarPedidoMensagem(fala,conf).then(function(usou){});
          if(pedidoPendente||/manda|envia/i.test(fala))continue;
        }
        var cmd=comandoDeVoz(fala);
        if(!cmd||!chamada)continue;
        if(cmd==="atender"&&chamada.oferta&&!pc){atender();return}
        if(cmd==="recusar"&&chamada.oferta&&!pc){recusar();return}
        if(cmd==="desligar"){if(chamada.oferta&&!pc)recusar();else encerrar(true);return}
      }
    };
    reconhecimento.onend=function(){
      reconhecimento=null;
      if(meuId&&comandosLigados)setTimeout(iniciarEscutaComandos,600);
    };
    reconhecimento.onerror=function(){};
    reconhecimento.start();
  }catch(e){reconhecimento=null}
}
function pararEscutaComandos(){
  if(reconhecimento){var r=reconhecimento;reconhecimento=null;r.onend=null;try{r.stop()}catch(e){}}
}
// --- Mensagem de áudio gravada (até 45 segundos), cifrada igual ao texto ---
var gravando=null;
async function gravarAudio(c,botao,aoTerminar){
  if(gravando){gravando.stop();return}
  try{
    var stream=await navigator.mediaDevices.getUserMedia({audio:true});
    var mime=["audio/webm;codecs=opus","audio/webm","audio/mp4","audio/ogg;codecs=opus"].filter(function(m){return window.MediaRecorder&&MediaRecorder.isTypeSupported(m)})[0]||"";
    var rec=new MediaRecorder(stream,mime?{mimeType:mime,audioBitsPerSecond:24000}:{audioBitsPerSecond:24000});
    var partes=[],inicio=Date.now();gravando=rec;
    var rotulo=botao.textContent;botao.textContent="⏹ Parar e enviar áudio";
    var limite=setTimeout(function(){if(gravando===rec)rec.stop()},45000);
    rec.ondataavailable=function(e){if(e.data.size)partes.push(e.data)};
    rec.onstop=async function(){
      clearTimeout(limite);gravando=null;botao.textContent=rotulo;
      stream.getTracks().forEach(function(t){t.stop()});
      var blob=new Blob(partes,{type:rec.mimeType||mime||"audio/webm"});
      if(blob.size<500){alert("Áudio muito curto. Toque em Mandar áudio, fale e toque em Parar e enviar.");return}
      if(blob.size>220000){alert("Áudio passou do limite de 45 segundos e não foi enviado.");return}
      var buf=await blob.arrayBuffer();
      await enviarPara(c,{nome:nome,tipo:"audio",audio:b64(buf),mime:blob.type,dur:Math.round((Date.now()-inicio)/1000),de:meuId});
      if(aoTerminar)aoTerminar();
    };
    rec.start();
  }catch(e){alert("Não consegui abrir o microfone para gravar áudio. Confira a permissão.")}
}
// Caixa de saída no aparelho: a mensagem entra na tela na hora,
// fica guardada aqui e o envio repete sozinho até o servidor
// confirmar a gravação de verdade. Antes, se o banco recusava, o
// servidor dizia sucesso, a mensagem ficava só na memória dele e
// sumia segundos depois na tela dos dois (2026-12-20).
var caixaSaida=[];try{caixaSaida=JSON.parse(localStorage.getItem("familia-caixa-saida")||"[]")}catch(e){}
function salvarCaixaSaida(){try{localStorage.setItem("familia-caixa-saida",JSON.stringify(caixaSaida))}catch(e){
  // Áudio grande pode estourar o espaço: guarda sem o áudio local,
  // o pacote cifrado continua tentando enviar nesta sessão.
  try{localStorage.setItem("familia-caixa-saida",JSON.stringify(caixaSaida.map(function(x){
    var y=Object.assign({},x);if(y.obj&&y.obj.audio)y.obj=Object.assign({},y.obj,{audio:""});return y})))}catch(e2){}
}}
function msgLocalDoPendente(x){
  return {id:x.id,de:meuId,texto:x.obj.texto||"",tipo:x.obj.tipo||"texto",
    audio:x.obj.audio||"",mime:x.obj.mime||"",dur:x.obj.dur||0,ts:x.ts,alvo:x.obj.alvo||"",
    enviando:!x.confirmado};
}
async function tentarEnviarPendente(x){
  try{
    var r=await apiPost({codigo:codigo,canal:x.canal,de:meuId,para:x.para,msgId:x.id,ts:x.ts,
      pacote:x.pacote,semAviso:x.obj.tipo==="apagar",tipoAviso:x.obj.tipo==="audio"?"audio":"texto"});
    if(r&&r.success){x.confirmado=true;salvarCaixaSaida();return true}
    if(r&&r.success===false&&!r.retryable){x.erro=r.error||"erro";salvarCaixaSaida()}
  }catch(e){}
  return false;
}
var processandoCaixa=false;
async function processarCaixaSaida(){
  if(processandoCaixa||!meuId)return;processandoCaixa=true;
  try{
    for(var i=0;i<caixaSaida.length;i++){
      var x=caixaSaida[i];
      if(!x.confirmado&&!x.erro)await tentarEnviarPendente(x);
    }
  }finally{processandoCaixa=false}
}
async function enviarPara(c,obj){
  iniciarProcessando();
  try{
    var pacote=await cifrarCom(c.chavePar,obj);
    var x={id:"m"+Date.now().toString(36)+Math.random().toString(36).slice(2,10),
      canal:c.canal,para:c.id,pacote:pacote,obj:obj,ts:Date.now(),confirmado:false};
    caixaSaida.push(x);caixaSaida=caixaSaida.slice(-50);salvarCaixaSaida();
    marcarVistos([{id:x.id,ts:x.ts}]); // minha nunca avisa, nem eco
    // Aparece na tela na hora e não some: a lista junta servidor +
    // aparelho, nunca substitui apagando o que já estava aqui.
    if(!c.msgs.some(function(m){return m.id===x.id}))c.msgs.push(msgLocalDoPendente(x));
    c.msgs.sort(function(a,b){return (a.ts||0)-(b.ts||0)});
    if(aberto===c.id)desenharMensagens();
    if(obj.tipo!=="apagar")tocarSom("enviar",false);
    var ok=await tentarEnviarPendente(x);
    // Reenvio imediato (0,8s/1,6s) antes de cair no relógio da caixa:
    // falha passageira não vira espera de 20s para a mensagem chegar.
    for(var tent=0;!ok&&!x.erro&&tent<2;tent++){
      await new Promise(function(r){setTimeout(r,800*(tent+1))});
      ok=await tentarEnviarPendente(x);
    }
    if(x.erro)alert("Não consegui enviar: "+x.erro);
    else if(!ok)avisoSimples("Servidor ocupado: sua mensagem ficou guardada aqui e o envio continua tentando sozinho. Ela não some da conversa.");
    c.msgs.forEach(function(m){if(m.id===x.id)m.enviando=!x.confirmado});
    if(aberto===c.id)desenharMensagens();
    carregarMensagens();
    return {success:ok,pendente:!ok};
  }finally{pararProcessando()}
}

// Ponte Víck Voz PC: enviar texto para um contato pelo nome, só
// no painel do Davi (modo "davi"). Devolve sucesso só quando o
// servidor confirmou; pendente é dito como pendente, nunca como
// entregue. Nome não encontrado devolve os nomes disponíveis.
window.__voxcallEnviarPorNome=async function(destino,texto){
  if(modo!=="davi")return {success:false,error:"O Voxcall por voz só existe no seu painel, chefe."};
  if(!meuId)return {success:false,error:"Você ainda não entrou no Voxcall nesta aba, chefe. Entre no painel da família e peça de novo."};
  var alvo=String(destino||"").trim().toLowerCase()
    .normalize("NFD").replace(/[\u0300-\u036f]/g,"");
  var msg=String(texto||"").trim();
  if(!alvo||!msg)return {success:false,error:"Faltou o nome da pessoa ou o texto da mensagem do Voxcall, chefe."};
  var lista=Object.keys(contatos).map(function(id){return contatos[id]})
    .filter(function(c){return c&&!c.excluido&&c.id!==meuId});
  function chave(c){
    return String(nomeExibido(c)||"").trim().toLowerCase()
      .normalize("NFD").replace(/[\u0300-\u036f]/g,"");
  }
  var achado=lista.filter(function(c){return chave(c)===alvo})[0]||
    lista.filter(function(c){
      return chave(c).indexOf(alvo)===0||alvo.indexOf(chave(c))===0})[0];
  if(!achado){
    var nomes=lista.map(function(c){return nomeExibido(c)}).filter(Boolean);
    return {success:false,error:"Não achei "+destino+" nos contatos do Voxcall, chefe."+
      (nomes.length?" Os contatos são: "+nomes.join(", ")+".":" Nenhum contato carregou ainda nesta aba.")};
  }
  var r=await enviarPara(achado,{nome:nome,texto:msg,de:meuId});
  return {success:!!(r&&r.success),pendente:!!(r&&r.pendente),nome:nomeExibido(achado)};
};

// --- Presença e lista de parentes ---
async function publicarPresenca(){
  if(!meuId)return;
  try{
    var pacote=await cifrarCom(chaveFamilia,{nome:nome,pub:minhaPub});
    var r=await apiPost({acao:"presenca",codigo:codigo,id:meuId,pacote:pacote});
    if(r&&r.excluido){
      sairFamilia();
      var login=$("fam-login");if(login)login.style.display="block";
      mostrarErroLogin(r.error||"Você foi retirada deste grupo.");
    }
  }catch(e){}
}
// Excluir pessoa do grupo: só ele, logado com a conta Google dele.
// O servidor confere a sessão; aqui só confirma e pede a exclusão.
async function excluirPessoa(id){
  var c=contatos[id];if(!c||!souAdmin)return;
  var exibido=nomeExibido(c);
  if(id===meuId){
    if(!confirm("Atenção: esse é VOCÊ mesmo ("+exibido+"). Se excluir, você sai do grupo e não entra de novo com esta conta. Quer mesmo se excluir?"))return;
    if(!confirm("Tem certeza mesmo? Você vai ser retirado do grupo."))return;
  }else if(!confirm("Excluir "+exibido+" do grupo? Ela some da lista de todo mundo, não entra de novo com a mesma conta e não manda mensagem nem liga. Suas conversas antigas com ela não são apagadas."))return;
  try{
    var r=await comProcessando(apiPost({acao:"excluir-pessoa",codigo:codigo,sessao:sessaoGoogle,alvo:id,confirmarEuMesmo:id===meuId}));
    if(!r||r.success===false){alert((r&&r.error)||"Não consegui excluir agora.");return}
    c.excluido=true; // some da lista; conversa antiga continua na tela
    desenharLista();
    avisoSimples(exibido+" foi retirada do grupo.");
  }catch(e){alert("Sem conexão para excluir. Confira a internet e tente de novo.")}
}
async function carregarContatos(){
  if(!meuId)return;
  try{
    var j=await apiGet("?codigo="+encodeURIComponent(codigo)+"&membros=1");
    if(!j.success)return;
    (j.excluidos||[]).forEach(function(id){
      if(id===meuId){publicarPresenca();return}
      if(contatos[id])contatos[id].excluido=true;
    });
    for(var i=0;i<j.membros.length;i++){
      var m=j.membros[i];
      if(m.id===meuId)continue;
      var d=await decifrarCom(chaveFamilia,m.pacote||{});
      if(!d||!d.pub||!d.pub.x||!d.pub.y)continue;
      var assinatura=d.pub.x+"."+d.pub.y;
      if(pins[m.id]&&pins[m.id]!==assinatura)continue; // chave trocou: não confiar
      if(!pins[m.id]){pins[m.id]=assinatura;localStorage.setItem("familia-pins",JSON.stringify(pins))}
      if(contatos[m.id]){contatos[m.id].nome=d.nome||contatos[m.id].nome}
      else contatos[m.id]={id:m.id,nome:d.nome||"Parente",pub:d.pub,chavePar:null,canal:null,msgs:[],ultimoTs:0,naoLidas:0};
      await chaveDoPar(contatos[m.id]);
      salvarContatoEmbutido(contatos[m.id]); // embutido no sistema dele, pelo nome
    }
    desenharLista();
    try{if(window.Android&&Android.salvarNomes){
      var nomes={};Object.keys(contatos).forEach(function(id){nomes[id]=nomeExibido(contatos[id])});
      Android.salvarNomes(JSON.stringify(nomes));
    }}catch(e){}
  }catch(e){}
}
function corDoContato(id){
  var cores=["#2e7d32","#1565c0","#6a1b9a","#ad1457","#ef6c00","#00838f","#4527a0","#c62828"];
  var n=0;for(var i=0;i<id.length;i++)n=(n*31+id.charCodeAt(i))>>>0;
  return cores[n%cores.length];
}
function desenharLista(){
  var lista=$("fam-lista");if(!lista)return;
  var ids=Object.keys(contatos).filter(function(id){return !contatos[id].excluido});
  if(!ids.length){
    lista.innerHTML='<p class="fam-vazio">Ninguém entrou ainda com o seu código da família. Peça para seu parente instalar o app, escrever o nome dele e entrar com o mesmo código da família que você usou. Assim que ele entrar, ele aparece aqui pelo nome.</p>';
    return;
  }
  var nomes={};ids.forEach(function(id){var n=nomeExibido(contatos[id]);nomes[n]=(nomes[n]||0)+1});
  lista.innerHTML=ids.map(function(id){
    var c=contatos[id],exibido=nomeExibido(c);
    var mesmoNome=nomes[exibido]>1&&!apelidos[id];
    return '<div class="fam-contato-linha"><button class="fam-contato" data-id="'+id+'"><span style="display:inline-block;width:16px;height:16px;border-radius:50%;background:'+corDoContato(id)+';vertical-align:middle;margin-right:8px"></span>'+esc(exibido)
      +(c.naoLidas?' <b>('+c.naoLidas+' nova'+(c.naoLidas>1?"s":"")+')</b>':"")
      +(mesmoNome?'<br><small>Tem outra pessoa com esse nome. Abra a conversa e toque em "Como chamo esta pessoa" para diferenciar.</small>':"")
      +'</button><button class="fam-lista-voz" data-id="'+id+'" title="Ligar por voz">📞 Voz</button><button class="fam-lista-video" data-id="'+id+'" title="Ligar por vídeo direto">🎥 Vídeo</button>'
      +(souAdmin?'<button class="fam-lista-excluir" data-id="'+id+'" title="Excluir do grupo" style="background:#c62828">🗑 Excluir</button>':"")
      +'</div>';
  }).join("");
  lista.querySelectorAll(".fam-contato").forEach(function(b){
    b.onclick=function(){abrirConversa(b.getAttribute("data-id"))};
  });
  lista.querySelectorAll(".fam-lista-voz").forEach(function(b){
    b.onclick=function(){abrirConversa(b.getAttribute("data-id"));ligar(false)};
  });
  lista.querySelectorAll(".fam-lista-video").forEach(function(b){
    b.onclick=function(){abrirConversa(b.getAttribute("data-id"));ligar(true)};
  });
  lista.querySelectorAll(".fam-lista-excluir").forEach(function(b){
    b.onclick=function(){excluirPessoa(b.getAttribute("data-id"))};
  });
}
function abrirConversa(id){
  aberto=id;
  var c=contatos[id];if(!c)return;
  c.naoLidas=0;
  $("fam-lista-tela").style.display="none";
  $("fam-conversa").style.display="block";
  $("fam-conversa-nome").textContent=nomeExibido(c);
  desenharMensagens();
  desenharLista();
  carregarMensagens(); // abrir a conversa busca na hora, sem esperar o relógio
}
function voltarLista(){
  aberto=null;
  $("fam-conversa").style.display="none";
  $("fam-lista-tela").style.display="block";
  desenharLista();
}

// --- Mensagens individuais ---
async function carregarMensagens(){
  if(!meuId)return;
  // Enviar chama carregarMensagens e o relógio também: duas cargas ao
  // mesmo tempo viam o mesmo ultimoTs velho e contavam a mesma
  // mensagem duas vezes. Uma de cada vez; a segunda só enfileira.
  if(carregandoMensagens){recarregarMensagens=true;return}
  carregandoMensagens=true;
  try{
  var ids=Object.keys(contatos);
  for(var k=0;k<ids.length;k++){
    var c=contatos[ids[k]];
    try{
      // Leitura incremental: depois da 1ª carga só pede o que chegou
      // depois do ultimoTs (antes baixava e decifrava o histórico
      // inteiro, com todos os áudios, a cada consulta).
      var desde=c.cargaInicialFeita?("&desde="+(c.ultimoTs||0)):"&antigas=1";
      var j=await apiGet("?codigo="+encodeURIComponent(codigo)+"&canal="+c.canal+desde);
      if(!j.success)continue;
      c.antigasCarregadas=true;
      var brutas=[],apagadas={};
      var decifradas=await Promise.all(j.mensagens.map(async function(m){
        var d=await decifrarCom(c.chavePar,m.pacote||{});
        return d?{id:m.id,de:d.de||m.de||"",texto:d.texto,tipo:d.tipo||"texto",audio:d.audio||"",mime:d.mime||"",dur:d.dur||0,ts:m.ts,alvo:d.alvo||""}:null;
      }));
      brutas=decifradas.filter(Boolean);
      // Apagar para todos: marcador cifrado com a chave só do par.
      // Só vale se quem apagou é o autor da mensagem; terceiro não
      // tem a chave do par e não consegue forjar nem apagar nada.
      brutas.forEach(function(m){
        if(m.tipo!=="apagar"||!m.alvo)return;
        var original=brutas.filter(function(x){return x.id===m.alvo})[0]||
          (c.msgs||[]).filter(function(x){return x.id===m.alvo})[0];
        if(original&&original.de===m.de)apagadas[m.alvo]=1;
      });
      // Ids que nasceram neste aparelho são meus, mesmo se o eco do
      // servidor voltar com remetente estranho/ausente.
      var idsProprios={};
      caixaSaida.forEach(function(x){idsProprios[x.id]=1});
      (c.msgs||[]).forEach(function(m){if(m.de===meuId)idsProprios[m.id]=1});
      // Base por contato, não global: contato que aparece depois da
      // primeira carga (recriado, presença tardia) não pode recontar
      // o histórico inteiro como novo e avisar logo após um envio meu.
      var primeiraDoContato=!c.cargaInicialFeita;
      var ultimoTsAntes=c.ultimoTs||0;
      var msgs=[];
      brutas.forEach(function(m){
        if(m.tipo==="apagar")return;
        m.apagada=!!apagadas[m.id];
        m.apagadaLocal=!!apagadasLocais[m.id];
        msgs.push(m);
        if(m.ts>c.ultimoTs)c.ultimoTs=m.ts;
      });
      c.cargaInicialFeita=true;
      var novasLista=primeiraDoContato?[]:msgs.filter(function(m){
        return ehMensagemRecebidaNova(m,c,meuId,idsProprios,ultimoTsAntes);
      }).sort(function(a,b){return (a.ts||0)-(b.ts||0)});
      var novas=novasLista.length;
      marcarVistos(brutas);
      // Ordem certa na tela: mensagem antiga em cima, nova embaixo.
      // Ordena pelo horário antes de desenhar, mesmo se o servidor ou
      // outro aparelho entregar fora de ordem. O texto em si nunca é
      // invertido: vai e volta exatamente como foi escrito.
      msgs.sort(function(a,b){return (a.ts||0)-(b.ts||0)});
      // Junta servidor + o que já estava na tela + caixa de saída:
      // se o servidor devolver lista incompleta (banco no limite),
      // nada some da conversa. Apagar continua valendo pelo marcador.
      var porId={};
      msgs.forEach(function(m){porId[m.id]=m});
      (c.msgs||[]).forEach(function(m){if(!porId[m.id]&&m.tipo!=="apagar")porId[m.id]=m});
      caixaSaida.filter(function(x){return x.canal===c.canal}).forEach(function(x){
        if(!porId[x.id])porId[x.id]=msgLocalDoPendente(x);
        else porId[x.id].enviando=!x.confirmado&&!porId[x.id].ts?true:porId[x.id].enviando;
      });
      Object.keys(apagadas).forEach(function(id){if(porId[id])porId[id].apagada=true});
      msgs=Object.keys(porId).map(function(id){return porId[id]})
        .sort(function(a,b){return (a.ts||0)-(b.ts||0)}).slice(-300);
      // Confirmado e já no servidor: sai da caixa de saída.
      var antesCaixa=caixaSaida.length;
      caixaSaida=caixaSaida.filter(function(x){
        return !(x.canal===c.canal&&x.confirmado&&j.mensagens.some(function(m){return m.id===x.id}));
      });
      if(caixaSaida.length!==antesCaixa)salvarCaixaSaida();
      var mudou=JSON.stringify(msgs)!==JSON.stringify(c.msgs);
      c.msgs=msgs;
      if(novas>0){
        if(!adicionados[c.id]){adicionados[c.id]=1;salvarAdicionados();salvarContatoEmbutido(c)}
        var ultimaNova=novasLista[novasLista.length-1];
        if(aberto!==c.id)c.naoLidas+=novas;
        if(ultimaNova&&(aberto!==c.id||document.hidden)&&reivindicar("msg-"+c.canal+"-"+ultimaNova.id)){
          tocarSom("mensagem",false);
          notificarMensagem(c,ultimaNova);
          try{if(window.Android&&Android.notificarMensagem)
            Android.notificarMensagem(nomeExibido(c),
              ultimaNova&&ultimaNova.tipo==="audio"?"":String((ultimaNova&&ultimaNova.texto)||"").slice(0,120),
              ultimaNova&&ultimaNova.tipo==="audio"?"audio":"texto",c.id)}catch(e){}
          if(window.Notification&&Notification.permission==="granted"&&document.hidden)
            new Notification("Voxcall",{body:nomeExibido(c)+(ultimaNova&&ultimaNova.tipo==="audio"?" te mandou um áudio":" te mandou uma mensagem")});
        }
        desenharLista();
      }
      if(mudou&&aberto===c.id)desenharMensagens();
    }catch(e){}
  }
  primeiraCarga=false;
  }finally{
    carregandoMensagens=false;
    if(recarregarMensagens){recarregarMensagens=false;carregarMensagens()}
  }
}
function desenharMensagens(){
  var caixa=$("fam-msgs");if(!caixa||!aberto)return;
  var c=contatos[aberto];
  var html=c.msgs.map(function(m){
    var hora=new Date(m.ts).toLocaleTimeString("pt-BR",{hour:"2-digit",minute:"2-digit"});
    if(m.apagada)
      return '<div class="fam-msg'+(m.de===meuId?" minha":"")+'"><b>'+esc(m.de===meuId?nome:nomeExibido(c))+'</b> <span>'+hora+'</span><br><i>'+(m.tipo==="audio"?"🚫 Áudio apagado":"🚫 Mensagem apagada")+'</i></div>';
    if(m.apagadaLocal)
      return '<div class="fam-msg'+(m.de===meuId?" minha":"")+'"><b>'+esc(m.de===meuId?nome:nomeExibido(c))+'</b> <span>'+hora+'</span><br><i>🚫 Apagada só para você</i></div>';
    var corpo=m.tipo==="audio"&&m.audio?'<audio controls preload="metadata" src="data:'+esc(m.mime||"audio/webm")+';base64,'+m.audio+'" style="width:100%"></audio><br><small>🎤 Áudio'+(m.dur?" de "+m.dur+"s":"")+'</small>':'<span class="fam-texto" dir="ltr">'+esc(m.texto)+'</span>';
    return '<div class="fam-msg'+(m.de===meuId?" minha":"")+'"><b>'+esc(m.de===meuId?nome:nomeExibido(c))+'</b> <span>'+hora+(m.enviando?" · enviando...":"")+'</span><br>'+corpo+
      '<br><button class="fam-apagar" data-id="'+esc(m.id)+'" data-minha="'+(m.de===meuId?"1":"0")+'" style="margin-top:6px">🗑 Apagar</button></div>';
  }).join("");
  caixa.innerHTML=html||'<p class="fam-vazio">Nenhuma mensagem ainda com '+esc(nomeExibido(c))+'. Escreva a primeira.</p>';
  caixa.querySelectorAll(".fam-apagar").forEach(function(b){
    b.onclick=function(){apagarMensagem(c,b.getAttribute("data-id"),b.getAttribute("data-minha")==="1")};
  });
  caixa.scrollTop=caixa.scrollHeight;
}
async function apagarMensagem(c,msgId,minha){
  if(minha){
    if(!confirm("Apagar esta mensagem para todos? Ela some para você e para "+nomeExibido(c)+", ficando só o aviso de mensagem apagada."))return;
    await enviarPara(c,{nome:nome,tipo:"apagar",alvo:msgId,de:meuId});
  }else{
    if(!confirm("Apagar esta mensagem só para você? "+nomeExibido(c)+" continua vendo no aparelho dela."))return;
    apagadasLocais[msgId]=1;
    try{localStorage.setItem("familia-apagadas-locais",JSON.stringify(apagadasLocais))}catch(e){}
    c.msgs.forEach(function(m){if(m.id===msgId)m.apagadaLocal=true});
    desenharMensagens();
  }
}
async function enviar(){
  if(!aberto)return;
  var inp=$("fam-texto"),texto=inp.value.trim();if(!texto)return;inp.value="";
  await enviarPara(contatos[aberto],{nome:nome,texto:texto,de:meuId});
}

// --- Aviso simples na tela (sem erro técnico) ---
function avisoSimples(texto){
  var card=document.createElement("div");
  card.className="fam-notificacao";
  card.style.cssText="background:#ffffff;color:#14231a;border:1px solid #cfe3d4;border-left:6px solid #1f9d55;border-radius:16px;padding:14px;font-size:17px;line-height:1.35;box-shadow:0 10px 28px rgba(20,40,25,.22)";
  card.innerHTML=esc(texto)+'<div style="margin-top:8px"><button>Fechar</button></div>';
  card.querySelector("button").onclick=function(){card.remove()};
  caixaNotificacoes().appendChild(card);
  setTimeout(function(){if(card.parentNode)card.remove()},15000);
}
function avisoCamera(texto){
  var a=$("fam-camera-aviso");
  if(a){a.textContent=texto;a.style.display=texto?"block":"none"}
  if(texto)avisoSimples(texto);
}
// Mensagem simples quando a webcam não abre: permissão negada, nenhuma
// webcam achada ou câmera ocupada por outro programa. A voz continua.
function mensagemErroCamera(e){
  var nomeErro=e&&e.name||"";
  if(nomeErro==="NotAllowedError"||nomeErro==="SecurityError")
    return "A câmera está bloqueada. Toque no cadeado ao lado do endereço do site, permita a câmera e toque em Ligar câmera de novo. A ligação de voz continua.";
  if(nomeErro==="NotFoundError"||nomeErro==="OverconstrainedError"||nomeErro==="DevicesNotFoundError")
    return "Não achei a câmera principal deste aparelho. Confira se a webcam do notebook está ligada e toque em Ligar câmera de novo. A ligação continua por voz, e a imagem da outra pessoa aparece se ela tiver câmera.";
  if(nomeErro==="NotReadableError"||nomeErro==="TrackStartError")
    return "A webcam está sendo usada por outro programa. Feche o outro programa que usa a câmera e toque em Ligar câmera de novo. A ligação de voz continua.";
  return "Não consegui ligar a câmera agora. Confira a permissão da câmera e tente de novo. A ligação de voz continua.";
}
// === CAMERA-PRINCIPAL-INICIO ===
// Escolha da câmera principal do notebook, sem DroidCam: câmera
// virtual (DroidCam, OBS, Snap, iVCam, EpocCam, Camo, ManyCam,
// XSplit...) nunca é a preferida; a embutida/principal do notebook
// (integrated, built-in, HD webcam...) ganha das outras.
function pontuarCamera(rotulo){
  var r=String(rotulo||"").toLowerCase();
  if(!r)return 0;
  if(/droidcam|obs|virtual|snap camera|ivcam|epoccam|camo|manycam|xsplit|iriun|vdo\.nin|nvidia broadcast/.test(r))return -100;
  var pontos=10;
  if(/integrated|built-?in|embutida|interna|principal/.test(r))pontos+=50;
  if(/hd (web)?cam|webcam|camera|câmera/.test(r))pontos+=20;
  if(/usb|externa|external/.test(r))pontos-=5;
  if(/front|frontal|user|selfie/.test(r))pontos+=30;
  if(/back|traseira|rear|environment/.test(r))pontos-=30;
  return pontos;
}
function escolherCameraPrincipal(dispositivos){
  var videos=(dispositivos||[]).filter(function(d){return d&&d.kind==="videoinput"});
  if(!videos.length)return null;
  var melhor=videos[0],melhorPontos=pontuarCamera(videos[0].label);
  for(var i=1;i<videos.length;i++){
    var p=pontuarCamera(videos[i].label);
    if(p>melhorPontos){melhor=videos[i];melhorPontos=p}
  }
  return melhor;
}
// === CAMERA-PRINCIPAL-FIM ===
async function abrirCamera(){
  if(!navigator.mediaDevices||!navigator.mediaDevices.getUserMedia)
    throw {name:"NotFoundError"};
  var base={width:{ideal:1280},height:{ideal:720}};
  if(modo==="app"){
    // Celular: câmera frontal automática.
    var streamApp=await navigator.mediaDevices.getUserMedia({video:Object.assign({facingMode:"user"},base)});
    var trackApp=streamApp.getVideoTracks()[0];
    if(!trackApp)throw {name:"NotFoundError"};
    return trackApp;
  }
  // Site no notebook: webcam principal/embutida automática, sem
  // DroidCam nem outra câmera virtual, sem apertar botão nenhum.
  var dispositivos=[];
  try{dispositivos=await navigator.mediaDevices.enumerateDevices()}catch(e){}
  var escolhida=escolherCameraPrincipal(dispositivos);
  if(escolhida&&escolhida.deviceId&&escolhida.label){
    var stream1=await navigator.mediaDevices.getUserMedia({
      video:Object.assign({deviceId:{exact:escolhida.deviceId}},base)});
    var track1=stream1.getVideoTracks()[0];
    if(track1)return track1;
  }
  // Sem rótulos ainda (permissão não dada): abre uma vez para o
  // navegador liberar os nomes, confere se caiu numa câmera virtual
  // e, se caiu, troca sozinho para a principal do notebook.
  var stream=await navigator.mediaDevices.getUserMedia({video:base});
  var track=stream.getVideoTracks()[0];
  if(!track)throw {name:"NotFoundError"};
  try{
    var depois=await navigator.mediaDevices.enumerateDevices();
    var principal=escolherCameraPrincipal(depois);
    var atualId=track.getSettings&&track.getSettings().deviceId;
    if(principal&&principal.deviceId&&atualId&&principal.deviceId!==atualId
       &&pontuarCamera(principal.label)>pontuarCamera(track.label)){
      var stream2=await navigator.mediaDevices.getUserMedia({
        video:Object.assign({deviceId:{exact:principal.deviceId}},base)});
      var track2=stream2.getVideoTracks()[0];
      if(track2){track.stop();return track2}
    }
  }catch(e){/* fica com a câmera que já abriu */}
  return track;
}
function atualizarVideos(){
  var local=$("fam-local"),remoto=$("fam-remoto");
  var temLocal=!!(chamada&&chamada.cameraLigada&&streamLocal&&streamLocal.getVideoTracks().some(function(t){return t.readyState==="live"&&t.enabled}));
  if(local){local.style.display=temLocal?"block":"none";if(temLocal&&local.srcObject!==streamLocal)local.srcObject=streamLocal;if(temLocal)local.play().catch(function(){})}
  var rotuloLocal=$("fam-local-rotulo");if(rotuloLocal)rotuloLocal.style.display=temLocal?"block":"none";
  var temRemoto=!!(chamada&&chamada.cameraOutro&&chamada.streamRemoto&&chamada.streamRemoto.getVideoTracks().some(function(t){return t.readyState==="live"&&!t.muted}));
  if(remoto){remoto.style.display=temRemoto?"block":"none";if(temRemoto)remoto.play().catch(function(){})}
  var rotuloRemoto=$("fam-remoto-rotulo");
  if(rotuloRemoto){rotuloRemoto.style.display=temRemoto?"block":"none";if(temRemoto&&chamada)rotuloRemoto.textContent=nomeExibido(chamada.contato)}
  var btn=$("fam-camera");
  if(btn){
    btn.style.display=(chamada&&pc)?"inline-block":"none";
    btn.textContent=chamada&&chamada.cameraLigada?"📷 Desligar câmera":"📷 Ligar câmera";
  }
  var btnDesligar=$("fam-desligar");
  if(btnDesligar&&chamada)btnDesligar.style.display="inline-block";
}
// Sinal de vida durante a ligação: se um lado fechar o app/aba ou cair,
// o outro percebe a falta do sinal e encerra também. Desligar de um
// lado encerra para todo mundo, nada fica "em ligação" sozinho.
function enviarVivo(){
  if(chamada&&chamada.contato)sinal("vivo",chamada.contato,chamada.callId,chamada.midia,null);
}
function vigiarChamada(){
  if(!chamada||!chamada.outroMandaVivo)return;
  // Com a mídia conectada a ligação está viva de verdade: sinal de
  // vida atrasado pelo servidor NÃO derruba a chamada. Só encerra
  // sozinho se não conectou e o outro sumiu por 45 segundos.
  if(pc&&pc.connectionState==="connected")return;
  if(Date.now()-(chamada.ultimoOutro||0)>45000)
    encerrar(false,"A ligação foi encerrada: a outra pessoa saiu ou a conexão caiu de verdade.");
}
setInterval(enviarVivo,5000);
setInterval(vigiarChamada,2000);
// Fechar a aba/app no meio: tenta avisar na hora com o pacote já cifrado.
window.addEventListener("pagehide",function(){
  if(!chamada||!chamada.corpoEncerrar)return;
  try{fetch(API,{method:"POST",headers:{"Content-Type":"application/json"},body:chamada.corpoEncerrar,keepalive:true})}catch(e){}
  try{if(chamada.corpoEncerrarMim)fetch(API,{method:"POST",headers:{"Content-Type":"application/json"},body:chamada.corpoEncerrarMim,keepalive:true})}catch(e){}
});
async function prepararEncerrar(){
  if(!chamada)return;
  try{
    var c=chamada.contato;
    var pacote=await cifrarCom(c.chavePar,{dados:null,nome:nome,instancia:minhaInstancia});
    chamada.corpoEncerrar=JSON.stringify({acao:"sinal",codigo:codigo,tipo:"encerrar",de:meuId,para:c.id,callId:chamada.callId,midia:chamada.midia,pacote:pacote});
    chamada.corpoEncerrarMim=JSON.stringify({acao:"sinal",codigo:codigo,tipo:"encerrar",de:meuId,para:meuId,callId:chamada.callId,midia:chamada.midia,pacote:pacote});
  }catch(e){}
}
function sinalParaMim(tipo){
  if(!chamada)return;
  sinal(tipo,chamada.contato,chamada.callId,chamada.midia,null,meuId);
}
// --- Ligações individuais WebRTC ---
async function sinal(tipo,contato,callId,midia,dados,paraId){
  var pacote=await cifrarCom(contato.chavePar,{dados:dados||null,nome:nome,instancia:minhaInstancia});
  var corpo={acao:"sinal",codigo:codigo,tipo:tipo,de:meuId,para:paraId||contato.id,callId:callId,midia:midia,pacote:pacote,
    sinalId:"s"+Date.now().toString(36)+Math.random().toString(36).slice(2,10)};
  // Oferta/resposta/encerrar repetem sozinhos até o servidor
  // confirmar a gravação: é isso que faz a ligação aparecer rápido
  // e sempre do outro lado, mesmo com o banco ocupado.
  var importante=["oferta","resposta","encerrar","recusar","atendida","renegociar","renegociar-resposta","camera"].indexOf(tipo)>=0;
  var tentativas=importante?12:1,ultimo=null;
  for(var i=0;i<tentativas;i++){
    try{ultimo=await apiPost(corpo);if(ultimo&&ultimo.success)return ultimo}catch(e){}
    if(i<tentativas-1)await new Promise(function(r){setTimeout(r,Math.min(2000,400*(i+1)))});
  }
  if(importante&&tipo==="oferta")
    avisoSimples("O servidor está ocupado e a ligação ainda não chegou para "+nomeExibido(contato)+". Continue tentando ligar de novo em alguns segundos.");
  return ultimo;
}
function novoPC(callId,contato,midia){
  pc=new RTCPeerConnection({iceCandidatePoolSize:4,iceServers:[{urls:"stun:stun.l.google.com:19302"},{urls:"stun:stun1.l.google.com:19302"},{urls:"stun:stun2.l.google.com:19302"},{urls:"stun:stun3.l.google.com:19302"}]});
  // Candidatos ICE em lote (250ms): um sinal só em vez de um POST por
  // candidato, a conexão fecha segundos antes.
  var loteIce=[],timerIce=null;
  pc.onicecandidate=function(e){
    if(!e.candidate)return;
    loteIce.push(e.candidate.toJSON());
    if(timerIce)return;
    timerIce=setTimeout(function(){timerIce=null;var lote=loteIce;loteIce=[];
      sinal("ice",contato,callId,midia,lote.length===1?lote[0]:lote)},250);
  };
  pc.ontrack=function(e){
    if(!chamada)return;
    chamada.streamRemoto=e.streams[0];
    var v=$("fam-remoto"),a=$("fam-remoto-audio");
    if(v){v.srcObject=e.streams[0];v.muted=true}
    if(a){a.srcObject=e.streams[0];a.play().catch(function(){})}
    if(e.track.kind==="video"){
      chamada.cameraOutro=true;
      e.track.onmute=function(){atualizarVideos()};
      e.track.onunmute=function(){if(chamada)chamada.cameraOutro=true;atualizarVideos()};
      e.track.onended=function(){if(chamada)chamada.cameraOutro=false;atualizarVideos()};
    }
    atualizarVideos();
  };
  pc.onconnectionstatechange=function(){
    if(!pc||!chamada)return;
    var estado=pc.connectionState;
    if(estado==="connected"){chamada.reconectando=false;mostrarChamada("Em ligação com "+nomeExibido(chamada.contato),false);return}
    if(estado==="disconnected"||estado==="failed"){
      // Não derruba na primeira falha: tenta reconectar (ICE restart
      // de quem ligou) e só encerra se não voltar em 30 segundos.
      if(!chamada.reconectando){
        chamada.reconectando=true;
        mostrarChamada("A conexão falhou. Tentando reconectar com "+nomeExibido(chamada.contato)+"...",false);
        if(chamada.souQuemLiga)setTimeout(async function(){
          try{
            if(!pc||!chamada)return;
            var oferta=await pc.createOffer({iceRestart:true});
            await pc.setLocalDescription(oferta);
            await sinal("renegociar",chamada.contato,chamada.callId,chamada.midia,oferta);
          }catch(e){}
        },1500);
      }
      var meuPc=pc;
      setTimeout(function(){
        if(pc===meuPc&&chamada&&(pc.connectionState==="disconnected"||pc.connectionState==="failed"))
          encerrar(true,"A ligação caiu: a conexão de internet de um dos lados falhou e não voltou em 30 segundos. Ligue de novo.");
      },30000);
    }
  };
  return pc;
}
async function midiaLocal(video){
  streamLocal=await navigator.mediaDevices.getUserMedia({audio:true});
  if(chamada){chamada.cameraLigada=false;chamada.videoSender=null}
  if(video){
    try{
      var track=await abrirCamera();
      streamLocal.addTrack(track);
      if(chamada)chamada.cameraLigada=true;
      avisoCamera("");
    }catch(e){
      // Sem webcam/permissão: avisa em português simples e a voz continua.
      avisoCamera(mensagemErroCamera(e));
    }
  }
  var v=$("fam-local");if(v){v.srcObject=streamLocal;v.muted=true}
  atualizarVideos();
  return streamLocal;
}
async function renegociar(){
  if(!pc||!chamada||pc.signalingState!=="stable")return;
  var oferta=await pc.createOffer();
  await pc.setLocalDescription(oferta);
  await sinal("renegociar",chamada.contato,chamada.callId,"video",oferta);
}
// Ligar/desligar a câmera NO MEIO da ligação, sem desligar e ligar de
// novo: o vídeo entra (ou sai) ao vivo para a outra pessoa.
async function alternarCamera(){
  if(!chamada||!pc)return;
  var btn=$("fam-camera");if(btn)btn.disabled=true;
  try{
    if(chamada.cameraLigada){
      streamLocal.getVideoTracks().forEach(function(t){t.stop();streamLocal.removeTrack(t)});
      if(chamada.videoSender){try{await chamada.videoSender.replaceTrack(null)}catch(e){}}
      chamada.cameraLigada=false;
      atualizarVideos();
      await sinal("camera",chamada.contato,chamada.callId,chamada.midia,{ligada:false});
    }else{
      var track;
      try{track=await abrirCamera()}
      catch(e){avisoCamera(mensagemErroCamera(e));return}
      avisoCamera("");
      streamLocal.addTrack(track);
      if(chamada.videoSender){
        await chamada.videoSender.replaceTrack(track);
      }else{
        chamada.videoSender=pc.addTrack(track,streamLocal);
        await renegociar();
      }
      chamada.cameraLigada=true;
      chamada.midia="video";
      atualizarVideos();
      await sinal("camera",chamada.contato,chamada.callId,"video",{ligada:true});
    }
  }finally{if(btn)btn.disabled=false;atualizarVideos()}
}
// --- Modificador de voz embutido na ligação ---
// Pitch (grave/agudo) e timbre ajustados ao vivo no áudio que vai
// para a outra pessoa. Retorno da própria voz modificada: SÓ com
// fones de ouvido conectados. Sem fones, nada sai no alto-falante
// de quem fala (sem microfonia); com fones, ele se ouve modificado.
// Separado do
// app Modificador de Voz dele e fora do KorweBot: só no painel da
// família dele e no app Voxcall.
var modVoz={ligado:localStorage.getItem("familia-modvoz")==="1",
  pitch:Number(localStorage.getItem("familia-modvoz-pitch")||0),
  timbre:Number(localStorage.getItem("familia-modvoz-timbre")||0)};
if(!(modVoz.pitch>=-6&&modVoz.pitch<=6))modVoz.pitch=0;
if(!(modVoz.timbre>=-50&&modVoz.timbre<=50))modVoz.timbre=0;
function salvarModVoz(){
  localStorage.setItem("familia-modvoz",modVoz.ligado?"1":"0");
  localStorage.setItem("familia-modvoz-pitch",String(modVoz.pitch));
  localStorage.setItem("familia-modvoz-timbre",String(modVoz.timbre));
}
// === FONES-INICIO ===
// Sem fones: retorno desligado (não ouve a si mesmo, sem microfonia).
// Com fones: retorno ligado (ouve a própria voz modificada nos fones).
var fonesConectados=false;
function ganhoRetornoModVoz(ligado,fones){return (ligado&&fones)?0.85:0}
function atualizarRetornoModVoz(){
  if(chamada&&chamada.modificador&&chamada.modificador.retorno){
    try{chamada.modificador.retorno.gain.value=ganhoRetornoModVoz(modVoz.ligado,fonesConectados)}catch(e){}
  }
  var aviso=$("fam-modvoz-retorno");
  if(aviso)aviso.textContent=fonesConectados?
    "Fones conectados: você ouve a sua voz modificada nos fones. A outra pessoa também ouve modificada.":
    "Sem fones: você não ouve a sua voz modificada no alto-falante, para não dar microfonia. A outra pessoa ouve modificada. Coloque fones para se ouvir.";
}
window.__familiaFones=function(ligado){
  fonesConectados=!!ligado;
  atualizarRetornoModVoz();
};
function detectarFones(){
  // App Android: o aparelho avisa de verdade (fio, USB ou Bluetooth).
  try{
    if(window.Android&&window.Android.fonesConectados){
      fonesConectados=!!window.Android.fonesConectados();
      atualizarRetornoModVoz();return;
    }
  }catch(e){}
  // Site: só liga o retorno se o navegador mostrar uma saída de fones.
  try{
    if(navigator.mediaDevices&&navigator.mediaDevices.enumerateDevices){
      navigator.mediaDevices.enumerateDevices().then(function(lista){
        fonesConectados=lista.some(function(d){
          return d.kind==="audiooutput"&&/headphone|headset|fone|earbud|airpods|bluetooth/i.test(d.label||"");
        });
        atualizarRetornoModVoz();
      }).catch(function(){});
    }
  }catch(e){}
}
try{
  if(navigator.mediaDevices&&navigator.mediaDevices.addEventListener)
    navigator.mediaDevices.addEventListener("devicechange",detectarFones);
}catch(e){}
// === FONES-FIM ===
// === PITCH-INICIO ===
// Deslocamento de pitch por linhas de atraso com crossfade: muda o
// tom sem mudar a velocidade da fala. Fator 1 = voz normal.
function fatorPitch(semitons){return Math.pow(2,Number(semitons||0)/12)}
function processarPitch(entrada,saida,estado,fator){
  var buf=estado.buf,tamanho=buf.length;
  for(var i=0;i<entrada.length;i++){
    buf[estado.escrita]=entrada[i];
    var soma=0;
    for(var v=0;v<2;v++){
      var fase=(estado.fase+v*0.5)%1;
      var atraso=fase*estado.janela;
      var pos=estado.escrita-atraso;
      while(pos<0)pos+=tamanho;
      var i0=Math.floor(pos)%tamanho,i1=(i0+1)%tamanho,frac=pos-Math.floor(pos);
      var janela=0.5-0.5*Math.cos(2*Math.PI*fase);
      soma+=(buf[i0]*(1-frac)+buf[i1]*frac)*janela;
    }
    saida[i]=soma;
    estado.escrita=(estado.escrita+1)%tamanho;
    estado.fase=(estado.fase+(1-fator)/estado.janela)%1;
    if(estado.fase<0)estado.fase+=1;
  }
}
// === PITCH-FIM ===
function criarTrilhaModificada(trackOriginal){
  var ctx=new (window.AudioContext||window.webkitAudioContext)();
  var fonte=ctx.createMediaStreamSource(new MediaStream([trackOriginal]));
  var proc=ctx.createScriptProcessor(4096,1,1);
  var estado={buf:new Float32Array(ctx.sampleRate),escrita:0,fase:0,janela:Math.floor(ctx.sampleRate*0.06)};
  proc.onaudioprocess=function(e){
    processarPitch(e.inputBuffer.getChannelData(0),e.outputBuffer.getChannelData(0),estado,fatorPitch(modVoz.pitch));
  };
  var filtro=ctx.createBiquadFilter();
  filtro.type="peaking";filtro.frequency.value=900;filtro.Q.value=0.7;
  filtro.gain.value=modVoz.timbre/4;
  var grave=ctx.createBiquadFilter();
  grave.type="lowshelf";grave.frequency.value=220;grave.gain.value=-modVoz.timbre/5;
  var destino=ctx.createMediaStreamDestination();
  // Retorno da própria voz: ganho zero sem fones (nada no
  // alto-falante, sem microfonia) e ligado com fones conectados.
  var retorno=ctx.createGain();
  retorno.gain.value=ganhoRetornoModVoz(modVoz.ligado,fonesConectados);
  fonte.connect(proc);proc.connect(filtro);filtro.connect(grave);grave.connect(destino);
  grave.connect(retorno);retorno.connect(ctx.destination);
  return {ctx:ctx,proc:proc,filtro:filtro,grave:grave,retorno:retorno,track:destino.stream.getAudioTracks()[0]};
}
function atualizarModVozUI(){
  var btn=$("fam-modvoz");if(btn)btn.textContent=modVoz.ligado?"🎛 Modificador de voz: LIGADO":"🎛 Modificador de voz: DESLIGADO";
  var p=$("fam-modvoz-pitch");if(p)p.value=modVoz.pitch;
  var t=$("fam-modvoz-timbre");if(t)t.value=modVoz.timbre;
  var rot=$("fam-modvoz-rotulo");
  if(rot)rot.textContent="Pitch: "+(modVoz.pitch>0?"+"+modVoz.pitch:modVoz.pitch)+" (grave ← → agudo) · Timbre: "+modVoz.timbre;
  var painel=$("fam-modvoz-painel");
  if(painel)painel.style.display=(chamada&&pc)?"block":"none";
  atualizarRetornoModVoz();
}
async function aplicarModVoz(){
  if(!chamada||!pc||!chamada.audioSender||!chamada.audioOriginal)return;
  try{
    detectarFones();
    if(modVoz.ligado){
      if(!chamada.modificador)chamada.modificador=criarTrilhaModificada(chamada.audioOriginal);
      await chamada.audioSender.replaceTrack(chamada.modificador.track);
      atualizarRetornoModVoz();
    }else{
      if(chamada.modificador&&chamada.modificador.retorno){try{chamada.modificador.retorno.gain.value=0}catch(e){}}
      await chamada.audioSender.replaceTrack(chamada.audioOriginal);
      if(chamada.modificador){try{chamada.modificador.ctx.close()}catch(e){} chamada.modificador=null}
    }
  }catch(e){avisoSimples("Não consegui ligar o modificador de voz agora. A ligação continua com sua voz normal.")}
  atualizarModVozUI();
}
async function alternarModVoz(){
  modVoz.ligado=!modVoz.ligado;salvarModVoz();
  await aplicarModVoz();
}
function ajustarModVoz(){
  var p=$("fam-modvoz-pitch"),t=$("fam-modvoz-timbre");
  if(p)modVoz.pitch=Number(p.value);
  if(t)modVoz.timbre=Number(t.value);
  salvarModVoz();
  if(chamada&&chamada.modificador){
    chamada.modificador.filtro.gain.value=modVoz.timbre/4;
    chamada.modificador.grave.gain.value=-modVoz.timbre/5;
  }
  atualizarModVozUI();
}
function mostrarChamada(texto,atender){
  var o=$("fam-chamada");if(!o)return;o.style.display="block";
  $("fam-chamada-texto").textContent=texto;
  $("fam-atender").style.display=atender?"inline-block":"none";
  var bd=$("fam-desligar");
  bd.style.display="inline-block";
  bd.textContent=atender?"❌ Recusar":"📞 Desligar";
  atualizarVideos();atualizarModVozUI();
}
async function ligar(video){
  if(!aberto){alert("Abra a conversa da pessoa primeiro.");return}
  var c=contatos[aberto];
  // Ligar por voz ou por vídeo direto já entra no contato da pessoa,
  // sem ele precisar clicar no contato nem procurar a conversa.
  abrirConversa(c.id);
  iniciarProcessando();
  try{
    var callId="c"+Date.now().toString(36)+Math.random().toString(36).slice(2,8);
    chamada={callId:callId,contato:c,midia:video?"video":"voz",souQuemLiga:true,ices:[],cameraLigada:false,cameraOutro:false,ultimoOutro:Date.now(),outroMandaVivo:false};
    var stream=await midiaLocal(video);
    novoPC(callId,c,chamada.midia);
    stream.getTracks().forEach(function(t){var s=pc.addTrack(t,stream);if(t.kind==="video")chamada.videoSender=s;if(t.kind==="audio"){chamada.audioSender=s;chamada.audioOriginal=t}});
    if(modVoz.ligado)await aplicarModVoz();
    prepararEncerrar();enviarVivo();
    tocarSom("ligando",false);
    var oferta=await pc.createOffer();await pc.setLocalDescription(oferta);
    await sinal("oferta",c,callId,chamada.midia,oferta);
    iniciarEscutaComandos();
    mostrarChamada("Ligando para "+nomeExibido(c)+" ("+(video?"vídeo":"voz")+")...",false);
  }catch(e){alert("Não consegui abrir microfone/câmera. Confira a permissão.");encerrar(false)}finally{pararProcessando()}
}
async function atender(){
  if(!chamada||!chamada.oferta)return;
  pararSom();fecharNotifLigacao();
  // Atendeu voz ou vídeo: entra automaticamente no contato de quem
  // ligou, para a câmera dela aparecer em tela sem ele clicar em
  // nada. No vídeo, a webcam principal do notebook (ou a frontal do
  // celular) já entra automática em midiaLocal, sem DroidCam e sem
  // apertar botão de câmera. Na voz, a câmera continua desligada
  // até alguém tocar em Ligar câmera.
  abrirConversa(chamada.contato.id);
  iniciarProcessando();
  try{
    var stream=await midiaLocal(chamada.midia==="video");
    novoPC(chamada.callId,chamada.contato,chamada.midia);
    stream.getTracks().forEach(function(t){var s=pc.addTrack(t,stream);if(t.kind==="video")chamada.videoSender=s;if(t.kind==="audio"){chamada.audioSender=s;chamada.audioOriginal=t}});
    if(modVoz.ligado)await aplicarModVoz();
    prepararEncerrar();enviarVivo();sinalParaMim("atendida");
    await pc.setRemoteDescription(chamada.oferta);
    for(var i=0;i<(chamada.ices||[]).length;i++){try{await pc.addIceCandidate(chamada.ices[i])}catch(e){}}
    var resp=await pc.createAnswer();await pc.setLocalDescription(resp);
    await sinal("resposta",chamada.contato,chamada.callId,chamada.midia,resp);
    mostrarChamada("Em ligação com "+nomeExibido(chamada.contato),false);
  }catch(e){alert("Não consegui atender. Confira microfone/câmera.");encerrar(true)}finally{pararProcessando()}
}
function encerrar(avisar,motivo){
  pararSom();
  if(chamada&&chamada.modificador){try{chamada.modificador.ctx.close()}catch(e){} chamada.modificador=null}
  if(avisar&&chamada){sinal("encerrar",chamada.contato,chamada.callId,chamada.midia,null);sinalParaMim("encerrar")}
  if(pc){try{pc.close()}catch(e){} pc=null}
  if(streamLocal){streamLocal.getTracks().forEach(function(t){t.stop()});streamLocal=null}
  chamada=null;fecharNotifLigacao();
  if(comandosLigados)setTimeout(iniciarEscutaComandos,600);else pararEscutaComandos();
  var o=$("fam-chamada");if(o)o.style.display="none";
  var v=$("fam-remoto");if(v){v.srcObject=null;v.style.display="none"}
  var a=$("fam-remoto-audio");if(a)a.srcObject=null;
  var l=$("fam-local");if(l){l.srcObject=null;l.style.display="none"}
  avisoCamera("");
  if(motivo)avisoSimples(motivo);
}
async function checarSinais(){
  if(!meuId)return true;
  try{
    var j=await apiGet("?codigo="+encodeURIComponent(codigo)+"&sinais=1&para="+meuId+"&desde="+ultimoSinal);
    if(!j.success)return false;
    for(var i=0;i<j.sinais.length;i++){
      var s=j.sinais[i];
      if(s.ts>ultimoSinal)ultimoSinal=s.ts;
      if(vistos[s.id]||s.para!==meuId)continue;vistos[s.id]=1;
      if(s.de===meuId){
        // Outro aparelho/aba dele: desligou/recusou/atendeu lá, encerra aqui.
        if(chamada&&s.callId===chamada.callId&&["encerrar","recusar","atendida"].indexOf(s.tipo)>=0){
          var dm=await decifrarCom(chamada.contato.chavePar,s.pacote||{});
          if(dm&&dm.instancia&&dm.instancia!==minhaInstancia)
            encerrar(false,s.tipo==="atendida"?"Você atendeu em outro aparelho.":"Ligação encerrada em outro aparelho seu.");
        }
        continue;
      }
      var c=contatos[s.de];
      if(!c){await carregarContatos();c=contatos[s.de];if(!c)continue}
      var d=await decifrarCom(c.chavePar,s.pacote||{});if(!d)continue;
      if(chamada&&s.callId===chamada.callId&&s.de===chamada.contato.id){
        chamada.ultimoOutro=Date.now();
        if(s.tipo==="vivo")chamada.outroMandaVivo=true;
      }
      if(s.tipo==="oferta"&&!chamada&&Date.now()-s.ts>90000){/* oferta vencida: não toca */}
      else if(s.tipo==="oferta"&&!chamada){
        if(!adicionados[c.id]){adicionados[c.id]=1;salvarAdicionados();salvarContatoEmbutido(c);desenharLista()}
        chamada={callId:s.callId,contato:c,midia:s.midia,oferta:d.dados,ices:[],cameraLigada:false,cameraOutro:s.midia==="video",ultimoOutro:Date.now(),outroMandaVivo:false};prepararEncerrar();enviarVivo();
        if(reivindicar("lig-"+s.callId)){tocarSom("ligacao",true);notificarLigacao(c,s.midia);
          try{if(window.Android&&Android.notificarLigacao)Android.notificarLigacao(nomeExibido(c),s.midia)}catch(e){}}
        if(acaoPendente==="atender"){acaoPendente=null;setTimeout(atender,300)}
        else if(acaoPendente==="recusar"){acaoPendente=null;setTimeout(recusar,300)}
        iniciarEscutaComandos();
        mostrarChamada(nomeExibido(c)+" está ligando ("+(s.midia==="video"?"vídeo":"voz")+")",true);
        if(window.Notification&&Notification.permission==="granted"&&document.hidden)
          new Notification("Voxcall",{body:nomeExibido(c)+" está ligando"});
      }else if(s.tipo==="resposta"&&chamada&&s.callId===chamada.callId&&s.de===chamada.contato.id&&pc){
        pararSom();
        await pc.setRemoteDescription(d.dados);
        mostrarChamada("Em ligação com "+nomeExibido(c),false);
      }else if(s.tipo==="ice"&&chamada&&s.callId===chamada.callId&&s.de===chamada.contato.id){
        var candidatos=Array.isArray(d.dados)?d.dados:[d.dados];
        for(var ci=0;ci<candidatos.length;ci++){
          if(pc&&pc.remoteDescription){try{await pc.addIceCandidate(candidatos[ci])}catch(e){}}
          else chamada.ices.push(candidatos[ci]);
        }
      }else if(s.tipo==="renegociar"&&chamada&&s.callId===chamada.callId&&s.de===chamada.contato.id&&pc){
        // A outra pessoa ligou a câmera no meio: aceita o vídeo ao vivo.
        try{
          if(pc.signalingState!=="stable"){
            if(chamada.souQuemLiga)continue; // os dois ao mesmo tempo: quem ligou espera
            await pc.setLocalDescription({type:"rollback"});
          }
          await pc.setRemoteDescription(d.dados);
          var resp2=await pc.createAnswer();await pc.setLocalDescription(resp2);
          await sinal("renegociar-resposta",c,s.callId,"video",resp2);
          chamada.midia="video";atualizarVideos();
        }catch(e){}
      }else if(s.tipo==="renegociar-resposta"&&chamada&&s.callId===chamada.callId&&s.de===chamada.contato.id&&pc){
        if(pc.signalingState==="have-local-offer"){try{await pc.setRemoteDescription(d.dados)}catch(e){}}
        atualizarVideos();
      }else if(s.tipo==="camera"&&chamada&&s.callId===chamada.callId&&s.de===chamada.contato.id){
        chamada.cameraOutro=!!(d.dados&&d.dados.ligada);
        if(chamada.cameraOutro)chamada.midia="video";
        atualizarVideos();
      }else if((s.tipo==="encerrar"||s.tipo==="recusar")&&chamada&&s.callId===chamada.callId&&s.de===chamada.contato.id){
        encerrar(false,s.tipo==="recusar"?nomeExibido(c)+" recusou a ligação. Ligação encerrada.":"Ligação encerrada por "+nomeExibido(c)+".");
      }
    }
    return true;
  }catch(e){return false}
}

// Pedido digitado na barra de escrever dele (Modo Tecnologia e chat):
// "manda mensagem pra minha mãe dizendo que..." é executado aqui e
// respondido por texto no cartão, mesmo sem microfone. Qualquer outro
// texto segue o caminho normal do site, sem interceptar.
function pedidoDigitado(texto){
  if(modo!=="davi"||!meuId)return false;
  var limpo=normalizar(texto).trim();
  var ehPedido=analisarPedidoMensagem(texto,listaParaPedido())!==null
    ||(pedidoPendente&&/^(autorizo|autoriza|pode enviar|cancelar|cancela|desiste)\b/.test(limpo));
  if(!ehPedido)return false;
  processarPedidoMensagem(texto);
  return true;
}
function ligarBarraDeEscrever(){
  if(modo!=="davi"||window.__familiaBarraLigada)return;
  window.__familiaBarraLigada=true;
  document.addEventListener("keydown",function(e){
    if(e.key!=="Enter"||e.shiftKey)return;
    var alvo=e.target;
    if(!alvo||(alvo.id!=="tech-text-input"&&alvo.id!=="composer-input"))return;
    if(pedidoDigitado(alvo.value)){e.preventDefault();e.stopPropagation();alvo.value=""}
  },true);
  document.addEventListener("click",function(e){
    var b=e.target&&e.target.closest?e.target.closest("#tech-text-send"):null;
    if(!b)return;
    var inp=$("tech-text-input");
    if(inp&&pedidoDigitado(inp.value)){e.preventDefault();e.stopPropagation();inp.value=""}
  },true);
  document.addEventListener("submit",function(e){
    if(!e.target||e.target.id!=="composer-form")return;
    var inp=$("composer-input");
    if(inp&&pedidoDigitado(inp.value)){e.preventDefault();e.stopPropagation();inp.value=""}
  },true);
}

// --- Entrar com Google (opcional) ---
// Painel oficial do Google com todas as contas do aparelho/PC para
// escolher; nunca pedimos a senha do Google. Mesma conta no PC e no
// celular, no mesmo código da família = mesmo contato, mesmas
// conversas, igual WhatsApp. Conta diferente no mesmo código = contato
// novo, separado. O código da família continua sendo a porta do grupo;
// quem prefere nome + código pessoal continua entrando assim.
var GOOGLE_CLIENT_ID="123225884903-5qmglkf7sus5akjsnh6ei70qpt35d692.apps.googleusercontent.com";
async function aplicarLoginGoogle(segredo,nomeGoogle,emailGoogle,sessao,admin){
  if(!segredo)return false;
  var derivado=(await sha256hex("conversa-familia-google-v1:"+segredo)).slice(0,20).toUpperCase();
  if(meuId)sairFamilia();
  pessoal=derivado;
  if(nomeGoogle)nome=nomeGoogle.slice(0,40);
  if(!nome)nome="Parente";
  usandoGoogle=true;googleEmail=emailGoogle||"";
  sessaoGoogle=sessao||"";
  souAdmin=!!admin&&!!sessaoGoogle;
  aplicarVisualDavi();
  localStorage.setItem("familia-nome",nome);
  localStorage.setItem("familia-codigo",codigo);
  localStorage.setItem("familia-pessoal",pessoal);
  localStorage.setItem("familia-google","1");
  localStorage.setItem("familia-google-email",googleEmail);
  localStorage.setItem("familia-google-sessao",sessaoGoogle);
  localStorage.setItem("familia-admin",souAdmin?"1":"0");
  var login=$("fam-login");if(login)login.style.display="none";
  entrarDireto();
  return true;
}
async function concluirGoogleSite(credencial){
  try{
    var r=await comProcessando(apiPostComRetry({acao:"google-login",via:"site",codigo:codigo,credencial:credencial}));
    if(!r||!r.success||!r.segredo){mostrarErroLogin((r&&r.error)||"Não consegui entrar com o Google agora.");return}
    await aplicarLoginGoogle(r.segredo,r.nome,r.email,r.sessao,r.admin);
  }catch(e){mostrarErroLogin("Sem conexão para confirmar o login do Google. Confira a internet e tente de novo.")}
}
function mostrarErroLogin(txt){
  var e=$("fam-erro");if(e)e.textContent=txt;else alert(txt);
  var login=$("fam-login");if(login&&!meuId)login.style.display="block";
}
function carregarGis(){
  return new Promise(function(res,rej){
    if(window.google&&window.google.accounts)return res(window.google);
    var sc=document.createElement("script");
    sc.src="https://accounts.google.com/gsi/client";sc.async=true;sc.defer=true;
    sc.onload=function(){res(window.google)};
    sc.onerror=function(){rej(new Error("gis"))};
    document.head.appendChild(sc);
  });
}
async function abrirPainelGoogle(){
  // Site: painel de contas do Google neste PC. App: o Google bloqueia
  // login dentro do WebView, então abre o navegador do celular, onde
  // aparecem todas as contas do aparelho, e volta para o app.
  var campo=$("fam-codigo");
  var cod=((campo&&campo.value)||codigo||"").trim().toUpperCase();
  if(!/^[A-Z0-9-]{8,24}$/.test(cod)){
    mostrarErroLogin("Escreva primeiro o código da família (pelo menos 8 letras ou algarismos) e depois toque em Entrar com Google.");
    return;
  }
  codigo=cod;
  localStorage.setItem("familia-codigo",codigo);
  if(modo==="app"){
    if(window.Android&&Android.entrarGoogle){Android.entrarGoogle(codigo);return}
    window.open("https://korwebot.pages.dev/familia-google.html?codigo="+encodeURIComponent(codigo),"_blank");
    return;
  }
  // Site: janela própria do Voxcall para o Google. Na mesma página
  // do KorweBot os dois logins disputam o mesmo GIS (o initialize
  // de um sobrescreve o callback do outro) e o painel de contas
  // podia não abrir ou voltar para o login errado. Na janela
  // própria só existe o login do Voxcall; ela devolve o código de
  // troca de uso único para este painel por postMessage.
  if(!window.__familiaGoogleListener){
    window.__familiaGoogleListener=true;
    window.addEventListener("message",function(ev){
      if(ev.origin!=="https://korwebot.pages.dev")return;
      var d=ev.data||{};
      if(d.tipo==="voxcall-google-troca"&&/^[a-f0-9]{32}$/.test(String(d.troca||"")))
        window.__familiaGoogleTroca(d.troca);
    });
  }
  var janelaGoogle=window.open(
    "https://korwebot.pages.dev/familia-google.html?via=site&codigo="+encodeURIComponent(codigo),
    "voxcall-google","width=480,height=640");
  if(janelaGoogle){
    mostrarErroLogin("Escolha sua conta do Google na janela que abriu. Ao confirmar, ela fecha sozinha e você entra aqui.");
    try{janelaGoogle.focus()}catch(e){}
    return;
  }
  mostrarErroLogin("O navegador bloqueou a janela do Google. Permita janelas para este site ou escolha sua conta no botão do Google aqui embaixo.");
  try{
    var google=await carregarGis();
    google.accounts.id.initialize({client_id:GOOGLE_CLIENT_ID,callback:function(resp){
      if(!resp||!resp.credential){mostrarErroLogin("Login do Google cancelado.");return}
      concluirGoogleSite(resp.credential);
    }});
    try{google.accounts.id.disableAutoSelect()}catch(e){}
    var caixa=$("fam-google-botao");
    if(caixa&&!caixa.hasChildNodes())
      google.accounts.id.renderButton(caixa,{theme:"outline",size:"large",text:"signin_with",locale:"pt-BR",width:320});
    google.accounts.id.prompt(function(n){
      if(n&&(n.isNotDisplayed()||n.isSkippedMoment()))
        mostrarErroLogin("Escolha sua conta no botão do Google aqui embaixo: aparecem todas as contas deste PC.");
    });
  }catch(e){mostrarErroLogin("Não consegui abrir o painel do Google. Confira a internet e tente de novo.")}
}
// Retorno do navegador para o app (código de troca de uso único).
window.__familiaGoogleTroca=async function(troca){
  var cod=(localStorage.getItem("familia-codigo")||codigo||"").trim().toUpperCase();
  codigo=cod;
  try{
    var r=await comProcessando(apiPostComRetry({acao:"google-trocar",codigo:codigo,troca:String(troca||"").trim()}));
    if(!r||!r.success||!r.segredo){mostrarErroLogin((r&&r.error)||"Retorno do Google inválido.");return false}
    return await aplicarLoginGoogle(r.segredo,r.nome,r.email,r.sessao,r.admin);
  }catch(e){mostrarErroLogin("Sem conexão para concluir o login do Google.");return false}
};
function sairFamilia(){
  encerrar(false);pararEscutaComandos();
  meuId="";minhaChavePriv=null;minhaPub=null;chaveFamilia=null;minhaPrivJwk=null;
  contatos={};aberto=null;primeiraCarga=true;vistos={};ultimoSinal=Date.now()-5000;entrando=false;
  var chat=$("fam-chat");if(chat)chat.style.display="none";
  var login=$("fam-login");if(login)login.style.display="block";
}
async function trocarContaGoogle(){
  if(!confirm("Trocar de conta do Google? A conta nova entra como um contato novo no grupo, com conversas próprias, sem misturar com a conta atual. Voltando para a conta atual depois, você volta a ser o mesmo contato de antes."))return;
  sairFamilia();
  usandoGoogle=false;googleEmail="";sessaoGoogle="";souAdmin=false;
  localStorage.removeItem("familia-google");localStorage.removeItem("familia-google-email");
  localStorage.removeItem("familia-google-sessao");localStorage.removeItem("familia-admin");
  aplicarVisualDavi();
  var campo=$("fam-codigo");if(campo)campo.value=codigo;
  abrirPainelGoogle();
}
// --- Tela ---
function montar(){
  var raiz=$("familia-raiz");if(!raiz)return;
  raiz.setAttribute("dir","ltr");raiz.className="fam-raiz";
  raiz.innerHTML=
  '<div id="fam-login" style="display:none"><img src="'+LOGO_VOXCALL+'" alt="Logo do Voxcall" style="width:96px;height:96px;display:block;margin:0 auto 8px"><h2>Voxcall</h2>'+
  '<p>Conversas individuais com parentes próximos, igual WhatsApp. Só entra com o código da família.</p>'+
  '<label>Seu nome<br><input id="fam-nome" autocomplete="name" value="'+esc(nome)+'"></label>'+
  '<label>Código da família<br><input id="fam-codigo" autocapitalize="characters" value="'+esc(codigo)+'"></label>'+
  '<label>Seu código pessoal (só seu, invente e guarde; use o mesmo no celular e no PC)<br><input id="fam-pessoal" autocapitalize="characters" value="'+esc(pessoal)+'"></label>'+
  '<button id="fam-entrar">Entrar</button>'+
  '<p>ou</p><button id="fam-google" style="background:#fff;color:#111;border:2px solid #888">Entrar com Google</button>'+
  '<div id="fam-google-botao" style="display:flex;justify-content:center;margin:8px 0"></div>'+
  '<small>Com o Google aparecem todas as contas deste aparelho para você escolher. Mesma conta no PC e no celular = mesmo contato e mesmas conversas. Conta diferente = contato novo. O código da família continua sendo pedido aqui em cima.</small>'+
  '<label>Código de retorno do Google (só se não voltou sozinho)<br><input id="fam-troca"></label><button id="fam-troca-usar">Usar código de retorno</button>'+
  '<p id="fam-erro"></p></div>'+
  '<div id="fam-chat" style="display:none">'+
  '<div id="fam-lista-tela"><div class="fam-topo"><img src="'+LOGO_VOXCALL+'" alt="" style="width:34px;height:34px;vertical-align:middle;margin-right:8px"><b>Voxcall</b></div>'+
  '<p>Quem entrou com o mesmo código da família aparece aqui pelo nome. Toque numa pessoa para conversar só com ela.</p><p id="fam-eu"></p><div id="fam-lista"></div>'+
  '<div class="fam-nomes"><button id="fam-meu-nome">✏️ Mudar meu nome e código secreto</button><button id="fam-trocar-google">🔄 Trocar conta Google</button><button id="fam-sons-dados" style="display:none"></button></div>'+
  '<div id="fam-mudar-conta" style="display:none"><label>Seu nome novo<br><input id="fam-novo-nome"></label>'+
  '<label>Código secreto novo (deixe vazio para manter o atual)<br><input id="fam-novo-pessoal" autocapitalize="characters" placeholder="Novo código secreto"></label>'+
  '<small>Você continua a mesma pessoa, sem perder contatos nem conversas. Se trocar o código secreto, guarde o novo: o antigo deixa de valer e nos seus outros aparelhos você precisa digitar o código novo para entrar como você mesmo.</small><br>'+
  '<button id="fam-salvar-conta">Salvar</button><button id="fam-cancelar-conta">Cancelar</button><p id="fam-conta-erro"></p></div>'+
  (modo==="davi"?'<div class="fam-sons"><button id="fam-comandos-voz"></button><br><small>Escuta leve, só comandos da família, com sua permissão do microfone: com a ligação tocando, "Víck, atende" ou "Víck, desliga"; e "Víck, manda mensagem pra minha mãe dizendo que já cheguei" — se ela não entender direito, ela mostra o que entendeu e pede sua autorização antes de enviar.</small><br>'+
  '<label>Pedir para a Víck mandar mensagem<br><input id="fam-pedido" placeholder="Ex.: manda mensagem pra minha mãe dizendo que já cheguei"></label><button id="fam-pedido-enviar">Pedir para a Víck</button></div>':'')+
  '<div class="fam-sons"><b>🔊 Sons e notificações</b><br><small>Barulhinho do próprio aparelho ou um MP3 seu, para cada momento. Toque em Testar para ouvir.</small><br>'+
  '<button data-som="enviar">🎵 MP3 ao enviar mensagem</button><button data-som-teste="enviar">▶ Testar</button><button data-som-off="enviar"></button><br>'+
  '<button data-som="ligando">🎵 MP3 ao ligar (chamando)</button><button data-som-teste="ligando">▶ Testar</button><button data-som-off="ligando"></button><br>'+
  '<button data-som="ligacao">🔔 MP3 do toque da ligação recebida</button><button data-som-teste="ligacao">▶ Testar</button><button data-som-off="ligacao"></button><br>'+
  '<button data-som="mensagem">🔔 MP3 do aviso de mensagem recebida</button><button data-som-teste="mensagem">▶ Testar</button><button data-som-off="mensagem"></button>'+
  '<input type="file" id="fam-arquivo" accept="audio/*,.mp3" style="display:none"><br><span id="fam-som-ok"></span></div>'+
  (modo==="app"?'<div class="fam-sons"><b>📱 Rodar em segundo plano</b><br><small>Com o app fechado da tela, o Voxcall continua avisando mensagem, áudio e ligação com o nome de quem mandou, se as notificações estiverem permitidas. Se não estiver chegando aviso, permita as notificações do Voxcall nas configurações do celular e tire o app da economia de bateria.</small><br><button id="fam-bateria">⚙ Permitir rodar em segundo plano (bateria)</button></div>':"")+
  '</div>'+
  '<div id="fam-conversa" style="display:none"><div class="fam-topo"><button id="fam-voltar">⬅ Voltar</button><b id="fam-conversa-nome"></b>'+
  '<button id="fam-ligar-voz">📞 Ligar voz</button><button id="fam-ligar-video">🎥 Ligar vídeo</button></div>'+
  '<div class="fam-nomes"><button id="fam-apelido">✏️ Como chamo esta pessoa</button></div>'+
  '<div id="fam-msgs"></div>'+
  '<div class="fam-enviar"><input id="fam-texto" dir="ltr" autocomplete="off" placeholder="Escreva aqui"><button id="fam-enviar">Enviar</button><button id="fam-audio">🎤 Mandar áudio</button></div><small>Áudio de até 45 segundos. Toque em Mandar áudio, fale e toque em Parar e enviar.<br>Suas conversas ficam salvas e guardadas: entrando com a mesma conta Google, ou com o mesmo nome e códigos, em outro celular ou PC, o histórico aparece aqui. Guardamos as últimas 300 mensagens de cada conversa por até 90 dias.</small></div>'+
  '<div id="fam-chamada" style="display:none"><p id="fam-chamada-texto"></p>'+
  '<p id="fam-remoto-rotulo" style="display:none;margin:4px 0"></p>'+
  '<video id="fam-remoto" autoplay playsinline muted style="display:none;width:100%;border-radius:12px;background:#000"></video>'+
  '<audio id="fam-remoto-audio" autoplay></audio>'+
  '<p id="fam-local-rotulo" style="display:none;margin:4px 0">Você</p>'+
  '<video id="fam-local" autoplay playsinline muted style="display:none;width:140px;border-radius:12px;background:#000"></video>'+
  '<p id="fam-camera-aviso" style="display:none"></p>'+
  '<div id="fam-modvoz-painel" style="display:none;margin-top:10px;border:1px solid #3fa9f5;border-radius:12px;padding:10px">'+
  '<button id="fam-modvoz" style="font-size:18px;padding:12px 16px;border-radius:12px;border:0">🎛 Modificador de voz: DESLIGADO</button><br>'+
  '<label>Pitch (grave ← → agudo)<br><input id="fam-modvoz-pitch" type="range" min="-6" max="6" step="1" value="0" style="width:100%"></label>'+
  '<label>Timbre<br><input id="fam-modvoz-timbre" type="range" min="-50" max="50" step="5" value="0" style="width:100%"></label>'+
  '<p id="fam-modvoz-rotulo" style="margin:4px 0"></p>'+
  '<button id="fam-modvoz-normal">Voltar ao normal</button>'+
  '<br><small id="fam-modvoz-retorno">Sem fones: você não ouve a sua voz modificada no alto-falante, para não dar microfonia. A outra pessoa ouve modificada. Coloque fones para se ouvir.</small></div>'+
  '<div style="display:flex;flex-wrap:wrap;gap:8px;margin-top:10px">'+
  '<button id="fam-atender" style="background:#2e7d32;color:#fff;font-size:20px;padding:14px 20px;border-radius:12px;border:0">✅ Atender</button>'+
  '<button id="fam-camera" style="display:none;font-size:20px;padding:14px 20px;border-radius:12px;border:0">📷 Ligar câmera</button>'+
  '<button id="fam-desligar" style="background:#c62828;color:#fff;font-size:20px;padding:14px 20px;border-radius:12px;border:0">📞 Desligar</button><button id="fam-filtro-ciano" style="display:none;font-size:18px;padding:14px 18px;border-radius:12px;border:0"></button></div></div>'+
  '</div>';
  $("fam-entrar").onclick=entrar;
  $("fam-google").onclick=abrirPainelGoogle;
  var btnTroca=$("fam-troca-usar");
  if(btnTroca)btnTroca.onclick=function(){
    var campo=$("fam-codigo");
    if(campo&&campo.value.trim()){codigo=campo.value.trim().toUpperCase();localStorage.setItem("familia-codigo",codigo)}
    window.__familiaGoogleTroca($("fam-troca").value);
  };
  $("fam-trocar-google").onclick=trocarContaGoogle;
  $("fam-enviar").onclick=enviar;
  $("fam-audio").onclick=function(){if(aberto)gravarAudio(contatos[aberto],this,null)};
  $("fam-texto").addEventListener("keydown",function(e){if(e.key==="Enter")enviar()});
  $("fam-voltar").onclick=voltarLista;
  $("fam-meu-nome").onclick=function(){
    var painel=$("fam-mudar-conta");
    painel.style.display=painel.style.display==="none"?"block":"none";
    $("fam-novo-nome").value=nome;
    $("fam-novo-pessoal").value="";
    $("fam-conta-erro").textContent="";
  };
  $("fam-cancelar-conta").onclick=function(){$("fam-mudar-conta").style.display="none"};
  $("fam-salvar-conta").onclick=async function(){
    var erro=await mudarNomeECodigo($("fam-novo-nome").value,$("fam-novo-pessoal").value);
    if(erro==="cancelado")return;
    if(erro){$("fam-conta-erro").textContent=erro;return}
    $("fam-mudar-conta").style.display="none";
    alert("Pronto. Você aparece como: "+nome+". Se trocou o código secreto, use o código novo nos seus outros aparelhos.");
  };
  $("fam-apelido").onclick=function(){
    if(!aberto)return;
    var c=contatos[aberto];
    var apelido=prompt("Como você quer chamar "+c.nome+" na sua tela? (ex.: Mãe)",apelidos[c.id]||"");
    if(apelido===null)return;
    if(apelido.trim())apelidos[c.id]=apelido.trim();else delete apelidos[c.id];
    localStorage.setItem("familia-apelidos",JSON.stringify(apelidos));
    $("fam-conversa-nome").textContent=nomeExibido(c);
    desenharMensagens();desenharLista();
  };
  $("fam-ligar-voz").onclick=function(){ligar(false)};
  $("fam-ligar-video").onclick=function(){ligar(true)};
  $("fam-atender").onclick=atender;
  $("fam-camera").onclick=alternarCamera;
  $("fam-modvoz").onclick=alternarModVoz;
  $("fam-modvoz-pitch").oninput=ajustarModVoz;
  $("fam-modvoz-timbre").oninput=ajustarModVoz;
  $("fam-modvoz-normal").onclick=function(){modVoz.pitch=0;modVoz.timbre=0;salvarModVoz();ajustarModVoz()};
  atualizarModVozUI();
  var btnSons=$("fam-sons-dados");
  if(btnSons)btnSons.onclick=function(){
    sonsDadosLigados=!sonsDadosLigados;
    localStorage.setItem("familia-sons-dados",sonsDadosLigados?"1":"0");
    if(!sonsDadosLigados)pararProcessando();
    aplicarVisualDavi();
  };
  var btnFiltro=$("fam-filtro-ciano");
  if(btnFiltro)btnFiltro.onclick=function(){
    filtroCianoLigado=!filtroCianoLigado;
    localStorage.setItem("familia-filtro-ciano",filtroCianoLigado?"1":"0");
    aplicarVisualDavi();
  };
  // Barulhinho de dados a cada clique dele (só conta dele, só app).
  document.addEventListener("click",function(e){
    if(!visualFuturista()||!sonsDadosLigados)return;
    var alvo=e.target&&e.target.closest?e.target.closest("button"):null;
    if(alvo)somCliqueDados();
  },true);
  aplicarVisualDavi();
  $("fam-desligar").onclick=function(){if(chamada&&chamada.oferta&&!pc)recusar();else encerrar(true)};
  if(modo==="davi"){
    var btnCmd=$("fam-comandos-voz");
    function rotuloCmd(){btnCmd.textContent=comandosLigados?"🎙 Comandos de voz da família: LIGADO (toque para desligar)":"🎙 Comandos de voz da família: DESLIGADO (toque para ligar)"}
    rotuloCmd();
    btnCmd.onclick=function(){
      comandosLigados=!comandosLigados;
      localStorage.setItem("familia-comandos-voz",comandosLigados?"1":"0");
      rotuloCmd();
      if(!comandosLigados)pararEscutaComandos();else iniciarEscutaComandos();
    };
    $("fam-pedido-enviar").onclick=async function(){
      var inp=$("fam-pedido"),v=inp.value.trim();if(!v)return;inp.value="";
      var usou=await processarPedidoMensagem(v);
      if(!usou)cartaoPedido('🤔 Não entendi o pedido. Não enviei nada. Escreve assim: “manda mensagem pra minha mãe dizendo que já cheguei”.<div style="margin-top:8px"><button id="fam-pedido-ok">Fechar</button></div>'),$("fam-pedido-ok").onclick=cancelarPedido;
    };
    $("fam-pedido").addEventListener("keydown",function(e){if(e.key==="Enter")$("fam-pedido-enviar").click()});
    ligarBarraDeEscrever();
  }
  var tipoSom="ligacao";
  var nomesSom={enviar:"enviar mensagem",ligando:"ligar (chamando)",ligacao:"toque da ligação recebida",mensagem:"aviso de mensagem recebida"};
  function rotulosSomOff(){
    document.querySelectorAll("[data-som-off]").forEach(function(b){
      b.textContent=somDesligado(b.getAttribute("data-som-off"))?"🔇 Som desligado (toque para ligar)":"🔊 Som ligado (toque para desligar)";
    });
  }
  document.querySelectorAll("[data-som]").forEach(function(b){
    b.onclick=function(){tipoSom=b.getAttribute("data-som");$("fam-arquivo").click()};
  });
  document.querySelectorAll("[data-som-teste]").forEach(function(b){
    b.onclick=function(){tocarSom(b.getAttribute("data-som-teste"),false)};
  });
  document.querySelectorAll("[data-som-off]").forEach(function(b){
    b.onclick=function(){
      var t=b.getAttribute("data-som-off");
      localStorage.setItem("familia-som-off-"+t,somDesligado(t)?"0":"1");
      rotulosSomOff();
    };
  });
  rotulosSomOff();
  $("fam-arquivo").onchange=async function(e){
    var f=e.target.files[0];if(!f)return;
    await guardarSom(tipoSom,f);
    localStorage.setItem("familia-som-off-"+tipoSom,"0");rotulosSomOff();
    $("fam-som-ok").textContent="MP3 salvo neste aparelho para "+nomesSom[tipoSom]+": "+f.name;
    tocarSom(tipoSom,false);
  };
  var btnBateria=$("fam-bateria");
  if(btnBateria)btnBateria.onclick=function(){
    try{if(window.Android&&Android.abrirEconomiaBateria)Android.abrirEconomiaBateria();
      else alert("Abra as configurações do celular, procure o Voxcall e permita notificações e uso de bateria sem restrição.")}catch(e){}
  };
  relerCadastro();
  if(nome&&codigo&&pessoal)entrarDireto();else $("fam-login").style.display="block";
  // Cadastro feito em uma janela vale para as outras: se outra janela
  // cadastrar, esta sai do painel de cadastro sozinha, sem pedir de novo.
  window.addEventListener("storage",function(e){
    // Contato embutido/apelido feito em uma janela aparece nas outras.
    if(["familia-contatos-embutidos","familia-apelidos","familia-adicionados"].indexOf(e.key)>=0){
      try{apelidos=JSON.parse(localStorage.getItem("familia-apelidos")||"{}")}catch(err){}
      if(meuId)restaurarContatosEmbutidos().then(desenharLista);
      return;
    }
    if(["familia-nome","familia-codigo","familia-pessoal"].indexOf(e.key)<0)return;
    if(meuId)return;
    relerCadastro();
    if(nome&&codigo&&pessoal){$("fam-login").style.display="none";entrarDireto()}
  });
  setInterval(function(){
    if(meuId)return;
    relerCadastro();
    if(nome&&codigo&&pessoal){$("fam-login").style.display="none";entrarDireto()}
  },2000);
}
function relerCadastro(){
  nome=localStorage.getItem("familia-nome")||nome;
  codigo=localStorage.getItem("familia-codigo")||codigo;
  pessoal=localStorage.getItem("familia-pessoal")||pessoal;
}
var entrando=false;
async function entrar(){
  nome=$("fam-nome").value.trim();
  codigo=$("fam-codigo").value.trim().toUpperCase();
  pessoal=$("fam-pessoal").value.trim().toUpperCase();
  if(!nome){$("fam-erro").textContent="Escreva seu nome.";return}
  if(!/^[A-Z0-9-]{8,24}$/.test(codigo)){$("fam-erro").textContent="O código da família precisa ter pelo menos 8 letras ou algarismos.";return}
  if(!/^[A-Z0-9-]{8,24}$/.test(pessoal)){$("fam-erro").textContent="Seu código pessoal precisa ter pelo menos 8 letras ou algarismos. Invente um só seu e guarde.";return}
  if(pessoal===codigo){$("fam-erro").textContent="Seu código pessoal tem que ser diferente do código da família.";return}
  usandoGoogle=false;googleEmail="";sessaoGoogle="";souAdmin=false;
  localStorage.removeItem("familia-google");localStorage.removeItem("familia-google-email");
  localStorage.removeItem("familia-google-sessao");localStorage.removeItem("familia-admin");
  aplicarVisualDavi();
  localStorage.setItem("familia-nome",nome);
  localStorage.setItem("familia-codigo",codigo);
  localStorage.setItem("familia-pessoal",pessoal);
  entrarDireto();
}
async function entrarDireto(){
  if(entrando||meuId)return;entrando=true;
  iniciarProcessando();
  try{await criarIdentidade()}catch(e){
    pararProcessando();
    entrando=false;
    if(e&&e.codigoTrocado){
      $("fam-chat").style.display="none";$("fam-login").style.display="block";
      $("fam-pessoal").value="";
      $("fam-erro").textContent="Seu código secreto foi trocado em outro aparelho e o antigo não vale mais. Digite o código secreto novo para entrar como você mesmo, sem perder contatos nem conversas.";
    }else{
      $("fam-login").style.display="block";
      $("fam-erro").textContent="Não consegui entrar agora. Confira sua internet e tente de novo.";
    }
    return;
  }
  $("fam-login").style.display="none";$("fam-chat").style.display="block";
  $("fam-eu").innerHTML="Você aparece para sua família como: <b>"+esc(nome)+"</b>"+(usandoGoogle&&googleEmail?"<br><small>Conta Google: "+esc(googleEmail)+" (mesma conta no PC e no celular = mesmo contato)</small>":"");
  if(window.Notification&&Notification.permission==="default")Notification.requestPermission().catch(function(){});
  if(usandoGoogle&&sessaoGoogle){
    // Liga a conta Google verificada a esta identidade no servidor
    // (vale para exclusão e para o botão de excluir só dele).
    try{
      var rv=await apiPostComRetry({acao:"vincular-google",codigo:codigo,sessao:sessaoGoogle,id:meuId});
      if(rv&&rv.success){souAdmin=!!rv.admin;localStorage.setItem("familia-admin",souAdmin?"1":"0");aplicarVisualDavi()}
    }catch(e){}
  }
  await restaurarContatosEmbutidos(); // contatos dele já aparecem, sem recadastrar
  desenharLista();
  await publicarPresenca();
  await carregarContatos();
  carregarMensagens();checarSinais();
  // Polling adaptativo (2026-12-22, delay relatado pelo Davi):
  // conversa aberta e aba visível = rápido (msgs 3s, sinais 2s);
  // visível sem conversa = médio (5s/3s); aba oculta = lento
  // (15s/10s, antes mensagens nem consultavam oculto); em ligação
  // sinais 1s. Leitura incremental mantém cada consulta leve.
  setInterval(publicarPresenca,120000);
  setInterval(function(){if(!document.hidden)carregarContatos()},60000);
  (function loopMensagens(){
    var base=document.hidden?15000:(aberto?3000:5000);
    setTimeout(function(){carregarMensagens().then(loopMensagens,loopMensagens)},base);
  })();
  (function loopSinais(falhas){
    falhas=falhas||0;
    var base=chamada?1000:(document.hidden?10000:(aberto?2000:3000));
    var espera=Math.min(30000,base*Math.pow(2,falhas));
    setTimeout(function(){
      checarSinais().then(function(ok){loopSinais(ok?0:Math.min(falhas+1,4))},
        function(){loopSinais(Math.min(falhas+1,4))});
    },espera);
  })(0);
  // Caixa de saída só faz requisição se houver pendente: relógio
  // curto não gasta função nenhuma quando está vazia.
  setInterval(processarCaixaSaida,5000);
  document.addEventListener("visibilitychange",function(){
    if(!document.hidden){carregarMensagens();checarSinais()}
  });
  window.addEventListener("focus",function(){carregarMensagens();checarSinais()});
  processarCaixaSaida();
  if(modo==="davi"&&comandosLigados)iniciarEscutaComandos();
  pararProcessando();
  aplicarVisualDavi();
}
if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",montar);else montar();
})();
