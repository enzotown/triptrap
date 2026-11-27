# Trip Trap Träd

Dra ut en planka i taget ur Kottens torn. Tornet står så länge tyngdpunkten ligger över
plankorna under — tar barnet bort en planka som bär för mycket rasar allt, Kotten skrattar och
tornet byggs upp igen. Sex plankor i korgen ger en stjärna.

- Ålder: 4–7 år. Ingen text att läsa, stor yta, pekhjälp efter sju sekunders tvekan.
- Tränar: rumsuppfattning, balans/tyngdpunkt (orsak–verkan), finmotorik.
- Ingen förlust: ett ras kostar ingenting och ger till och med en planka till korgen.
- Teknik: en `index.html` + `app.js`, allt ritat i canvas, ljud via WebAudio, röst via
  inspelade mp3-filer (Shipholm TTS), service worker för offline. Inga beroenden, inget byggsteg.
- Live: https://triptrap.shipholm.dev/

## Filer

| Fil | Innehåll |
| --- | --- |
| `index.html` | skalet, manifest, service worker |
| `app.js` | spelet (torn, balansmodell, ritning, ljud, testkrok `window.__tt`) |
| `kotten.js` | maskoten Kotten, kopierad från `verktyg/kotten/` |
| `larare.html` | lärarsida med Lgr22-koppling |
| `delningsbild.png` | og:image 1200×630 |

## Balansmodellen

För varje nivå `lv` räknas tyngdpunkten för plankorna **ovanför** nivån. Den måste ligga inom
nivåns egna plankor (med lite tolerans) — annars rasar tornet. Det ger de regler barnet känner
igen: sidoplankor och översta lagret går bra, mittplankorna i mittenlägena fäller tornet.