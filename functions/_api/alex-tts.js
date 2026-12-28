// KorweBot — voz Andrew do Álex gerada no servidor (1.0.349).
// Ordem do Davi (2026-12-28): o Álex fala com a voz Andrew,
// da Microsoft, em português brasileiro. Pela voz do navegador
// ela sairia com sotaque estrangeiro (o navegador ignora o
// pt-BR pedido para uma voz en-US, como a Emma na 1.0.344).
// Aqui o áudio é gerado com o Andrew multilíngue e o idioma fixado
// em português brasileiro no SSML (<lang xml:lang='pt-BR'>, o
// mecanismo das vozes multilíngues da Microsoft para ajustar o
// sotaque), sem eco, sem fala duplicada e sem lata. Se a geração
// falhar, o cliente avisa o motivo exato na tela e usa a voz do
// navegador como reserva anunciada, sem fingir.

import { originAllowed } from "../_lib.js";

const EDGE_TOKEN = "6A5AA1D4EAFF4E9FB37E23D68491D6F4";
const hits = new Map();
function rateLimited(req) {
  const key = String(req.headers.get("x-forwarded-for") || "")
    .split(",")[0].trim() || "sem-ip";
  const now = Date.now();
  const list = (hits.get(key) || []).filter((x) => now - x < 60000);
  if (list.length >= 90) { hits.set(key, list); return true; }
  list.push(now); hits.set(key, list);
  if (hits.size > 5000) hits.clear();
  return false;
}
function escXml(s) {
  return String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;")
    .replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}
  // 1.0.341: a Microsoft passou a recusar (403) o token antigo
  // de geração de voz (Sec-MS-GEC v1, só SHA-256) em outubro de
  // 2026 — por isso a Quinta-Feira caía na voz do navegador sem
  // o efeito e aparecia o aviso da Thalita/Ava. O token novo
  // (v2, formato CS64-SHA256, mesmo cálculo da biblioteca
  // edge-tts atual) é gerado aqui; validado contra a biblioteca
  // em três horários fixos antes de publicar.
  function alexGecV2(token,unixTs){
    var INITIAL=[0x6A09E667,0xBB67AE85,0x3C6EF372,0xA54FF53A,
      0x510E527F,0x9B05688C,0x1F83D9AB,0x5BE0CD19];
    var STATE=[0xFD9FBEA2,0x91243CE7,0xBE499094,0xCD2E1E0A,
      0x6C006F49,0x04BD35AB,0xFEB0A7E4,0x03EFFBD2];
    var SCHEDULE=[0xEB24BF9E,0x1558691F,0xA0C09EE2,0x0CFA32BA,
      0xA622EE8C,0xD1DD9491,0xC0DD25A0,0xF9E70AB6,0xF0C31573,
      0x7058CE4E,0x7188E606,0x00E5AB33,0xD258B060,0x72766564];
    var K=[0x428A2F98,0x71374491,0xB5C0FBCF,0xE9B5DBA5,0x3956C25B,
      0x59F111F1,0x923F82A4,0xAB1C5ED5,0xD807AA98,0x12835B01,
      0x243185BE,0x550C7DC3,0x72BE5D74,0x80DEB1FE,0x9BDC06A7,
      0xC19BF174,0xE49B69C1,0xEFBE4786,0x0FC19DC6,0x240CA1CC,
      0x2DE92C6F,0x4A7484AA,0x5CB0A9DC,0x76F988DA,0x983E5152,
      0xA831C66D,0xB00327C8,0xBF597FC7,0xC6E00BF3,0xD5A79147,
      0x06CA6351,0x14292967,0x27B70A85,0x2E1B2138,0x4D2C6DFC,
      0x53380D13,0x650A7354,0x766A0ABB,0x81C2C92E,0x92722C85,
      0xA2BFE8A1,0xA81A664B,0xC24B8B70,0xC76C51A3,0xD192E819,
      0xD6990624,0xF40E3585,0x106AA070,0x19A4C116,0x1E376C08,
      0x2748774C,0x34B0BCB5,0x391C0CB3,0x4ED8AA4A,0x5B9CCA4F,
      0x682E6FF3,0x748F82EE,0x78A5636F,0x84C87814,0x8CC70208,
      0x90BEFFFA,0xA4506CEB,0xBEF9A3F7,0xC67178F2];
    var ADJ=0xC9DC06A7,BLOCK_K=K.slice();BLOCK_K[14]=ADJ;
    var COEF=[[0xE82E91B1,0xB32700D0],[0x44DE24C6,0x88DFF51D],
      [0x3BEB65BC,0x29514038],[0xC89C5933,0xB328CBDF],
      [0x8D1EC211,0xD405B4D5],[0x314EF5D5,0x26E55F3C],
      [0xE92491B1,0x607801C6],[0xF0A5B9D5,0x82B2C1FB],
      [0x06064CF3,0xFA51A3DA],[0xDA79FA60,0x207CC464],
      [0xBED20560,0x3C3C74F3],[0x89F9C9F8,0xD2D14B61],
      [0x35FA38C6,0xBB04A2C1],[0xCB49E3C6,0xC5626167]];
    function M(x){return x>>>0;}
    function mul(a,b){return Math.imul(a,b)>>>0;}
    function rol16(v){v=M(v);return M((v<<16)|(v>>>16));}
    function rotr(v,n){return M((v>>>n)|(v<<(32-n)));}
    function sigma0(v){return M((v>>>7)^(v<<25)^(v>>>18)^(v<<14)^(v>>>3));}
    function sigma1(v){return M((v>>>17)^(v<<15)^(v>>>19)^(v<<13)^(v>>>10));}
    function rounds(state,words,first){
      var a=state[0],b=state[1],c=state[2],d=state[3],e=state[4],
        f=state[5],g=state[6],h=state[7];
      var constants=(first===14)?BLOCK_K:K;
      for(var i=first;i<64;i++){
        var t1=M(h+M(rotr(e,6)^rotr(e,11)^rotr(e,25))+
          M((e&f)^(~e&g))+constants[i]+words[i]);
        var t2=M(M(rotr(a,2)^rotr(a,13)^rotr(a,22))+
          M((a&b)^(a&c)^(b&c)));
        h=g;g=f;f=e;e=M(d+t1);d=c;c=b;b=a;a=M(t1+t2);
      }
      return [a,b,c,d,e,f,g,h];
    }
    function expand(words,first){
      for(var i=first;i<64;i++){
        var x=words[i-2],y=words[i-15];
        words.push(M(M((x>>>17)^(x<<15)^(x>>>19)^(x<<13)^(x>>>10))+
          words[i-7]+
          M((y>>>7)^(y<<25)^(y>>>18)^(y<<14)^(y>>>3))+words[i-16]));
      }
    }
    function shaInit(data){
      var words=[0,0,0,0,0,0,0,0,0,0,0,0,0,0];
      words.push(M((data[0]<<16)|(data[1]<<8)|data[2]));
      words.push(M((data[3]<<24)|(data[4]<<16)|(data[5]<<8)|data[6]));
      for(var i=16;i<30;i++){
        var v=SCHEDULE[i-16];
        if(i-2>=14)v+=(i===16)?M(sigma1(words[i-2])^0x000B92C0):
          sigma1(words[i-2]);
        if(i-7>=14)v+=words[i-7];
        if(i-15>=14)v+=(i===29)?M(sigma0(words[i-15])^0x059C0B80):
          sigma0(words[i-15]);
        words.push(M(v));
      }
      words.push(M(sigma1(words[28])+words[23]+sigma0(words[15])+
        words[14]+ADJ-K[14]));
      expand(words,31);
      var working=rounds(STATE.slice(),words,14);
      return INITIAL.map(function(x,i){return M(x+working[i]);});
    }
    function shaDigest(data){
      var length=57+data.length,rest=data.slice(7);
      var padZeros=(((55-length)%64)+64)%64;
      var padded=new Uint8Array(rest.length+1+padZeros+8);
      padded.set(rest,0);padded[rest.length]=0x80;
      var bits=length*8;
      padded[padded.length-4]=(bits>>>24)&255;
      padded[padded.length-3]=(bits>>>16)&255;
      padded[padded.length-2]=(bits>>>8)&255;
      padded[padded.length-1]=bits&255;
      var state=shaInit(data.slice(0,7));
      for(var off=0;off<padded.length;off+=64){
        var words=[];
        for(var i=0;i<16;i++){
          var j=off+i*4;
          words.push(M((padded[j]<<24)|(padded[j+1]<<16)|
            (padded[j+2]<<8)|padded[j+3]));
        }
        expand(words,16);
        var working=rounds(state.slice(),words,0);
        state=state.map(function(x,i){return M(x+working[i]);});
      }
      var out=new Uint8Array(32);
      state.forEach(function(w,i){
        out[i*4]=(w>>>24)&255;out[i*4+1]=(w>>>16)&255;
        out[i*4+2]=(w>>>8)&255;out[i*4+3]=w&255;});
      return out;
    }
    function cs64Digest(data,digest){
      var keyA=M(M(digest[0]|(digest[1]<<8)|(digest[2]<<16)|
        (digest[3]<<24))|1);
      var keyB=M(M(digest[4]|(digest[5]<<8)|(digest[6]<<16)|
        (digest[7]<<24))|1);
      var factors=[mul(keyA,0x82893933),mul(keyB,0x82893933)];
      var terms=COEF.map(function(pair,i){
        return mul(pair[0],factors[i%2]);});
      var offsets=COEF.map(function(pair){return pair[1];});
      var withZero=new Uint8Array(data.length+1);
      withZero.set(data,1);
      var paddedLen=Math.ceil(withZero.length/4)*4;
      var padded=new Uint8Array(paddedLen);padded.set(withZero);
      var words=[];
      for(var i=0;i<paddedLen;i+=4)
        words.push(M(padded[i]|(padded[i+1]<<8)|(padded[i+2]<<16)|
          (padded[i+3]<<24)));
      if(words.length%2)words.push(0);
      words.forEach(function(word,index){
        var term=mul(word,index%2===0?keyA:keyB);
        var offset=mul(rol16(word),
          index%2===0?0xEF0569FB:0xC31713DB);
        if(index===0){
          term=M(term+mul(0xF2F90B1A,factors[0]));
          offset=M(offset+0x0B1A0000);
        }
        terms.push(M(term));offsets.push(M(offset));
      });
      var swapAcc=0,swapLast=0,state=0,acc=0;
      for(var i=0;i<terms.length;i+=2){
        var x=terms[i],y=terms[i+1];
        var t=rol16(M(offsets[i]+x)),q=mul(t,0x76F50F34);
        swapAcc=M(swapAcc+M(mul(rol16(q),0xC3EFEA97)+q));
        t=rol16(M(offsets[i+1]+y));q=mul(t,0x1881CE3C);
        swapLast=M(mul(rol16(q),0x35BD1EC9)+q);
        swapAcc=M(swapAcc+swapLast);
        state=M(mul(state,keyA)+x);
        state=mul(rol16(state),0xCF98B111);
        state=mul(rol16(state),0x87085B9F);
        state=mul(rol16(state),0x12CEB96D);
        state=mul(rol16(state),0x257E1D83);
        acc=M(acc+state);
        t=M(mul(state,keyB)+y);
        t=mul(rol16(t),0xA27416F5);
        t=mul(rol16(t),0xD38396FF);
        state=mul(rol16(mul(rol16(t),0x7C932B89)),0xBFA49F69);
        acc=M(acc+state);
      }
      return [M(swapLast^state),M(swapAcc^acc)];
    }
    function hexUpper(bytes){
      return Array.prototype.map.call(bytes,function(b){
        return b.toString(16).padStart(2,"0");}).join("").toUpperCase();
    }
    var ticks=(unixTs||Date.now()/1000)+11644473600;
    ticks-=ticks%300;
    ticks*=1e7;
    var data=new TextEncoder().encode(
      String(Math.round(ticks))+token);
    var digest=shaDigest(data),cs=cs64Digest(data,digest);
    var csBytes=new Uint8Array(8);
    cs.forEach(function(w,i){
      csBytes[i*4]=w&255;csBytes[i*4+1]=(w>>>8)&255;
      csBytes[i*4+2]=(w>>>16)&255;csBytes[i*4+3]=(w>>>24)&255;});
    return hexUpper(csBytes)+"-"+hexUpper(digest);
  }
