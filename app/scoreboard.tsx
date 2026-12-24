import type {View} from '../game/model'

export function Scoreboard({r}:{r:View}){
 if(!r.round)return null
 const seats=[...r.players].sort((a,b)=>b.wins-a.wins)
 const partial=seats.some(p=>(p.session?.rounds??0)<r.round)
 return <details className="more scoreboard">
  <summary>Session scoreboard · {r.round} {r.round===1?'round':'rounds'}</summary>
  <table aria-label="Session scoreboard">
   <thead><tr><th scope="col">Player</th><th scope="col">Played</th><th scope="col">Saves</th><th scope="col">Wins</th></tr></thead>
   <tbody>{seats.map(p=><tr key={p.id}>
    <th scope="row"><span>#{1+seats.findIndex(q=>q.wins===p.wins)}</span> {p.name}</th>
    <td>{p.session?.played??'–'}</td><td>{p.session?.saves??'–'}</td><td>{p.wins}</td>
   </tr>)}</tbody>
  </table>
  <small>Current seats, ranked by wins in this room.{partial?' Plays and saves include only tracked rounds for each seat.':''}</small>
 </details>
}
