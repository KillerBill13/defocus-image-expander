import { test } from 'node:test';
import assert from 'node:assert/strict';
import { base, image, png, bytes, iccChunk, profile } from './fixtures.js';
import { geometry, axisBounds, axisFraction, axisOffset, thumbnail } from '../src/geometry.js';
import { render } from '../src/render.js';
import { processImage } from '../src/engine.js';
import { readPNG } from '../src/png/decode.js';

function originalAt(im,out,g){
  for(let y=0;y<im.h;y++){
    const i=4*((g.top+y)*g.W+g.left);
    assert.deepEqual(out.data.subarray(i,i+4*im.w),im.data.subarray(y*4*im.w,(y+1)*4*im.w));
  }
}

test('占比只扩大画布，同宽高比也可以四周留白，原片占用原始尺寸',async()=>{
  const im=image(32,18);
  for(const mode of ['fill','expand']){
    const r=await processImage(png(im),{...base,mode,size:50});
    assert.deepEqual([r.geo.W,r.geo.H,r.geo.left,r.geo.top],[64,36,16,9]);
    const out=readPNG(r.png);
    originalAt(im,out,r.geo);
    assert.equal(out.data[3],255);
    if(mode==='expand')assert(r.info.stats.R>0);
    else assert.equal(r.info.stats,null);
  }
  const g=geometry(1000,1000,{...base,rw:1,rh:1,size:50});
  assert.deepEqual([g.W,g.H,g.left,g.top],[2000,2000,500,500]);
  assert.throws(()=>geometry(5000,5000,{...base,size:1}),/过大/);
  for(const size of [0,101,NaN])assert.throws(()=>geometry(20,20,{...base,size}),/占比/);
});

test('奇偶边距中每个可达的整数像素都能从田字坐标还原',()=>{
  for(let gap=0;gap<200;gap++){
    const {min,max}=axisBounds(gap);
    assert.equal(axisOffset(-2,gap),min||0);
    assert.equal(axisOffset(2,gap),max);
    for(let px=min;px<=max;px++){
      assert.equal(axisOffset(axisFraction(px,gap),gap),px||0);
    }
  }
  for(const exact of [true,false])for(const [w,h] of [[1,1],[37,12],[305,500],[800,350]]) {
    for(const size of [100,72,33])for(const x of [-2,-.37,0,.63,1]){
      const g=geometry(w,h,{...base,size,x,y:-x,exact});
      assert(Math.max(w/g.W,h/g.H)<=size/100+1e-12);
      if(exact)assert.equal(g.W*9,g.H*16);
      for(const a of [g,thumbnail(g)]){
        for(const v of [a.left,a.right,a.top,a.bottom])assert(Number.isInteger(v)&&v>=0);
        assert.equal(a.left+a.w+a.right,a.W);
        assert.equal(a.top+a.h+a.bottom,a.H);
        if(x===1)assert.equal(a.right+a.top,0);
      }
    }
  }
});

test('16 位原片移动到边角后逐通道不变，平移不影响共同露出的背景',async()=>{
  const im=image(29,17,65535,i=>[i*53,i*7,i*103,i+1]);
  const a=await render(im,{...base,size:67});
  const b=await render(im,{...base,size:67,x:1,y:-1});
  originalAt(im,b,b.geo);
  assert.equal(b.geo.right+b.geo.top,0);
  assert.deepEqual(a.data.subarray(0,4),b.data.subarray(0,4));
  assert.deepEqual(a.data.slice(-4),b.data.slice(-4));
});

test('全图散焦不叠加清晰原片，忽略比例、占比和位移，无额外倍率和 B 样条',async()=>{
  const im=image(51,41,255,(_,x,y)=>[x===25&&y===20?255:0,0,0,255]);
  const cfg={...base,mode:'blur',rw:0,rh:0,x:1,y:1,size:0,soft:0};
  const result=await processImage(png(im),cfg);
  const out=readPNG(result.png),g=result.geo;
  assert.deepEqual([out.w,out.h,g.scale,g.dx,g.dy],[51,41,1,0,0]);
  const p=4*(20*out.w+25);
  assert(out.data[p]<255&&out.data[p+4]>0);
  assert.equal(result.info.stats.total,result.info.stats.effective);
  const tiny=await render(im,{...cfg,frac:.001});
  assert.deepEqual(tiny.data,im.data);
});

test('简易扩展忽略散焦与近似选项，黑白、透明、任意 RGB 及 16 位均可回读',async()=>{
  const im=image(11,9,255,i=>[i,100,5,1]);
  im.color=[['iCCP',iccChunk(profile({complex:true}))]];
  for(const [fill,rgba] of [['transparent',[0,0,0,0]],['#ffffff',[255,255,255,255]],
    ['#000000',[0,0,0,255]],['#aD2b64',[173,43,100,255]]]){
    const c={...base,mode:'fill',fill,frac:0,soft:-1,x:-1,y:1};
    const r=await processImage(png(im),c);
    const out=readPNG(r.png);
    originalAt(im,out,r.geo);
    assert.deepEqual([...out.data.slice(-4)],rgba);
    assert.equal(r.info.stats,null);
    const high=await render(im,{...c,high:true});
    assert.deepEqual([...high.data.slice(-4)],rgba.map(v=>v*257));
  }
  im.color=[['cICP',bytes(1,13,0,0)]];
  const narrow=await render(im,{...base,mode:'fill',fill:'#ff0000',high:true});
  assert.deepEqual([...narrow.data.slice(0,4)],[60160,4096,4096,65535]);
});
