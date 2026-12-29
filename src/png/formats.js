import { chunk } from '../binary.js';

function rgbKey(a,i){return ((a[i]<<24)|(a[i+1]<<16)|(a[i+2]<<8)|a[i+3])>>>0;}
function paletteOrders(im,histogram){
  const input=[...histogram.keys()],count=input.length,index=new Map(input.map((k,i)=>[k,i]));
  const adjacency=new Uint32Array(count*count);
  const a=im.data;
  function edge(x,y){
    if(x!==y){adjacency[x*count+y]++;adjacency[y*count+x]++;}
  }
  for(let y=0,i=0;y<im.h;y++)for(let x=0;x<im.w;x++,i+=4){
    const ix=index.get(rgbKey(a,i));
    if(x)edge(ix,index.get(rgbKey(a,i-4)));
    if(y)edge(ix,index.get(rgbKey(a,i-4*im.w)));
  }
  const luma=k=>.2126*(k>>>24)+.7152*(k>>>16&255)+.0722*(k>>>8&255);
  const distance=(a,b)=>((a>>>24)-(b>>>24))**2+((a>>>16&255)-(b>>>16&255))**2+
    ((a>>>8&255)-(b>>>8&255))**2+((a&255)-(b&255))**2;
  const frequent=input.slice().sort((x,y)=>((x&255)===255)-((y&255)===255)||histogram.get(y)-histogram.get(x)||x-y);
  function chain(adjacent){
    const pool=new Set(frequent),keys=[frequent[0]];
    pool.delete(keys[0]);
    while(pool.size){
      let best,score=Infinity;
      const a=keys.at(-1);
      for(const b of pool){
        const d=distance(a,b)-(adjacent?300000*adjacency[index.get(a)*count+index.get(b)]:0);
        if(d<score){score=d;best=b;}
      }
      keys.push(best);pool.delete(best);
    }
    return keys;
  }
  const variants=[['频率',frequent],['扫描',input],['亮度',input.slice().sort((x,y)=>luma(x)-luma(y)||x-y)],
    ['邻色',chain(false)],['邻接',chain(true)]];
  const seen=new Set();
  return variants.filter(([,keys])=>{
    const id=keys.join(',');if(seen.has(id))return false;
    seen.add(id);return true;
  });
}

export function formats(im){
  const {data:a,w,max,color}=im,depth=max===65535?16:8;
  const hist=new Map(),icc=color.some(([k])=>k==='iCCP');
  const narrow=color.some(([k,v])=>k==='cICP'&&v[3]===0);
  let opaque=true,gray=true,binary=true,transparentBlack=true,blackInUse=false;
  let indexed=depth===8,grayDepth=1;
  for(let i=0;i<a.length;i+=4){
    const alpha=a[i+3],black=!(a[i]||a[i+1]||a[i+2]);
    if(alpha!==max)opaque=false;
    if(alpha!==0&&alpha!==max)binary=false;
    if(black&&alpha)blackInUse=true;
    if(!black&&!alpha)transparentBlack=false;
    if(a[i]!==a[i+1]||a[i]!==a[i+2])gray=false;
    if(gray&&grayDepth<8&&a[i]!==0&&a[i]!==255)grayDepth=Math.max(grayDepth,a[i]%85===0?2:a[i]%17===0?4:8);
    if(indexed){
      const k=rgbKey(a,i);
      hist.set(k,(hist.get(k)||0)+1);
      if(hist.size>256)indexed=false;
    }
  }
  if(icc&&!im.gray)gray=false;
  const arr=[];
  function add(name,type,bits,channels,extra=[],dict=null){
    const stride=Math.ceil(w*bits*channels/8),bpp=Math.ceil(bits*channels/8);
    function row(y,bytes){
      if(bits<8)bytes.fill(0);
      for(let x=0,p=0,i=y*w*4;x<w;x++,i+=4){
        if(bits<8){
          const sample=dict?dict.get(rgbKey(a,i)):a[i]*((1<<bits)-1)/255;
          bytes[(x*bits)>>3]|=sample<<(8-bits-((x*bits)&7));continue;
        }
        if(dict){bytes[p++]=dict.get(rgbKey(a,i));continue;}
        for(let j=0;j<channels;j++){
          const z=a[i+(type===4&&j===1?3:j)];
          if(bits===16)bytes[p++]=z>>>8;
          bytes[p++]=z;
        }
      }
    }
    arr.push({name,type,bits,extra,stride,bpp,row});
  }
  const family=gray?'灰度':'RGB';
  add(family+(opaque?'':'A'),gray?(opaque?0:4):(opaque?2:6),depth,(gray?1:3)+(opaque?0:1));
  const keyable=!opaque&&binary&&transparentBlack&&!blackInUse;
  const key=keyable?[chunk('tRNS',new Uint8Array(gray?2:6))]:[];
  if(keyable)add(family+' + tRNS',gray?0:2,depth,gray?1:3,key);
  if(gray&&(opaque||keyable)&&depth===8&&grayDepth<8&&!narrow){
    add('灰度 '+grayDepth+' bit'+(keyable?' + tRNS':''),0,grayDepth,1,key);
  }
  if(indexed&&!(icc&&im.gray)){
    for(const [order,keys] of paletteOrders(im,hist)){
      const pal=new Uint8Array(keys.length*3),alpha=new Uint8Array(keys.length);
      let n=0;
      const dict=new Map(keys.map((k,i)=>{
        pal[3*i]=k>>>24;pal[3*i+1]=k>>>16;pal[3*i+2]=k>>>8;
        alpha[i]=k&255;if(alpha[i]!==255)n=i+1;
        return [k,i];
      }));
      const extra=[chunk('PLTE',pal)];
      if(n)extra.push(chunk('tRNS',alpha.subarray(0,n)));
      add('索引 · '+order,3,keys.length<=2?1:keys.length<=4?2:keys.length<=16?4:8,1,extra,dict);
    }
  }
  return arr;
}
