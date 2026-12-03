# Budgetkonto

En lille statisk web-app til at styre en fælles budgetkonto: handlingsliste, import af CSV fra Nordea, budget mod trukket, overførsler og saldoprognose.

Appen indeholder **ingen data**. Ved opstart beder den om et GitHub-token og læser/skriver data i et separat, privat repo via GitHub API. Uden et gyldigt token viser den intet.

```
npm install
npm run dev        # udviklingsserver
npm test -- --run  # tests
npm run build      # produktionsbuild til dist/
```

Under opbygning.
