import type {Metadata,Viewport} from 'next'
import '../../../app/globals.css'
import {gameBuild} from '../../../game/build'
export const viewport:Viewport={width:'device-width',initialScale:1,viewportFit:'cover'}
export const metadata:Metadata={
 title:'Exploding Puppies',description:'A private card table for 2 to 10 friends. Pick a pup, play your cards and be the last one standing.',
 robots:{index:false,follow:false},icons:{icon:'/favicon.svg'}
}
export default function Layout({children}:{children:React.ReactNode}){
 return <html lang="en"><head><meta name="game-build" content={gameBuild}/><meta name="theme-color" content="#09253a"/><meta name="referrer" content="no-referrer"/></head><body>{children}</body></html>
}
