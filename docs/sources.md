# Adatforrások mozinként

Ellenőrzés dátuma: 2026-11-30. Minden állítás a hivatalos oldalak akkori állapotán alapul; a robots.txt-t és a felhasználási feltételeket a scraper futtatása előtt kell újraellenőrizni, ha a mozi oldala változik.

A scraper `MoziScannerBot/0.1` néven jelentkezik, **betartja a robots.txt-t** (`backend/src/scrapers/http.js` maga ellenőrzi, tiltott URL-t nem kér le), hostonként legfeljebb 1 kérés/másodperc.

Jelölések: [Biztos] = általam lekért forrásból igazolt; [Valószínű] = következtetés; **Tiltott/kockázatos** = nincs scraper, kérdés a tulajdonosnak.

## Összefoglaló

| Mozi | Hivatalos oldal | Forrás | Állapot |
|---|---|---|---|
| Cinema City Arena, WestEnd, Allee | www.cinemacity.hu | rejtett JSON-API (működik) | **Tiltott (ÁSZF): nincs scraper** |
| Cinema MOM (Mom Park) | cinemamom.hu | HTML + rendelőoldal | **Működik** |
| ETELE Cinema | etelecinema.hu | JSON-API (api.etelecinema.hu) | **Működik** |
| GOBUDA Mozi | gobudamozi.hu | HTML + rendelőoldal | **Működik** |
| Puskin, Művész, Toldi, Tabán, Kino Cafe | puskinmozi.hu, muveszmozi.hu, toldimozi.hu, tabanartmozi.hu, kinocafemozi.hu (+ artmozi.hu) | HTML (Drupal) | **Tiltott (jogi tudnivalók): nincs scraper** |
| Uránia | urania-nf.hu | HTML filmoldalak | **Működik** |
| Bem Mozi | nincs hivatalos oldal | – | **Nincs forrás** |
| Cirko-Gejzír | www.cirkogejzir.hu | HTML | **Működik** |

Fontos tény: a **Mom Park mozi már nem Cinema City**. A cinemacity.hu „About us” oldala szerint a MOM Park-i mozi már nincs a társaság kezelésében, és a Cinema City API-ja sem listázza (a budapesti listában: Allee, Arena, Campona, Duna Pláza, Mammut, Westend). Újranyitás: Cinema MOM néven, külön üzemeltetővel [Biztos: cinemacity.hu/about-us; cinemamom.hu]. Az app azonosítója ezért `mom` (korábban `cc-mom`).

## Cinema City (Arena, WestEnd, Allee) – NEM scrapelem

- Forrás: `https://www.cinemacity.hu/hu/data-api-service/v1/quickbook/10102/film-events/in-cinema/{cinemaId}/at-date/{YYYY-MM-DD}?attr=&lang=hu_HU` (cinemaId: Arena 1132, Allee 1133, Westend 1137; lista: `.../cinemas/with-event/until/{date}`). Technikailag működik, vetítésenként ad időpontot, termet, nyelvet, formátumot és foglalási linket [Biztos: egy mintakérést lefuttattam].
- robots.txt: csak `/tsr/assets`, `/booking`, `/facebook/...` tiltott; az API-útvonal nem [Biztos].
- Felhasználási feltételek (`/regulations-on-rendering-electronic-services-and-website-terms-of-use`, V. „Szerzői jog és szellemi tulajdonjogok”): a weboldalon bemutatott tartalom „semmilyen formában és módon nem reprodukálható vagy terjeszthető a Cinema City előzetes írásbeli engedélye nélkül”; a Felhasználói tájékoztató személyes, nem kereskedelmi célú használatát engedik [Biztos, szó szerint].
- Értékelés: a MoziScanner egy terjesztett, kereskedelmi célú aggregátor, ezért ez **kockázatos/tiltott**. Nincs adapter, a mozik státusza `disabled`. Teendő: írásbeli engedély vagy partnerszerződés a Cinema City-től (I.T. Magyar Cinema Kft.). Az API-ból egyetlen mintakérést futtattam a vizsgálathoz; fixture-t nem mentettem el belőle, és adatot nem publikálok.

## Cinema MOM (Mom Park) – működik

