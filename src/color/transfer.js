import { check } from '../binary.js';

export const srgb=x=>x<=0.04045?x/12.92:((x+0.055)/1.055)**2.4;

// ITU-T H.273 §8.2 表 3。分段交点满足函数值与斜率连续，不能混用简写的 0.081 和 1.099。
function segmented(slope,p,beta){
  const alpha=1+slope*(1/p-1)*beta,cut=slope*beta;
  return v=>v<cut?v/slope:((v+(alpha-1))/alpha)**(1/p);
}
const bt=segmented(4.5,.45,0.018053968510807807);
const st240=segmented(4,.45,0.022821585529445);
const rgb13=segmented(12.92,1/2.4,0.0030412825601275204);
function pq(v){
  const t=v**(32/2523);
  return (Math.max(0,t-3424/4096)/(2413/128-2392/128*t))**(16384/2610);
}
function hlg(v){
  const a=.17883277,b=1-4*a,c=.5-a*Math.log(4*a);
  return v<=.5?v*v/3:(Math.exp((v-c)/a)+b)/12;
}
const curves={
  1:['BT.709 · 场景光',bt], 4:['Gamma 2.2',x=>x**2.2],5:['Gamma 2.8',x=>x**2.8],
  6:['SMPTE 170M · 场景光',bt],7:['SMPTE 240M',st240],8:['线性',x=>x],
  11:['IEC 61966-2-4',bt],13:['sRGB · cICP',rgb13],
  14:['BT.2020 10 bit · 场景光',bt],15:['BT.2020 12 bit · 场景光',bt],
  16:['PQ · 显示光',pq],17:['ST 428-1 · 显示光',x=>(52.37/48)*x**2.6],
  18:['HLG · 场景光',hlg]
};
export function standard(code){
  check(Object.hasOwn(curves,code),'不支持的 cICP 传递函数 '+code);
  return curves[code];
}
export function normalize(v,max,narrow){
  return narrow?(v/(max===65535?256:1)-16)/219:v/max;
}
export function convertSample(v,from,to,narrow){
  return from===to?v:v*(narrow?256:257);
}
export function sequenceOK(values,name){
  for(let i=0;i<values.length;i++){
    if(!Number.isFinite(values[i]))throw new Error(name+' 含非有限值 '+i);
    if(i&&values[i]<values[i-1])throw new Error(name+' 非单调 '+i);
  }
  check(values.at(-1)>values[0],name+' 动态范围为零');
}
function lower(values,t,equalRight){
  let l=0,r=values.length;
  while(l<r){
    const m=(l+r)>>>1;
    if(values[m]<t||equalRight&&values[m]===t)l=m+1;else r=m;
  }
  return l;
}
export function makeTable(fn,max,outMax,narrow=false){
  const linear=(v,M)=>{
    const x=normalize(v,M,narrow);
    return x<0?-fn(-x):fn(x);
  };
  const toLinear=Float64Array.from({length:max+1},(_,i)=>linear(i,max));
  const thresholds=Float64Array.from({length:outMax},(_,i)=>linear(i+.5,outMax));
  sequenceOK(toLinear,'输入曲线');sequenceOK(thresholds,'输出阈值');
  const first=linear(0,outMax),last=linear(outMax,outMax);
  check(Number.isFinite(first)&&Number.isFinite(last)&&first<=thresholds[0]&&last>=thresholds.at(-1),'曲线端点无效');
  let flat=false;
  for(let i=1;i<outMax;i++)if(thresholds[i]===thresholds[i-1]){flat=true;break;}
  function encode(t,delta=0){
    if(!Number.isFinite(t))throw new Error('反预乘或色彩变换得到非有限值');
    // 限于可表示的整个信号域，保留窄范围的超黑和超白。平台等值取可选区间中点。
    t=Math.max(first,Math.min(last,t));
    let j=lower(thresholds,t,true);
    if(flat&&j>0&&thresholds[j-1]===t){
      const start=lower(thresholds,t,false);
      if(j-start>1)return Math.round((start+j)*.5);
    }
    if(delta>0&&j<outMax&&t>=linear(j+.5-delta,outMax))j++;
    else if(delta<0&&j>0&&t<linear(j-.5-delta,outMax))j--;
    return j;
  }
  return {toLinear,thresholds,encode};
}
export function channelTables(curves,from,to,narrow){
  const unique=[],seen=new Map();
  return curves.map(fn=>{
    if(seen.has(fn))return seen.get(fn);
    const tab=makeTable(fn,from,to,narrow);
    const same=unique.find(a=>a.toLinear.every((x,i)=>x===tab.toLinear[i])&&
      a.thresholds.every((x,i)=>x===tab.thresholds[i]));
    if(!same)unique.push(tab);
    seen.set(fn,same||tab);
    return same||tab;
  });
}
