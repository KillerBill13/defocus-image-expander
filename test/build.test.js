import { readFileSync } from 'node:fs';
import { Script, createContext } from 'node:vm';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { image, base, png, bytes } from './fixtures.js';
import { archive } from '../src/ui/zip.js';
import { readPNG } from '../src/png/decode.js';
import { crc } from '../src/binary.js';

const html=readFileSync(new URL('../dist/defocus.html',import.meta.url),'utf8');
const scripts=[...html.matchAll(/<script[^>]*>([\s\S]*?)<\/script>/g)].map(m=>m[1]);

test('离线单文件，没有外部引用、遗留构建标记或缺失的静态界面元素',()=>{
  assert.equal(scripts.length,3);
  assert(!/<script\b[^>]*\bsrc=|<link\b|\/\*(WORKER|CONFIG|UI|STYLE)\*\//i.test(html));
  assert(html.includes("connect-src 'none'"));
  new Script(scripts[0]+'\n'+scripts[2]);
  const ids=Array.from(html.matchAll(/ id="([^"]+)"/g),m=>m[1]);
  assert.equal(new Set(ids).size,ids.length);
  for(const [,name] of scripts[2].matchAll(/\$\('([^']+)'\)/g))assert(ids.includes(name),name);
});

test('内嵌 Worker 完整路径，缩图、16 位窄范围、流式导出、坏图隔离',async()=>{
  const events=[];
  const self={postMessage:m=>events.push(m)};
  const ctx=createContext({self,Blob,console,Uint8Array,Uint16Array,Float64Array,Uint32Array,Int32Array,DataView});
  new Script(scripts[1]).runInContext(ctx);
  const im=image(55,37,255,i=>[16,235,i%256,254]);
  im.color=[['cICP',bytes(1,1,0,0)]];
  await self.onmessage({data:{id:1,file:new Blob([bytes(2,1)]),cfg:base}});
  assert(events.at(-1).error);
  await self.onmessage({data:{id:2,preview:true,W:55,H:37,w:55,h:37,data:im.data,cfg:base}});
  assert(events.at(-1).preview,events.at(-1).error);
  await self.onmessage({data:{id:3,file:new Blob([png(im)]),cfg:{...base,high:true}}});
  const event=events.at(-1);
  assert(!event.error,event.error);
  const {png:out,geo:g}=event.result;
  assert.equal(crc(out),event.sum);
  const read=readPNG(out),start=(g.top*g.W+g.left)*4;
  assert.deepEqual([...read.data.subarray(start,start+4)],[4096,60160,0,65278]);
  assert.equal(event.result.info.narrow,true);
});

test('大于 64 KiB 的扫描线和跨块 zlib 流',()=>{
  const im=image(22000,4,255,i=>[i&255,i%199,i%227,i%233]);
  assert.deepEqual(readPNG(png(im)).data,im.data);
});

test('UTF-8 ZIP 目录、文件名与 PNG 字节保持一致',async()=>{
  const b=png(image(7,4));
  const records=['原图.png','原图-2.png'].map(name=>({name,crc:crc(b),blob:new Blob([b])}));
  const result=Buffer.from(await archive(records).arrayBuffer());
  let i=0;
  for(const item of records){
    assert.equal(result.readUInt32LE(i),0x04034b50);
    const size=result.readUInt32LE(i+18),n=result.readUInt16LE(i+26);
    assert.equal(result.readUInt16LE(i+6),0x800);
    assert.equal(result.toString('utf8',i+30,i+30+n),item.name);
    i+=30+n;
    assert.deepEqual(result.subarray(i,i+size),Buffer.from(b));
    i+=size;
  }
  assert.equal(result.readUInt32LE(result.length-22),0x06054b50);
  assert.equal(result.readUInt32LE(result.length-6),i);
});

test('预览底图可在多处复用，重叠前景后与同尺寸导出逐像素一致',async()=>{
  const events=[],self={postMessage:m=>events.push(m)};
  const ctx=createContext({self,Blob,console,Uint8Array,Uint16Array,Float64Array,Uint32Array,Int32Array,DataView});
  new Script(scripts[1]).runInContext(ctx);
  const im=image(35,29,255,i=>[i%201,i%29,i%177,i%3?255:128]);
  for(const mode of ['expand','fill','blur']){
    const cfg={...base,mode,size:75,fill:'transparent'};
    await self.onmessage({data:{id:1,preview:true,W:im.w,H:im.h,data:im.data.slice(),cfg}});
    const layer=events.at(-1);
    assert(!layer.error,layer.error);
    for(const [x,y] of [[-1,1],[0,0],[.67,-1]]){
      await self.onmessage({data:{id:2,file:new Blob([png(im)]),cfg:{...cfg,x,y}}});
      const {geo:g,png:bytes}=events.at(-1).result;
      const composed=layer.data.slice();
      if(mode!=='blur'){
        for(let j=0;j<im.h;j++)composed.set(im.data.subarray(4*j*im.w,4*(j+1)*im.w),4*((g.top+j)*g.W+g.left));
      }
      assert.deepEqual(composed,readPNG(bytes).data);
    }
  }
});
