import { ascii } from './binary.js';
import { planMemory } from './memory.js';
import { geometry } from './geometry.js';
function detect(a){
  if(a[0]===255&&a[1]===216)return 'jpeg';
  if(ascii(a,0,4)==='RIFF'&&ascii(a,8,4)==='WEBP'){
    if(ascii(a,12,4)==='VP8X'&&(a[20]&2))throw new Error('检测到动画 WebP，请先导出静态帧');
    return 'webp';
  }
  return '';
}
// 用未预乘的位图读取 WebP，避免 2D 画布在小 Alpha 处损伤颜色。
// JPEG 与 WebP 以浏览器校正方向、转换到 sRGB 后的解码结果为准。
let gl=null;
function straightBitmap(bmp){
  const w=bmp.width,h=bmp.height;
  if(!gl||gl.isContextLost())gl=new OffscreenCanvas(1,1).getContext('webgl',{premultipliedAlpha:false,antialias:false});
  if(!gl||Math.max(w,h)>gl.getParameter(gl.MAX_TEXTURE_SIZE))return null;
  const tex=gl.createTexture(),fb=gl.createFramebuffer();
  try{
    gl.bindTexture(gl.TEXTURE_2D,tex);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.NEAREST);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL,false);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL,false);
    gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,bmp);
    gl.bindFramebuffer(gl.FRAMEBUFFER,fb);
    gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT0,gl.TEXTURE_2D,tex,0);
    if(gl.checkFramebufferStatus(gl.FRAMEBUFFER)!==gl.FRAMEBUFFER_COMPLETE)return null;
    const out=new Uint8Array(w*h*4);
    gl.readPixels(0,0,w,h,gl.RGBA,gl.UNSIGNED_BYTE,out);
    if(gl.getError()===gl.NO_ERROR&&!gl.isContextLost())return out;
  }finally{
    gl.bindFramebuffer(gl.FRAMEBUFFER,null);gl.deleteTexture(tex);gl.deleteFramebuffer(fb);
  }
  return null;
}
export async function decodeBitmap(bytes,c) {
  const format=detect(bytes);
  if(!format)throw new Error('支持静态 PNG、JPEG 和 WebP');
  const bmp=await createImageBitmap(new Blob([bytes],{type:'image/'+format}),
    {imageOrientation:'from-image',premultiplyAlpha:'none',colorSpaceConversion:'default'});
  try{
    const w=bmp.width,h=bmp.height;
    if(!w||!h||w*h>120000000)throw new Error('图片过大或解码失败');
    planMemory(geometry(w,h,c),255,c.high?65535:255,{...c,bitmap:true},bytes.length);
    let data=null;
    if(format==='webp'){try{data=straightBitmap(bmp);}catch{}}
    if(!data){
      const ctx=new OffscreenCanvas(w,h).getContext('2d',{willReadFrequently:true,colorSpace:'srgb'});
      ctx.drawImage(bmp,0,0);
      const p=ctx.getImageData(0,0,w,h).data;
      data=new Uint8Array(p.buffer,p.byteOffset,p.byteLength);
      if(format==='webp')for(let i=3;i<data.length;i+=4){
        if(data[i]!==255&&data[i]!==0)throw new Error('当前浏览器无法无损读取半透明 WebP，请启用 WebGL 或先转成 PNG');
      }
    }
    return {w,h,data,max:255,color:[['sRGB',Uint8Array.of(0)]],gray:false};
  }finally{bmp.close();}
}
