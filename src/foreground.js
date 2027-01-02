import { convertSample } from './color/transfer.js';
import { check } from './binary.js';

// 平移只改变目标行的起点，与位置无关的位深转换也绕过色调往返。
export function placeForeground(im,out,g,{max,narrow}){
  if(g.mode==='blur')return;
  for(let y=0;y<im.h;y++){
    const from=y*im.w*4,to=((g.top+y)*g.W+g.left)*4;
    if(im.max===max)out.set(im.data.subarray(from,from+im.w*4),to);
    else for(let i=0;i<im.w*4;i++)out[to+i]=convertSample(im.data[from+i],im.max,max,narrow&&i%4!==3);
  }
}

// 只铺画布空白处，保留原片自身的透明度。颜色采用输出文件的 RGB 编码。
export function fillCanvas(pixels,fill,max,policy){
  if(fill==='transparent')return;
  check(/^#[0-9a-f]{6}$/i.test(fill),'请选择有效的填充颜色');
  const rgb=[1,3,5].map(i=>parseInt(fill.slice(i,i+2),16));
  if(policy.profile?.gray&&!rgb.every(v=>v===rgb[0])){
    throw new Error('这张图的灰度 ICC 只支持灰阶或透明填充。请改用灰阶颜色或先转为 RGB。');
  }
  const encoded=rgb.map(v=>policy.narrow
    ?Math.round((16+v*219/255)*(max===255?1:256)):v*(max===255?1:257));
  const [r,g,b]=encoded;
  for(let i=0;i<pixels.length;i+=4){
    pixels[i]=r;pixels[i+1]=g;pixels[i+2]=b;pixels[i+3]=max;
  }
}
