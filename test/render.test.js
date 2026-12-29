import { test } from 'node:test';
import assert from 'node:assert/strict';
import { base, image, bytes } from './fixtures.js';
import { geometry } from '../src/geometry.js';
import { render } from '../src/render.js';
import { planMemory } from '../src/memory.js';
import { makeKernel } from '../src/optics/kernel.js';
import { makeBlockPlan, plane } from '../src/optics/plane.js';
import { standard, makeTable } from '../src/color/transfer.js';

test('精确比例、只扩一边、奇数边距和等效参考尺寸',()=>{
  for(const [w,h] of [[1,1],[704,119],[1920,1080],[23,409],[1032,800],[1080,1920]]){
    const a=geometry(w,h,base);
    assert.deepEqual(a,geometry(w,h,{...base,rw:1920,rh:1080}));
    assert.equal(a.W*9,a.H*16);assert(a.W>=w&&a.H>=h);
    assert(a.W-16<w||a.H-9<h);
    assert([0,1].includes(a.right-a.left)&&[0,1].includes(a.bottom-a.top));
    const b=geometry(w,h,{...base,exact:false});
    assert(b.W===w||b.H===h);
  }
});
test('低 Alpha 和隐藏色不串色，均匀半透明保持样本',async()=>{
  for(const alpha of [0,1,2,Math.round(65535/255),66,655,32768,65535]){
    const im=image(29,32,65535,()=>[123,3456,20001,alpha]);
    const out=await render(im,base);
    for(let i=0;i<out.data.length;i+=4){
      assert.equal(out.data[i],alpha?123:0);
      assert.equal(out.data[i+1],alpha?3456:0);
      assert.equal(out.data[i+2],alpha?20001:0);
      assert.equal(out.data[i+3],alpha);
    }
  }
  const mixed=image(33,39,255,i=>i%2?[255,0,0,0]:[1,218,79,128]);
  const out=await render(mixed,base);
  for(let i=0;i<out.data.length;i+=4)assert.equal(out.data[i],out.data[i+3]?1:0);
});
test('不同块尺寸下 PQ / 低透明度，量化前误差有界，8 和 16 位结果完全一致',async()=>{
  const im=image(37,141,65535,i=>[i%4?i%5:65535,i*17%65536,i%256,i%3?1:65535]);
  im.color=[['cICP',bytes(9,16,0,1)]];
  const c={...base,rw:3,rh:1,frac:.035};
  const expected=await render(im,{...c,tile:0}),g=expected.geo;
  const kernel=makeKernel(g.R,g.sigma),lut=makeTable(standard(16)[1],65535,65535).toLinear;
  const raw=(x,bw)=>plane(im,makeBlockPlan(im,g,{x,y:0,bw,bh:77},kernel),0,lut);
  const ref=raw(0,g.left);
  const plain=image(69,138,255,i=>[i%201,i%97,(i*3)%256,((i*11)%251)+1]);
  const dith=await render(plain,{...c,tile:0,dither:true});
  for(const tile of [64,128,256,512,1024]){
    for(let x=0;x<g.left;x+=tile){
      const bw=Math.min(tile,g.left-x),a=raw(x,bw);
      for(let j=0;j<a.length;j++)assert(Math.abs(a[j]-ref[Math.floor(j/bw)*g.left+x+j%bw])<3e-13);
    }
    assert.deepEqual((await render(im,{...c,tile})).data,expected.data);
    assert.deepEqual((await render(plain,{...c,tile,dither:true})).data,dith.data);
  }
});
test('抖动只影响新生成的 8 位颜色，中心和 Alpha 逐样本保留',async()=>{
  const im=image(39,40),a=await render(im,base),b=await render(im,{...base,dither:true});
  const g=a.geo;let n=0;
  for(let i=0;i<a.data.length;i++){
    const x=(i>>>2)%a.w,y=Math.floor(i/4/a.w);
    if(i%4===3||x>=g.left&&x<g.left+im.w&&y>=g.top&&y<g.top+im.h)assert.equal(b.data[i],a.data[i]);
    if(b.data[i]!==a.data[i])n++;
  }
  assert(n>0);
  const high={...base,high:true};
  assert.deepEqual((await render(im,high)).data,(await render(im,{...high,dither:true})).data);
});
test('内存预算、分块自适应与灰度路径',async()=>{
  const c={...base,rw:2,rh:1,frac:.19,soft:.5};
  const geo=geometry(900,900,c);
  const p=planMemory(geo,255,255,{...c,memory:512});
  const q=planMemory(geo,255,255,{...c,memory:48});
  assert(q.tile<p.tile&&q.peak<=48*1048576);
  assert.throws(()=>planMemory(geometry(4000,3500,base),65535,65535,{memory:64}),/预算/);
  const gray=image(13,14,255,i=>[i,i,i,255]);
  const r=await render(gray,base);assert.equal(r.info.stats.grayPass,true);
  for(let i=0;i<r.data.length;i+=4)assert(r.data[i]===r.data[i+1]&&r.data[i]===r.data[i+2]);
});
