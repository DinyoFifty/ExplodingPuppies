import {createContext,useContext,type ComponentProps} from 'react'
import type {Command} from '../game/model'

// The room remains authoritative. Only the control that submitted this
// command acknowledges the tap while the response is in flight.
export const Pending=createContext<Command|null>(null)
type Props=ComponentProps<'button'>&{action:string;choice?:string;cardId?:string;pendingLabel?:string}
export function ActionButton({action,choice,cardId,pendingLabel,children,...props}:Props){
 const sending=useContext(Pending)
 const active=sending?.action===action&&(choice===undefined||choice===sending.v)&&(cardId===undefined||cardId===sending.cardId)
 const waiting=choice!==undefined&&sending?.action===action&&!active
 return <button {...props} aria-busy={active||undefined} data-choice-locked={waiting||undefined}>{active&&pendingLabel?pendingLabel:children}</button>
}
