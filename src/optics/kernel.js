import { check } from '../binary.js';
import { combinedCell, energyRadius } from './integrate.js';

function segment(theta){
  if(theta>.1)return theta-Math.sin(theta);
  const q=theta*theta;
  return theta*q*(1/6-q*(1/120-q*(1/5040-q*(1/362880-q/39916800))));
}
function height(R,x){return Math.sqrt(Math.max(0,(R-x)*(R+x)));}

// 仅计算穿过圆周的格子。曲边梯形 = 直边梯形 + 弓形；使用单位圆弦长求圆心角。
export function diskCell(R,x,y){
  x=Math.abs(x);y=Math.abs(y);
  const l=Math.max(0,x-.5),r=x+.5,a=Math.max(0,y-.5),b=Math.min(R,y+.5);
  if(l*l+a*a>=R*R)return 0;
  if(r*r+(y+.5)**2<=R*R)return 1;
  const u=Math.min(b,Math.max(a,height(R,r))),v=Math.min(b,Math.max(a,height(R,l)));
  const p=height(R,u),q=height(R,v);
  const angle=2*Math.asin(Math.min(1,.5*Math.hypot((p-q)/R,(v-u)/R)));
  const area=(u-a)*(r-l)+.5*((p-l)+(q-l))*(v-u)+.5*R*R*segment(angle);
  return area*(x===0?2:1)*(y===0?2:1);
}

// 将每行由外到内分解为若干常权重弦段。完整内部区间只发射一次。
export function aperture(R,sigma=0){
  check(Number.isFinite(R)&&R>0,'无效光圈半径');
  const combined=sigma>0,d=Math.max(0,Math.ceil(R+8*sigma-.5));
  const rows=[];
  let mass=0,correction=0,cells=0;
  for(let y=0;y<=d;y++){
    const ymax=y+.5;
    const full=combined||ymax>R?-1:Math.floor(height(R,ymax)-.5);
    const outer=combined?d:Math.max(full,Math.ceil(height(R,Math.max(0,y-.5))-.5));
    const runs=[];let prev=0;
    function emit(x,area){
      const clipped=Math.max(prev,Math.min(1,area));
      const error=Math.abs(area-clipped);
      correction=Math.max(correction,error);
      check(Number.isFinite(area)&&error<=2e-9,'光圈积分超出容差，坐标 '+x+','+y+'，偏差 '+error);
      const diff=clipped-prev;
      if(diff>0){
        mass+=(2*x+1)*(y?2:1)*diff;
        runs.push([x,diff]);prev=clipped;
      }
    }
    for(let x=outer;x>full;x--){
      cells++;
      const value=combined?combinedCell(R,sigma,x,y):diskCell(R,x,y);
      emit(x,value);
    }
    if(full>=0)emit(full,1);
    rows.push(runs);
  }
  const target=combined?1:Math.PI*R*R;
  check(mass>0&&Math.abs(mass-target)<=target*2e-9,'光圈总面积偏差过大');
  for(const runs of rows)for(const v of runs)v[1]/=mass;
  return {d,rows,combined,cells,correction,mass};
}

export function support(R,sigma){
  const combined=R<=4&&sigma>0&&sigma<=1;
  const d=Math.max(0,Math.ceil(R+(combined?8*sigma:0)-.5));
  const g=combined?0:Math.ceil(8*sigma);
  return {combined,d,g,halo:d+g};
}
export function makeKernel(R,sigma){
  const {combined,g,halo}=support(R,sigma);
  const disk=aperture(R,combined?sigma:0);
  const weights=new Float64Array(g+1);
  weights[0]=1;
  let sum=1;
  for(let i=1;i<=g;i++){
    weights[i]=Math.exp(-.5*(i/sigma)**2);
    sum+=2*weights[i];
  }
  let variance=0;
  for(let i=0;i<=g;i++){weights[i]/=sum;variance+=2*i*i*weights[i];}
  for(let j=0;j<disk.rows.length;j++)for(const [x,v] of disk.rows[j]){
    variance+=(j?2:1)*j*j*(2*x+1)*v;
  }
  return {...disk,g,weights,halo,variance};
}
export function opticsStats(geo) {
  if(geo.W===geo.w&&geo.H===geo.h)return null;
  const {R,sigma,scale}=geo,variance=R*R/4+sigma*sigma;
  const {halo,combined}=support(R,sigma);
  return {R,sigma,variance,effective:Math.sqrt(variance),support:halo,combined,
    total:Math.sqrt(variance+scale*scale/3),ee80:R*energyRadius(sigma/R)};
}
