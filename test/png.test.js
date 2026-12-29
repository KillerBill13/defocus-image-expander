import { test } from 'node:test';
import assert from 'node:assert/strict';
import { deflateSync, inflateSync } from 'node:zlib';
import { bytes, hdr, dataChunk as idat, end, encoded, file, image, png, base } from './fixtures.js';
import { chunk, be32, join, crc } from '../src/binary.js';
import { readPNG } from '../src/png/decode.js';
import { parsePNG } from '../src/png/structure.js';
import { formats } from '../src/png/formats.js';
import { encode, pngLength } from '../src/png/encode.js';
import { processImage, verify } from '../src/engine.js';

const header=hdr(),txt=chunk('tEXt',bytes(97,0,98)),pl=chunk('PLTE',bytes(1,2,3));
const srgb=chunk('sRGB',bytes(1));
const malformed=[
 ['重复 IHDR',file(header,header,idat,end)],['首块非 IHDR',file(txt,header,idat,end)],
 ['IEND 非空',file(header,idat,chunk('IEND',bytes(1)))],['多余文件尾',file(header,idat,end,bytes(0))],
 ['非连续 IDAT',file(header,idat,txt,idat,end)],['缺 IEND',file(header,idat)],
 ['无图像',file(header,end)],['缺 PLTE',file(hdr(1,1,4,3),idat,end)],
 ['空 PLTE',file(header,chunk('PLTE',bytes()),idat,end)],['灰度 PLTE',file(hdr(1,1,8,0),pl,idat,end)],
 ['PLTE 过长',file(hdr(1,1,1,3),chunk('PLTE',new Uint8Array(9)),idat,end)],
 ['tRNS 类型错误',file(header,chunk('tRNS',bytes(1)),idat,end)],
 ['色彩块重复',file(header,srgb,srgb,idat,end)],['色彩块晚于 PLTE',file(header,pl,srgb,idat,end)],
 ['cICP 长度错误',file(header,chunk('cICP',bytes(1,1)),idat,end)],
 ['cICP 矩阵非法',file(header,chunk('cICP',bytes(1,1,1,0)),idat,end)],
 ['全范围标记错误',file(header,chunk('cICP',bytes(1,1,0,2)),idat,end)],
 ['零 gamma',file(header,chunk('gAMA',be32(0)),idat,end)],
 ['未知关键块',file(header,chunk('FAKE',bytes()),idat,end)],
 ['APNG',file(header,chunk('acTL',new Uint8Array(8)),idat,end)],
 ['zlib 尾随字节',file(header,chunk('IDAT',join([encoded,bytes(7)])),end)],
 ['zlib 双流',file(header,idat,idat,end)],
 ['zlib 截断',file(header,chunk('IDAT',encoded.subarray(0,-1)),end)],
 ['解压数据过量',file(header,chunk('IDAT',deflateSync(new Uint8Array(6))),end)],
 ['非法行滤波',file(header,chunk('IDAT',deflateSync(bytes(7,0,0,0,0))),end)]
];
test('拒绝 '+malformed.length+' 类非法 PNG，另测 CRC 与 zlib 校验和',()=>{
  for(const [name,src] of malformed)assert.throws(()=>readPNG(src),Error,name);
  const broken=file(header,idat,end);broken[29]^=1;
  assert.throws(()=>readPNG(broken),/CRC/);
  const z=encoded.slice();z[5]^=1;
  assert.throws(()=>readPNG(file(header,chunk('IDAT',z),end)),/zlib/);
});
test('连续分段 IDAT、Adam7 与低位深索引',()=>{
  const stream=deflateSync(bytes(0,10,20,30,255));
  const fragments=Array.from(stream,b=>chunk('IDAT',bytes(b)));
  const one=readPNG(file(hdr(1,1,8,6,1),...fragments,end));
  assert.deepEqual([...one.data],[10,20,30,255]);
  const palette=chunk('PLTE',bytes(5,6,7,100,200,255));
  const packed=file(hdr(2,1,1,3),palette,chunk('tRNS',bytes(0)),chunk('IDAT',deflateSync(bytes(0,64))),end);
  assert.deepEqual([...readPNG(packed).data],[5,6,7,0,100,200,255,255]);
});
test('tRNS 只在未占用的透明色键上生效，分别验证 RGB 与灰度',()=>{
  for(const gray of [true,false])for(const black of [true,false]){
    const im=image(7,11,255,i=>!i?[0,0,0,0]:i===1&&black?[0,0,0,255]:[i,gray?i:100,i,255]);
    const all=formats(im);
    const key=all.find(f=>f.name.includes('tRNS'));
    assert.equal(!!key,!black);
    if(key)assert.equal(key.type,gray?0:2);
    const {png}=encode(im);
    verify(png,im);
  }
});
test('多种调色板排序、完整文件开销与独立 zlib 解压',()=>{
  const im=image(39,31,255,i=>{const k=(i*37)%29;return [k*8,k%5,k,255];});
  assert(formats(im).filter(x=>x.type===3).length>=3);
  assert.equal(pngLength(8388609,0,0)-pngLength(8388608,0,0),13);
  const out=encode(im).png,p=parsePNG(out),stream=inflateSync(join(p.parts));
  assert.equal(stream.length,p.h*(1+Math.ceil(p.ch*p.w*p.depth/8)));
  assert.equal(crc(bytes(49,50,51,52,53,54,55,56,57)),0xcbf43926);
  verify(out,im);
});
test('回读校验能识别改动，透明清理与元数据去除',async()=>{
  const im=image(12,12,255,i=>[140,66,200,i?1:0]);
  const src=png(im);const a=join([src.subarray(0,33),txt,src.subarray(33)]);
  const r=await processImage(a,{...base,rw:1,rh:1});
  const out=readPNG(r.png);
  assert.deepEqual([...out.data.slice(0,8)],[0,0,0,0,140,66,200,1]);
  assert(!Buffer.from(r.png).includes(Buffer.from('tEXt')));
  out.data[4]^=1;assert.throws(()=>verify(r.png,out),/像素不一致/);
});
