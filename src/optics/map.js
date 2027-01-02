const F64=Float64Array;
// 非负三次 B 样条重建，避免强反差的锐化振铃。镜像延拓的是原片边界，
// 不是裁后的画布边界。坐标始终使用像素中心，不对缩放倍数取整。
export function mapAxis(n,N,start,len,scale) {
  const idx=new Int32Array(len*4), wt=new F64(len*4);
  for(let i=0;i<len;i++){
    const x=(start+i+.5-N/2)/scale+n/2-.5,f=Math.floor(x),t=x-f,j=4*i;
    for(let k=0;k<4;k++){
      const a=((f+k-1)%(2*n)+2*n)%(2*n);
      idx[j+k]=a<n?a:2*n-1-a;
    }
    // 原尺寸散焦直接对原片卷积，跳过 B 样条重建。
    if(scale===1&&n===N){wt[j+1]=1;continue;}
    const t2=t*t,t3=t2*t;
    wt[j]=(1-t)**3/6;wt[j+1]=(4-6*t2+3*t3)/6;
    wt[j+2]=(1+3*t+3*t2-3*t3)/6;wt[j+3]=t3/6;
  }
  return {idx,wt};
}
