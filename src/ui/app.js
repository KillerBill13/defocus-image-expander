import { makeSample } from './sample.js';
import { archive } from './zip.js';
import { metrics } from './metrics.js';

'use strict';
const $=id=>document.getElementById(id);
const sourceURL=URL.createObjectURL(new Blob(['worker'].map(i=>$(i).textContent+'\n'),{type:'text/javascript'}));
const sample=makeSample();
const presets=Array.from(document.querySelectorAll('[data-size]'));
let all=[],active=null,nextId=0,busy=false,original=false,revision=0,timer,previewWorker=null,fullWorker=null;
const sizes=(w,h)=>w+' × '+h;
const sizeOf=b=>b<1048576?Math.max(1,Math.round(b/1024))+' KB':(b/1048576).toFixed(2)+' MB';
const cfg=()=>({rw:+$('rw').value,rh:+$('rh').value,frac:+$('frac').value/100,soft:+$('soft').value,approx:$('approx').checked,tagSRGB:$('tagSRGB').checked,dither:$('dither').checked,memory:+$('memory').value,exact:$('exact').value==='exact',high:$('high').checked});
const valid=()=>['rw','rh'].every(k=>$(k).validity.valid);
function gcd(a,b){while(b){const r=a%b;a=b;b=r;}return a;}
function msg(text,bad=false){$('message').textContent=text;$('message').classList.toggle('danger',bad);}
function controlState(){
  const done=all.filter(x=>x.result).length,n=all.length;
  $('start').disabled=!busy&&(!n||!valid()||done===n);
  $('controls').disabled=busy;
  for(const id of ['pick','folder','clear','reset'])$(id).disabled=busy;
  $('clear').hidden=!n;
  $('count').textContent=n;
  $('startText').textContent=busy?'停止处理':n&&done===n?'全部完成':n?'开始处理 · '+(n-done)+' 张':'开始处理';
  $('saveAll').hidden=!done||busy;
  $('saveText').textContent=done>1?'保存全部 · ZIP（'+done+' 张）':'保存 PNG';
  $('progress').hidden=!busy;
  for(const x of all){x.remove.disabled=busy;x.element.querySelector('.pickitem').disabled=busy&&!x.result;}
  $('before').disabled=busy;$('after').disabled=busy;
}
function init(){
  $('soft').value=SOFTNESS;$('memory').value=String(MEMORY_MIB);
  $('approx').checked=false;$('tagSRGB').checked=TAG_SRGB;$('dither').checked=DITHER;
  $('rw').value=REFERENCE_WIDTH;$('rh').value=REFERENCE_HEIGHT;
  $('frac').value=100*BLUR_RADIUS;$('high').checked=OUTPUT_16BIT;
  $('exact').value=EXACT_RATIO?'exact':'one';changed();
}
function dropResult(x){
  if(x.result)URL.revokeObjectURL(x.result.url);
  x.result=null;x.error='';x.stage='';refresh(x);
}
function changed(){
  if(busy)return;
  $('softVal').textContent=Number($('soft').value).toFixed(2);
  $('dither').disabled=$('high').checked;
  const c=cfg(),ok=valid(),k=gcd(c.rw,c.rh);
  for(const b of presets){
    const [w,h]=b.dataset.size.split(',').map(Number);
    b.setAttribute('aria-pressed',String(ok&&w*c.rh===h*c.rw));
  }
  $('ratio').textContent=ok?c.rw/k+' : '+c.rh/k:'—';
  $('radius').textContent=(+($('frac').value))+'%';
  $('modeHint').textContent=c.exact?'取能容纳原图的最小整数画布，必要时另一方向也会补边。':'只扩宽或扩高，四舍五入到整像素，比例可能略有偏差。';
  for(const x of all)dropResult(x);
  if(!ok)msg('请输入有效的参考宽度和高度',true);
  else msg('PNG 无损压缩 · 导出前逐像素校验');
  controlState();schedulePreview();
}
function updateMetrics(g){
  $('srcDim').textContent=sizes(g.w,g.h);$('outDim').textContent=sizes(g.W,g.H);
  $('zoom').textContent=g.scale>1?'背景放大 '+Number(g.scale.toFixed(3))+' 倍':'比例相同 · 仅重封装';
  $('radiusPx').textContent=g.scale>1?'约 '+Number(g.R.toFixed(1))+' px':'无需散焦';
}
function fit(){
  const item=$('finished').hidden?$('art'):$('finished');
  const w=item.naturalWidth||item.width,h=item.naturalHeight||item.height;
  if(!w||!h)return;
  const size=Math.min($('stage').clientWidth/w,$('stage').clientHeight/h);
  item.style.width=Math.floor(w*size)+'px';item.style.height=Math.floor(h*size)+'px';
}
new ResizeObserver(fit).observe($('stage'));
$('finished').onload=fit;
function showCanvas(c){
  $('finished').hidden=true;$('art').hidden=false;
  $('art').width=c.width;$('art').height=c.height;
  $('art').getContext('2d').drawImage(c,0,0);fit();
}
function previewFail(txt){
  $('metrics').replaceChildren();$('previewError').textContent=txt;$('previewError').hidden=false;
  $('srcDim').textContent='—';$('outDim').textContent='—';$('zoom').textContent='';$('radiusPx').textContent='';
}
function schedulePreview(){
  const id=++revision;
  clearTimeout(timer);
  if(previewWorker){previewWorker.terminate();previewWorker=null;}
  $('before').setAttribute('aria-pressed',String(original));
  $('after').setAttribute('aria-pressed',String(!original));
  $('previewError').hidden=true;
  $('badge').textContent=active?(active.result?(original?'原图':'已校验'):'预览图'):'示例图';
  if(busy&&!active?.result)return;
  if(!valid()){previewFail('请补全参考分辨率');return;}
  timer=setTimeout(()=>preview(id),90);
}
async function preview(id){
  const x=active,c=cfg();
  if(x?.result&&!original){
    updateMetrics(x.result.geo);metrics(x.result.info.stats,x.result.info);$('finished').src=x.result.url;$('finished').hidden=false;$('art').hidden=true;
    if($('finished').complete)fit();return;
  }
  try{
    let img=sample;
    if(x){img=new Image();img.src=x.url;await img.decode();}
    if(id!==revision)return;
    const W=img.naturalWidth||img.width,H=img.naturalHeight||img.height;
    const p=c.rw/c.rh;
    const zoom=Math.min(1,850/Math.max(W,H*p),640/Math.max(H,W/p));
    const small=document.createElement('canvas');
    const w=small.width=Math.max(1,Math.round(W*zoom)),h=small.height=Math.max(1,Math.round(H*zoom));
    const ctx=small.getContext('2d',{willReadFrequently:true});
    ctx.imageSmoothingQuality='high';ctx.drawImage(img,0,0,w,h);
    if(original)showCanvas(img===sample?sample:small);
    const data=ctx.getImageData(0,0,w,h).data;
    const worker=previewWorker=new Worker(sourceURL);
    worker.onerror=e=>{if(id===revision)previewFail(e.message||'此浏览器无法启动后台预览');worker.terminate();};
    worker.onmessage=({data:m})=>{
      worker.terminate();
      if(id!==revision)return;
      previewWorker=null;
      if(m.error){previewFail(m.error);return;}
      updateMetrics(m.g);metrics(m.stats,x?.result?.info);
      if(!original){
        $('finished').hidden=true;const a=$('art');a.hidden=false;a.width=m.w;a.height=m.h;
        a.getContext('2d').putImageData(new ImageData(new Uint8ClampedArray(m.data.buffer),m.w,m.h),0,0);fit();
      }
    };
    worker.postMessage({preview:true,id,W,H,w,h,data,cfg:c},[data.buffer]);
  }catch(e){if(id===revision)previewFail('无法显示预览 · '+e.message);}
}


