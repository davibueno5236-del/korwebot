"use strict";
const $=id=>document.getElementById(id);
const clips=[];let musicFile=null,busy=false,cancelFlag=false;
const MAX_CLIP=60.5,MAX_TOTAL=600,MAX_SIZE=250*1024*1024;
function fmt(s){s=Math.max(0,Math.round(s));return Math.floor(s/60)+":"+String(s%60).padStart(2,"0")}
function state(t){$("estado").textContent=t}
function dims(){const f=$("formato").value;return f==="9:16"?[540,960]:f==="1:1"?[720,720]:[960,540]}
function total(){return clips.reduce((a,c)=>a+Math.max(0,c.end-c.start),0)}
async function probe(file){return new Promise((res,rej)=>{const v=document.createElement("video");v.preload="metadata";v.src=URL.createObjectURL(file);v.onloadedmetadata=()=>res({duration:v.duration,width:v.videoWidth,height:v.videoHeight});v.onerror=()=>rej(new Error("não consegui ler este vídeo"))})}
$("videos").addEventListener("change",async e=>{
  for(const file of e.target.files){
    try{
      if(file.size>MAX_SIZE)throw new Error("arquivo maior que 250 MB");
      const meta=await probe(file);
      if(!isFinite(meta.duration)||meta.duration<=0)throw new Error("duração não reconhecida");
      if(meta.duration>MAX_CLIP)throw new Error("tem "+fmt(meta.duration)+", mais de 1 minuto");
      clips.push({file,url:URL.createObjectURL(file),duration:meta.duration,start:0,end:meta.duration,subtitle:""});
      state("Vídeo importado: "+file.name+" ("+fmt(meta.duration)+"). Total do vídeo final: "+fmt(total())+".");
    }catch(err){state("Não importei "+file.name+": "+err.message+".")}
  }
  e.target.value="";render();
});
$("musica").addEventListener("change",e=>{musicFile=e.target.files[0]||null;$("musica-nome").textContent=musicFile?("Música escolhida: "+musicFile.name):"Sem música escolhida."});
$("formato").addEventListener("change",()=>{const[w,h]=dims();$("previa").width=w;$("previa").height=h;drawPlaceholder()});
function render(){
  const box=$("lista");box.innerHTML="";
  if(!clips.length){box.innerHTML='<p class="ajuda">Nenhum vídeo importado ainda.</p>';return}
  clips.forEach((c,i)=>{
    const d=document.createElement("div");d.className="clipe";
    d.innerHTML=`<video src="${c.url}" muted playsinline></video><div>
      <div class="nome">${i+1}. ${c.file.name.replace(/</g,"&lt;")} · ${fmt(c.duration)}</div>
      <label>Começar em (segundos) <input type="number" min="0" max="${c.duration.toFixed(1)}" step="0.1" value="${c.start}" data-k="start"></label>
      <label>Terminar em (segundos) <input type="number" min="0" max="${c.duration.toFixed(1)}" step="0.1" value="${c.end.toFixed(1)}" data-k="end"></label>
      <label>Legenda deste trecho <input type="text" maxlength="120" placeholder="Escreva a legenda que aparece neste trecho" value="${c.subtitle.replace(/"/g,"&quot;")}" data-k="subtitle"></label>
      <div class="mini"><button data-a="up">↑ Subir</button><button data-a="down">↓ Descer</button><button data-a="del">Remover</button></div></div>`;
    d.querySelectorAll("input").forEach(inp=>inp.addEventListener("input",()=>{
      if(inp.dataset.k==="subtitle")c.subtitle=inp.value;
      else{c[inp.dataset.k]=Math.min(c.duration,Math.max(0,parseFloat(inp.value)||0));if(c.end<=c.start)c.end=Math.min(c.duration,c.start+0.1)}
      state("Total do vídeo final: "+fmt(total())+".");
    }));
    d.querySelectorAll("button").forEach(b=>b.addEventListener("click",()=>{
      if(b.dataset.a==="del"){URL.revokeObjectURL(c.url);clips.splice(i,1)}
      if(b.dataset.a==="up"&&i>0)[clips[i-1],clips[i]]=[clips[i],clips[i-1]];
      if(b.dataset.a==="down"&&i<clips.length-1)[clips[i+1],clips[i]]=[clips[i],clips[i+1]];
      render();
    }));
    box.appendChild(d);
  });
}
function drawPlaceholder(){const cv=$("previa"),x=cv.getContext("2d");x.fillStyle="#041426";x.fillRect(0,0,cv.width,cv.height);x.fillStyle="#59d7ff";x.font="bold 30px Arial";x.textAlign="center";x.fillText("Prévia do vídeo",cv.width/2,cv.height/2)}
function drawFrame(video,subtitle){
  const cv=$("previa"),x=cv.getContext("2d"),W=cv.width,H=cv.height;
  x.fillStyle="#000";x.fillRect(0,0,W,H);
  const scale=Math.max(W/video.videoWidth,H/video.videoHeight),w=video.videoWidth*scale,h=video.videoHeight*scale;
  x.drawImage(video,(W-w)/2,(H-h)/2,w,h);
  if(subtitle){
    x.font="bold "+Math.round(W*0.045)+"px Arial";x.textAlign="center";
    const words=subtitle.split(/\s+/),lines=[];let line="";
    for(const word of words){if((line+" "+word).trim().length>34){lines.push(line.trim());line=word}else line+=" "+word}
    if(line.trim())lines.push(line.trim());
    lines.slice(-3).forEach((l,i,arr)=>{
      const y=H-36-(arr.length-1-i)*Math.round(W*0.06);
      x.lineWidth=6;x.strokeStyle="rgba(0,0,0,.85)";x.strokeText(l,W/2,y);
      x.fillStyle="#fff";x.fillText(l,W/2,y);
    });
  }
}
async function playSequence({record=false}={}){
  if(busy)return;if(!clips.length){state("Importe pelo menos um vídeo primeiro.");return}
  if(total()>MAX_TOTAL){state("O vídeo final passou de 10 minutos. Remova ou corte trechos.");return}
  busy=true;cancelFlag=false;$("cancelar").hidden=false;$("baixar").hidden=true;
  const[w,h]=dims();$("previa").width=w;$("previa").height=h;
  let recorder=null,chunks=[],audioCtx=null,musicEl=null;
  try{
    let stream=null;
    if(record){
      if(!window.MediaRecorder||!$("previa").captureStream)throw new Error("este navegador não consegue exportar vídeo aqui. Tente no Chrome ou Edge atualizado.");
      stream=$("previa").captureStream(30);
      audioCtx=new(window.AudioContext||window.webkitAudioContext)();
      const dest=audioCtx.createMediaStreamDestination();
      stream.addTrack(dest.stream.getAudioTracks()[0]);
      playSequence._dest=dest;playSequence._ctx=audioCtx;
      if(musicFile){
        musicEl=new Audio(URL.createObjectURL(musicFile));musicEl.loop=true;
        const src=audioCtx.createMediaElementSource(musicEl),g=audioCtx.createGain();
        g.gain.value=$("vol-musica").value/100;src.connect(g).connect(dest);src.connect(audioCtx.destination);
        await musicEl.play().catch(()=>{});
      }
      const mime=["video/mp4;codecs=avc1,mp4a.40.2","video/mp4","video/webm;codecs=vp9,opus","video/webm"].find(m=>MediaRecorder.isTypeSupported(m))||"";
      recorder=new MediaRecorder(stream,mime?{mimeType:mime,videoBitsPerSecond:6000000}:undefined);
      recorder.ondataavailable=e=>{if(e.data.size)chunks.push(e.data)};
      recorder.start(1000);
      $("progresso").hidden=false;
    }
    let done=0;
    for(const clip of clips){
      if(cancelFlag)break;
      const video=document.createElement("video");
      video.src=clip.url;video.playsInline=true;video.crossOrigin="anonymous";
      await new Promise((res,rej)=>{video.onloadedmetadata=res;video.onerror=()=>rej(new Error("não consegui abrir "+clip.file.name))});
      video.currentTime=clip.start;
      await new Promise(res=>{video.onseeked=res;setTimeout(res,1500)});
      if(record&&audioCtx){
        try{const src=audioCtx.createMediaElementSource(video),g=audioCtx.createGain();g.gain.value=$("vol-original").value/100;src.connect(g).connect(playSequence._dest);src.connect(audioCtx.destination)}catch(_){video.muted=true}
      }else video.volume=$("vol-original").value/100;
      await video.play();
      await new Promise(resolve=>{
        const tick=()=>{
          if(cancelFlag||video.ended||video.currentTime>=clip.end){video.pause();resolve();return}
          drawFrame(video,clip.subtitle);
          if(record)$("progresso").value=Math.min(100,((done+Math.max(0,video.currentTime-clip.start))/total())*100);
          requestAnimationFrame(tick);
        };tick();
      });
      done+=Math.max(0,clip.end-clip.start);
    }
    if(musicEl)musicEl.pause();
    if(record){
      await new Promise(res=>{recorder.onstop=res;recorder.stop()});
      if(cancelFlag){state("Exportação cancelada.");}
      else{
        const type=recorder.mimeType||"video/webm",blob=new Blob(chunks,{type});
        const ext=type.includes("mp4")?"mp4":"webm",a=$("baixar");
        a.href=URL.createObjectURL(blob);a.download="korwebot-video."+ext;a.hidden=false;
        a.textContent="Baixar vídeo pronto ("+ext.toUpperCase()+", "+(blob.size/1048576).toFixed(1)+" MB)";
        state("Vídeo pronto. Toque em Baixar vídeo pronto.");
        a.click();
      }
    }else state(cancelFlag?"Prévia cancelada.":"Prévia terminada. Se ficou bom, toque em Exportar e baixar vídeo.");
  }catch(err){state("Não consegui terminar: "+err.message)}
  finally{busy=false;$("cancelar").hidden=true;$("progresso").hidden=true;if(audioCtx)audioCtx.close().catch(()=>{})}
}
$("assistir").addEventListener("click",()=>playSequence());
$("exportar").addEventListener("click",()=>playSequence({record:true}));
$("cancelar").addEventListener("click",()=>{cancelFlag=true});
drawPlaceholder();
// 1.0.175: comando por voz do editor, só na conta verificada da
// Juliana (o servidor confirma; outra conta nem vê o botão).
function parseVideoVoiceCommand(text){
  const q=String(text||"").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g,"").trim();
  const clipMatch=q.match(/clipe\s*(\d+)/);
  const clip=clipMatch?Number(clipMatch[1])-1:0;
  const secMatch=q.match(/(\d+(?:[.,]\d+)?)\s*segundo/);
  const seconds=secMatch?Number(secMatch[1].replace(",",".")):null;
  if(/exportar|baixar video|finalizar/.test(q))return{action:"export"};
  if(/previa|assistir|juntar e assistir/.test(q))return{action:"preview"};
  if(/formato vertical|vertical/.test(q))return{action:"format",value:"9:16"};
  if(/formato quadrado|quadrado/.test(q))return{action:"format",value:"1:1"};
  if(/formato horizontal|horizontal/.test(q))return{action:"format",value:"16:9"};
  if(/legenda/.test(q)){
    const after=String(text).split(/legenda(?:\s+do\s+clipe\s*\d+)?\s*:?\s*/i)[1]||"";
    return{action:"subtitle",clip,text:after.trim()};
  }
  if(/cortar.*(comeco|inicio)|comecar em/.test(q))return{action:"trim-start",clip,seconds};
  if(/cortar.*fim|terminar em/.test(q))return{action:"trim-end",clip,seconds};
  if(/subir/.test(q))return{action:"up",clip};
  if(/descer/.test(q))return{action:"down",clip};
  if(/remover|apagar clipe/.test(q))return{action:"remove",clip};
  if(/musica/.test(q))return{action:"music"};
  return null;
}
window.__korweParseVideoVoiceCommand=parseVideoVoiceCommand;
function applyVideoVoiceCommand(cmd){
  const el=$("voz-estado");
  if(!cmd){el.textContent="Não entendi o comando. Diga por exemplo: formato vertical, ou legenda do clipe 1: chegou novidade.";return}
  if(cmd.action==="format"){$("formato").value=cmd.value;$("formato").dispatchEvent(new Event("change"));
    el.textContent="Formato mudado para "+cmd.value+".";return}
  if(cmd.action==="preview"){el.textContent="Mostrando a prévia dos clipes juntados.";playSequence();return}
  if(cmd.action==="export"){
    if(!clips.length){el.textContent="Importe pelo menos um vídeo antes de exportar.";return}
    if(window.confirm("Exportar e baixar o vídeo agora? Leva cerca do tempo do vídeo final.")){
      el.textContent="Exportando com sua confirmação.";playSequence({record:true});
    }else el.textContent="Exportação cancelada por você.";
    return}
  if(cmd.action==="music"){el.textContent="Toque em Escolher música do aparelho: o navegador exige esse toque para abrir seus arquivos.";return}
  const c=clips[cmd.clip];
  if(!c){el.textContent="Não existe clipe "+(cmd.clip+1)+". Importe os vídeos primeiro.";return}
  if(cmd.action==="subtitle"){
    if(!cmd.text){el.textContent="Diga a legenda depois da palavra legenda. Ex.: legenda do clipe 1: chegou novidade.";return}
    c.subtitle=cmd.text.slice(0,120);render();el.textContent="Legenda do clipe "+(cmd.clip+1)+" colocada.";return}
  if(cmd.action==="trim-start"||cmd.action==="trim-end"){
    if(cmd.seconds===null){el.textContent="Diga em quantos segundos. Ex.: cortar começo do clipe 1 em 2 segundos.";return}
    if(cmd.action==="trim-start")c.start=Math.min(c.duration,Math.max(0,cmd.seconds));
    else c.end=Math.min(c.duration,Math.max(0,cmd.seconds));
    if(c.end<=c.start)c.end=Math.min(c.duration,c.start+0.1);
    render();el.textContent="Corte do clipe "+(cmd.clip+1)+" ajustado. Total: "+fmt(total())+".";return}
  if(cmd.action==="up"&&cmd.clip>0){[clips[cmd.clip-1],clips[cmd.clip]]=[clips[cmd.clip],clips[cmd.clip-1]];render();el.textContent="Clipe subiu.";return}
  if(cmd.action==="down"&&cmd.clip<clips.length-1){[clips[cmd.clip+1],clips[cmd.clip]]=[clips[cmd.clip],clips[cmd.clip+1]];render();el.textContent="Clipe desceu.";return}
  if(cmd.action==="remove"){
    if(window.confirm("Remover o clipe "+(cmd.clip+1)+"?")){URL.revokeObjectURL(c.url);clips.splice(cmd.clip,1);render();el.textContent="Clipe removido."}
    else el.textContent="Remoção cancelada.";
    return}
  el.textContent="Comando não aplicado.";
}
(async function julianaVoiceGate(){
  try{
    if(!window.KorweCloud)return;
    const idToken=await KorweCloud.idToken().catch(()=>null);
    if(!idToken)return;
    const r=await fetch("/api/juliana",{method:"POST",headers:{"Content-Type":"application/json"},
      body:JSON.stringify({action:"access",idToken})});
    const j=await r.json().catch(()=>null);
    if(!j||j.julianaTools!==true)return;
    $("voz-editor").hidden=false;
    $("voz-comando").addEventListener("click",()=>{
      const SR=window.SpeechRecognition||window.webkitSpeechRecognition;
      if(!SR){$("voz-estado").textContent="Este navegador não ouve comando aqui. Use os botões ou o Chrome/Edge.";return}
      const rec=new SR();rec.lang="pt-BR";rec.interimResults=false;
      $("voz-estado").textContent="Ouvindo… diga o comando do editor.";
      rec.onresult=e=>{const t=e.results[0][0].transcript;
        $("voz-estado").textContent="Ouvi: "+t;applyVideoVoiceCommand(parseVideoVoiceCommand(t));};
      rec.onerror=()=>{$("voz-estado").textContent="Não consegui ouvir. Confira a permissão do microfone.";};
      rec.start();
    });
  }catch(_){}
})();
