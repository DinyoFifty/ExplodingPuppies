// Run only when an approved movie changes. The normal Pages build needs no FFmpeg.
import {execFileSync} from 'node:child_process'
import {globSync,writeFileSync} from 'node:fs'
import {basename} from 'node:path'
import {loopStarts} from '../app/clip-loop.ts'

const starts={}
// Keep the original preview encoding for the three unchanged prints.
const original=new Set(['flip4','reverse2','takeOver'])
for(const path of globSync('app/motion/*.mp4').sort()){
 const name=basename(path,'.mp4')
 const file=(name==='duel'?'backs/':'cards/')+name+'.webp'
 for(const mark of loopStarts[file]?[0,loopStarts[file]]:[0]){
  // Resuming an already downloaded clip only needs a small bridge while
  // the decoder seeks to its second keyframe.
  const filter=mark?'fps=10,scale=65:91:flags=lanczos':'fps=12.5,scale=110:154:flags=lanczos'
  const encoding=original.has(name)?['-quality','51']:['-compression_level','6','-quality',mark?'30':'33']
  const bytes=execFileSync('ffmpeg',[
   '-v','error','-ss',String(mark),'-i',path,'-t','0.4','-vf',filter,
   '-an','-c:v','libwebp_anim',...encoding,'-loop','1','-f','webp','pipe:1'
  ])
  starts[file+(mark?'#loop':'')]='data:image/webp;base64,'+bytes.toString('base64')
 }
}
writeFileSync('app/motion-starts.json',JSON.stringify(starts,null,1)+'\n')
