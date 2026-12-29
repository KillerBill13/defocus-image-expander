import { test } from 'node:test';
import assert from 'node:assert/strict';
import { inflateSync } from 'node:zlib';
import { image, png, bytes, base } from './fixtures.js';
import { processImage } from '../src/engine.js';

// 只针对 truecolor RGBA 的第二条回读路径。与产品的 PNG 分块、解压和反滤波代码独立。
function rgba(buf){
  const a=Buffer.from(buf),parts=[];
  for(let i=8;i<a.length;){
    const n=a.readUInt32BE(i);
    if(a.toString('ascii',i+4,i+8)==='IDAT')parts.push(a.subarray(i+8,i+8+n));
    i+=12+n;
  }
  const rows=inflateSync(Buffer.concat(parts));
  assert.equal(a[25],6);
  const w=a.readUInt32BE(16),h=a.readUInt32BE(20),step=a[24]>>>1;
  const out=Buffer.alloc(w*h*step);
  for(let y=0,pos=0;y<h;y++){
    const method=rows[pos++];
    for(let x=0;x<w*step;x++){
      const j=y*w*step+x;
      const left=x>=step?out[j-step]:0,top=y?out[j-w*step]:0,corner=y&&x>=step?out[j-w*step-step]:0;
      const p=left+top-corner,values=[left,top,corner];
      const pick=values.reduce((a,b)=>Math.abs(p-b)<Math.abs(p-a)?b:a);
      out[j]=rows[pos++]+[0,left,top,Math.floor((top+left)/2),pick][method];
    }
  }
  return (x,y,c)=>out.readUIntBE((y*w+x)*step+c*step/4,step/4);
}
test('独立 PNG 回读核对 8 / 16 位原片、全透明清理以及 PQ 边界',async()=>{
  for(const [max,high] of [[255,false],[255,true],[65535,false]]){
    const im=image(83,57,max,i=>[i*7%max,i*61%max,i*1357%max,i%13?i%97+1:0]);
    im.color=[['cICP',bytes(9,16,0,1)]];
    const {png:buf,geo}=await processImage(png(im),{...base,high});
    const pixel=rgba(buf);
    for(let y=0;y<im.h;y++)for(let x=0;x<im.w;x++){
      const i=4*(y*im.w+x);
      for(let k=0;k<4;k++)assert.equal(pixel(x+geo.left,y+geo.top,k),
        im.data[i+3]?im.data[i+k]*(high?257:1):0);
    }
  }
});
