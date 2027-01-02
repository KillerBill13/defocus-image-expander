import { $, dimensionsText, makeWorker } from './dom.js';
import { makeSample } from './sample.js';
import { geometry, thumbnail } from '../geometry.js';

export function createPreview(settings){
  const sample=makeSample(),art=$('art'),finished=$('finished'),stage=$('stage');
  let current=null,busy=false,wantBackground=false,revision=0,timer,worker;
  let source=null,loaded=null;
  function fit(){
    const item=finished.hidden?art:finished;
    const w=item.naturalWidth||item.width,h=item.naturalHeight||item.height;
    if(!w||!h)return;
    const size=Math.min(stage.clientWidth/w,stage.clientHeight/h);
    item.style.width=Math.max(1,Math.floor(w*size))+'px';
    item.style.height=Math.max(1,Math.floor(h*size))+'px';
  }
  new ResizeObserver(fit).observe(stage);
  finished.onload=fit;
  function cancel(){
    revision++;clearTimeout(timer);worker?.terminate();worker=null;
    stage.setAttribute('aria-busy','false');
  }
  function fail(text){
    art.hidden=finished.hidden=true;
    $('previewError').textContent=text;$('previewError').hidden=false;
    $('outDim').textContent='—';$('viewInfo').textContent=$('radiusPx').textContent='';
    stage.setAttribute('aria-busy','false');
  }
  function dimensions(g,background){
    $('srcDim').textContent=dimensionsText(g.w,g.h);
    $('viewLabel').textContent=background?'背景':'输出';
    $('outDim').textContent=dimensionsText(g.W,g.H);
    $('radiusPx').textContent=g.blur?'半径 '+Number(g.R.toFixed(2))+' px':'';
    $('viewInfo').textContent=background?'原图比例':g.mode==='blur'?'全图散焦':
      !g.changed?'尺寸不变':g.mode==='fill'?'简易扩展':'背景 '+Number(g.scale.toFixed(2))+'×';
  }
  function showResult(result){
    dimensions(result.geo,false);
    finished.src=result.url;finished.hidden=false;art.hidden=true;
    if(finished.complete)fit();
  }
  async function draw(id,c,background){
    const img=source||sample;
    try{
      if(loaded)await loaded;
      if(id!==revision)return;
      const W=img.naturalWidth||img.width,H=img.naturalHeight||img.height;
      settings.layout(W,H);
      $('srcDim').textContent=dimensionsText(W,H);
      if(!background&&!settings.valid())return fail('请检查设置中的数值');
      const g=geometry(W,H,c);
      dimensions(g,background);
      const {w,h}=thumbnail(g);
      const small=document.createElement('canvas');
      small.width=w;small.height=h;
      const ctx=small.getContext('2d',{willReadFrequently:true});
      ctx.imageSmoothingQuality='high';ctx.drawImage(img,0,0,w,h);
      const data=ctx.getImageData(0,0,w,h).data;
      const job=worker=makeWorker();
      job.onerror=e=>{job.terminate();if(id===revision)fail(e.message||'无法加载预览');};
      job.onmessage=({data:m})=>{
        job.terminate();
        if(id!==revision)return;
        worker=null;
        if(m.error)return fail(m.error);
        finished.hidden=true;art.hidden=false;art.width=m.w;art.height=m.h;
        art.getContext('2d').putImageData(new ImageData(new Uint8ClampedArray(m.data.buffer),m.w,m.h),0,0);
        fit();stage.setAttribute('aria-busy','false');
      };
      job.postMessage({preview:true,id,W,H,data,cfg:c},[data.buffer]);
    }catch(e){
      if(id===revision)fail(img===source&&!img.naturalWidth?'无法预览这张图片':e.message);
    }
  }
  function refresh(item=current,running=busy){
    cancel();
    busy=running;
    if(item!==current){
      current=item;source=loaded=null;
      $('srcDim').textContent='—';settings.layout(null,null);
      if(item){
        source=new Image();source.src=item.url;
        loaded=source.decode();
        loaded.catch(()=>{}); // 即使迅速切换文件，也由对应的 draw 处理解码异常。
      }
    }
    const c=settings.read();
    if(c.mode!=='expand'||busy)wantBackground=false;
    const background=wantBackground||c.mode==='blur';
    const ready=item?.result&&(!background||c.mode==='blur');
    $('background').disabled=busy||c.mode==='fill';
    $('result').disabled=busy||c.mode==='blur';
    $('background').setAttribute('aria-pressed',String(background));
    $('result').setAttribute('aria-pressed',String(!background));
    $('previewError').hidden=true;
    $('badge').hidden=!!item&&!ready;
    $('badge').textContent=ready?'已完成':'示例';
    const img=source||sample;
    settings.layout(img.naturalWidth||img.width,img.naturalHeight||img.height);
    if(ready)return showResult(item.result);
    if(busy)return;
    if(background)c.mode='blur';
    stage.setAttribute('aria-busy','true');
    const id=revision;
    timer=setTimeout(()=>draw(id,c,background),65);
  }
  $('background').onclick=()=>{wantBackground=true;refresh();};
  $('result').onclick=()=>{wantBackground=false;refresh();};
  return {refresh,reset(){wantBackground=false;}};
}
