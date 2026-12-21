# Kunskapsbas – vad appen bygger på

Den här filen beskriver vilken fakta varje mätvärde och varje feedback-text i appen vilar på.
Allt är märkt med en av tre evidensnivåer:

| Märkning | Betydelse |
|---|---|
| **Forskning** | Stöds av publicerade studier (källor nedan). Observera att dartforskningen är liten – oftast 4–16 försökspersoner per studie. |
| **Fysik** | Följer direkt av mekanik (kastbana). Exakt i sig, men indata från kameran är uppskattningar. |
| **Tränarpraxis** | Bred samsyn bland tränare och spelare, men inte vetenskapligt prövat. Appen säger alltid när det gäller. |

---

## 1. Grundprincipen: det finns inget enda "perfekt" kast – men det finns *ditt* bästa kast

**Forskning.** Studier av elitspelare visar att duktiga spelare *inte* kastar likadant. Nasu m.fl. (2014) fann att
experter använde två olika strategier – vissa minskar variationen i release-tidpunkten, andra formar handens bana så
att små tidsfel inte spelar någon roll – och att båda strategierna gav lika träffsäkra kast. Tran m.fl. (2019) bekräftade
samma två strategier hos 8 tävlingsspelare. Chen m.fl. (2026) avvisar därför en enda "idealform" och jämför i stället
varje kast med spelarens egna bästa kast (z-poäng mot de 30 bästa kasten).

**Konsekvens för appen:** Den viktigaste återkopplingen är *hur mycket du avviker från dig själv*. Appen bygger upp en
referens av dina egna kast och visar avvikelser i standardavvikelser (z):

- |z| ≤ 1 → inom ditt normala
- 1 < |z| ≤ 2 → lätt avvikelse
- |z| > 2 → tydlig avvikelse

(samma nivåer som Chen m.fl. 2026). Innan referensen finns (färre än 6 kast) används försiktiga startvärden.

**Forskning.** Nasu m.fl. (2014): *"Dart throwing movements are too fast to make corrections based on proprioceptive
information."* Kastet hinner inte korrigeras medan det pågår – det måste vara inlärt och planerat i förväg. Det är
därför upprepbarhet är så central.

## 2. Release – det som faktiskt bestämmer var pilen landar

**Fysik.** När pilen har lämnat handen bestäms banan helt av releasehöjd, avstånd till tavlan, utgångsvinkel och
hastighet (luftmotståndet är litet för en tung pil på 2,37 m och försummas). Höjden där pilen träffar tavlan:

```
y = h + x·tan(α) − g·x² / (2·v²·cos²(α))
```

Med typiska värden (release ca 1,8 m upp, ca 2,0 m från tavlan, utgångsvinkel 12–18° och den hastighet som då krävs för att träffa T20, ca 6–7 m/s) ger det ungefär:

- **1° ändrad utgångsvinkel → ca 3 cm högre/lägre träff**
- **5 % ändrad hastighet → ca 5–7 cm**
- **1 cm ändrad releasehöjd → ca 1 cm**

Appen räknar ut dessa känsligheter för *dina* uppmätta värden och översätter spridningen i varje runda till
ungefärliga centimeter på tavlan. Så ser du vilken variation som kostar mest.

Notera: Ett tredubbelfält är 8 mm brett och bullseye (50) har 12,7 mm diameter – millimeter räknas.

**Forskning (release-definition).** Chen m.fl. (2026) definierar release som ögonblicket med högst handhastighet. Appen
gör likadant. Proffsens handhastighet vid release låg där på ca 5,2–5,9 m/s (4 proffs, Kinect-mätning).

**Forskning (tidsfönster).** Tran m.fl. (2019) fann att högre release-hastighet och snabbare handledsrörelse hängde ihop
med ett *längre tidsfönster* där en release fortfarande ger träff – kastet blir mer förlåtande. Smeets m.fl. (2002)
argumenterade att erfarna spelare kastar på ett sätt som minskar känsligheten för tidsfel. Appen uppskattar därför din
**tidskänslighet**: hur många cm träffen skulle flytta sig om du släppte pilen 10 ms tidigare eller senare. Lägre = mer
förlåtande kast.

## 3. Armbågen

**Forskning + tränarpraxis.** Chen m.fl. (2026) observerade att armbågen hos proffsen *"remains relatively stable
during the back swing phase"* och rör sig först i framåtsvingen. Att armbågen hålls stilla i uppdraget och fungerar som
gångjärn är också en av de mest spridda tränarprinciperna. Att armbågen lyfter *efter* release, i följ-igenom, är normalt.

Appen mäter:
- armbågens förflyttning från sikte till release (cm),
- armbågslyft efter release (cm, information),
- armbågsvinkeln i sikte, längst bak i uppdraget, vid release och i följ-igenom.

## 4. Kropp och huvud

**Forskning.** Chen m.fl. (2026) mätte bålens stabilitet (genomsnittlig förflyttning per bildruta, ±5 bildrutor runt
release). Proffsen låg på 1,25–2,92 mm, icke-proffsen på 4,28–7,65 mm. Appen räknar samma mått, men med en vanlig
mobilkamera i 2D blir det brusigare än med Kinect. Därför jämför appen främst mot *din egen* nivå.

**Tränarpraxis.** Huvudet ska vara stilla och endast armen röra sig.

## 5. Rytm

