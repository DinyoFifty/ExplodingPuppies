// Our silent, single-chunk H.264 exports have an index before the video bytes.
// Repeat only the sample tables. Each logical chunk points to the same
// compressed bytes, so the media clock runs continuously across 16 passes.
// Accept only the exact fast-start layout we export. A different encoding
// falls back to the original file and the browser's regular loop.
export const passes=16
// Seconds to the independently decodable frame after a one-time entrance.
// The same marks drive the index, the replacement player and scroll resumes.
export const loopStarts:Readonly<Record<string,number>>={
 'cards/haunt.webp':1.6,
 'cards/heck.webp':4,
 'cards/favor.webp':3.6,
 'cards/hipBat.webp':4.6,
 'cards/zombie.webp':6,
}
export async function extendedClip(source:Blob,entrance=0):Promise<Blob>{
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

  const interval=read(stts+20),scale=read(box.mdhd+20)
  const intro=Math.round(entrance*scale/interval),loop=frames-intro
  if(!interval||!scale||loop<1||intro<0||read(stsc)!==28||
    (entrance&&(read(stss+12)!==2||read(stss+20)!==intro+1)))return source
  // The first chunk includes the entrance. Subsequent chunks point at
  // the second keyframe, without duplicating any compressed frame data.
  let total=0,skipBytes=0
  for(let i=0;i<frames;i++){
   const size=read(stsz+20+i*4)
   if(i<intro)skipBytes+=size
   total+=size
  }
  if(total!==bytes)return source
  // Composition offsets are run-length encoded. A run can span the cut.
  let skipRuns=0,partial=intro
  while(partial){
   if(skipRuns>=read(ctts+12))return source
   const run=read(ctts+16+skipRuns*8)
   if(partial<run)break
   partial-=run
   skipRuns++
  }
  // [table, header bytes, bytes per entry, entries used only on pass one]
  const tables=[[stss,16,4,intro?1:0],[ctts,16,8,skipRuns],[stsz,20,4,intro],[stco,16,4,0]]
  let extra=intro?12:0
  for(const [pos,prefix,width,skip] of tables){
   const length=read(pos)-prefix
   if(length<=skip*width||length!==width*read(pos+prefix-4))return source
   extra+=(length-skip*width)*(copies-1)
  }
  for(const name of ['moov','trak','mdia','minf','stbl'])input.setUint32(box[name],read(box[name])+extra)
  // Round to the movie timebase just once, including for 30 fps clips
  // whose last frame ends at a fractional millisecond.
  const samples=frames+loop*(copies-1)
  const ticks=interval*samples
  const duration=Math.ceil(ticks*read(box.mvhd+20)/read(box.mdhd+20))
  if(!duration||duration>0xffffffff||ticks>0xffffffff)return source
  input.setUint32(box.mdhd+24,ticks)
  input.setUint32(stts+16,samples)
  for(const pos of [box.mvhd+24,box.tkhd+28,box.elst+16])input.setUint32(pos,duration)

  const index=new Uint8Array(payload+extra),out=new DataView(index.buffer)
  let from=0,offset=0
  function append(to:number){
   index.set(head.subarray(from,to),offset)
   offset+=to-from
   from=to
  }
  for(const [pos,prefix,width,skip] of tables){
   if(pos===stsz&&intro){
    // First chunk has all samples, chunks 2..16 have only the loop.
    append(stsc+28)
    out.setUint32(offset-28,40)
    out.setUint32(offset-16,2)
    out.setUint32(offset,2)
    out.setUint32(offset+4,loop)
    out.setUint32(offset+8,1)
    offset+=12
   }
   const end=pos+read(pos)
   append(pos+prefix)
   const first=from+skip*width,repeat=end-first
   out.setUint32(offset-prefix,read(pos)+repeat*(copies-1))
   out.setUint32(offset-4,read(from-4)+(repeat/width)*(copies-1))
   if(pos===stco)input.setUint32(from,payload+extra)
   append(end)
   for(let i=1;i<copies;i++){
    index.set(head.subarray(first,end),offset)
    if(pos===stco)out.setUint32(offset,payload+extra+skipBytes)
    if(pos===ctts&&partial)out.setUint32(offset,read(first)-partial)
    if(pos===stss)for(let k=0;k<repeat;k+=4)out.setUint32(offset+k,read(first+k)+i*loop)
    offset+=repeat
   }
  }
  append(payload)
  return new Blob([index,source.slice(payload)],{type:'video/mp4'})
 }catch{return source}
}
