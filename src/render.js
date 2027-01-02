import { check } from './binary.js';
import { placeForeground, fillCanvas } from './foreground.js';
import { geometry } from './geometry.js';
import { colorPlan, prepareColor } from './color/policy.js';
import { convertSample } from './color/transfer.js';
import { makeKernel, opticsStats } from './optics/kernel.js';
import { makeBlockPlan, plane } from './optics/plane.js';
import { planMemory } from './memory.js';

// 全局 8×8 Bayer，相邻通道共用位移，不抖动 Alpha。与调度顺序和块边界无关。
export function bayer(x,y){
  let code=0;
  for(let b=0;b<3;b++){
    const i=x>>b&1,j=y>>b&1;
    code=code*4+((i^j)*2+j);
  }
  return ((code+.5)/64-.5)*.75;
}
function examine(im){
  const a=im.data;
  let gray=true,opaque=true,first=-1;
  const uniform=[true,true,true];
  for(let i=0;i<a.length;i+=4){
    if(a[i+3]!==im.max)opaque=false;
    if(a[i+3]===0){a[i]=a[i+1]=a[i+2]=0;continue;}
    if(a[i]!==a[i+1]||a[i]!==a[i+2])gray=false;
    if(first===-1)first=i;
    for(let c=0;c<3;c++)if(uniform[c]&&a[first+c]!==a[i+c])uniform[c]=false;
  }
  im.opaque=opaque;
  return {gray,uniform,first};
}
function compositeBlock(im,plan,pixels,geo,ctx){
  const {x,y,bw,bh}=plan,{W}=geo;
  const {max,tabs,cms,xyz,narrow,fastGray,uniform,first,dither}=ctx;
  const alpha=im.opaque?null:plane(im,plan,3);
  const offset=k=>((y+Math.floor(k/bw))*W+x+k%bw)*4;
  for(let k=0;k<bw*bh;k++){
    const v=alpha?alpha[k]:1;
    if(!Number.isFinite(v)||v< -1e-9||v>1+1e-9)throw new Error('Alpha 积分越界');
    pixels[offset(k)+3]=Math.min(max,Math.max(0,Math.round(max*v)));
  }
  const delta=k=>dither?bayer(x+k%bw,y+Math.floor(k/bw)):0;
  if(cms){
    const planes=[0,1,2].map(ch=>plane(im,plan,ch,null,xyz));
    cms.output(planes,alpha,(k,ch,v)=>{
      const i=offset(k);
      if(pixels[i+3])pixels[i+ch]=Math.max(0,Math.min(max,Math.round(max*v+delta(k))));
    });
    return;
  }
  for(let ch=0;ch<(fastGray?1:3);ch++){
    const tab=tabs[ch];
    const values=uniform[ch]?null:plane(im,plan,ch,tab.toLinear);
    const constant=first<0?0:convertSample(im.data[first+ch],im.max,max,narrow);
    for(let k=0;k<bw*bh;k++){
      const i=offset(k);
      if(!pixels[i+3])continue;
      const value=values?tab.encode(alpha?values[k]/alpha[k]:values[k],delta(k)):constant;
      if(fastGray)pixels[i]=pixels[i+1]=pixels[i+2]=value;
      else pixels[i+ch]=value;
    }
  }
}
function blurBackground(im,pixels,g,ctx,tile,stats,progress){
  const {w,h,W,H,left,top,right,bottom,R,sigma}=g;
  const kernel=makeKernel(R,sigma);
  stats.discreteVariance=kernel.variance;
  stats.integralAdjustment=kernel.correction;
  stats.grayPass=ctx.fastGray;
  const areas=g.mode==='blur'?[[0,0,W,H]]:[
    [0,0,left,H],[left+w,0,right,H],[left,0,w,top],[left,top+h,w,bottom]
  ];
  const count=g.mode==='blur'?W*H:W*H-w*h;
  let done=0;
  for(const [sx,sy,sw,sh] of areas){
    if(!sw||!sh)continue;
    for(let y=sy;y<sy+sh;y+=tile)for(let x=sx;x<sx+sw;x+=tile){
      const bw=Math.min(tile,sx+sw-x),bh=Math.min(tile,sy+sh-y);
      const block=makeBlockPlan(im,g,{x,y,bw,bh},kernel);
      compositeBlock(im,block,pixels,g,ctx);
      done+=bw*bh;
      progress('散焦',.05+.44*done/count);
    }
  }
}

export async function render(im,c,progress=()=>{},geo=geometry(im.w,im.h,c)){
  const {w,h,W,H,blur,changed}=geo;
  check(im.data.length===w*h*4,'解码样本数量错误');
  const notes=[...(im.notes||[])],max=c.high?65535:im.max;
  const policy=colorPlan(im,c,blur,notes,changed);
  const memory=planMemory(geo,im.max,max,c,c.sourceBytes||0,!!policy.profile,!!policy.cms);
  const features=examine(im);
  const pixels=new (max===65535?Uint16Array:Uint8Array)(W*H*4);
  const stats=opticsStats(geo);
  if(geo.mode==='fill'&&changed)fillCanvas(pixels,c.fill??'#ffffff',max,policy);
  const {cms,tabs}=blur?await prepareColor(policy,im,max,c,notes):{};
  try{
    const ctx={...features,max,cms,tabs,narrow:policy.narrow,
      fastGray:blur&&!cms&&features.gray&&tabs[0]===tabs[1]&&tabs[0]===tabs[2],
      xyz:cms?cms.input(im):null,dither:c.dither&&max===255};
    if(blur)blurBackground(im,pixels,geo,ctx,memory.tile,stats,progress);
    placeForeground(im,pixels,geo,ctx);
  }finally{cms?.close();}
  return {data:pixels,w:W,h:H,max,color:policy.color,gray:im.gray,geo,notes,
    info:{stats,memory,profile:policy.name,level:policy.level,narrow:policy.narrow}};
}
