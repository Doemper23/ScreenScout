# MoziScanner – budapesti moziműsor-, watchlist- és jegyárfigyelő

Ez a repó a brief első, **tesztelhető szelete**:

| Mappa | Tartalom | Állapot |
|---|---|---|
| `app/index.html` | Mobil-első, sötét módú kliens (HU/EN). Az `app/data/showtimes.json`-t olvassa; ahol egy mozinál nincs adat, ott ezt jelzi, kitalált műsort nem tölt fel. | Működik, **valós adattal** (5 / 14 mozi) |
| `app/data/showtimes.json` | A scraperek kimenete: vetítések + mozinkénti státusz (`ok` / `structure_changed` / `error` / `disabled`), utolsó futás. | Generált, ne szerkeszd |
| `backend/src/scrapers/` | Közös adapterkeret (`core.js`, `http.js`) és mozinkénti adapterek; `registry.js` a 14 mozi listája. | Lásd `docs/sources.md` |
| `backend/src/titleParser.js` | Film-azonosítás 1. lépés: nyelv- és formátumjelzők kinyerése a nyers címből + TMDB-egyeztetés. | Működik |
| `backend/scripts/scrape.js` | Lefuttatja az összes adaptert, és kiírja a JSON-t (csak akkor ír, ha az adat változott). | Működik |
| `backend/test/` | Tesztek, valós fixture-ökkel (`backend/test/fixtures/`). | `cd backend && npm test` |
| `backend/db/schema.sql` | PostgreSQL séma. | Séma, nincs migrációs eszköz |
| `.github/workflows/scrape.yml` | Ütemezés: kedd/szerda 14–20 UTC óránként, egyébként napi 3×; változáskor commitolja a JSON-t. | Az alapértelmezett ágon fut |
| `docs/sources.md` | Mozinkénti forrás, robots.txt, felhasználási feltételek, döntés. | |

## Mozik állapota (2026-11-30)
- **Működik:** Cinema MOM, ETELE Cinema, GOBUDA Mozi, Uránia, Cirko-Gejzír.
- **Szándékosan nincs scraper (feltételek tiltják, írásbeli engedély kell):** Cinema City Arena/WestEnd/Allee; Puskin, Művész, Toldi, Tabán, Kino Cafe (Budapest Film Zrt.).
- **Nincs forrás:** Bem Mozi.
- A Mom Park mozi már nem Cinema City, hanem önálló Cinema MOM.

## Ami még nincs meg (szándékosan nem színlelem)
- A fenti 9 mozi adata. Jegyárat a scraper a mozik árlap-/GYIK-oldaláról keresi automatikusan (teljes árú jegy; részletek: `docs/sources.md`); ahol nincs találat, az app „nincs adat”-ot mutat.
- Film-összepárosítás TMDB nélkül: tisztított magyar cím, eredeti/angol cím (+év) és IMDb-azonosító alapján. Adatlap (plakát, hossz, korhatár, forgalmazó, formátumok) a mozik oldaláról; a forgalmazót csak az Uránia és a Cirko közli, máshol „nincs adat”. Részletek: `docs/sources.md`.
- Helyalapú keresés: irányítószám (OSM-körzetközéppont) vagy GPS, légvonalbeli távolság. Push-értesítés, natív build, bejelentkezés, fizetés: az app ezeket nem valósítja meg; a Pro/belépés gombok „demó”-ként vannak jelölve.

## Javasolt stack a brief 6.1 pontjához
- Mobil: **React Native (Expo)**; a jelenlegi kliens logikája (szűrők, státuszok, árszámítás) közvetlenül portolható.
- Backend: **Node/TypeScript + PostgreSQL + Redis**, scraperek mozinként adapterként (Playwright a JS-renderelt oldalakhoz, HTTP+cheerio a többihez), ütemezés kedd/szerda sűrítve + napi többszöri inkrementális futás, `scrape_run.status = structure_changed` esetén riasztás.
- Push: FCM (Android) + APNs (iOS), Expo Notifications vagy közvetlen; a szabálymotor a `watchlist_item.rules` alapján fut vetítés-diff után.

## Élesítés
- **Név:** az app neve MoziScanner (korábban ScreenScout). Szándékosan nem változott: a GitHub-repó neve, a `screenscout.domapp.link` domain, a Cloudflare-projekt (`screenscout-live`), a `wrangler.jsonc`, a jelszavas kapu app-kulcsa és a böngészőben tárolt `screenscout.v2` kulcs (különben elveszne a mentett figyelőlista). Ezek átnevezése külön, kézi lépés.
- Élő cím: **https://screenscout.domapp.link** (a domapp.link indítólapjáról is elérhető).
- Cloudflare Pages, `screenscout-live` projekt, GitHub-hoz kötve: az alapértelmezett ág (`claude/sweet-wright-g9em9a`) minden commitja automatikusan élesedik, kimeneti mappa: `app/`, nincs build-parancs. Így a scraper `showtimes.json`-commitjai is 1–2 percen belül kint vannak.
- A `wrangler.jsonc` (Workers-változat) jelenleg nincs használatban; a Pages figyelmen kívül hagyja.
- **Jelszavas kapu:** `functions/_middleware.js` (közös a domapp.link appjaival; forrás: `Doemper23/domapp`, `gate/_middleware.js`). Csak jelszó; a Supabase `public.app_gates` táblájában (app kulcs: `screenscout`), a domapp.link admin menüjében állítható.

## Futtatás
- App: a `app/` mappát szolgáld ki HTTP-n (pl. `cd app && python3 -m http.server`), mert a `data/showtimes.json`-t `fetch`-sel tölti be; fájlként megnyitva hibaüzenetet ad.
- Tesztek: `cd backend && npm test` (hálózat nélkül, fixture-ökkel).
- Scraper: `node backend/scripts/scrape.js` (Node 22+). Proxy mögött: `NODE_USE_ENV_PROXY=1 NODE_EXTRA_CA_CERTS=<ca-bundle> node backend/scripts/scrape.js`.
- A `lastRunAt` mező azt az utolsó futást jelöli, amely az adatot módosította; változatlan adatnál a fájl nem íródik újra (nincs zajos commit).
