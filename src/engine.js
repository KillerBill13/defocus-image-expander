import { sig, check } from './binary.js';
import { geometry } from './geometry.js';
import { checkInput, planMemory } from './memory.js';
import { parsePNG } from './png/structure.js';
import { decodeParsed } from './png/decode.js';
import { encode } from './png/encode.js';
import { render } from './render.js';

export function verify(png,im){
  const p=parsePNG(png);
  check(p.color.length===im.color.length&&p.color.every(([t,b],i)=>{
    const [want,data]=im.color[i];
    return t===want&&b.length===data.length&&b.every((v,j)=>v===data[j]);
  }),'PNG 色彩信息回读不一致');
  decodeParsed(p,im);
}
export async function processImage(bytes,config,progress=()=>{},decode=null){
  const c={...config,sourceBytes:bytes.byteLength};
  checkInput(c.sourceBytes,c);
  progress('读取原图',.01);
  let im;
  if(sig.every((v,i)=>bytes[i]===v)){
    const p=parsePNG(bytes),max=p.depth===16?65535:255;
    planMemory(geometry(p.w,p.h,c),max,c.high?65535:max,c,bytes.length,!!p.meta.iCCP);
    im=decodeParsed(p);
  }else{
    check(decode,'只接受静态 PNG、JPEG 和 WebP');
    im=await decode(bytes,c);
  }
  progress('检查色彩与内存',.04);
  const out=await render(im,c,progress);
  im=null;
  progress('选择无损格式',.5);
  const {png,...compression}=encode(out,progress);
  progress('按行回读像素和色彩信息',.97);
  verify(png,out);
  progress('完成',1);
  return {png,geo:out.geo,notes:out.notes,depth:out.max===65535?16:8,info:{...out.info,compression}};
}
