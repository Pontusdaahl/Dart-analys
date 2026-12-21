# Dart-analys (prototyp)

En webbapp för mobilen: ladda upp en video av din runda filmad från sidan, klicka ut var pilarna satt, så analyseras
varje kast med skelettspårning och kopplas till träffbilden. Allt körs i telefonens webbläsare – ingen video lämnar telefonen.

## Så funkar det

1. Ställ mobilen på stativ **rakt från sidan**, 2,5–3 m bort, i axelhöjd, så att hela kroppen syns.
2. Filma när du kastar en runda (t.ex. 3 pilar). Gärna 60 bilder/s.
3. Öppna appen → **Välj eller filma video**.
4. **Klicka ut var pilarna satt** på darttavlan, i kastordning (tryck nära → tavlan zoomar → tryck exakt).
5. Analysen startar automatiskt och går igenom videon bild för bild. Därefter visas resultatet: teknik per kast,
   träffbild och vad som förklarar skillnaderna.

Historiken sparas i telefonen, så samband mellan teknik och träff blir tydligare ju fler videor du analyserar.
Lägg till `?debug=1` i adressen för att se rådata (fart, skala, avvisade kast) under analysen.

**Länk:** https://pontusdaahl.github.io/Dart-analys/

Ingen video? Tryck **▶ Prova demo** – en simulerad spelare kastar 3 pilar (`demo/`, skapas med `node tools/make-demo-pose.mjs && python3 tools/render-demo.py`). I demon kommer skelettet från simuleringen, inte från MediaPipe.

## Vad mäts

- **Release:** utgångsvinkel, handledsfart, releasehöjd, hur långt fram, tidskänslighet
- **Armbåge:** rörelse före release, vinklar i sikte/längst bak/release/följ-igenom, överarmens vinkel, lyft efter release
- **Rytm:** sikttid, uppdragstid, accelerationstid
- **Kropp:** huvudrörelse, bålens stabilitet, ändrad framåtlutning

Release-variationen räknas om till **centimeter på tavlan** med kastbanefysik. Efter 6 kast jämförs varje kast med
**ditt eget** snitt (z-poäng), eftersom forskningen visar att det inte finns ett enda idealkast. När du har markerat
träffar för minst 10 kast jämförs du i stället med **dina bästa kast** (närmast målet), och appen letar samband mellan
teknik och var pilen landar.

Allt som appen säger är märkt *Forskning*, *Fysik* eller *Tränarpraxis* med källa.
Se **[docs/KUNSKAPSBAS.md](docs/KUNSKAPSBAS.md)** för underlaget och begränsningarna.

## Teknik

- Ren HTML/CSS/JavaScript (ES-moduler), inget byggsteg.
- [MediaPipe Pose Landmarker](https://ai.google.dev/edge/mediapipe/solutions/vision/pose_landmarker) i webbläsaren (WASM/WebGL).
- `js/analysis/` – kastdetektering, mätvärden, fysik och feedback (fristående, testbart i Node).
- `js/ui/` – ritning och resultatvyer.
- `tests/` – en simulerad dartspelare för att testa analysen: `npm test`.

## Köra lokalt

Kameran kräver HTTPS (eller `localhost`):

```bash
python3 -m http.server 8000
```

Öppna sedan `http://localhost:8000` i datorn. För mobilen behövs en HTTPS-adress, t.ex. GitHub Pages.

## Publicera en ändring

Kör `node tools/bump-version.mjs` före commit, så att webbläsare inte blandar gamla och nya filer ur cachen.

## Framtid

- Kamera nr 2 mot tavlan – träffar registreras automatiskt i stället för att klickas ut.
- Välja egna referenskast.
- Högre bildfrekvens / slow motion-video för säkrare release-värden.
