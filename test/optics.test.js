import { test } from 'node:test';
import assert from 'node:assert/strict';
import { aperture, diskCell, makeKernel, opticsStats } from '../src/optics/kernel.js';
import { combinedCell, energy } from '../src/optics/integrate.js';
import { makeBlockPlan, plane, prefixPair } from '../src/optics/plane.js';
import { geometry } from '../src/geometry.js';
import { image, base } from './fixtures.js';

// 独立参考。自适应 Simpson 积分竖直条，与生产的弓形公式无关。
function simpson(f,a,b,tol=1e-12,depth=30){
  if(b<=a)return 0;
  const mid=(a+b)/2,span=b-a;
  const r=span*(f(a)+4*f(mid)+f(b))/6;
  const s=span*(f(a)+4*f((a+mid)/2)+2*f(mid)+4*f((mid+b)/2)+f(b))/12;
  if(!depth||Math.abs(s-r)<15*tol)return s+(s-r)/15;
  return simpson(f,a,mid,tol/2,depth-1)+simpson(f,mid,b,tol/2,depth-1);
}
function reference(R,x,y){
  const l=Math.max(x-.5,0),r=Math.min(R,x+.5);
  return (x?1:2)*(y?1:2)*simpson(t=>{
    const z=Math.sqrt(Math.max(0,(R-t)*(R+t)));
    return Math.max(0,Math.min(y+.5,z)-Math.max(0,y-.5));
  },l,r);
}
function weight(k,x,y){
  let v=0;
  for(const [radius,w] of k.rows[Math.abs(y)]||[])if(Math.abs(x)<=radius)v+=w;
  return v;
}
test('独立圆面积积分、归一化和轴对称，边界复杂度随周长变化',()=>{
  for(const R of [.001,.49,.5,.50001,.71,1,1.5,2.345,10,64.8,256.3,3000.7]){
    const k=aperture(R);
    assert(Math.abs(k.mass/(Math.PI*R**2)-1)<1e-12);
    assert(k.cells<=Math.ceil(4*R+2));
    for(const phi of [0,.04,.478,.8,1.15,Math.PI/2]){
      const x=Math.round(R*Math.cos(phi)),y=Math.round(R*Math.sin(phi));
      assert(Math.abs(weight(k,x,y)-weight(k,y,x))<2e-12);
      assert(Math.abs(diskCell(R,x,y)-reference(R,x,y))<1e-9);
    }
  }
});
test('亚像素联合 PSF 对照高密度积分',()=>{
  for(const R of [.1,.5,.71,1.1,2.7,4]){
    const k=makeKernel(R,.22*R);
    assert(k.combined);
    for(const [x,y] of [[0,0],[1,0],[2,2],[3,1]]){
      const actual=weight(k,x,y),ref=combinedCell(R,.22*R,x,y,64);
      assert(Math.abs(actual-ref)<3e-11);
      assert(Math.abs(actual-weight(k,y,x))<3e-11);
    }
  }
});
// 用幂级数计算 2 J1(z)/z。只在低频、小参数区间内作独立 MTF 对照。
function jinc(z){
  let v=1,sum=1;
  for(let i=1;i<48;i++){v*=-(z*z/4)/(i*(i+1));sum+=v;}
  return sum;
}
test('PSF 质心、各向同性、LSF、ESF、低频 MTF 和 EE80',()=>{
  const R=9.7,sigma=.22*R,k=makeKernel(R,sigma);
  const g=i=>k.weights[Math.abs(i)]||0;
  const n=2*k.halo+1,center=k.halo;
  const psf=Array.from({length:n},()=>new Float64Array(n));
  const temp=Array.from({length:n},()=>new Float64Array(n));
  for(let y=-k.d;y<=k.d;y++)for(let x=-k.d;x<=k.d;x++){
    const value=weight(k,x,y);
    for(let j=-k.g;j<=k.g;j++)temp[center+y][center+x+j]+=value*g(j);
  }
  for(let y=-k.d;y<=k.d;y++)for(let x=0;x<n;x++)for(let j=-k.g;j<=k.g;j++)psf[center+y+j][x]+=temp[center+y][x]*g(j);
  let mass=0,mx=0,my=0,varx=0,vary=0;
  const lsf=new Float64Array(n);
  for(let y=0;y<n;y++)for(let x=0;x<n;x++){
    const z=psf[y][x];
    assert(z>=0&&Math.abs(z-psf[x][y])<3e-14);
    mass+=z;mx+=z*(x-center);my+=z*(y-center);varx+=z*(x-center)**2;vary+=z*(y-center)**2;
    lsf[x]+=z;
  }
  assert(Math.abs(mass-1)<5e-14&&Math.hypot(mx,my)<5e-13);
  assert(Math.abs(varx-vary)<5e-12&&Math.abs(k.variance-varx)<5e-12);
  let edge=0;
  for(const v of lsf){const old=edge;edge+=v;assert(edge>=old&&edge<=1+1e-13);}
  for(const f of [0,.01,.02,.04,.075]){
    const measured=lsf.reduce((s,v,x)=>s+v*Math.cos(2*Math.PI*f*(x-center)),0);
    const theory=jinc(2*Math.PI*R*f)*Math.exp(-2*(Math.PI*sigma*f)**2);
    assert(Math.abs(Math.abs(measured)-Math.abs(theory))<.004);
  }
  const stats=opticsStats(geometry(130,101,base));
  assert(Math.abs(energy(stats.ee80/stats.R,base.soft)-.8)<1e-8);
  assert(stats.total>stats.effective);
});
test('直接求和与局部补偿前缀，保留亮区后的极暗样本',()=>{
  const line=new Float64Array(5001).fill(1);line[5000]=1e-15;
  const hi=new Float64Array(5002),lo=hi.slice();
  prefixPair(line,hi,lo);
  assert.equal(hi[5001]-hi[5000],0);
  assert.equal(lo[5001]-lo[5000],1e-15);
  const im=image(13,9,255,i=>[i%256,0,0,255]);im.opaque=true;
  const geo=geometry(im.w,im.h,{...base,rw:5,rh:3,exact:false});
  const kernel=makeKernel(1.2,.264);
  const block=makeBlockPlan(im,geo,{x:0,y:0,bw:3,bh:6},kernel);
  const lut=Float64Array.from({length:256},(_,i)=>i/255);
  const a=plane(im,block,0,lut);
  const {xc,yc}=block;
  for(let y=0;y<6;y++)for(let x=0;x<3;x++){
    let v=0;
    for(let j=0;j<=kernel.d*2;j++)for(let i=0;i<=kernel.d*2;i++){
      const z=weight(kernel,i-kernel.d,j-kernel.d);
      for(let k=4*(x+i);k<4*(x+i+1);k++)for(let l=4*(y+j);l<4*(y+j+1);l++)
        v+=z*xc.wt[k]*yc.wt[l]*im.data[4*(xc.idx[k]+im.w*yc.idx[l])]/255;
    }
    assert(Math.abs(a[y*3+x]-v)<3e-14);
  }
});

test('0.1% 半径和零柔化使用硬边圆盘，不产生无效积分',()=>{
  for(const size of [1, 500, 901, 4000]){
    const geo=geometry(size,size,{...base,frac:.001,soft:0});
    const k=makeKernel(geo.R,geo.sigma);
    assert.equal(k.g,0);
    assert.deepEqual([...k.weights],[1]);
    assert.equal(energy(1,0),1);
    assert.equal(opticsStats(geo).ee80,geo.R*Math.sqrt(.8));
    assert(Number.isFinite(k.variance));
  }
  for(const cfg of [{frac:.0009},{soft:-.01}])assert.throws(()=>geometry(10,10,{...base,...cfg}),/参数/);
});
