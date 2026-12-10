# Budgetkonto

En lille web-app til en fælles budgetkonto. Den viser hver måned, hvad der skal gøres: nye posteringer, ændrede betalinger, overførsler der skal rettes, saldoprognose og årsopgørelse.

Appen indeholder **ingen data**. Den læser og gemmer én JSON-fil i et **privat** GitHub-repo via GitHub API, og tokenet gemmes kun på den enhed, hvor det er indtastet. Uden et gyldigt token viser appen intet.

## Kom i gang

1. Lav et *fine-grained* token på GitHub (Settings → Developer settings → Personal access tokens → Fine-grained tokens):
   - Repository access: **Only select repositories** → data-repoet
   - Permissions → Repository permissions → **Contents**: *Read and write* (den der administrerer) eller *Read-only* (kun visning)
2. Åbn appen, udfyld GitHub-bruger, repo, fil og token, og klik **Test forbindelse**.
3. Vælg hvem du er, og om du administrerer budgettet eller kun skal se.

Tokenet skal indtastes én gang pr. enhed og browser. Brug ikke inkognito til daglig – den glemmer tokenet.

## Den månedlige rutine

Overblik viser **Månedens gennemgang** i fem trin. Arbejd oppefra og ned:

1. **Hent og kategorisér posteringer** – eksportér posteringer som CSV fra Nordea Netbank og træk filen ind under *Importér*. Overlap er ok; dubletter springes over. Posteringer appen ikke kan placere, ligger i *Indbakke*: vælg kategori, skriv evt. en note, og klik **Godkend**.
2. **Faste betalinger** – hver betaling sammenlignes med sidste betaling og budgettet. Forventet ændring: **✓ Set**. Ny fast pris: **Opdatér budget…**.
3. **Variable udgifter** (fx el) – er der brugt mere end budgettet, foreslås et engangsbeløb i næste måned.
4. **Overførsler** – passer en fast overførsel ikke med budgettet, så ret den i netbanken og klik **Registrér nyt beløb…**. *"Hvorfor – og hvordan retter jeg det?"* viser udregningen.
5. **Andet at tjekke** – fx lav saldo, udbetalinger der skal laves, eller en betaling i en uventet måned.

Tal i menuen viser, hvor der er noget at tage stilling til.

## Typiske opgaver

| Situation | Sådan gør du |
|---|---|
| En pris stiger (fx et abonnement) | *Budget* → **Ændr beløb** → nyt beløb fra den måned prisen ændres → ret de faste overførsler, appen viser → **Registrér nyt beløb** |
| En betaling skifter frekvens (fx omlagt lån) | Kortet "…trukket i en uventet måned" → **Er betalingsaftalen ændret?** – eller udgiftens panel → **Ny betalingsaftale…** |
| Der er overført for meget | Appen foreslår en **udbetaling** fra budgetkontoen. Overfør beløbet; ved næste import vælger du **Udbetaling til…** i indbakken |
| Der mangler penge (fx overforbrug) | Appen foreslår et **engangsbeløb** (ekstra overførsel) i næste måned |
| Hvad dækker en postering over? | *Posteringer* → klik på posteringen → **Tilføj note** |
| Årsafslutning | *Årsopgørelse* → **Udlign i januar…** |

## Kun visning

Med et læse-token ser man sine egne overførsler, kommende ændringer, saldo og prognose – uden knapper til at ændre noget. Appen sender aldrig ændringer i denne tilstand.

## Lokal fil (test uden at gemme)

Vælg **Brug lokal fil i stedet** på forbindelsessiden og vælg en `budget.json`. Ændringer ligger kun i browseren, indtil du selv klikker **Hent fil**. Brug det i et inkognito-vindue for at afprøve noget uden at røre de rigtige data.

## Backup

*Indstillinger* → **Download backup (JSON)**. Alle ændringer ligger desuden i data-repoets git-historik.

## Udvikling

```
npm install
npm run dev          # udviklingsserver
npm test -- --run    # tests (golden-tests springes over uden private fixtures)
npm run typecheck
npm run build        # produktionsbuild til dist/ (udgives via GitHub Pages)
```
