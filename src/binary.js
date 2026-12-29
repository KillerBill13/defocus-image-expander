const U8=Uint8Array;
export const sig = U8.of(137,80,78,71,13,10,26,10);
export const ascii = (a,i,n) => String.fromCharCode(...a.subarray(i,i+n));
const tag = s => U8.from(s, ch=>ch.charCodeAt(0));
export const dv = b => new DataView(b.buffer,b.byteOffset,b.length);
export const be32 = n => U8.of(n>>>24,n>>>16,n>>>8,n);
export function join(arr) {
  const b = new U8(arr.reduce((n,x)=>n+x.length,0));
  let i=0; for (const a of arr) {b.set(a,i); i+=a.length;}
  return b;
}
export function check(ok,msg) {if (!ok) throw new Error(msg);}
const ct = Uint32Array.from({length:256},(_,n)=>{
  for(let i=0;i<8;++i) n=(n>>>1)^((n&1)?0xedb88320:0); return n;
});
export function crc(b,start=0,end=b.length) {
  let v=-1;
  for(let i=start;i<end;i++) v=(v>>>8)^ct[(v^b[i])&255];
  return (v^-1)>>>0;
}
export function chunk(t,b) {
  const c=new U8(b.length+12);
  c.set(be32(b.length)); c.set(tag(t),4); c.set(b,8);
  c.set(be32(crc(c,4,c.length-4)),c.length-4); return c;
}
export function paeth(a,b,c) {
  const u=Math.abs(b-c),v=Math.abs(a-c),z=Math.abs(a+b-2*c);
  return u<=v&&u<=z?a:v<=z?b:c;
}
