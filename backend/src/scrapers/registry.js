// One entry per cinema the app knows. `adapter` is set only where the source was checked
// (robots.txt + terms, see docs/sources.md). Cinemas without an adapter are NOT scraped;
// their status is reported as "disabled" with the reason.

import * as etele from './etele.js';
import * as gobuda from './gobuda.js';
import * as mom from './mom.js';
import * as urania from './urania.js';
import * as cirko from './cirko.js';

const BLOCK_CC = 'A cinemacity.hu felhasználási feltételei (V. Szerzői jog) írásbeli engedély nélkül tiltják a tartalom reprodukálását és terjesztését; személyes, nem kereskedelmi célú használatot engednek. Írásbeli engedély / partnerszerződés kell.';
const BLOCK_BPF = 'A Budapest Film Zrt. jogi tudnivalói (artmozi.hu, puskinmozi.hu, muveszmozi.hu, toldimozi.hu, tabanartmozi.hu, kinocafemozi.hu) a weboldalak bármilyen felhasználását előzetes írásos hozzájárulás nélkül tiltják. Írásbeli engedély kell.';

export const CINEMAS = [
  { id: 'cc-arena', name: 'Cinema City Arena', website: 'https://www.cinemacity.hu', disabled: 'terms', reason: BLOCK_CC },
  { id: 'cc-westend', name: 'Cinema City WestEnd', website: 'https://www.cinemacity.hu', disabled: 'terms', reason: BLOCK_CC },
  { id: 'cc-allee', name: 'Cinema City Allee', website: 'https://www.cinemacity.hu', disabled: 'terms', reason: BLOCK_CC },
  { id: 'mom', name: 'Cinema MOM (MOM Park)', website: 'https://cinemamom.hu', adapter: mom },
  { id: 'etele', name: 'ETELE Cinema', website: 'https://etelecinema.hu', adapter: etele },
  { id: 'gobuda', name: 'GOBUDA Mozi', website: 'https://gobudamozi.hu', adapter: gobuda },
  { id: 'puskin', name: 'Puskin Art Mozi', website: 'https://puskinmozi.hu', disabled: 'terms', reason: BLOCK_BPF },
  { id: 'muvesz', name: 'Művész Art Mozi', website: 'https://muveszmozi.hu', disabled: 'terms', reason: BLOCK_BPF },
  { id: 'toldi', name: 'Toldi Art Mozi', website: 'https://toldimozi.hu', disabled: 'terms', reason: BLOCK_BPF },
  { id: 'taban', name: 'Tabán Art Mozi', website: 'https://tabanartmozi.hu', disabled: 'terms', reason: BLOCK_BPF },
  { id: 'kino', name: 'Kino Cafe Mozi', website: 'https://kinocafemozi.hu', disabled: 'terms', reason: BLOCK_BPF },
  { id: 'urania', name: 'Uránia Nemzeti Filmszínház', website: 'https://urania-nf.hu', adapter: urania },
  { id: 'bem', name: 'Bem Mozi', website: null, disabled: 'no_source', reason: 'Nem találtam hivatalos weboldalt; a keresési találatok csak Facebook-eseményoldalra utalnak. Közösségi oldalt nem scrapelek.' },
  { id: 'cirko', name: 'Cirko-Gejzír Mozi', website: 'https://www.cirkogejzir.hu', adapter: cirko },
];