**Forskning + tränarpraxis.** Eftersom kastet inte kan korrigeras under rörelsen (Nasu m.fl. 2014) är en upprepbar rytm
grunden för upprepbar release. Appen mäter sikttid, uppdragstid och accelerationstid.

## 6. Hur du ska använda feedbacken – uppmärksamhetsfokus

**Forskning (viktigt!).** Lohse, Sherwood & Healy (2010) visade i ett dartexperiment att *extern* fokus (på
tavlan/pilens bana) gav bättre träffsäkerhet, kortare förberedelsetid och lägre muskelaktivitet än *intern* fokus (på
armens rörelse). Hitchcock & Sherwood (2018) fann liknande mönster.

**Konsekvens för appen:** Analysera tekniken *mellan* rundorna – men när du står vid linjen och kastar, fokusera på
målet. Därför filmar du rundan och analyserar videon efteråt.

## 7. Träffbild – koppla tekniken till resultatet

Du klickar ut var varje pil satt. Det ger tre saker:

1. **Förklaring per runda (Fysik).** Om en pil sitter klart högre eller lägre än de andra (≥ 2,5 cm) letar appen
   efter den release-parameter (vinkel, fart, höjd) som avvek åt samma håll, och anger hur mycket den ensam borde
   flytta träffen enligt kastbaneformeln. Sidled kan inte förklaras med en sidokamera.
2. **Referens = dina bästa kast (Forskning).** Med minst 10 markerade kast jämförs nya kast med den bästa hälften
   (närmast målet) i stället för alla kast. Samma idé som Chen m.fl. (2026), som jämför med spelarens bästa kast.
3. **Samband i din historik (Dina data).** Med minst 8 markerade kast räknas korrelationen (r) mellan varje mätvärde
   och träffens höjd/avstånd till målet. Samband med |r| ≥ 0,4 visas. Samband för vinkel, fart och höjd som går åt
   det håll fysiken förutsäger märks *Fysik*; övriga märks *Dina data* – de är samband, inte bevisade orsaker.

## 8. Uppskattning av skala och mått

- **Kroppsproportioner:** Lår (höft–knä) ≈ 0,245 × kroppslängd och underben (knä–fotled) ≈ 0,246 × kroppslängd
  (Drillis & Contini 1966). Appen använder benens längd i bilden tillsammans med din längd för att räkna om pixlar till
  cm. Felmarginal ungefär ±5 %.
- **Tavlan:** Bullseyes mitt 1,73 m över golvet. Kastavstånd 2,37 m (stålspets, WDF/PDC) eller 2,44 m (soft-tip).

## 9. Begränsningar – ärligt

- En sidokamera ser bara höjdled och djup. Sidled (vänster/höger på tavlan) kräver en kamera framifrån eller på tavlan.
- En vanlig mobilvideo har 30 eller 60 bilder/s. Release tar några millisekunder, så vinkel och
  hastighet vid release är *uppskattningar* (60 bilder/s är klart bättre än 30). Med 30 bilder/s är utgångsvinkeln osäker med flera grader per kast.
  Medelvärden över många kast är betydligt säkrare än enskilda kast.
- Appen mäter handleden, inte pilen. Handledens bana är en approximation av pilens.
- Skelettmodellen (MediaPipe Pose) är tränad på vanliga människor och kan ibland blanda ihop höger/vänster sida från
  sidan. Appen försöker följa rätt arm, men kontrollera bilderna.
- Startgränserna innan du har en egen referens är förnuftiga uppskattningar (tränarpraxis), inte forskningsvärden.

---

## Källor

1. **Nasu D, Matsuo T, Kadota K (2014).** Two Types of Motor Strategy for Accurate Dart Throwing. *PLoS ONE* 9(2):
   e88536. doi:10.1371/journal.pone.0088536 – 8 experter + 8 nybörjare, 480 Hz rörelseanalys.
2. **Tran BN, Yano S, Kondo T (2019).** Coordination of human movements resulting in motor strategies exploited by
   skilled players during a throwing task. *PLoS ONE* 14(10): e0223837. doi:10.1371/journal.pone.0223837 – 8 experter,
   200 Hz.
3. **Smeets JBJ, Frens MA, Brenner E (2002).** Throwing darts: timing is not the limiting factor. *Experimental Brain
   Research* 144: 268–274. doi:10.1007/s00221-002-1072-2 – 4 försökspersoner.
4. **Chen Z, He D, Fang J m.fl. (2026).** Toward Personalized Darts Training: A Data-Driven Framework Based on
   Skeleton-Based Biomechanical Analysis and Motion Modeling. *arXiv:2604.01130* (preprint, ej referentgranskad) –
   7 spelare, 2 396 kast, Kinect.
5. **Lohse KR, Sherwood DE, Healy AF (2010).** How changing the focus of attention affects performance, kinematics,
   and electromyography in dart throwing. *Human Movement Science* 29(4): 542–555.
6. **Hitchcock DR, Sherwood DE (2018).** Effects of changing the focus of attention on accuracy, acceleration, and
   electromyography in dart throwing. *International Journal of Exercise Science* 11(1).
7. **Kudo K, Tsutsui S, Ishikura T, Ito T, Yamamoto Y (2000).** Compensatory coordination of release parameters in a
   throwing task. *Journal of Motor Behavior* 32(4): 337–345.
8. **Drillis R, Contini R (1966).** Body segment parameters. Report 1166-03, New York University. (Standardtabell för
   kroppssegmentens längd som andel av kroppslängden.)
9. **World Darts Federation – Playing Rules** (mått för tavla och kastlinje).
