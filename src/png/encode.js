import { pako } from '../../vendor/pako.js';
import { check, sig, be32, join, chunk, crc, paeth } from '../binary.js';
import { formats } from './formats.js';

const IDAT_SIZE=8*1024*1024;
export function pngLength(compressed,headerBytes,extraBytes){
  return 8+25+headerBytes+extraBytes+compressed+Math.ceil(compressed/IDAT_SIZE)*12+12;
}

function filtered(row,prev,bpp,mode,dst,temp,hist,logs){
  let best=Infinity;
  for(let f=mode<5?mode:0;f<=(mode<5?mode:4);f++){
    let score=0;
    if(mode===6){hist.fill(0);hist[f]=1;}
    for(let i=0;i<row.length;i++){
      const l=i>=bpp?row[i-bpp]:0,u=prev[i],ul=i>=bpp?prev[i-bpp]:0;
      const pred=f===0?0:f===1?l:f===2?u:f===3?(l+u)>>1:paeth(l,u,ul);
      const z=(row[i]-pred)&255;
      temp[i]=z;
      if(mode===5)score+=z<128?z:256-z;
      if(mode===6)hist[z]++;
    }
    if(mode===6)for(const k of hist)score-=logs[k];
    if(score<best){best=score;dst[0]=f;dst.set(temp,1);}
  }
}

// 逐行产生和滤波，仅统计候选压缩长度。胜者重复同一组参数，直接写入最终 PNG。
function trial(fmt,h,settings,consume){
  const {stride,bpp}=fmt,{mode,memLevel,strategy}=settings;
  const z=new pako.Deflate({level:9,memLevel,strategy,chunkSize:65536});
  let bytes=0;
  z.onData=b=>{bytes+=b.length;if(consume)consume(b);};
  let row=new Uint8Array(stride),prev=new Uint8Array(stride);
  const temp=new Uint8Array(stride),dst=new Uint8Array(stride+1);
  const hist=new Uint32Array(256),logs=mode===6?Float64Array.from({length:stride+2},(_,i)=>i?i*Math.log2(i):0):null;
  for(let y=0;y<h;y++){
    fmt.row(y,row);
    filtered(row,prev,bpp,mode,dst,temp,hist,logs);
    check(z.push(dst,y===h-1)&&!z.err,'PNG 压缩失败 '+(z.msg||''));
    [row,prev]=[prev,row];
  }
  return bytes;
}

export function encode(im,progress=()=>{}){
  const {w,h}=im,list=formats(im);
  const headers=im.color.map(([t,a])=>chunk(t,a));
  const length=chunks=>chunks.reduce((n,b)=>n+b.length,0);
  const common=length(headers);
  let winner=null;
  for(let j=0;j<list.length;j++){
    const fmt=list[j];
    let min=Infinity,bestMode=5;
    function test(mode,memLevel,strategy){
      const settings={mode,memLevel,strategy};
      const bytes=trial(fmt,h,settings);
      if(bytes<min){min=bytes;bestMode=mode;}
      const total=pngLength(bytes,common,length(fmt.extra));
      if(!winner||total<winner.total)winner={fmt,settings,total,bytes};
    }
    for(let mode=0;mode<7;mode++){
      test(mode,9,0);
      if(mode>=5)test(mode,9,1);
      progress('无损试压 · '+fmt.name+' '+(mode+1)+'/7',.50+.40*(j+(mode+1)/9)/list.length);
    }
    test(bestMode,8,0);test(bestMode,8,1);
  }
  const {fmt,settings,total,bytes}=winner;
  const out=new Uint8Array(total);
  let pos=0;
  const put=a=>{out.set(a,pos);pos+=a.length;};
  put(sig);put(chunk('IHDR',join([be32(w),be32(h),Uint8Array.of(fmt.bits,fmt.type,0,0,0)])));
  for(const a of [...headers,...fmt.extra])put(a);
  let open=0,start=0,written=0;
  progress('写入 PNG · '+fmt.name,.91);
  trial(fmt,h,settings,b=>{
    for(let i=0;i<b.length;){
      if(!open){
        open=Math.min(IDAT_SIZE,bytes-written);
        check(open>0,'PNG 压缩流较试压时过长');
        put(be32(open));start=pos;put(Uint8Array.of(73,68,65,84));
      }
      const amount=Math.min(open,b.length-i);
      put(b.subarray(i,i+amount));written+=amount;i+=amount;open-=amount;
      if(!open)put(be32(crc(out,start,pos)));
    }
  });
  put(chunk('IEND',new Uint8Array()));
  check(pos===out.length&&written===bytes&&!open,'PNG 封装长度不一致');
  return {png:out,format:fmt.name,formatCount:list.length,trials:list.length*11,settings};
}
