import type {Metadata} from 'next'
import './globals.css'
export const metadata:Metadata={
 title:'Exploding Puppies',description:'A private card table for 2 to 10 friends. Pick a pup, play your cards and be the last one standing.',
 robots:{index:false,follow:false},icons:{icon:'/favicon.svg'}
}
export default function Layout({children}:{children:React.ReactNode}){
 return <html lang="en"><head><meta name="theme-color" content="#0b293c"/><meta name="referrer" content="no-referrer"/></head><body>{children}</body></html>
}