- Üzemeltető: Pannónia Movie Kft. (azonos szoftver, mint a GOBUDA) [Biztos: adatkezelési tájékoztató].
- robots.txt: `User-Agent: * / Disallow: /cache/` [Biztos].
- Feltételek: házirend, fizetési és adatkezelési tájékoztató átnézve; adatgyűjtést/scrape-elést nem tiltanak [Biztos: kulcsszavas átnézés + szemrevételezés]. Külön „Felhasználási feltételek” oldal nincs.
- Forrás: `/` (napi fülek `data-date`, filmdobozok, `jegyrendeles/<id>` linkek), majd vetítésenként `/jegyrendeles/<id>` (nyelv, terem, formátum, jegyárak). A rendelőoldal tartalma az azonosítóhoz állandó, ezért `backend/cache/pannonia-orders.json` gyorsítótárba kerül; futásonként csak az új vetítések oldalát kérjük le. A rendelés nem indul el (csak GET).
- Jegyár: a rendelőoldalról, valós, vetítésenként (teljes/kedvezményes + online kényelmi díj). Az ár a 2026.12.10-től érvényes lista szerint is megjelenik, ha az adott vetítésre az vonatkozik (`validFrom`).
- Nyelv: „Magyar nyelvű” → HU, „Szinkronizált” → DUB, „Feliratos (angol hang)” / „Eredeti nyelvű, felirat nélkül” → OV. Formátum: csak a kiírt (`INFINITY VISION`, `3D`).

## ETELE Cinema – működik

- Az oldal Nuxt SPA; a frontend a `https://api.etelecinema.hu/api/v1/screenings` végpontot hívja (az oldal JS-csomagjából: `apiBase`, `/screenings`) [Biztos]. Egy kérés az összes vetítést adja (kb. 9,5 MB, múltbeli is), a szűrés kliensoldali.
- robots.txt (mindkét host): `User-agent: *` → `Allow: /`; `Content-Signal: search=yes, ai-train=no, use=reference`. Több AI-tanító bot (ClaudeBot, GPTBot…) névre szólóan tiltott; a MoziScannerBot nem ilyen, nem tanít modellt, és az adat nem kerül AI-tanításra. [Biztos] A tiltott bot-listát ettől függetlenül jelzem: ha az üzemeltető ezt kifejezetten nem szeretné, ennél a mozinál kikapcsolható.
- Feltételek: ÁSZF, adatkezelési tájékoztató (az API `/content-pages` végpontján) átnézve; scrape-tilalmat nem találtam [Biztos: kulcsszavas átnézés].
- Mezők: `print_type` (2D/3D; az `IV 2D`/`IV 3D` jelentése nem ismert, ezért nem alakítom formátummá, csak az `extra.printType` őrzi), `speaking_type` (`DUB`/`ORG`), `language`, `subtitles`, terem. Nyelv: `DUB`+`HU` → DUB; `ORG`+HU → HU; `ORG`+más nyelv → OV.
- Foglalási URL: `https://etelecinema.hu/jegyvasarlas/<screening-id>`. Ezt a SPA útvonaltáblájából (`jegyvasarlas/:screening()`) vettem [Valószínű]; **nem kértem le**, mert a robots.txt tiltja a `/jegyvasarlas/` útvonalat a crawlereknek (felhasználónak linkelni szabad).
- Jegyár: az API nem tartalmaz árat. A mozi saját árlistája (3 500 Ft teljes ár online, 2026.09.17-től) csak keresési kivonatból ismert, ezért **nincs ár** [Feltételezés → nem használom].

## GOBUDA Mozi – működik

Azonos a Cinema MOM leírásával (cím: Bécsi út 154., 1032; a JSON-LD-ben szerepel [Biztos]). robots.txt: `Disallow: /cache/`. Jegyárlista: gobudamozi.hu/jegyarak (a rendelőoldalon vetítésenként is megvan; az utóbbit használom).

## Uránia Nemzeti Filmszínház – működik

- robots.txt: `*` csak a `/naptar?` útvonalat tiltja; több SEO/AI-bot (köztük ClaudeBot) névre szólóan tiltott a túlterhelés miatt. A MoziScannerBot nem ezek közül való, és futásonként csak ~35 kérést küld 1 kérés/mp sebességgel; ha az üzemeltető ezt is zavarónak találja, kérdés neki. [Biztos]
- Feltételek: nem találtam felhasználási feltételeket, amelyek tiltanák [Biztos: átnézve a `/kozerdeku-adatok`, `/hazirend` linkek nélkül; a `/hazirend` tartalmát nem olvastam át, ezt [Feltételezés]-ként jelzem].
- Forrás: `/musoron` (filmlinkek), majd `/film/<slug>`: vetítések „Ma 19:30 - Csortos terem”, „Holnap …”, „2026. 12. 06. Vasárnap 18:00 - Díszterem” alakban, a `urania.jegy.hu` foglalási linkkel (a jegy.hu oldalát nem kérem le).
- Nyelv a film adatlapon: „francia nyelven, magyar felirattal” → OV, „magyar nyelven” → HU; ha nincs kiírva, `null`.
- Jegyár: nincs a vetítésnél; a `/jegyek` oldal árait nem töltöm be (nem ellenőrzött, nem vetítés-szintű) → nincs ár.

