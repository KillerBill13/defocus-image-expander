import { ascii, dv } from '../binary.js';
// 仅解析所需方向。输出使用显示方向的像素，不复制 EXIF。
export function orientation(t) {
  try {
    if(ascii(t,0,4)==='Exif') t=t.subarray(6);
    const v=dv(t),l=ascii(t,0,2)==='II',u=i=>v.getUint16(i,l);
    if(u(2)!==42)return 1;
    const p=v.getUint32(4,l);
    for(let i=p+2;i<p+2+12*u(p);i+=12) {
      if(u(i)===274&&u(i+2)===3&&v.getUint32(i+4,l)===1){
        const o=u(i+8);return o>0&&o<=8?o:1;
      }
    }
  }catch{}
  return 1;
}
