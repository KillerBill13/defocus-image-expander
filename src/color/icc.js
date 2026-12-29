import { ascii, check, dv } from '../binary.js';

// ICC.1:2022 §§7, 10. 仅用经验证的矩阵 + 通道曲线或灰度 TRC 走直接卷积。
function parseCurve(tag) {
  const v=dv(tag),kind=ascii(tag,0,4);
  check(tag.length>=12&&v.getUint32(4)===0,'ICC TRC 头无效');
  if(kind==='curv'){
    const n=v.getUint32(8);
    check(n<=1_048_576&&tag.length>=12+2*n&&tag.length<16+2*n,'ICC curv 长度错误');
    if(!n)return x=>x;
    const at=i=>v.getUint16(12+i*2);
    if(n===1){
      const gamma=at(0)/256;
      check(gamma>0,'ICC gamma 必须为正');
      return x=>x**gamma;
    }
    for(let i=1;i<n;i++)check(at(i)>=at(i-1),'ICC curv 非单调');
    check(at(n-1)>at(0),'ICC 曲线缺少动态范围');
    return x=>{
      const p=x*(n-1),i=Math.max(0,Math.min(n-2,Math.floor(p)));
      return (at(i)+(p-i)*(at(i+1)-at(i)))/65535;
    };
  }
  check(kind==='para','ICC 曲线类型不受支持');
  const t=v.getUint16(8),n=[1,3,4,5,7][t];
  check(n&&v.getUint16(10)===0&&tag.length===12+n*4,'ICC para 参数长度错误');
  const [g,a,b,c=0,d,e=0,f=0]=Array.from({length:n},(_,j)=>v.getInt32(12+4*j)/65536);
  check(g>0,'ICC 指数必须为正');
  if(t===0)return x=>x**g;
  check(a>0,'ICC 幂函数系数无效');
  const clip=y=>Math.min(1,Math.max(0,y));
  if(t<3)return x=>clip(Math.max(0,a*x+b)**g+c);
  check(d>=0&&d<=1&&c>=0&&a*d+b>=-1e-12,'ICC 分段参数无效');
  const upper=x=>clip(Math.max(0,a*x+b)**g+e);
  const lower=x=>clip(c*x+f);
  // s15Fixed16 系数量化可能带来一两个末位的不连续。仅在容差内修正向下跳变。
  const floor=lower(d);
  check(d===0||upper(d)>=floor-2/65536,'ICC 分段曲线在连接点下降');
  return x=>x<d?lower(x):Math.max(d===0?0:floor,upper(x));
}

export function parseProfile(bytes,gray) {
  const v=dv(bytes),u=i=>v.getUint32(i);
  check(bytes.length>=132&&u(0)===bytes.length&&ascii(bytes,36,4)==='acsp','ICC 文件头或长度无效');
  check(ascii(bytes,16,4)===(gray?'GRAY':'RGB '),'ICC 与 PNG 通道类型不匹配');
  const count=u(128),start=132+12*count;
  check(count>0&&count<=4096&&start<=bytes.length,'ICC 标签表长度无效');
  const entries=new Map(),regions=[];
  for(let j=132;j<start;j+=12){
    const name=ascii(bytes,j,4),i=u(j+4),n=u(j+8);
    check(!entries.has(name)&&i>=start&&!(i%4)&&n>=8&&i+n<=bytes.length,'ICC 标签重复或越界 '+name);
    entries.set(name,bytes.subarray(i,i+n));regions.push([i,i+n]);
  }
  regions.sort((a,b)=>a[0]-b[0]);
  for(let j=1;j<regions.length;j++){
    const [s,e]=regions[j-1],[u,w]=regions[j];
    check(e<=u||s===u&&e===w,'ICC 标签数据重叠');
  }
  const complex=[...entries.keys()].some(t=>/^(A2B|B2A|D2B|B2D|A2M|M2A)[0-9]$/.test(t));
  const profileClass=ascii(bytes,12,4);
  if(complex||ascii(bytes,20,4)!=='XYZ '||![2,4].includes(bytes[8])||!['mntr','scnr','prtr','spac'].includes(profileClass)){
    return {complex:true,bytes,gray};
  }
  function xyz(name){
    const tag=entries.get(name);
    check(tag?.length===20&&ascii(tag,0,4)==='XYZ '&&dv(tag).getUint32(4)===0,'ICC 缺少有效的 '+name);
    return [8,12,16].map(i=>dv(tag).getInt32(i)/65536);
  }
  check(xyz('wtpt')[1]>0,'ICC 白点无效');
  if(!gray){
    const [a,b,c]=xyz('rXYZ'),[d,e,f]=xyz('gXYZ'),[g,h,i]=xyz('bXYZ');
    check(Math.abs(a*(e*i-f*h)-b*(d*i-f*g)+c*(d*h-e*g))>1e-10,'ICC 色彩矩阵不可逆');
  }
  const names=gray?['kTRC','kTRC','kTRC']:['rTRC','gTRC','bTRC'];
  const cache=new Map();
  return {complex:false,curves:names.map(name=>{
    const tag=entries.get(name);
    check(tag,'缺少 ICC '+name);
    if(!cache.has(tag.byteOffset))cache.set(tag.byteOffset,parseCurve(tag));
    return cache.get(tag.byteOffset);
  })};
}
