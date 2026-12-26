# Changelog

## 1.3 — 2026-12-25

### Corretto
- La validità della disposizione si aggiorna appena cambiano i vincoli, senza rigenerare.
- L'autosalvataggio comprende le modifiche fatte con i builder e con l'editor visuale dei banchi.
- L'editor visuale mostra il layout corretto dopo il ripristino della sessione e dopo l'importazione.
- Se la lista alunni ha numeri mancanti, non viene più assegnato un banco a un alunno inesistente. Quando la lista è compilata, contano solo gli alunni elencati.
- I vincoli impossibili (posti inesistenti, posto fisso e riga incompatibili, troppi alunni sugli stessi posti) vengono segnalati prima della ricerca.
- Se non esiste una soluzione, la ricerca si ferma appena è dimostrato e la disposizione precedente resta visibile.
- Gli scambi manuali restano nello storico Precedente / Successiva.
- I nomi degli alunni non vengono più interpretati come HTML nei messaggi.

### Cambiato
- Precedente / Successiva cambia solo la disposizione: la validità è sempre calcolata sui vincoli e sulle opzioni attuali.

## 1.2 — 2026-05-06
- Editor visuale del layout.

## 1.1 — 2026-05-03
- Posti fissi, vincoli di riga/colonna, ripristino automatico della sessione.

## 1.0 — 2026-04-28
- Prima versione numerata, con controllo degli aggiornamenti.
