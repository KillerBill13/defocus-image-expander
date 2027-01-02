import { $, dimensionsText, makeWorker } from './dom.js';
import { makeSample } from './sample.js';
import { geometry, thumbnail } from '../geometry.js';

function sourcePixels(img,w,h){
  const small=document.createElement('canvas');
  small.width=w;small.height=h;
  const ctx=small.getContext('2d',{willReadFrequently:true});
  ctx.imageSmoothingQuality='high';
  ctx.drawImage(img,0,0,w,h);
  return ctx.getImageData(0,0,w,h);
}
function dimensions(g,background){
  $('srcDim').textContent=dimensionsText(g.w,g.h);
  $('viewLabel').textContent=background?'背景':'输出';
  $('outDim').textContent=dimensionsText(g.W,g.H);
  $('radiusPx').textContent=g.blur?'半径 '+Number(g.R.toFixed(2))+' px':'';
  $('viewInfo').textContent=background?'原图比例':g.mode==='blur'?'全图散焦':
    !g.changed?'尺寸不变':g.mode==='fill'?'简易扩展':'背景 '+Number(g.scale.toFixed(2))+'×';
}

// 背景不随位置变化。缓存仅属于当前文件，最多保存一组缩略图。
function layerKey(g,c){
  return [g.mode,g.W,g.H,g.R,g.sigma,g.mode==='fill'?c.fill:''].join('/');
}
export function createPreview(settings){
  const sample=makeSample(),art=$('art'),finished=$('finished'),stage=$('stage');
  let current=null,busy=false,wantBackground=false,revision=0,timer,worker;
  let source=sample,loading=null,cache=null;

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
    revision++;
    clearTimeout(timer);
    worker?.terminate();worker=null;
    stage.setAttribute('aria-busy','false');
  }
  function fail(text){
    art.hidden=finished.hidden=true;
    $('previewError').textContent=text;$('previewError').hidden=false;
    $('outDim').textContent='—';$('viewInfo').textContent=$('radiusPx').textContent='';
    stage.setAttribute('aria-busy','false');
  }
  function paint(t){
    const {layer,original}=cache;
    const resize=art.hidden||art.width!==t.W||art.height!==t.H;
    finished.hidden=true;art.hidden=false;
    if(resize){art.width=t.W;art.height=t.H;}
    const ctx=art.getContext('2d');
    ctx.putImageData(layer,0,0);
    // putImageData 替换矩形内所有通道，透明处也与导出一致。
    if(t.foreground)ctx.putImageData(original,t.left,t.top);
    if(resize||!art.style.width)fit();
    stage.setAttribute('aria-busy','false');
  }
  function compute(id,g,t,c,key){
    try{
      const original=sourcePixels(source,t.w,t.h);
      const job=worker=makeWorker();
      job.onerror=e=>{job.terminate();if(id===revision)fail(e.message||'无法加载预览');};
      job.onmessage=({data:m})=>{
        job.terminate();
        if(id!==revision)return;
        worker=null;
        if(m.error)return fail(m.error);
        const layer=new ImageData(new Uint8ClampedArray(m.data.buffer),m.w,m.h);
        cache={key,original,layer};
        paint(t);
      };
      job.postMessage({preview:true,id,W:g.w,H:g.h,data:original.data,cfg:c});
    }catch(e){fail(e.message);}
  }
  async function draw(id,c,background){
    try{
      if(loading)await loading;
      if(id!==revision)return;
      const w=source.naturalWidth||source.width,h=source.naturalHeight||source.height;
      $('srcDim').textContent=dimensionsText(w,h);
      let layout;
      // 即使扩图参数还未填完，单独的背景预览也能使用原始宽高。
      try{layout=geometry(w,h,c);}catch(error){if(!background)throw error;}
      settings.layout(layout);
      if(!background&&!settings.valid())return fail('请检查设置中的数值');
      if(background)c.mode='blur';
      const g=background?geometry(w,h,c):layout;
      dimensions(g,background);
      const t=thumbnail(g),key=layerKey(g,c);
      if(cache?.key===key)return paint(t);
      stage.setAttribute('aria-busy','true');
      timer=setTimeout(()=>compute(id,g,t,c,key),65);
    }catch(e){
      if(id===revision){
        settings.layout(null);
        fail(current&&!source.naturalWidth?'无法预览这张图片':e.message);
      }
    }
  }
  function refresh(item=current,running=busy){
    cancel();
    busy=running;
    if(item!==current){
      current=item;cache=null;
      $('srcDim').textContent='—';settings.layout(null);
      source=item?new Image():sample;
      if(item)source.src=item.url;
      loading=item?source.decode():null;
      loading?.catch(()=>{}); // 解码异常由对应的 draw 处理。
    }
    const c=settings.read();
    if(c.mode!=='expand'||busy)wantBackground=false;
    const background=wantBackground||c.mode==='blur';
    $('background').disabled=busy||c.mode==='fill';
    $('result').disabled=busy||c.mode==='blur';
    $('background').setAttribute('aria-pressed',String(background));
    $('result').setAttribute('aria-pressed',String(!background));
    $('previewError').hidden=true;
    const ready=item?.result&&(!background||c.mode==='blur');
    $('badge').hidden=!!item&&!ready;
    $('badge').textContent=ready?'已完成':'示例';
    if(ready){
      settings.layout(item.result.geo);
      dimensions(item.result.geo,false);
      finished.src=item.result.url;finished.hidden=false;art.hidden=true;
      if(finished.complete)fit();
    }else if(!busy)draw(revision,c,background);
  }
  $('background').onclick=()=>{wantBackground=true;refresh();};
  $('result').onclick=()=>{wantBackground=false;refresh();};
  return {refresh,reset(){wantBackground=false;}};
}
