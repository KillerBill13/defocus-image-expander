import { check } from './binary.js';
export function gcd(a,b){while(b){const m=a%b;a=b;b=m;}return a;}
export function dimensions(w,h) {
  check(Number.isSafeInteger(w)&&Number.isSafeInteger(h)&&w>0&&h>0,'尺寸无效');
  check(w*h<=120000000 && w<=250000 && h<=250000,
    '图像或扩展画布过大。请检查参考比例，或改用只扩一边的模式。');
}
export function geometry(w,h,c) {
  dimensions(w,h);
  const a=c.rw,b=c.rh;
  check([a,b].every(v=>Number.isSafeInteger(v)&&v>0&&v<=1000000),'请填写 1 至 1000000 的整数比例');
  check(c.frac>=0.001&&c.frac<=0.25&&c.soft>=0.01&&c.soft<=1,'散焦参数超出范围');
  const d=gcd(a,b), p=a/d,q=b/d;
  const k=Math.max(Math.ceil(w/p),Math.ceil(h/q));
  const W=c.exact?k*p:Math.max(w,Math.round(h*p/q));
  const H=c.exact?k*q:Math.max(h,Math.round(w*q/p));
  dimensions(W,H);
  const left=Math.floor((W-w)/2),top=Math.floor((H-h)/2);
  const scale=Math.max(W/w,H/h);
  const R=c.frac*Math.min(W,H);
  return {w,h,W,H,p,q,left,top,right:W-w-left,bottom:H-h-top,scale,R,sigma:R*c.soft};
}
