// Regenerate the small-card renditions after updating the approved originals.
// Both passes use the source clock and the same independently seekable intro.
import {execFileSync} from 'node:child_process'
import {globSync,mkdirSync,mkdtempSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {basename,join} from 'node:path'
import {loopStarts} from '../app/clip-loop.ts'

mkdirSync('app/compact',{recursive:true})
const temp=mkdtempSync(join(tmpdir(),'puppy-encode-'))
try{
 for(const path of globSync('app/motion/*.mp4').sort()){
  const name=basename(path,'.mp4')
  const mark=loopStarts['cards/'+name+'.webp']
  const rate=Number(execFileSync('ffprobe',['-v','error','-select_streams','v:0',
   '-show_entries','stream=bit_rate','-of','csv=p=0',path]))
  for(const pass of ['1','2']){
   execFileSync('ffmpeg',['-v','error','-nostdin','-y','-i',path,'-vf','scale=250:350:flags=lanczos',
    '-an','-c:v','libx264','-threads','1','-b:v',String(Math.floor(rate*.78)),'-profile:v','high',
    '-x264-params','ref=1:bframes=2:b-pyramid=none:scenecut=0:weightp=0:weightb=0',
    '-pass',pass,'-passlogfile',join(temp,'encode'),'-movflags','+faststart',
    ...(mark?['-force_key_frames',String(mark)]:[]),
    ...(pass==='1'?['-f','null','-']:['app/compact/'+name+'.mp4'])])
  }
 }
}finally{
 rmSync(temp,{recursive:true,force:true})
}
