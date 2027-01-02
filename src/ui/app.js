import { $, dimensionsText, message, makeWorker } from './dom.js';
import { inputs, outputName, save, sizeOf } from './files.js';
import { settings } from './settings.js';
import { createPreview } from './preview.js';

const all=[];
let active=null,nextId=0,worker=null;
const controls=settings(changed);
const preview=createPreview(controls);

function buttons(){
  const busy=!!worker,n=all.length,done=all.filter(x=>x.result).length;
  $('controls').disabled=busy;
  for(const id of ['pick','folder','clear','reset'])$(id).disabled=busy;
  $('start').disabled=!busy&&(!n||!controls.valid()||done===n);
  $('start').hidden=!!n&&done===n&&!busy;
  $('startText').textContent=busy?'停止处理':n>1?'开始处理 · '+(n-done)+' 张':'开始处理';
  $('clear').hidden=!n;
  $('count').textContent=n;
  $('saveAll').hidden=!done||busy;
  $('saveText').textContent=done>1?'保存 ZIP · '+done+' 张':'保存 PNG';
  $('progress').hidden=!busy;
  for(const item of all){
    item.remove.disabled=busy;
    item.pick.disabled=busy&&!item.result;
  }
}
function refresh(item){
  const r=item.result;
  const detail=r?[dimensionsText(r.geo.W,r.geo.H),r.depth+' 位',sizeOf(r.blob.size),...r.notes].join(' · '):sizeOf(item.file.size);
  item.status.textContent=item.error||item.stage||detail;
  item.status.classList.toggle('danger',!!item.error);
  item.download.hidden=!r;
}
function release(item){
  if(item.result)URL.revokeObjectURL(item.result.url);
  item.result=null;item.error='';item.stage='';
}
function changed(){
  if(worker)return;
  for(const item of all){release(item);refresh(item);}
  const ok=controls.valid();
  message(ok?'':'请检查设置中的数值',!ok);
  buttons();preview.refresh(active,false);
}
function focus(item){
  active=item;
  for(const x of all)x.element.classList.toggle('active',x===item);
  preview.refresh(active,!!worker);
}
function remove(item){
  if(worker)return;
  const index=all.indexOf(item);
  if(index<0)return;
  all.splice(index,1);item.element.remove();URL.revokeObjectURL(item.url);release(item);
  if(item===active)focus(all[Math.min(index,all.length-1)]||null);
  message();buttons();
}
function add(files){
  const first=all.length;
  for(const file of files){
    const element=document.createElement('div');element.className='item';
    element.innerHTML='<button class="pickitem"><img alt="" loading="lazy"><div><b></b><small></small></div></button><button class="icon dl" aria-label="保存 PNG" title="保存 PNG" hidden><svg><use href="#down"/></svg></button><button class="icon rm" aria-label="移除" title="移除"><svg><use href="#close"/></svg></button>';
    const q=s=>element.querySelector(s);
    const item={file,url:URL.createObjectURL(file),id:++nextId,element,pick:q('.pickitem'),status:q('small'),download:q('.dl'),remove:q('.rm')};
    q('b').textContent=file.name;q('img').src=item.url;
    item.pick.title=file.webkitRelativePath||file.name;
    item.pick.onclick=()=>focus(item);
    item.download.onclick=()=>save([item.result]);
    item.remove.onclick=()=>remove(item);
    $('list').appendChild(element);all.push(item);refresh(item);
  }
  focus(all[first]);buttons();message();
}
function finish(text,bad=false){
  worker?.terminate();worker=null;
  for(const item of all){item.stage='';refresh(item);}
  buttons();preview.refresh(active,false);message(text,bad);
}
function run(){
  if(worker)return finish('已停止处理');
  if(!all.length||!controls.valid())return;
  const pending=all.filter(x=>!x.result),config=controls.read();
  if(!pending.length)return;
  for(const item of pending){release(item);refresh(item);}
  const job=worker=makeWorker();
  message();buttons();preview.refresh(active,true);$('progress').value=0;
  const names=new Set(all.filter(x=>x.result).map(x=>x.result.name.toLowerCase()));
  let pos=0;
  function next(){
    if(pos===pending.length){
      const count=all.filter(x=>!x.result).length;
      finish(count?count+' 张未完成，请查看图片列表':'',!!count);
      return;
    }
    const item=pending[pos];
    const reserved=all.reduce((sum,v)=>sum+(v.result?.blob.size||0),0);
    job.postMessage({id:item.id,file:item.file,cfg:{...config,reserved}});
  }
  job.onerror=()=>{if(job===worker)finish('处理失败，请检查可用内存后重试',true);};
  job.onmessage=({data:m})=>{
    const item=pending[pos];
    if(job!==worker||!item||m.id!==item.id)return;
    if(m.stage){
      const pct=Math.round(m.p*100)+'%';
      item.stage='处理中 · '+pct;refresh(item);
      message(pending.length>1?'第 '+(pos+1)+' / '+pending.length+' 张 · '+pct:pct);
      $('progress').value=(pos+m.p)/pending.length;
      return;
    }
    item.stage='';
    if(m.error)item.error=m.error;
    else{
      const r=m.result;
      const name=outputName(item.file,r.geo,names);
      const blob=new Blob([r.png],{type:'image/png'});
      const notes=r.info.level==='C'?['近似色彩']:[];
      item.result={url:URL.createObjectURL(blob),blob,name,crc:m.sum,geo:r.geo,notes,depth:r.depth};
      if(active===item)preview.refresh(item,true);
    }
    refresh(item);pos++;next();
  };
  next();
}
$('clear').onclick=()=>{
  if(worker)return;
  for(const item of all){URL.revokeObjectURL(item.url);release(item);}
  all.length=0;$('list').replaceChildren();focus(null);buttons();message();
};
$('saveAll').onclick=()=>save(all.filter(x=>x.result).map(x=>x.result));
$('reset').onclick=()=>{preview.reset();controls.reset();};
$('start').onclick=run;
$('guide').onclick=()=>$('help').showModal();
$('closeGuide').onclick=()=>$('help').close();
inputs(add,()=>!!worker);
controls.reset();
