// A synthetic cube corner. Each strip has a literal run in byte-plane order.
const zeros=n=>Buffer.alloc(n);
function word(n){const b=zeros(4);b.writeUInt32LE(n);return b;}
function record(version,...parts){
 const payload=Buffer.concat(parts),head=zeros(10);
 head.writeUInt32LE(0x18003);head.writeUInt16LE(version,4);head.writeUInt32LE(payload.length+14,6);
 return Buffer.concat([head,payload,word(0x8803)]);
}
function array(stride,raw){
 const count=raw.length/stride,table=zeros(18);
 table.writeUInt32LE(1024);table.writeUInt32LE(stride,4);table[8]=table[17]=1;
 table.writeUInt32LE(count,9);table.writeUInt32LE(count,13);
 const planes=zeros(raw.length);
 for(let col=0;col<stride;col++)for(let i=0;i<count;i++)planes[col*count+i]=raw[i*stride+col];
 const strip=Buffer.concat([word(1),Buffer.from([256-raw.length]),planes,word(0)]);
 const desc=zeros(20);desc.writeUInt32LE(raw.length);desc.writeUInt16LE(stride,4);desc.writeUInt16LE(stride,6);
 desc.writeUInt32LE(1,8);desc.writeUInt32LE(stride*Math.floor(131072/stride),12);desc.writeUInt32LE(2,16);
 return record(4,table,record(6,desc,word(strip.length),word(0),strip));
}
export function ztlFixture({badIndex=false,pointCount=3,folder='',secondary=false,secondaryVisible=false}={}){
 const raw=zeros(36);[[0,0,0],[1,0,0],[0,2,-1]].flat().forEach((x,i)=>raw.writeFloatLE(x,i*4));
 const geom=record(93,zeros(65),word(3),zeros(10),array(12,raw));
 const faces=Buffer.concat([word(0),word(1),word(badIndex?3:2),word(0xffffffff)]);
 const marker=record(13,zeros(2));
 const topo=record(19,zeros(13),word(pointCount),Buffer.from([1]),marker,array(16,faces));
 const meta=(name,status,last)=>Buffer.concat([word(status),word(0xffffff),Buffer.from(name+'\0'),Buffer.from(folder+'\0'),zeros(last?12:13)]);
 const head=zeros(25);head.writeInt32LE(-1,4);head.writeUInt32LE(secondary?2:1,16);
 const faceGeometry=[marker,record(1,zeros(34)),geom,topo];
 const saved=[word(0),word(11),meta('Triangle',0x11,!secondary)];
 if (secondary) saved.push(word(11),record(12,zeros(8)),record(10,zeros(12)),
   record(13,zeros(25),...faceGeometry),meta('Second',secondaryVisible?0x11:0x10,true));
 const node=record(13,head,...faceGeometry,...saved);
 const toolHeader=zeros(54);toolHeader.write('ZTool');toolHeader.write('DxfPoly',10);
 const tool=record(1004,toolHeader,record(12,zeros(2),Buffer.from('Study\0')),record(10,zeros(16)),node,zeros(2));
 const header=zeros(92);header.write('ZBrush File');header.write('LTZ',76);header.write('20260001',84);
 return Buffer.concat([header,tool]);
}
