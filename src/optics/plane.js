import { mapAxis } from './map.js';

export function makeBlockPlan(im,geo,block,kernel){
  const {x,y,bw,bh}=block,{g,d,halo}=kernel;
  const cols=bw+2*d,n=cols+2*g,m=bh+2*halo;
  return {...block,cols,n,m,kernel,
    xc:mapAxis(im.w,geo.W,x-halo,n,geo.scale),
    yc:mapAxis(im.h,geo.H,y-halo,m,geo.scale)};
}

// Neumaier 双分量局部前缀和。高位差为 0 时，低位仍能保留亮区旁的 PQ 阴影。
export function prefixPair(line,hi,lo){
  let s=0,c=0;
  for(let i=0;i<line.length;i++){
    const v=line[i],t=s+v;
    c+=Math.abs(s)>=Math.abs(v)?(s-t)+v:(v-t)+s;
    s=t;hi[i+1]=s;lo[i+1]=c;
  }
}
export function plane(im,plan,c,lin,xyz=null){
  const {w,data,max,opaque}=im;
  const {bw,bh,cols,n,m,xc,yc,kernel}=plan;
  const {g,weights,rows,d}=kernel;
  const a=xc.idx,b=xc.wt,cache=new Map();
  function sampleRow(yy){
    if(cache.has(yy))return cache.get(yy);
    let row;
    if(cache.size>=6){
      const key=cache.keys().next().value;
      row=cache.get(key);cache.delete(key);
    }else row=new Float64Array(n);
    const base=yy*w*4;
    for(let i=0;i<n;i++){
      let v=0;
      for(let k=i*4;k<i*4+4;k++){
        const p=base+4*a[k];
        const alpha=opaque?1:data[p+3]/max;
        const value=c===3?alpha:alpha*(xyz?xyz[3*(p/4)+c]:lin[data[p+c]]);
        v+=value*b[k];
      }
      row[i]=v;
    }
    cache.set(yy,row);return row;
  }
  const count=2*g+1,ring=new Float64Array(cols*count),tmp=new Float64Array(n);
  const line=new Float64Array(cols),hi=new Float64Array(cols+1),lo=new Float64Array(cols+1);
  const out=new Float64Array(bw*bh);
  for(let j=0;j<m;j++){
    tmp.fill(0);
    for(let k=j*4;k<j*4+4;k++){
      const row=sampleRow(yc.idx[k]),wt=yc.wt[k];
      for(let i=0;i<n;i++)tmp[i]+=wt*row[i];
    }
    const write=(j%count)*cols;
    for(let i=0;i<cols;i++)ring[write+i]=tmp[i+g]*weights[0];
    for(let k=1;k<=g;k++){
      const z=weights[k];
      for(let i=0;i<cols;i++)ring[write+i]+=(tmp[i+g-k]+tmp[i+g+k])*z;
    }
    if(j<2*g)continue;
    const center=j-g,t=j-2*g,offset=(center%count)*cols;
    for(let i=0;i<cols;i++)line[i]=ring[offset+i]*weights[0];
    for(let k=1;k<=g;k++){
      const z=weights[k],l=((center-k)%count)*cols,r=((center+k)%count)*cols;
      for(let i=0;i<cols;i++)line[i]+=(ring[l+i]+ring[r+i])*z;
    }
    prefixPair(line,hi,lo);
    for(let q=Math.max(0,t-2*d),end=Math.min(t,bh-1);q<=end;q++){
      const spans=rows[Math.abs(t-d-q)],dest=q*bw;
      for(let k=0;k<spans.length;k++){
        const s=spans[k],l=d-s[0],r=d+s[0]+1,z=s[1];
        for(let i=0;i<bw;i++)out[dest+i]+=((hi[i+r]-hi[i+l])+(lo[i+r]-lo[i+l]))*z;
      }
    }
  }
  return out;
}
