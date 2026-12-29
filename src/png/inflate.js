import { pako } from '../../vendor/pako.js';
import { check, join } from '../binary.js';

// 只接受一个完整的 RFC 1950 数据流。用底层流状态核对 Adler-32、输入余量和结束标志。
export function inflateChunks(parts,limit,accept) {
  const api=pako.inflate,s=new pako.ZStream();
  check(api.inflateInit2(s,15)===0,'无法初始化 zlib');
  const block=new Uint8Array(65536);
  let length=0,ended=false;
  try{
    for(const bytes of parts){
      if(!bytes.length)continue;
      check(!ended,'zlib 尾随数据');
      s.input=bytes;s.next_in=0;s.avail_in=bytes.length;
      for(;;){
        s.output=block;s.next_out=0;s.avail_out=block.length;
        const prior=s.avail_in;
        const rc=api.inflate(s,0);
        check(rc===0||rc===1||rc===-5,'zlib 无效或校验失败 '+(s.msg||rc));
        length+=s.next_out;
        check(length<=limit,'zlib 解压超过预期长度');
        if(s.next_out)accept(block.subarray(0,s.next_out));
        if(rc===1){ check(!s.avail_in,'zlib 尾随数据');ended=true;break; }
        if(!s.avail_in&&s.avail_out)break;
        check(prior!==s.avail_in||s.next_out,'zlib 解压停滞');
      }
    }
    check(ended,'zlib 数据流被截断');
    return length;
  }finally{api.inflateEnd(s);}
}
export function unpackProfile(chunk){
  const chunks=[];
  inflateChunks([chunk.subarray(chunk.indexOf(0)+2)],16*1024*1024,b=>chunks.push(b.slice()));
  return join(chunks);
}
