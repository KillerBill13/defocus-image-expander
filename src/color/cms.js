import { check } from '../binary.js';

// 可选的 Little CMS 2 单文件构建。入口只存在于当前 Worker，绝不下载外部模块。
export async function openCMS(profile){
  const factory=globalThis.defocusLittleCMS;
  check(factory,'此 ICC 需要支持 Little CMS 的构建，或在高级设置中显式允许近似');
  const m=await factory();
  const ptr=m._malloc(profile.bytes.length);
  check(ptr,'ICC 引擎内存不足');
  let ok;
  try{
    m.HEAPU8.set(profile.bytes,ptr);
    ok=m._df_open(ptr,profile.bytes.length,Number(profile.gray));
  }finally{m._free(ptr);}
  check(ok,'Little CMS 无法建立双向 XYZ 变换');
  const size=4096,offset=m._df_buffer()/8;
  function batch(count,feed,take,reverse){
    for(let j=0;j<count;j+=size){
      const n=Math.min(count-j,size),step=profile.gray?1:3;
      const buf=m.HEAPF64.subarray(offset,offset+3*n);
      feed(buf,j,n,reverse?3:step);
      m._df_transform(n,Number(reverse));
      const result=m.HEAPF64.subarray(offset,offset+n*(reverse?step:3));
      for(let k=0;k<result.length;k++)check(Number.isFinite(result[k]),'ICC 变换非有限值');
      take(result,j,n,reverse?step:3);
    }
  }
  return {
    input(im){
      const xyz=new Float64Array(im.w*im.h*3);
      batch(im.w*im.h,(buf,j,n,s)=>{
        for(let i=0;i<n;i++)for(let k=0;k<s;k++)buf[i*s+k]=im.data[4*(i+j)+k]/im.max;
      },(buf,j)=>xyz.set(buf,3*j),false);
      return xyz;
    },
    output(planes,alpha,save){
      batch(planes[0].length,(buf,j,n)=>{
        for(let i=0;i<n;i++){
          const a=alpha?alpha[i+j]:1;
          for(let k=0;k<3;k++)buf[i*3+k]=a>0?planes[k][i+j]/a:0;
        }
      },(buf,j,n,s)=>{
        for(let i=0;i<n;i++)for(let k=0;k<3;k++)save(i+j,k,buf[i*s+(s===1?0:k)]);
      },true);
    },
    close(){m._df_close();}
  };
}
