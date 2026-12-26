// Both layers launch together. Only the paws can hang over the ledge at y=48.
export function PullPuppy(){
 return <div className="pullEdge" aria-hidden="true">
  <div className="pullPeek">
   <svg viewBox="0 0 72 72" fill="#fff6e5" stroke="#211627" strokeLinecap="round" strokeLinejoin="round">
    <g className="pullDog">
     <g className="pullCape">
      <path fill="#bf183a" d="M23 41Q21 73 10 97Q20 94 22 107Q38 101 47 109Q51 97 62 99Q54 80 49 41Z"/>
      <path fill="#ff3945" stroke="none" d="M26 44Q25 75 17 93Q22 93 24 101Q38 95 45 103Q49 94 57 95Q51 73 46 44Z"/>
      <path fill="none" stroke="#ffbd43" d="M14 92Q22 92 24 101Q37 96 45 103Q49 94 58 95"/>
      <path fill="#ffdf63" stroke="none" d="M36 70L39 77L47 78L41 83L43 91L36 87L29 91L31 83L25 78L33 77Z"/>
     </g>
     <g className="pullChest">
      <path d="M22 40Q15 55 22 62Q27 71 32 62H40Q47 72 51 61Q56 55 50 40Z"/>
      <path fill="#f44345" d="M19 39L36 54L53 39Z"/>
     </g>
     <path fill="#ff9838" d="M13 26C8 17 11 2 15 2Q20 1 28 12Q36 10 44 12Q52 1 57 2C61 2 64 17 59 26L62 31L59 32L61 35C53 50 19 50 11 35L13 32L10 31Z"/>
     <g stroke="none">
      <path fill="#ffafa1" d="M16 20Q14 14 16 7L23 14ZM56 20Q58 14 56 7L49 14Z"/>
      <path d="M32 12.7Q36 12 40 12.7C35 35 52 25 59 35C51 48 21 48 13 35C20 25 37 35 32 12.7"/>
      <g fill="#211627">
       <circle cx="24" cy="26" r="4"/>
       <circle className="pullEye" cx="48" cy="26" r="4"/>
       <path d="M31.5 30C31.5 27 40.5 27 40.5 30Q36 37 31.5 30"/>
      </g>
      <circle cx="23" cy="24.5" r="1.3"/>
      <circle className="pullEye" cx="47" cy="24.5" r="1.3"/>
      <path stroke="#ff9787" strokeWidth="3.5" d="M18 32H21M51 32H54"/>
     </g>
     <path className="pullWink" fill="none" strokeWidth="3" d="M44 27Q48 22 52 26"/>
     <path className="pullTongue" fill="#ff7282" strokeWidth="1.8" d="M39 37L42 42C46 46 50 42 47 38L44 34Z"/>
     <path fill="none" strokeWidth="2" d="M36 32V35M27 34Q30 40 36 35Q42 40 45 34"/>
    </g>
   </svg>
  </div>
  <div className="pullPeek pullPaws">
   <svg viewBox="0 0 72 72" fill="#fff6e5" stroke="#211627" strokeLinecap="round">
    {[0,1].map(side=><g key={side} transform={side?'translate(72 0) scale(-1 1)':undefined}>
     <path d="M4 47C4 37 19 37 19 47C19 53 4 53 4 47Z"/>
     <path strokeWidth="1.6" d="M9 48V51M14 48V51"/>
    </g>)}
   </svg>
  </div>
 </div>
}
