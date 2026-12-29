import { test } from 'node:test';
import assert from 'node:assert/strict';
import { base, bytes, image, png, profile, iccChunk } from './fixtures.js';
import { parseProfile } from '../src/color/icc.js';
import { srgb, makeTable, channelTables, standard, sequenceOK, normalize } from '../src/color/transfer.js';
import { render } from '../src/render.js';
import { readPNG } from '../src/png/decode.js';
import { processImage } from '../src/engine.js';
import { be32 } from '../src/binary.js';

for(const code of [1,4,5,6,7,8,11,13,14,15,16,17,18]){
  test('cICP '+code+' 全范围和窄范围，8 / 16 位全部码值',()=>{
    for(const max of [255,65535])for(const narrow of [false,true]){
      const table=makeTable(standard(code)[1],max,max,narrow);
      for(let i=0;i<=max;i++)assert.equal(table.encode(table.toLinear[i]),i);
    }
  });
}
test('标准连接点和 HDR 亮度锚点',()=>{
  const b=.018053968510807807;
  for(const code of [1,6,14,15]){
    const f=standard(code)[1];
    assert(Math.abs(f(4.5*b)-b)<1e-14);
    assert(f(.081)<f(.0811));
  }
  const pq=standard(16)[1],hlg=standard(18)[1];
  assert(Math.abs(pq(.508078421517399)-.01)<1e-12);
  assert(Math.abs(hlg(.5)-1/12)<1e-14);
});
test('窄范围黑白点、超黑、超白、16 位升级与全范围 Alpha',async()=>{
  assert.equal(normalize(16,255,true),0);
  assert.equal(normalize(235*256,65535,true),1);
  const tab=makeTable(srgb,255,65535,true);
  assert(tab.toLinear[15]<0&&tab.toLinear[236]>1);
  for(let i=0;i<256;i++)assert.equal(tab.encode(tab.toLinear[i]),256*i);
  const im=image(17,9,255,i=>[i%256,16,235,i%2?1:255]);
  im.color=[['cICP',bytes(1,13,0,0)]];
  const r=await processImage(png(im),{...base,high:true});
  const out=readPNG(r.png),g=r.geo;
  for(let i=0;i<im.w*im.h;i++){
    const j=((Math.floor(i/im.w)+g.top)*out.w+g.left+i%im.w)*4;
    for(let c=0;c<4;c++)assert.equal(out.data[j+c],im.data[4*i+c]*(c===3?257:256));
  }
  assert.deepEqual(out.color[0][1],im.color[0][1]);
});
test('输入端、阈值端和反预乘非有限值拒绝进入量化',()=>{
  assert.throws(()=>sequenceOK([NaN,1],'测试'),/非有限/);
  assert.throws(()=>makeTable(x=>x===.5?Infinity:x,255,255),/非有限/);
  assert.throws(()=>makeTable(x=>1-x,255,255),/非单调/);
  assert.throws(()=>makeTable(srgb,255,255).encode(NaN),/非有限/);
});
test('矩阵 ICC、灰度 ICC 与 TRC 内容去重',()=>{
  for(const gray of [true,false]){
    const m=parseProfile(profile({gray}),gray);
    assert.equal(m.curves[0](.5),.25);
    const t=channelTables(m.curves,255,65535,false);
    assert.equal(t[0],t[2]);
  }
  const flat=parseProfile(profile({flat:true}),false);
  const table=makeTable(flat.curves[0],255,255);
  assert.equal(table.encode(32767/65535),128);
});
test('非法 ICC 边界、通道和曲线参数',()=>{
  const bad=profile();bad.set(be32(0xfffffff8),136);
  assert.throws(()=>parseProfile(bad,false),/越界/);
  const bad2=profile();bad2.fill(0,bad2.length-4);
  assert.throws(()=>parseProfile(bad2,false),/指数/);
  assert.throws(()=>parseProfile(profile(),true),/通道/);
  const bad3=profile();bad3.set(be32(16),0);
  assert.throws(()=>parseProfile(bad3,false),/长度/);
});
test('严格色彩模式拒绝未知曲线或无引擎的复杂 ICC，近似需要显式开启',async()=>{
  for(const color of [[['iCCP',iccChunk(profile({complex:true}))]],[['cICP',bytes(1,2,0,1)]]]){
    const im={...image(18,21),color};
    await assert.rejects(render(im,base),/Little CMS|传递函数/);
    const out=await render(im,{...base,approx:true});
    assert.equal(out.info.level,'C');
    assert(out.notes.join().includes('近似'));
  }
});
test('更新后去除旧亮度统计，保留适用的母版信息，未标记时可选写 sRGB',async()=>{
  const im=image(24,24);
  im.color=[['cICP',bytes(9,16,0,1)],['mDCV',new Uint8Array(24)],['cLLI',new Uint8Array(8)]];
  const r=await render(im,base);
  assert.deepEqual(r.color.map(x=>x[0]),['cICP','mDCV']);
  const same=await render(im,{...base,rw:1,rh:1});
  assert.equal(same.color.at(-1)[0],'cLLI');
  const a=await render(image(20,20),{...base,tagSRGB:true});
  assert.equal(a.color[0][0],'sRGB');assert(a.notes.length);
  const b=await render(image(20,20),base);
  assert.equal(b.color.length,0);assert(b.notes.length);
});
