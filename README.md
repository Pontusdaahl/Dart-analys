# Dart-analys (prototyp)

En webbapp för mobilen som filmar dina dartkast från sidan, mäter tekniken med skelettspårning och visar
resultat automatiskt efter varje runda (t.ex. 3 pilar). Allt körs i telefonens webbläsare – ingen video lämnar telefonen.

## Så funkar det

1. Ställ mobilen på stativ **rakt från sidan**, 2,5–3 m bort, i axelhöjd, så att hela kroppen syns.
2. Öppna appen, fyll i kasthand och längd, tryck **Starta kamera**.
3. Kasta. Appen känner själv igen varje kast (sikte → uppdrag → release → följ-igenom).
4. Efter sista pilen i rundan visas resultatet automatiskt (bra att skärmdela till datorn). Nästa runda startar när du kastar igen.

Det går också att välja **Analysera video…** och köra en inspelad video.

Lägg till `?debug=1` i adressen för att se rådata (fart, skala, avvisade kast) i livevyn.

## Vad mäts

- **Release:** utgångsvinkel, handledsfart, releasehöjd, hur långt fram, tidskänslighet
- **Armbåge:** rörelse före release, vinklar i sikte/längst bak/release/följ-igenom, överarmens vinkel, lyft efter release
- **Rytm:** sikttid, uppdragstid, accelerationstid
- **Kropp:** huvudrörelse, bålens stabilitet, ändrad framåtlutning

Release-variationen räknas om till **centimeter på tavlan** med kastbanefysik. Efter 6 kast jämförs varje kast med
**ditt eget** snitt (z-poäng), eftersom forskningen visar att det inte finns ett enda idealkast.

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

## Framtid

- Kamera nr 2 mot tavlan – koppla ihop teknik med var pilen faktiskt landar och hitta *ditt* optimala kast.
- Spara historik mellan sessioner, välja egna referenskast.
- Högre bildfrekvens / slow motion-video för säkrare release-värden.
