import { check } from './binary.js';
import { support } from './optics/kernel.js';

const MiB=1024**2;
export function memoryLimit(c){
  const mib=c.memory??1024;
  check(Number.isFinite(mib)&&mib>=32&&mib<=16384,'内存预算超出范围');
  return Math.floor(mib*MiB)-(c.reserved||0);
}
export function checkInput(bytes,c){
  check(bytes+16*MiB<memoryLimit(c),'输入文件和已完成的结果超过预算，请先保存并清理队列或增大预算');
}
export function planMemory(geo,inputMax,max,c,bytes=0,icc=false,complex=false){
  const {w,h,W,H,R,sigma}=geo;
  const source=w*h*(inputMax===255?4:8),pixels=W*H*(max===255?4:8);
  const fixed=bytes+16*MiB+(icc?36*MiB:0);
  const {d,g,halo}=support(R,sigma);
  // 分阶段峰值。候选压缩只计数，胜者第二遍压缩才保留分片，最后合并为 PNG。
  const raw=pixels+H,compressed=Math.ceil(raw*1.04)+1048576;
  const rowBytes=Math.max(w,h,W)*8;
  const decode=fixed+source*(c.bitmap?3:1)+rowBytes*4;
  const encode=fixed+source+pixels+2*compressed+rowBytes*8;
  const verify=fixed+source+pixels+compressed+rowBytes*4;
  const limit=memoryLimit(c);
  function usage(tile){
    if(W===w&&H===h)return fixed+source+pixels;
    const bw=Math.min(tile,W),bh=Math.min(tile,H);
    const n=bw+2*halo,m=bh+2*halo,cols=bw+2*d;
    const plans=(n+m)*48;
    const ring=8*cols*(2*g+1),workspace=8*(12*n+6*cols);
    const planes=8*bw*bh*(complex?4:2);
    const tables=(inputMax+max+2)*8*4;
    const cms=complex?w*h*24+64*MiB:0;
    return fixed+source+pixels+plans+ring+workspace+planes+tables+cms+1024*(d+1);
  }
  const manual=c.tile===0?Math.max(W,H):c.tile;
  if(manual!==undefined)check(Number.isSafeInteger(manual)&&manual>0,'分块尺寸错误');
  const sizes=manual?[manual]:[1024,512,256,128,64,32,16];
  let plan;
  for(const tile of sizes){
    const render=usage(tile);
    const peak=Math.max(render,decode,encode,verify);
    plan={tile,peak,decode,render,encode,verify};
    if(peak<=limit)return plan;
  }
  throw new Error('预计至少需要 '+Math.ceil(plan.peak/MiB)+' MiB 工作内存，可用预算 '+
    Math.max(0,Math.floor(limit/MiB))+' MiB。请增大预算或先保存并清理队列。');
}
