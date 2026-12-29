export function archive(list){
  const parts=[],dir=[],utf=new TextEncoder();
  let offset=0,dirLen=0;
  const put=(a,n,v)=>new DataView(a.buffer).setUint32(n,v,true);
  const short=(a,n,v)=>new DataView(a.buffer).setUint16(n,v,true);
  const check=()=>{if(offset+dirLen>0xffffffff-22||list.length>=65535)throw new Error('结果超过 ZIP32 上限，请逐张保存');};
  check();
  for(const {name,crc,blob} of list){
    const label=utf.encode(name),h=new Uint8Array(30),c=new Uint8Array(46);
    put(h,0,0x04034b50);short(h,4,20);short(h,6,0x800);short(h,12,33);
    put(h,14,crc);put(h,18,blob.size);put(h,22,blob.size);short(h,26,label.length);
    put(c,0,0x02014b50);short(c,4,20);c.set(h.subarray(4),6);put(c,42,offset);
    parts.push(h,label,blob);dir.push(c,label);
    offset+=h.length+label.length+blob.size;dirLen+=c.length+label.length;check();
  }
  const end=new Uint8Array(22);put(end,0,0x06054b50);
  short(end,8,list.length);short(end,10,list.length);put(end,12,dirLen);put(end,16,offset);
  return new Blob([...parts,...dir,end],{type:'application/zip'});
}