async function edgeTtsAttempt(url, text, ratePct, useLang, voiceName) {
  const muid = [...crypto.getRandomValues(new Uint8Array(16))]
    .map((x) => x.toString(16).padStart(2, "0")).join("").toUpperCase();
  const resp = await fetch(url, {
    headers: {
      Upgrade: "websocket",
      Pragma: "no-cache",
      "Cache-Control": "no-cache",
      "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) " +
        "AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 " +
        "Safari/537.36 Edg/143.0.0.0",
      "Accept-Encoding": "gzip, deflate, br, zstd",
      "Accept-Language": "en-US,en;q=0.9",
      Origin: "chrome-extension://jdiccldimpdaibmpdkjnbmckianbfold",
      "Sec-WebSocket-Version": "13",
      Cookie: "muid=" + muid + ";",
    },
  });
  const ws = resp.webSocket;
  if (!ws) throw new Error("sem websocket (" + resp.status + ")");
  ws.accept();
  try { ws.binaryType = "arraybuffer"; } catch (e) {}
  const id = crypto.randomUUID().replace(/-/g, "");
  const now = new Date();
  const ts = ["Sun","Mon","Tue","Wed","Thu","Fri","Sat"][now.getUTCDay()] +
    " " + ["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep",
    "Oct","Nov","Dec"][now.getUTCMonth()] + " " +
    String(now.getUTCDate()).padStart(2, "0") + " " +
    now.getUTCFullYear() + " " +
    String(now.getUTCHours()).padStart(2, "0") + ":" +
    String(now.getUTCMinutes()).padStart(2, "0") + ":" +
    String(now.getUTCSeconds()).padStart(2, "0") +
    " GMT+0000 (Coordinated Universal Time)";
  const chunks = [];
  let total = 0;
  const done = new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("tempo esgotado")), 20000);
    ws.addEventListener("message", async (ev) => {
      if (typeof ev.data === "string") {
        if (ev.data.includes("turn.end")) {
          clearTimeout(timer); resolve();
        }
        return;
      }
      const raw = ev.data && ev.data.arrayBuffer
        ? await ev.data.arrayBuffer() : ev.data;
      const buf = new Uint8Array(raw);
      if (buf.length < 2) return;
      const hl = (buf[0] << 8) | buf[1];
      const head = new TextDecoder().decode(buf.subarray(2, 2 + hl));
      if (head.includes("Path:audio")) {
        const part = buf.subarray(2 + hl);
        chunks.push(part); total += part.length;
      }
    });
    ws.addEventListener("error", () => {
      clearTimeout(timer); reject(new Error("erro na conexão de voz"));
    });
    ws.addEventListener("close", () => {
      clearTimeout(timer);
      if (total > 0) resolve();
      else reject(new Error("conexão de voz fechou sem áudio"));
    });
  });
  ws.send("X-Timestamp:" + ts + "\r\nContent-Type:application/json; " +
    "charset=utf-8\r\nPath:speech.config\r\n\r\n" +
    JSON.stringify({ context: { synthesis: { audio: {
      metadataoptions: { sentenceBoundaryEnabled: "true",
        wordBoundaryEnabled: "false" },
      outputFormat: "audio-24khz-48kbitrate-mono-mp3" } } } }) +
    "\r\n");
  const rate = (ratePct >= 0 ? "+" : "") + Math.round(ratePct) + "%";
  const inner = useLang
    ? "<lang xml:lang='pt-BR'>" + escXml(text) + "</lang>"
    : escXml(text);
  const ssml = "<speak version='1.0' " +
    "xmlns='http://www.w3.org/2001/10/synthesis' xml:lang='en-US'>" +
    "<voice name='" + (voiceName || "en-US-AndrewMultilingualNeural") + "'>" +
    "<prosody pitch='+0Hz' rate='" + rate + "' volume='+0%'>" +
    inner + "</prosody></voice></speak>";
  ws.send("X-RequestId:" + crypto.randomUUID().replace(/-/g, "") + "\r\nContent-Type:application/ssml+xml\r\n" +
    "X-Timestamp:" + ts + "Z\r\nPath:ssml\r\n\r\n" + ssml);
  try { await done; } finally { try { ws.close(); } catch (e) {} }
  if (!total) throw new Error("áudio vazio");
  const out = new Uint8Array(total);
  let off = 0;
  for (const c of chunks) { out.set(c, off); off += c.length; }
  return out;
}
async function edgeTts(text, ratePct, voiceName) {
  // Token novo (v2) no endereço de sempre, com o idioma fixado
  // em pt-BR no SSML; se o serviço recusar o elemento <lang>,
  // tenta sem ele (o Andrew detecta o português do texto) e depois
  // o endereço novo do Edge, nas duas formas.
  const id = crypto.randomUUID().replace(/-/g, "");
  const gecV2 = alexGecV2(EDGE_TOKEN);
  const urlV2 = "https://speech.platform.bing.com/consumer/speech/" +
    "synthesize/readaloud/edge/v1?TrustedClientToken=" + EDGE_TOKEN +
    "&Sec-MS-GEC=" + gecV2 + "&Sec-MS-GEC-Version=2-143.0.3650.75" +
    "&ConnectionId=" + id;
  let ticks = (BigInt(Math.floor(Date.now() / 1000)) + 11644473600n) *
    10000000n;
  ticks -= ticks % 3000000000n;
  const gecBuf = await crypto.subtle.digest("SHA-256",
    new TextEncoder().encode(String(ticks) + EDGE_TOKEN));
  const gec = [...new Uint8Array(gecBuf)]
    .map((x) => x.toString(16).padStart(2, "0")).join("").toUpperCase();
  const urlNew = "https://api.msedgeservices.com/tts/" +
    "cognitiveservices/websocket/v1?Ocp-Apim-Subscription-Key=" +
    EDGE_TOKEN + "&ConnectionId=" + id + "&Sec-MS-GEC=" + gec +
    "&Sec-MS-GEC-Version=1-143.0.3650.75";
  const attempts = [
    [urlV2, true], [urlV2, false], [urlNew, true], [urlNew, false],
  ];
  let lastErr = null;
  for (const [url, useLang] of attempts) {
    try {
      return await edgeTtsAttempt(url, text, ratePct, useLang, voiceName);
    } catch (err) {
      lastErr = err;
    }
  }
  throw new Error("Microsoft não gerou a voz " + (voiceName || "Andrew") + ": " +
    String((lastErr && lastErr.message) || lastErr || "recusado"));
}
export async function handler(req) {
  const origin = req.headers.get("Origin") || "";
  if (req.method !== "POST")
    return new Response(JSON.stringify({ success: false,
      error: "método não aceito" }),
      { status: 405, headers: { "Content-Type": "application/json" } });
  if (!originAllowed(req, origin))
    return new Response(JSON.stringify({ success: false,
      error: "origem não aceita" }),
      { status: 403, headers: { "Content-Type": "application/json" } });
  if (rateLimited(req))
    return new Response(JSON.stringify({ success: false,
      error: "muitas frases seguidas, espera um pouco" }),
      { status: 429, headers: { "Content-Type": "application/json" } });
  let body = {};
  try { body = await req.json(); } catch (e) {}
  const text = String(body.text || "").replace(/\s+/g, " ").trim()
    .slice(0, 900);
  if (!text)
    return new Response(JSON.stringify({ success: false,
      error: "texto vazio" }),
      { status: 400, headers: { "Content-Type": "application/json" } });
  const rate = Math.max(0.5, Math.min(2, Number(body.rate) || 1.3));
  // 1.0.351: catálogo Microsoft fechado (conferido no serviço),
  // para o seletor funcionar em qualquer navegador. Sem voz
  // pedida, continua o Andrew do Álex em português brasileiro.
  const VOICES = [
    "pt-BR-FranciscaNeural","en-US-AvaMultilingualNeural",
    "en-US-EmmaMultilingualNeural","en-IE-EmilyNeural",
    "ga-IE-OrlaNeural","en-US-JennyNeural","en-AU-NatashaNeural",
    "de-DE-TanjaNeural","en-GB-HollieNeural",
    "en-US-AndrewMultilingualNeural","en-US-BrianMultilingualNeural",
    "en-AU-WilliamMultilingualNeural","en-GB-OliverNeural",
    "en-IE-ConnorNeural","en-US-ChristopherNeural",
    "en-US-EricNeural","en-US-RogerNeural","en-US-SteffanNeural",
    "pt-PT-DuarteNeural","pt-BR-AntonioNeural"];
  const voiceName = VOICES.includes(String(body.voice || ""))
    ? String(body.voice) : "en-US-AndrewMultilingualNeural";
  try {
    const audio = await edgeTts(text, (rate - 1) * 100, voiceName);
    return new Response(audio, {
      status: 200,
      headers: {
        "Content-Type": "audio/mpeg",
        "Cache-Control": "no-store",
        ...(origin ? { "Access-Control-Allow-Origin": origin,
          Vary: "Origin" } : {}),
      },
    });
  } catch (err) {
    return new Response(JSON.stringify({ success: false,
      error: "geração de voz falhou: " +
        String((err && err.message) || err) }),
      { status: 502, headers: { "Content-Type": "application/json" } });
  }
}
