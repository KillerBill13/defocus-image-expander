import { crc } from './binary.js';
import { geometry } from './geometry.js';
import { opticsStats } from './optics/kernel.js';
import { checkInput } from './memory.js';
import { render } from './render.js';
import { processImage } from './engine.js';
import { decodeBitmap } from './bitmap.js';

self.onmessage=async ({data:m})=>{
  const id=m.id;
  try{
    if(m.preview){
      const g=geometry(m.W,m.H,m.cfg);
      const c={...m.cfg,rw:g.W,rh:g.H,exact:false,high:false,dither:false,
        approx:false,tagSRGB:false,memory:128,reserved:0};
      const im=await render({data:m.data,w:m.w,h:m.h,max:255,color:[]},c);
      self.postMessage({id,preview:true,data:im.data,w:im.w,h:im.h,g,stats:opticsStats(g)},[im.data.buffer]);
      return;
    }
    checkInput(m.file.size,m.cfg);
    const file=new Uint8Array(await m.file.arrayBuffer());
    const result=await processImage(file,m.cfg,(stage,p)=>self.postMessage({id,stage,p}),decodeBitmap);
    const sum=crc(result.png);
    self.postMessage({id,result,sum},[result.png.buffer]);
  }catch(e){self.postMessage({id,error:e.message||String(e)});}
};
