// Run only when an approved movie changes. The normal Pages build needs no FFmpeg.
import {execFileSync} from 'node:child_process'
import {globSync,writeFileSync} from 'node:fs'
import {basename} from 'node:path'

const starts={}
for(const path of globSync('app/motion/*.mp4').sort()){
 const name=basename(path,'.mp4')
 const bytes=execFileSync('ffmpeg',[
  '-v','error','-i',path,'-t','0.4','-vf','fps=12.5,scale=110:154:flags=lanczos',
  '-an','-c:v','libwebp_anim','-quality','51','-loop','1','-f','webp','pipe:1'
 ])
 starts[(name==='duel'?'backs/':'cards/')+name+'.webp']='data:image/webp;base64,'+bytes.toString('base64')
}
writeFileSync('app/motion-starts.json',JSON.stringify(starts,null,1)+'\n')
