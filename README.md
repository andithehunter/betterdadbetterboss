# betterdadbetterboss.com

Website zum Buch **Better Dad, Better Boss**. Statische Seite, gebaut mit einem kleinen Node-Skript ohne Abhängigkeiten, gehostet auf Cloudflare Pages.

## Einen Tag veröffentlichen

1. `content/days/_TEMPLATE.md` kopieren, z. B. nach `content/days/day-001.md`.
2. Felder und Abschnitte ausfüllen.
3. `status: approved` setzen. Nur Tage mit `approved` gehen online.
4. Committen und auf `main` pushen. Cloudflare Pages baut die Seite automatisch neu.

Jeder Tag erscheint unter `/days/day-NNN`, im Archiv, im RSS-Feed (`/feed.xml`) und auf der Startseite als neueste Seite. Solange kein Tag freigegeben ist, zeigt die Startseite „Coming soon“.

## Einstellungen

`site.config.json`: Domain, Texte, LinkedIn-Link und die Angaben für Impressum und Datenschutz. Die Platzhalter in eckigen Klammern müssen vor dem Start ersetzt werden.

## Lokal ansehen

```
npm run preview    # baut inkl. content/drafts/ und startet http://localhost:8080
npm run build      # baut nur freigegebene Tage nach dist/
```

`content/drafts/` ist für lokale Tests und wird nicht ins Repository übernommen.

## Cloudflare Pages

- Framework preset: None
- Build command: `npm run build`
- Build output directory: `dist`

## Datenschutz

Keine Cookies, kein Tracking, keine externen Schriften oder Skripte. Schrift: Gill Sans, falls auf dem Gerät vorhanden, sonst selbst gehostetes Lato (SIL Open Font License, siehe `static/fonts/OFL-Lato.txt`).

## Search log

The search page logs search words anonymously (word, date, hit count) via the Pages Functions in `functions/api/`.
Cloudflare setup: D1 database bound as `DB`, secret `STATS_KEY`. Report: `GET /api/search-stats?days=7` with `Authorization: Bearer <STATS_KEY>`.
