import { check } from './binary.js';

export function gcd(a,b){while(b){const m=a%b;a=b;b=m;}return a;}
export function dimensions(w,h){
  check(Number.isSafeInteger(w)&&Number.isSafeInteger(h)&&w>0&&h>0,'尺寸无效');
  check(w*h<=120000000 && w<=250000 && h<=250000,
    '画布过大。请提高原图占比或调整目标比例。');
}

// 余量为奇数时，居中位置向左上取整。两边必须分别计算，确保都可以贴边。
export function axisBounds(gap){
  const center=Math.floor(gap/2);
  return {min:-center,max:gap-center,center};
}
export function axisFraction(px,gap){
  const {min,max}=axisBounds(gap);
  const d=Math.max(min,Math.min(max,Math.round(px)));
  return d?d/(d<0?-min:max):0;
}
export function axisOffset(value,gap){
  const {min,max}=axisBounds(gap);
  check(Number.isFinite(value),'位置无效');
  const delta=Math.round(Math.min(1,Math.abs(value))*(value<0?-min:max));
  return delta&&value<0?-delta:delta;
}
function place(w,h,W,H,c){
  const dx=axisOffset(c.x??0,W-w),dy=axisOffset(c.y??0,H-h);
  const left=Math.floor((W-w)/2)+dx,top=Math.floor((H-h)/2)+dy;
  return {w,h,W,H,dx,dy,left,top,right:W-w-left,bottom:H-h-top};
}

// 原图占比是 max(w/W, h/H) 的目标上界。只改变画布，绝不缩放原片。
function canvas(w,h,p,q,c){
  const size=c.size??100;
  check(Number.isInteger(size)&&size>=1&&size<=100,'原图占比应为 1% 至 100% 的整数');
  if(c.exact){
    const k=Math.ceil(Math.max(w*100/(p*size),h*100/(q*size)));
    return [k*p,k*q];
  }
  // 容许取整误差。100% 时保留原来只扩一边的算法。
  if(w*q>=h*p){
    const W=Math.ceil(w*100/size);
    return [W,Math.max(Math.ceil(h*100/size),Math.round(W*q/p))];
  }
  const H=Math.ceil(h*100/size);
  return [Math.max(Math.ceil(w*100/size),Math.round(H*p/q)),H];
}

export function geometry(w,h,c){
  dimensions(w,h);
  const mode=c.mode??'expand',whole=mode==='blur',solid=mode==='fill';
  check(whole||solid||mode==='expand','未知的处理方式');
  const a=whole?w:c.rw,b=whole?h:c.rh;
  check([a,b].every(v=>Number.isSafeInteger(v)&&v>0&&v<=1000000),'请输入有效的参考宽度和高度');
  if(!solid)check(c.frac>=.001&&c.frac<=.25&&c.soft>=0&&c.soft<=1,'散焦参数超出范围');
  const d=gcd(a,b),p=a/d,q=b/d;
  const [W,H]=whole?[w,h]:canvas(w,h,p,q,c);
  dimensions(W,H);
  const rect=place(w,h,W,H,whole?{}:c);
  const changed=whole||W!==w||H!==h;
  const scale=solid?1:Math.max(W/w,H/h);
  const R=solid?0:c.frac*Math.min(W,H);
  return {...rect,p,q,mode,foreground:!whole,changed,blur:!solid&&changed,scale,R,sigma:solid?0:R*c.soft};
}

// 屏幕预览把整幅构图等比映射到显示像素。导出路径从不使用此函数。
export function thumbnail(g){
  const z=Math.min(1,850/g.W,640/g.H);
  const px=n=>Math.max(1,Math.round(n*z));
  const w=px(g.w),h=px(g.h),W=px(g.W),H=px(g.H);
  const rect=place(w,h,W,H,{
    x:axisFraction(g.dx,g.W-g.w),y:axisFraction(g.dy,g.H-g.h)
  });
  const ratio=Math.min(W,H)/Math.min(g.W,g.H);
  return {...g,...rect,R:g.R*ratio,sigma:g.sigma*ratio,
    scale:g.mode==='fill'?1:Math.max(W/w,H/h)};
}
