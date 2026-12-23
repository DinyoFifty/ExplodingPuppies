// Start and length in milliseconds, including a little silence at each cut.
// Vite fingerprints the whole file so the recording and offsets update together.
export const soundFile=new URL('./table-sounds.mp3',import.meta.url).href
export const clips={
 draw:[71,338],
 play:[449,350],
 fuse:[839,1065],
 defuse:[1945,788],
 blast:[2773,1200],
 implode:[4012,811],
 zombie:[4863,876],
 revive:[5779,1205],
 nope:[7025,527],
 counter:[7592,545],
 attack:[8177,697],
 reverse:[8913,729],
 skip:[9682,682],
 shuffle:[10404,1093],
 see:[11537,930],
 alter:[12507,1005],
 flip:[13552,683],
 snatch:[14275,540],
 bark:[14854,368],
 pair:[15263,646],
 god:[15949,1565],
 devil:[17554,1357],
 twins:[18951,615],
 boost:[19606,808],
 bat:[20454,907],
 dig:[21401,1299],
 turn:[22740,585],
 victory:[23365,2125],
} as const
export type Sound=keyof typeof clips