function focusItem(x){
  active=x;original=false;
  for(const z of all)z.element.classList.toggle('active',z===x);
  schedulePreview();
}
function refresh(x){
  const r=x.result;
  x.status.textContent=x.error||x.stage||(r?sizes(r.geo.W,r.geo.H)+' · '+r.depth+' 位 · '+sizeOf(r.blob.size)+' · 已校验'+(r.notes.length?' · '+r.notes.join(' · '):''):sizeOf(x.file.size)+' · 等待处理');
  x.status.classList.toggle('danger',!!x.error);
  x.download.hidden=!r;
}
function addFiles(fileList,folder=false){
  if(busy)return;
  const files=Array.from(fileList).filter(f=>/\.(png|jpe?g|webp|jfif)$/i.test(f.name)&&
    !(folder&&/_defocus_\d+x\d+(?:-\d+)?\.png$/i.test(f.name)));
  if(!files.length){msg('没有找到新的 PNG、JPEG 或 WebP 原图',true);return;}
  const first=all.length;
  for(const file of files){
    const element=document.createElement('div');element.className='item';
    element.innerHTML='<button class="pickitem"><img alt="" loading="lazy"><div><b></b><small></small></div></button><button class="icon dl" aria-label="保存 PNG" title="保存 PNG" hidden><svg><use href="#down"/></svg></button><button class="icon rm" aria-label="移除" title="移除"><svg><use href="#close"/></svg></button>';
    const q=s=>element.querySelector(s);
    const x={file,url:URL.createObjectURL(file),id:++nextId,element,status:q('small'),download:q('.dl'),remove:q('.rm')};
    q('b').textContent=file.name;q('img').src=x.url;
    q('.pickitem').title=file.webkitRelativePath||file.name;
    q('.pickitem').onclick=()=>focusItem(x);
    x.download.onclick=()=>saveOne(x);x.remove.onclick=()=>remove(x);
    $('list').appendChild(element);all.push(x);refresh(x);
  }
  focusItem(all[first]);
  controlState();msg('已添加 '+files.length+' 张图片 · 确认设置后开始处理');
}
function remove(x){
  if(busy)return;
  const index=all.indexOf(x);if(index<0)return;
  all.splice(index,1);x.element.remove();URL.revokeObjectURL(x.url);dropResult(x);
  if(x===active)focusItem(all[Math.min(index,all.length-1)]||null);
  if(!all.length)msg('PNG 无损压缩 · 导出前逐像素校验');
  controlState();
}
function finish(text,bad=false){
  fullWorker?.terminate();fullWorker=null;busy=false;controlState();schedulePreview();msg(text,bad);
}
function run(){
  if(busy){
    for(const x of all)if(!x.result){x.stage='';refresh(x);}
    finish('已停止，完成的图片仍可保存');return;
  }
  if(!all.length||!valid())return;
  const pending=all.filter(x=>!x.result),c=cfg();
  if(!pending.length)return;
  clearTimeout(timer);revision++;previewWorker?.terminate();previewWorker=null;
  busy=true;controlState();$('progress').value=0;
  for(const x of pending){x.stage='';x.error='';refresh(x);}
  const worker=fullWorker=new Worker(sourceURL);
  const nameSet=new Set(all.filter(x=>x.result).map(x=>x.result.name.toLowerCase()));
  let pos=0;
  function next(){
    if(pos===pending.length){
      const ok=all.filter(x=>x.result).length;
      finish(ok===all.length?'已通过逐像素校验，可保存结果':'已完成 '+ok+' 张，'+(all.length-ok)+' 张失败，请查看队列',ok!==all.length);
      return;
    }
    const x=pending[pos];x.stage='读取原图';refresh(x);
    const reserved=all.reduce((sum,v)=>sum+(v.result?.blob.size||0),0);
    worker.postMessage({id:x.id,file:x.file,cfg:{...c,reserved}});
  }
  worker.onerror=e=>{if(worker!==fullWorker)return;finish('后台处理失败 · '+(e.message||'请检查浏览器可用内存'),true);};
  worker.onmessage=({data:m})=>{
    if(worker!==fullWorker)return;
    const x=pending[pos];if(!x||m.id!==x.id)return;
    if(m.stage){
      const label=m.stage+' · '+Math.round(m.p*100)+'%';
      msg('第 '+(pos+1)+' / '+pending.length+' 张 · '+label);
      x.stage=label;refresh(x);$('progress').value=(pos+m.p)/pending.length;return;
    }
    x.stage='';
    if(m.error){x.error=m.error;}
    else{
      const r=m.result,g=r.geo;
      const base=Array.from(x.file.name.replace(/\.[^.]+$/,'').replace(/[\\/:*?"<>|\x00-\x1f]/g,'_')).slice(0,90).join('')+'_defocus_'+g.p+'x'+g.q;
      let name=base+'.png';for(let j=2;nameSet.has(name.toLowerCase());j++)name=base+'-'+j+'.png';
      nameSet.add(name.toLowerCase());
      const blob=new Blob([r.png],{type:'image/png'});
      x.result={url:URL.createObjectURL(blob),blob,name,crc:m.sum,geo:g,notes:r.notes,depth:r.depth,info:r.info};
      if(active===x)schedulePreview();
    }
    refresh(x);pos++;next();
  };
  next();
}
function download(url,name){
  const a=document.createElement('a');a.download=name;a.href=url;document.body.append(a);a.click();a.remove();
}
function saveOne(x){if(x.result)download(x.result.url,x.result.name);}
$('saveAll').onclick=()=>{
  const done=all.filter(x=>x.result);
  if(done.length===1)return saveOne(done[0]);
  if(!done.length)return;
  try{
    const link=URL.createObjectURL(archive(done.map(x=>x.result)));
    download(link,'defocus-'+done.length+'.zip');setTimeout(()=>URL.revokeObjectURL(link),60000);
  }catch(e){msg(e.message,true);}
};
$('before').onclick=()=>{original=true;schedulePreview();};
$('after').onclick=()=>{original=false;schedulePreview();};
$('pick').onclick=()=>$('fileInput').click();$('folder').onclick=()=>$('folderInput').click();
for(const id of ['fileInput','folderInput'])$(id).onchange=e=>{addFiles(e.target.files,id==='folderInput');e.target.value='';};
$('clear').onclick=()=>{
  if(busy)return;
  for(const x of all){URL.revokeObjectURL(x.url);if(x.result)URL.revokeObjectURL(x.result.url);}
  all=[];$('list').replaceChildren();focusItem(null);controlState();msg('PNG 无损压缩 · 导出前逐像素校验');
};
$('flip').onclick=()=>{const a=$('rw').value;$('rw').value=$('rh').value;$('rh').value=a;changed();};
$('controls').oninput=changed;
for(const b of presets)b.onclick=()=>{const [w,h]=b.dataset.size.split(',');$('rw').value=w;$('rh').value=h;changed();};
$('reset').onclick=init;$('start').onclick=run;
$('guide').onclick=()=>$('help').showModal();$('closeGuide').onclick=()=>$('help').close();
async function walk(e,files){
  if(!e)return;
  if(e.isFile)files.push(await new Promise((ok,no)=>e.file(ok,no)));
  else if(e.isDirectory){
    const reader=e.createReader();
    for(;;){
      const batch=await new Promise((ok,no)=>reader.readEntries(ok,no));
      if(!batch.length)break;
      for(const child of batch)await walk(child,files);
    }
  }
}
let dragDepth=0;
window.addEventListener('dragenter',e=>{e.preventDefault();if(++dragDepth>0&&!busy)$('veil').hidden=false;});
window.addEventListener('dragover',e=>{e.preventDefault();e.dataTransfer.dropEffect=busy?'none':'copy';});
window.addEventListener('dragleave',()=>{if(--dragDepth<=0){dragDepth=0;$('veil').hidden=true;}});
window.addEventListener('drop',async e=>{
  e.preventDefault();dragDepth=0;$('veil').hidden=true;if(busy)return;
  const dt=e.dataTransfer,items=Array.from(dt.items||[]),entries=items.map(i=>i.webkitGetAsEntry?.()).filter(Boolean);
  const backup=Array.from(dt.files);
  try{
    if(entries.length){
      const files=[];for(const ent of entries)await walk(ent,files);
      addFiles(files,entries.every(e=>e.isDirectory));
    }else addFiles(backup);
  }catch{if(backup.length)addFiles(backup);else msg('无法读取拖入的目录，请用选择文件夹按钮',true);}
});
init();
