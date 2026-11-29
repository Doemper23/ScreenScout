# ScreenScout – budapesti moziműsor-, watchlist- és jegyárfigyelő

Ez a repó a brief első, **tesztelhető szelete**:

| Mappa | Tartalom | Állapot |
|---|---|---|
| `app/index.html` | Mobil-első, sötét módú kliens (HU/EN), önálló fájl. Műsor, szűrők, filmstátuszok, mozi-adatlapok, jegyárak, watchlist, push-szimuláció, Pro-kapu. | Működik, **demóadattal** |
| `backend/src/titleParser.js` | Film-azonosítás 1. lépés: nyelv- és formátumjelzők kinyerése a mozi nyers címéből + TMDB-egyeztetés (bigram-hasonlóság, küszöb alatt kézi review). | Működik, 8 teszt (`cd backend && npm test`) |
| `backend/db/schema.sql` | PostgreSQL séma: mozi, film, vetítés, idősoros jegyár, watchlist, kattintásmérés, scrape-futások, kiemelt slotok. | Séma, nincs migrációs eszköz |

## Ami még nincs meg (szándékosan nem színlelem)
- **Valódi scraperek.** A mozik oldalait nem elemeztem; az app adata generált minta (`SPECS` az `index.html`-ben). A deep-linkek `*.example` címek.
- Natív iOS/Android build, Apple/Google bejelentkezés, FCM/APNs, RevenueCat, Redis: az app ezeket csak szimulálja (profil → fejlesztői demó).
- TMDB-hívás (API-kulcs kell).

## Javasolt stack a brief 6.1 pontjához
- Mobil: **React Native (Expo)**; a jelenlegi kliens logikája (szűrők, státuszok, árszámítás) közvetlenül portolható.
- Backend: **Node/TypeScript + PostgreSQL + Redis**, scraperek mozinként adapterként (Playwright a JS-renderelt oldalakhoz, HTTP+cheerio a többihez), ütemezés kedd/szerda sűrítve + napi többszöri inkrementális futás, `scrape_run.status = structure_changed` esetén riasztás.
- Push: FCM (Android) + APNs (iOS), Expo Notifications vagy közvetlen; a szabálymotor a `watchlist_item.rules` alapján fut vetítés-diff után.

## Futtatás
`app/index.html` böngészőben megnyitható. Tesztek: `cd backend && npm test`.