## Cirko-Gejzír – működik

- A www.cirkogejzir.hu `robots.txt` nem létezik (a szerver a műsoroldalt adja vissza 200-zal; a parser ezt „nincs robots.txt”-ként kezeli) [Biztos]. Az oldal HTML-megjegyzése szerint „ideiglenes nyitó oldal”, ezért a szerkezet gyakran változhat.
- Feltételek: adatkezelés/jegyinfó oldal átnézve, tilalmat nem találtam [Biztos]. Kódolás: ISO-8859-2.
- Forrás: `/`, napi `div#YYYY-MM-DD_n` panelek; vetítésenként idő, cím, leírás (a nyelv a leírásból: „eredeti nyelven, magyar felirattal” → OV, „magyar nyelven” → HU, különben `null`), foglalási link `/foglalas/?id=<id>`. Terem és ár nincs megadva.

## Puskin, Művész, Toldi, Tabán, Kino Cafe (Budapest Film Zrt.) – NEM scrapelem

- Közös üzemeltető és CMS (Drupal). A robots.txt nem tiltja a műsoroldalakat.
- Jogi tudnivalók (`/jogi-tudnivalok`, „Szerzői jogok”): a weboldalak „bármilyen módon való felhasználása kizárólag a BUDAPEST FILM Zrt. előzetes, írásos hozzájárulásával, vagy külön felhasználói szerződéssel történhet”, hozzájárulás nélkül „tilos a weboldalak akár egészének, akár részének bármilyen felhasználása” [Biztos, szó szerint].
- Értékelés: **tiltott**. Nincs adapter; státusz `disabled`. Teendő: írásbeli hozzájárulás a Budapest Film Zrt.-től.
- A Tabán oldala: tabanartmozi.hu (a jogi szövegben szerepel) [Biztos]; az artmozi.hu közös oldal.

## Bem Mozi – nincs forrás

Nem találtam hivatalos weboldalt; a keresési találatok csak Facebook-eseményoldalra utalnak. Közösségi oldalt nem scrapelek. Ha van hivatalos weboldal vagy feed, írd meg.

## Jegyárak: automatikus keresés (teljes árú jegy)

A scraper minden futáskor újra beolvassa a mozik árlap- és GYIK-oldalát (`backend/src/scrapers/prices.js`), nem fix számokat tárol. Szabály: mindig a **teljes árú** jegy ára; ha az oldal nem nevez meg „teljes árú” jegyet, de egyetlen rendes árat igen (pl. „Alapár”, „normál mozijegy”), az szerepel (`rule: "only"`, az app jelzi). Ha nincs találat, nincs ár; becslés soha. Ha két oldal eltér, az árlap-oldal értéke szerepel, az eltérés a `conflicts` mezőben és az appban is látszik. A jövőbeli, dátumhoz kötött árváltozás az `upcoming` mezőben van; érvénybe lépésekor automatikusan átvált.

| Mozi | Oldalak | Eredmény (2026-12-01) |
|---|---|---|
| ETELE | GYIK (`api.etelecinema.hu/api/v1/faq`, „Mennyibe kerül egy mozijegy?”) | Teljes árú 3 500 Ft (2026.09.17-től), KIDS-terem 3 200 Ft, Premium 12 990 Ft. Kids Room terem → 3 200; 11–12. terem → Premium (a GYIK ezeket nevezi meg); a többi „Premium” székes terem (13, 16–19) ára nincs megadva → **nincs ár**. |
| GOBUDA | `/jegyarak` + vetítésenként a rendelőoldal | Vetítésenként a rendelőoldal „Teljes árú jegy” ára (a 2026.12.10-től érvényes lista a megfelelő vetítésekre automatikusan). Online kényelmi díj külön van jelölve. |
| Cinema MOM | `/jegyarak` + rendelőoldal | Ugyanígy. |
| Uránia | `/jegyek`, `/gyik` | Teljes árú 3 100 Ft (`/jegyek`). **Ellentmondás:** a GYIK 2 800 Ft-ot ír („normál mozijegy”); az árlap-oldal szerepel, az eltérést az app jelzi. A Met Opera / NT Live / Royal Ballet / Exhibition on Screen vetítések külön árlistásak → nincs ár. |
| Cirko-Gejzír | `/jegyinfo/` | „Alapár” 3 500 Ft (`only` szabály). Hétfő–kedd kedvezményes nap 2 500 Ft (ünnepnap/rendezvény kivételével): megjegyzésként szerepel, nem a főár. |

