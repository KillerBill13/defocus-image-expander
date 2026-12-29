import { check, sig, dv, ascii, crc } from '../binary.js';
import { dimensions } from '../geometry.js';
import { orientation } from './orientation.js';

const colors = new Set(['cICP','cHRM','gAMA','iCCP','sRGB','mDCV','cLLI']);
const early = new Set([...colors,'sBIT']);
const before = new Set(['pHYs','bKGD','tRNS','hIST','sPLT','PLTE']);
const unique = new Set([...early,...before,'IHDR','eXIf','tIME']);
unique.delete('sPLT');
const fixed = {IHDR:13,IEND:0,cICP:4,gAMA:4,cHRM:32,sRGB:1,mDCV:24,cLLI:8,pHYs:9,tIME:7};
const depths = {0:[1,2,4,8,16],2:[8,16],3:[1,2,4,8],4:[8,16],6:[8,16]};
const channels = {0:1,2:3,3:1,4:2,6:4};

export function readHeader(h) {
  check(h.length===13,'IHDR 长度错误');
  const v=dv(h), width=v.getUint32(0),height=v.getUint32(4);
  dimensions(width,height);
  const [depth,type,cm,fm,interlace]=h.subarray(8);
  check(depths[type]?.includes(depth)&&!cm&&!fm&&interlace<=1,'IHDR 色彩类型、位深或编码方式错误');
  return {width,height,depth,type,interlace,ch:channels[type]};
}

// PNG 3 §§5, 11. 这里只接受一幅静态图。对冗余数据采用严格的文件边界策略。
export function parsePNG(a) {
  check(sig.every((v,i)=>a[i]===v),'PNG 文件签名错误');
  const v=dv(a),meta=Object.create(null),parts=[],seen=new Set(),color=[];
  let phase='start',header;
  for(let i=8;i<a.length;){
    check(i+12<=a.length,'PNG 数据块被截断');
    const n=v.getUint32(i),t=ascii(a,i+4,4),end=i+8+n;
    check(/^[A-Za-z]{2}[A-Z][A-Za-z]$/.test(t),'PNG 数据块名称非法');
    check(n<=0x7fffffff&&end+4<=a.length,t+' 长度超出文件边界');
    check(crc(a,i+4,end)===v.getUint32(end),t+' CRC 校验失败');
    const b=a.subarray(i+8,end);
    i=end+4;
    check(phase!=='start'||t==='IHDR','IHDR 必须是首块');
    if(Object.hasOwn(fixed,t))check(n===fixed[t],t+' 长度错误');
    if(unique.has(t)){
      check(!seen.has(t),t+' 重复出现');
      seen.add(t);
    }
    if(t==='IHDR'){
      header=readHeader(b);phase='before';continue;
    }
    const {type,depth,ch}=header;
    if(t==='IDAT'){
      check(phase==='before'||phase==='data','IDAT 块必须连续');
      check(type!==3||meta.PLTE,'索引 PNG 缺少 PLTE');
      phase='data';
      if(n)parts.push(b);
      continue;
    }
    if(phase==='data')phase='after';
    if(t==='IEND'){
      check(phase==='after'&&parts.length,'PNG 缺少有效的 IDAT');
      check(i===a.length,'IEND 之后含有多余数据');
      phase='end';break;
    }
    if(['acTL','fcTL','fdAT'].includes(t))throw new Error('只处理静态 PNG，请先导出单帧');
    if(early.has(t))check(phase==='before'&&!meta.PLTE,t+' 必须位于 PLTE 与 IDAT 之前');
    if(before.has(t))check(phase==='before',t+' 必须位于 IDAT 之前');
    if(t==='PLTE'){
      check(type!==0&&type!==4&&n>0&&n<=768&&n%3===0&&(type!==3||n/3<=2**depth),'PLTE 数量或颜色类型错误');
      check(!meta.tRNS&&!meta.bKGD,'PLTE 顺序错误');
    }else if(t==='tRNS'){
      if(type===3)check(meta.PLTE&&n>0&&n<=meta.PLTE.length/3,'tRNS 与调色板不匹配');
      else{
        check((type===0||type===2)&&n===2*ch,'tRNS 与色彩类型不匹配');
        for(let j=0;j<n;j+=2)check(dv(b).getUint16(j)<2**depth,'tRNS 样本越界');
      }
    }else if(t==='sBIT'){
      const limit=type===3?8:depth;
      check(n===(type===3?3:ch)&&b.every(x=>x>0&&x<=limit),'sBIT 位数错误');
    }else if(t==='bKGD'){
      check(type===3?n===1&&b[0]<meta.PLTE?.length/3:n===((type===0||type===4)?2:6),'bKGD 无效');
    }else if(t==='hIST')check(meta.PLTE&&n===2*meta.PLTE.length/3,'hIST 长度或顺序错误');
    else if(t==='pHYs')check(b[8]<=1,'pHYs 单位错误');
    else if(t==='eXIf')check(n>=8&&['II','MM'].includes(ascii(b,0,2)),'eXIf 文件头错误');
    else if(t==='cICP'){
      check([1,2,4,5,6,7,8,9,10,11,12,22].includes(b[0]),'cICP 原色编号保留或非法');
      check(b[1]>=1&&b[1]<=18&&b[1]!==3,'cICP 传递函数编号非法');
      check(b[2]===0,'PNG cICP 矩阵系数必须为 0');
      check(b[3]===0||b[3]===1,'cICP 全范围标志必须为 0 或 1');
      check(b[3]||type===3||depth>=8,'低位深窄范围灰度没有受支持的码值映射');
    }else if(t==='gAMA')check(dv(b).getUint32(0)>0&&dv(b).getUint32(0)<=0x7fffffff,'gAMA 无效');
    else if(t==='sRGB')check(b[0]<=3,'sRGB 渲染意图错误');
    else if(t==='cHRM'){
      const xy=Array.from({length:8},(_,i)=>dv(b).getUint32(i*4));
      check(xy.every(v=>v<=0x7fffffff)&&xy[1]!==0,'cHRM 色度坐标错误');
    }else if(t==='iCCP'){
      const k=b.indexOf(0);
      check(k>=1&&k<=79&&k+2<n&&b[k+1]===0,'iCCP 名称或压缩方式错误');
      const name=b.subarray(0,k);
      check(name.every((x,j)=>(x>=32&&x<127||x>=161)&&(x!==32||j>0&&j<k-1&&name[j-1]!==32)),'iCCP 名称无效');
    }else if(!(a[i-n-8]&32))throw new Error('不支持的 PNG 关键块 '+t);
    if(unique.has(t))meta[t]=b;
    if(colors.has(t))color.push([t,b]);
  }
  check(phase==='end','PNG 缺少 IEND');
  const orient=meta.eXIf?orientation(meta.eXIf):1,swap=orient>=5;
  return {...header,orient,color,meta,parts,w:swap?header.height:header.width,h:swap?header.width:header.height};
}
