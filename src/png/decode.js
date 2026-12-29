import { check, dv, paeth } from '../binary.js';
import { inflateChunks } from './inflate.js';
import { parsePNG } from './structure.js';

const adam7=[[0,0,8,8],[4,0,8,8],[0,4,4,8],[2,0,4,4],[0,2,2,4],[1,0,2,2],[0,1,1,2]];

// 扫描线解码，方向变换直接落到目标坐标。校验模式复用同一行解码器，逐样本对比，不分配第二张图。
export function decodeParsed(p,compare=null){
  const {w,h,width,height,ch,depth,type,meta,interlace,orient}=p;
  const pal=meta.PLTE,tr=meta.tRNS,bpp=Math.ceil(ch*depth/8);
  const max=depth===16?65535:255,mask=(1<<depth)-1;
  const key=tr&&type!==3?Array.from({length:tr.length/2},(_,j)=>dv(tr).getUint16(2*j)):[];
  if(compare)check(compare.w===w&&compare.h===h&&compare.max===max,'PNG 回读尺寸或位深不一致');
  const data=compare?compare.data:new (depth===16?Uint16Array:Uint8Array)(w*h*4);
  const passes=[];
  let expected=0;
  for(const [x,y,dx,dy] of interlace?adam7:[[0,0,1,1]]){
    if(width<=x||height<=y)continue;
    const cols=Math.ceil((width-x)/dx),rows=Math.ceil((height-y)/dy);
    const size=1+Math.ceil(cols*ch*depth/8);
    expected+=rows*size;
    passes.push({x,y,dx,dy,size});
  }
  let pass=0,filled=0,y,prev,row;
  function nextPass(){
    if(pass===passes.length)return;
    const P=passes[pass];
    y=P.y;prev=new Uint8Array(P.size);row=new Uint8Array(P.size);
  }
  nextPass();
  function complete(){
    const P=passes[pass],f=row[0];
    check(f<=4,'PNG 行滤波类型错误');
    if(f)for(let i=1;i<row.length;i++){
      const l=i>bpp?row[i-bpp]:0,u=prev[i],ul=i>bpp?prev[i-bpp]:0;
      row[i]+=f===1?l:f===2?u:f===3?(l+u)>>1:paeth(l,u,ul);
    }
    let bit=8;
    function sample(){
      const pos=bit;bit+=depth;
      if(depth===8)return row[pos>>3];
      if(depth===16)return row[pos>>3]*256+row[(pos>>3)+1];
      return (row[pos>>3]>>>(8-depth-(pos&7)))&mask;
    }
    for(let x=P.x;x<width;x+=P.dx){
      let r=sample(),g,b,a=max;
      if(type===3){
        check(r*3+2<pal.length,'索引超出 PLTE');
        a=tr?.[r]??255;g=pal[3*r+1];b=pal[3*r+2];r=pal[3*r];
      }else if(type===0||type===4){
        if(type===4)a=sample();else if(r===key[0])a=0;
        if(depth<8)r*=255/mask;
        g=b=r;
      }else{
        g=sample();b=sample();
        if(type===6)a=sample();else if(r===key[0]&&g===key[1]&&b===key[2])a=0;
      }
      let u=orient>=5?y:x,v=orient>=5?x:y;
      if(orient===2||orient===3||orient===6||orient===7)u=w-1-u;
      if(orient===3||orient===4||orient===7||orient===8)v=h-1-v;
      const i=(v*w+u)*4;
      if(compare){
        if(data[i]!==r||data[i+1]!==g||data[i+2]!==b||data[i+3]!==a)throw new Error('PNG 回读像素不一致 ('+u+', '+v+')');
      }else{data[i]=r;data[i+1]=g;data[i+2]=b;data[i+3]=a;}
    }
    [row,prev]=[prev,row];filled=0;y+=P.dy;
    if(y>=height){pass++;nextPass();}
  }
  const n=inflateChunks(p.parts,expected,bytes=>{
    for(let i=0;i<bytes.length;){
      const count=Math.min(row.length-filled,bytes.length-i);
      row.set(bytes.subarray(i,i+count),filled);filled+=count;i+=count;
      if(filled===row.length)complete();
    }
  });
  check(n===expected&&pass===passes.length,'解压后扫描线长度不匹配');
  return {data,w,h,max,color:p.color,gray:type===0||type===4,source:'PNG'};
}
export function readPNG(a,compare=null){return decodeParsed(parsePNG(a),compare);}
