import { deflateSync } from 'node:zlib';
import { chunk, join, sig, be32 } from '../src/binary.js';

export const base={rw:16,rh:9,frac:.06,soft:.22,high:false,exact:true,memory:512};
export const bytes=(...a)=>Uint8Array.of(...a);
export const hdr=(w=1,h=1,depth=8,type=6,interlace=0)=>
  chunk('IHDR',join([be32(w),be32(h),bytes(depth,type,0,0,interlace)]));
export const end=chunk('IEND',bytes());
export const encoded=deflateSync(bytes(0,25,100,200,255));
export const dataChunk=chunk('IDAT',encoded);
export const file=(...parts)=>join([sig,...parts]);
export function image(w,h,max=255,fn=(i)=>[i%251,i*7%253,i*9%255,max]){
  const data=new (max===255?Uint8Array:Uint16Array)(w*h*4);
  for(let i=0;i<w*h;i++)data.set(fn(i,i%w,Math.floor(i/w)),i*4);
  return {w,h,max,data,gray:false,color:[]};
}
export function png(im){
  const {w,h,data,max,color}=im,high=max===65535;
  const raw=new Uint8Array((1+w*(high?8:4))*h);
  for(let i=0,k=0;i<data.length;i++){
    if(i%(w*4)===0)raw[k++]=0;
    if(high)raw[k++]=data[i]>>>8;
    raw[k++]=data[i];
  }
  return file(hdr(w,h,high?16:8),...color.map(([t,a])=>chunk(t,a)),chunk('IDAT',deflateSync(raw)),end);
}
export function profile({gray=false,complex=false,flat=false}={}){
  const xyz=(x,y,z)=>join([Buffer.from('XYZ '),be32(0),...[x,y,z].map(n=>be32(n*65536))]);
  const trc=flat?join([Buffer.from('curv'),be32(0),be32(4),bytes(0,0,127,255,127,255,255,255)])
    :join([Buffer.from('para'),be32(0),be32(0),be32(2*65536)]);
  const tags={wtpt:xyz(.9642,1,.8249),...(gray?{kTRC:trc}:
    {rXYZ:xyz(1,0,0),gXYZ:xyz(0,1,0),bXYZ:xyz(0,0,1),rTRC:trc,gTRC:trc,bTRC:trc})};
  if(complex)tags.A2B0=join([Buffer.from('mft2'),be32(0)]);
  const entries=Object.entries(tags),head=new Uint8Array(132+entries.length*12);
  head[8]=4;head.set(Buffer.from('mntr'+(gray?'GRAY':'RGB ')+'XYZ '),12);
  head.set(Buffer.from('acsp'),36);head.set(be32(entries.length),128);
  let start=head.length;
  for(const [j,[key,v]] of entries.entries()){
    head.set(join([Buffer.from(key),be32(start),be32(v.length)]),132+j*12);
    start+=v.length;
  }
  head.set(be32(start));
  return join([head,...Object.values(tags)]);
}
export const iccChunk=profile=>join([bytes(97,0,0),deflateSync(profile)]);
