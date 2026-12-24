// Our silent, single-chunk H.264 exports have an index before the video bytes.
// Repeat only the sample tables. Each logical chunk points to the same
// compressed bytes, so the media clock runs continuously across 16 passes.
// Accept only the exact fast-start layout we export. A different encoding
// falls back to the original file and the browser's regular loop.
export const passes=16
export async function extendedClip(source:Blob):Promise<Blob>{
 const copies=passes
 try{
  const head=new Uint8Array(await source.slice(0,8192).arrayBuffer())
  const input=new DataView(head.buffer)
  const read=(at:number)=>input.getUint32(at)
  const names='ftyp moov mvhd trak tkhd edts elst mdia mdhd hdlr minf vmhd dinf stbl stsd stts stss ctts stsc stsz stco udta free mdat'
  const containers=['moov','trak','edts','mdia','minf','stbl']
  const box:Record<string,number>={}
  let at=0
  for(const name of names.split(' ')){
   const size=read(at)
   if(size<8||String.fromCharCode(...head.subarray(at+4,at+8))!==name)return source
   box[name]=at
   at+=containers.includes(name)?8:size
  }
  const {stts,stss,ctts,stsc,stsz,stco,mdat}=box
  const payload=mdat+8,bytes=source.size-payload,frames=read(stsz+16)
  if(at!==source.size||bytes<=0||source.size>0x7fffffff||payload>head.length||
    read(stco+12)!==1||read(stco+16)!==payload||read(stsz+12)!==0||!frames||
    read(stts+12)!==1||read(stts+16)!==frames||read(stsc+12)!==1||read(stsc+20)!==frames||
    read(stss+16)!==1||read(box.stsd+20)!==0x61766331|| // avc1
    read(box.elst+12)!==1||[box.mvhd,box.tkhd,box.mdhd,box.elst].some(pos=>head[pos+8]!==0))return source

  // [table, header bytes, bytes per entry]. The single sample-to-chunk
  // rule (stsc) and constant frame interval (stts) already apply to every pass.
  const tables=[[stss,16,4],[ctts,16,8],[stsz,20,4],[stco,16,4]]
  let extra=0
  for(const [pos,prefix,width] of tables){
   const length=read(pos)-prefix
   if(length<=0||length!==width*read(pos+prefix-4))return source
   extra+=length*(copies-1)
  }
  let total=0
  for(let i=0;i<frames;i++)total+=read(stsz+20+i*4)
  if(total!==bytes)return source
  for(const name of ['moov','trak','mdia','minf','stbl'])input.setUint32(box[name],read(box[name])+extra)
  // Round to the movie timebase just once, including for 30 fps clips
  // whose last frame ends at a fractional millisecond.
  const ticks=read(box.mdhd+24)*copies
  const duration=Math.ceil(ticks*read(box.mvhd+20)/read(box.mdhd+20))
  if(!duration||duration>0xffffffff||ticks>0xffffffff)return source
  input.setUint32(box.mdhd+24,ticks)
  input.setUint32(stts+16,frames*copies)
  for(const pos of [box.mvhd+24,box.tkhd+28,box.elst+16])input.setUint32(pos,duration)

  const index=new Uint8Array(payload+extra),out=new DataView(index.buffer)
  let from=0,offset=0
  function append(to:number){
   index.set(head.subarray(from,to),offset)
   offset+=to-from
   from=to
  }
  for(const [pos,prefix] of tables){
   const end=pos+read(pos)
   append(pos+prefix)
   out.setUint32(offset-prefix,prefix+(end-from)*copies)
   out.setUint32(offset-4,read(from-4)*copies)
   for(let i=0;i<copies;i++){
    index.set(head.subarray(from,end),offset)
    // Chunk offsets are byte positions. Sync samples use absolute frame numbers.
    if(pos===stco)out.setUint32(offset,payload+extra)
    if(pos===stss)for(let k=0;k<end-from;k+=4)out.setUint32(offset+k,read(from+k)+i*frames)
    offset+=end-from
   }
   from=end
  }
  append(payload)
  return new Blob([index,source.slice(payload)],{type:'video/mp4'})
 }catch{return source}
}
