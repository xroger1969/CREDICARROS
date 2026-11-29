// Local ZIP creation. STORE method, UTF-8 filenames, no uploads or remote dependencies.
(() => {
'use strict';
function build(entries) {
  function utf8(s) {
    const a=[];
    for(const char of s) {
      let n=char.codePointAt(0);
      if(n>=0xd800&&n<=0xdfff)n=0xfffd;
      if(n<128)a.push(n);
      else if(n<2048)a.push(192|(n>>6),128|(n&63));
      else if(n<65536)a.push(224|(n>>12),128|((n>>6)&63),128|(n&63));
      else a.push(240|(n>>18),128|((n>>12)&63),128|((n>>6)&63),128|(n&63));
    }
    return Uint8Array.from(a);
  }
  const table=new Uint32Array(256);
  for(let i=0;i<256;i++){let c=i;for(let k=0;k<8;k++)c=(c&1)?(0xedb88320^(c>>>1)):(c>>>1);table[i]=c>>>0;}
  function crc(bytes){let c=0xffffffff;for(const b of bytes)c=table[(c^b)&255]^(c>>>8);return (c^0xffffffff)>>>0;}
  const locals=[],centrals=[];let offset=0,centralSize=0;
  for(const item of entries){
    const n=utf8(item.name),b=item.bytes,checksum=crc(b);
    if(!n.length||n.length>65535||b.length>0xffffffff||entries.length>65535)throw Error('ZIP limit');
    const local=new Uint8Array(30+n.length),v=new DataView(local.buffer);
    v.setUint32(0,0x04034b50,true);v.setUint16(4,20,true);v.setUint16(6,0x800,true);v.setUint16(12,0x21,true);v.setUint32(14,checksum,true);v.setUint32(18,b.length,true);v.setUint32(22,b.length,true);v.setUint16(26,n.length,true);local.set(n,30);
    const central=new Uint8Array(46+n.length),w=new DataView(central.buffer);
    w.setUint32(0,0x02014b50,true);w.setUint16(4,20,true);w.setUint16(6,20,true);w.setUint16(8,0x800,true);w.setUint16(14,0x21,true);w.setUint32(16,checksum,true);w.setUint32(20,b.length,true);w.setUint32(24,b.length,true);w.setUint16(28,n.length,true);w.setUint32(42,offset,true);central.set(n,46);
    locals.push(local,b);centrals.push(central);offset+=local.length+b.length;centralSize+=central.length;
  }
  const end=new Uint8Array(22),v=new DataView(end.buffer);
  v.setUint32(0,0x06054b50,true);v.setUint16(8,entries.length,true);v.setUint16(10,entries.length,true);v.setUint32(12,centralSize,true);v.setUint32(16,offset,true);
  const out=new Uint8Array(offset+centralSize+22);let p=0;for(const part of [...locals,...centrals,end]){out.set(part,p);p+=part.length;}return out;
}
window.CredicarrosArchive = Object.freeze({build});
})();
