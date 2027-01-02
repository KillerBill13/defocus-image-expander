// 对光滑区间作 16 点 Gauss–Legendre 积分。用于小半径光圈、连续参考核和能量半径。
const nodes=[.09501250983763744,.2816035507792589,.4580167776572274,.6178762444026438,
  .755404408355003,.8656312023878318,.9445750230732326,.9894009349916499];
const weights=[.1894506104550685,.1826034150449236,.16915651939500254,.14959598881657674,
  .12462897125553387,.09515851168249278,.06225352393864789,.027152459411754096];

export function integrate(fn,a,b,pieces=1){
  if(a>=b)return 0;
  const half=(b-a)/(2*pieces);
  let sum=0;
  for(let k=0;k<pieces;k++){
    const mid=a+(2*k+1)*half;
    for(let j=0;j<8;j++){
      const h=nodes[j]*half;
      sum+=weights[j]*(fn(mid-h)+fn(mid+h));
    }
  }
  return half*sum;
}
function density(x){return Math.exp(-.5*x*x)/Math.sqrt(2*Math.PI);}
function normal(x){
  if(x>8.5)return 1;
  if(x< -8.5)return 0;
  let term=x,sum=x;
  for(let i=3;i<401;i+=2){
    term*=x*x/i;const next=sum+term;if(next===sum)break;sum=next;
  }
  return Math.min(1,Math.max(0,.5+sum*density(x)));
}

// 在同一次像素积分中处理 D_R * G_σ。对圆盘的竖直弦使用高斯 CDF 原函数，
// 水平坐标作 u=R sin θ 代换，避免端点平方根奇异性。
export function combinedCell(R,sigma,x,y,pieces=8){
  const F=z=>z*normal(z/sigma)+sigma*density(z/sigma);
  const f=t=>{
    const u=R*Math.sin(t),h=R*Math.cos(t);
    const horizontal=normal((x+.5-u)/sigma)-normal((x-.5-u)/sigma);
    const vertical=F(y+.5+h)-F(y+.5-h)-F(y-.5+h)+F(y-.5-h);
    return h*horizontal*Math.max(0,vertical);
  };
  const cuts=[-Math.PI/2,Math.PI/2];
  for(const delta of [-6,-2,0,2,6])for(const k of [-.5,.5]){
    const x0=(x+k+delta*sigma)/R,y0=Math.abs(y+k+delta*sigma)/R;
    if(Math.abs(x0)<1)cuts.push(Math.asin(x0));
    if(y0<1)cuts.push(Math.acos(y0),-Math.acos(y0));
  }
  cuts.sort((a,b)=>a-b);
  let val=0;
  for(let i=1;i<cuts.length;i++){
    const n=Math.ceil(pieces*(cuts[i]-cuts[i-1])/Math.PI);
    if(n)val+=integrate(f,cuts[i-1],cuts[i],n);
  }
  return val/(Math.PI*R*R);
}

// 标准差为 soft 的二维高斯偏移服从 Rayleigh 径向分布。给定偏移时，
// 包围能量等于单位光圈与测量圆相交面积的比例。此处半径均以 R 为单位。
export function energy(radius,soft){
  if(radius<=0)return 0;
  if(soft===0)return Math.min(1,radius*radius);
  const cap=Math.min(1,radius*radius),start=Math.min(9,Math.abs(1-radius)/soft);
  const end=Math.min(9,(1+radius)/soft),cos=x=>Math.acos(Math.max(-1,Math.min(1,x)));
  const densityAt=z=>{
    const s=z*soft,rr=radius*radius,ss=s*s;
    const a=cos((ss+1-rr)/(2*s)),b=cos((ss+rr-1)/(2*s*radius));
    const area=a+rr*b-s*Math.sin(a);
    return z*Math.exp(-z*z/2)*area/Math.PI;
  };
  return cap*(-Math.expm1(-start*start/2))+integrate(densityAt,start,end,12);
}
export function energyRadius(soft,f=.8){
  if(soft===0)return Math.sqrt(f);
  let a=0,b=1+9*soft;
  for(let i=0;i<36;i++){
    const m=(a+b)*.5;
    if(energy(m,soft)<f)a=m;else b=m;
  }
  return (a+b)*.5;
}