Nem ár-adat, ezért nem használom: az ETELE akciós oldalai (Csütörtöki felező, Black Friday), az Uránia csoportos és sorozat-kedvezményei.
Cinema City és a Budapest Film mozijai: nincs scraper, így ár sincs.

## Film-adatlap (plakát, hossz, korhatár, forgalmazó)

Az adatlap a mozik saját oldaláról jön (`backend/src/films.js` + adapterek), TMDB nélkül. Mezőnként tároljuk, melyik mozi adta; ha két mozi eltér, mindkét érték megmarad (`conflicts`), nem átlagolunk.

| Mozi | Forrás | Plakát | Hossz | Korhatár | Forgalmazó | Egyéb |
|---|---|---|---|---|---|---|
| ETELE | a vetítés-feed `movie` objektuma (nincs külön kérés) | igen (`poster_url`) | igen | igen | **nem közli** | angol cím, rendező, magyar bemutató dátuma (nem gyártási év) |
| GOBUDA, MOM | `/film/<slug>` filmoldal (filmenként 1 kérés, 3 napos cache) | igen (540×800) | igen | igen (szöveg) | **nem közli** | eredeti cím + év, rendező |
| Uránia | a már lekért `/film/<slug>` oldal | **nem**: csak fekvő filmkép | igen | igen (ikon) | igen | eredeti cím, rendező |
| Cirko-Gejzír | `/filmek/<slug>/<id>/` (filmenként 1 kérés, 3 napos cache) | **nem**: csak fekvő filmkép | igen | igen (ikon) | igen | eredeti cím, év, IMDb-azonosító |

- A filmképet (still) az app külön jelöli, nem nevezi plakátnak.
- A képeket a mozik szerveréről töltjük be (nem másoljuk), `referrerpolicy="no-referrer"`-rel. [Feltételezés] A plakátok a forgalmazók promóciós anyagai; nyilvános indulás előtt ezt jogilag is érdemes tisztázni.
- Film-összevonás: azonos tisztított magyar cím, azonos eredeti/angol cím (ha a gyártási évek ismertek, legfeljebb 1 év eltéréssel), vagy azonos IMDb-azonosító.

## Helyadat (irányítószám, GPS)

- `app/data/geo.json`, egyszer generálva: `node backend/scripts/build-geo.js <GeoNames HU.txt>`.
- Irányítószám-lista: GeoNames (CC BY 4.0). A GeoNames koordinátái Budapestre használhatatlanok (mind a 161 kód ugyanarra a városközponti pontra mutat), ezért a koordináta az OpenStreetMap irányítószám-körzetének középpontja (Nominatim, © OpenStreetMap közreműködői, ODbL 1.0). 161/161 kód megvan (2026-12-06).
- Mozik koordinátái: OSM-objektum név alapján, kerület-ellenőrzéssel. 11/14 találat; a három Cinema City-t az OSM-keresés nem adta vissza (adatuk úgysincs).
- A Kino Cafe OSM-pontja a Ditrói Mór utca 1. sarkán van, az app címe Szent István körút 16.: saroképület, a távolságot érdemben nem befolyásolja [Valószínű].
- A távolság **légvonalbeli**, nem útvonal. Az irányítószám és a GPS-pozíció a böngészőben marad; az irányítószám a helyi tárolóba mentődik, a GPS-pozíció nem.

## Amit nem tudtam megerősíteni

- Az ETELE `IV 2D`/`IV 3D` formátum jelentése.
- Az ETELE foglalási deep link élő működése (a robots.txt miatt nem kértem le).
- Az Uránia `/hazirend` tartalma; hogy az ETELE többi „Premium” székes termének (13, 16–19) mi az ára.
- Az Uránia teljes ára: `/jegyek` 3 100 Ft, GYIK 2 800 Ft; nem tudom, melyik frissebb.
- Forgalmazó az ETELE és a Pannónia-mozik (GOBUDA, MOM) filmjeinél: az oldalaik nem közlik; ahol csak ők vetítik a filmet, „nincs adat”.
