# Cai Corporation — attivazione Stripe Live

## Modifiche incluse
- Il Worker accetta chiavi Stripe test e live (la chiave segreta resta in Cloudflare).
- Checkout richiede un token Firebase verificato.
- Gli ordini vengono salvati in Cloudflare D1 dopo conferma Stripe, tramite webhook o verifica della sessione.
- La pagina di ritorno non dichiara pagato un ordine senza verifica server-side.
- La lista ordini è filtrata per UID Firebase; le richieste di recesso richiedono autenticazione.

## 1. Crea/collega D1
1. Cloudflare Dashboard → Storage & databases → D1 SQL Database → Create database. Nome consigliato: `cai-orders`.
2. Apri il database → Console e incolla/esegui `cloudflare/schema.sql`.
3. Apri Workers & Pages → `cai-pagamenti` → Settings → Bindings → Add → D1 database.
4. Variable name: `DB`; seleziona il database `cai-orders`; salva e ridistribuisci il Worker.

## 2. Variabili e segreti del Worker
Imposta in Settings → Variables and Secrets:
- `SITE_URL` = `https://caibusiness012-glitch.github.io/cai-store/`
- `FIREBASE_PROJECT_ID` = `cai-corporation`
- `SHIPPING_AMOUNT_CENTS` = importo spedizione in centesimi (es. `0` se inclusa/gratuita; `499` per €4,99). Deve corrispondere alle condizioni mostrate al cliente.
- `STRIPE_SECRET_KEY` = secret `sk_test_...` durante i test; poi `sk_live_...` per produzione.
- `STRIPE_WEBHOOK_SECRET` = secret `whsec_...` del webhook Stripe.

Non inserire mai `sk_live_` o `whsec_` in `app.js`, GitHub o in un file pubblico.

## 3. Webhook Stripe
Nel Dashboard Stripe seleziona la modalità corretta (Test o Live) e crea un endpoint: `https://cai-pagamenti.caibusiness012.workers.dev/webhook`.
Seleziona gli eventi `checkout.session.completed` e `checkout.session.async_payment_succeeded`. Copia il signing secret `whsec_...` nei secrets del Worker. Crea un endpoint separato anche in Live: i webhook Test e Live hanno segreti diversi.

## 4. Deploy
1. Pubblica `app.js` aggiornato su GitHub Pages.
2. Pubblica `cloudflare/worker.js` nel Worker `cai-pagamenti`.
3. Configura D1, variabili e webhook prima di cambiare la chiave.
4. Esegui prima un pagamento di prova completo, verifica che compaia in “I miei ordini” e controlla la riga in D1.
5. Solo dopo, imposta la chiave `sk_live_...` e il webhook Live `whsec_...` in Cloudflare.
6. Fai un acquisto reale di importo basso e verifica pagamento, ordine, email e rimborso.

## Limiti da completare prima dell'apertura
- Il Worker salva l'ordine e i dati di spedizione, ma non gestisce ancora un pannello amministratore per aggiornare stato, corriere e tracking. Questi campi restano vuoti finché non viene aggiunta tale funzione.
- Il costo di spedizione è un importo fisso configurato con `SHIPPING_AMOUNT_CENTS`. Se usi tariffe diverse per prodotto/indirizzo, serve una logica aggiuntiva.
- Il recesso viene registrato nel database; non esegue automaticamente il rimborso Stripe. Il rimborso va gestito da Stripe Dashboard.
- Non è possibile verificare dal solo ZIP le regole Firebase, le impostazioni del progetto Stripe, i domini autorizzati, i webhook già creati o le variabili attualmente presenti in Cloudflare.
- Prima del Live completa e verifica i dati legali, fiscali, tempi di consegna, indirizzo resi e condizioni effettive. Non pubblicare testi segnaposto.

## Nota importante
La chiave pubblicabile `pk_live_...` non è necessaria in questa integrazione: il checkout viene creato dal Worker con la chiave segreta lato server.
