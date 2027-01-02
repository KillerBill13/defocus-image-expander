import { check, dv } from '../binary.js';
import { unpackProfile } from '../png/inflate.js';
import { parseProfile } from './icc.js';
import { srgb, standard, channelTables } from './transfer.js';
import { openCMS } from './cms.js';

const srgbXY=[31270,32900,64000,33000,30000,60000,15000,6000];
export function colorPlan(im,c,changed,notes,edited=changed){
  const m=Object.fromEntries(im.color),out=[];
  const narrow=m.cICP?.[3]===0;
  let profile;
  if(m.iCCP){
    // 无论是否使用 ICC，结构和完整 zlib 流都要先校验。
    const bytes=unpackProfile(m.iCCP);
    profile=parseProfile(bytes,im.gray);
  }
  const mismatch=m.sRGB&&(m.gAMA&&dv(m.gAMA).getUint32(0)!==45455||
    m.cHRM&&srgbXY.some((n,i)=>dv(m.cHRM).getUint32(4*i)!==n));
  if(mismatch)notes.push('已去掉与 sRGB 冲突的低优先级色彩提示');
  if(m.sRGB&&m.iCCP)notes.push('ICC 优先，已去掉重复的 sRGB 声明');
  for(const [t,v] of im.color){
    if(t==='sRGB'&&m.iCCP)continue;
    if((t==='cHRM'||t==='gAMA')&&mismatch)continue;
    if(t==='cLLI'&&edited){notes.push('扩图后移除旧 cLLI 亮度统计');continue;}
    if(t==='mDCV'&&(!m.cICP||![16,18].includes(m.cICP[1])||dv(v).getUint32(16)<dv(v).getUint32(20)))continue;
    out.push([t,v]);
  }
  let name,fn=srgb,curves=null,cms=null,level='A';
  if(!m.cICP&&!m.iCCP&&!m.sRGB&&!m.gAMA){
    if(m.cHRM&&!srgbXY.every((n,i)=>dv(m.cHRM).getUint32(4*i)===n)){
      if(changed&&!c.approx)throw new Error('仅有非 sRGB 原色，缺少传递曲线。可显式允许近似。');
      if(changed)level='C';
    }
    if(c.tagSRGB&&level!=='C'&&(!m.cHRM||srgbXY.every((n,i)=>dv(m.cHRM).getUint32(4*i)===n))){
      out.push(['sRGB',Uint8Array.of(0)]);notes.push('无传递标记，已按 sRGB 写入标记');
    }else notes.push(changed?'无传递标记，假定 sRGB，不新增标记':'未新增色彩标记');
    name='sRGB 假设';
  }
  if(!changed)return {narrow,profile,color:out,name:'原样本直通',level:'直通'};
  try{
    if(m.cICP)[name,fn]=standard(m.cICP[1]);
    else if(profile){
      if(profile.complex){
        cms=true;level='B';name='ICC ↔ XYZ D50';
      }else{
        curves=profile.curves;name=im.gray?'ICC 灰度':'ICC 矩阵 + TRC';
      }
    }else if(m.sRGB)name='sRGB';
    else if(m.gAMA){
      const gamma=dv(m.gAMA).getUint32(0)/100000;
      fn=x=>x**(1/gamma);name='gAMA '+gamma;
    }
  }catch(e){
    if(!c.approx)throw e;
    level='C';name='sRGB 近似';notes.push(e.message+'，背景采用 sRGB 近似');
  }
  return {name,level,curves:curves||[fn,fn,fn],narrow,color:out,cms,profile};
}

export async function prepareColor(plan,im,max,c,notes){
  if(plan.cms){
    try{
      const cms=await openCMS(plan.profile);
      return {cms,tabs:null};
    }catch(e){
      if(!c.approx)throw e;
      plan.level='C';plan.name='sRGB 近似';plan.cms=false;
      notes.push(e.message+'，已允许对背景使用 sRGB 近似');
    }
  }
  const tabs=channelTables(plan.curves,im.max,max,plan.narrow);
  check(tabs.length===3,'缺少颜色通道');
  return {tabs,cms:null};
}
