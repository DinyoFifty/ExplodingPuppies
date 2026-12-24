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

// Menu audio stays separate so returning to a match only needs table sounds.
// Key by the displayed breed, including when a room skips an occupied pup.
export const menuFile=new URL('./menu-sounds.mp3',import.meta.url).href
export const menuClips={
 Corgi:[58,386],
 Husky:[486,859],
 'Golden Retriever':[1387,688],
 Pug:[2117,617],
 Samoyed:[2776,615],
 Dalmatian:[3433,755],
 Dachshund:[4229,321],
 Schnauzer:[4592,539],
 Beagle:[5173,806],
 'West Highland Terrier':[6021,359],
 'Shiba Inu':[6422,280],
 'French Bulldog':[6745,716],
 revive:[7502,790],
 implode:[8335,586],
 streak:[8962,551],
 good:[9555,766],
 bark:[10363,589],
 curse:[10994,733],
 extraPuppies:[11769,536],
 reverse2:[12347,699],
 takeOver:[13088,495],
 archaeology:[13624,730],
 flip4:[14397,618],
 hipBat:[15057,724],
 plusPlus:[15823,668],
 twins:[16533,560],
 all:[17135,597],
 dice:[17774,706],
 meter:[18522,377],
 combos:[18940,388],
 quick:[19370,501],
 untimed:[19914,612],
 full:[20568,503],
} as const
export type MenuSound=keyof typeof menuClips
export function isMenuSound(key:string):key is MenuSound{
 return Object.hasOwn(menuClips,key)
}
