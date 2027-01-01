# Cai Corporation

## Gestire i prodotti (solo sul tuo Mac)
1. Apri questa cartella in VS Code, poi Terminale > Nuovo terminale.
2. `python3 server.py`
3. In Chrome apri http://localhost:8000
4. Aggiungi, modifica o elimina: tutto viene salvato in `products.json` e `images/`.

## Pubblicare su GitHub Pages
1. Su github.com crea un repository pubblico, per esempio `cai-store`.
2. Con GitHub Desktop (File > Add local repository) pubblica questa cartella.
3. Nel repository: Settings > Pages > Deploy from a branch > `main`, cartella `/ (root)` > Save.
4. Il sito sarà su `https://TUONOME.github.io/cai-store/`
5. Firebase > Authentication > Impostazioni > Domini autorizzati > aggiungi `TUONOME.github.io`

## Aggiornare il sito
Dopo le modifiche ai prodotti: in GitHub Desktop, Commit e poi Push.

## Notifica di prova su iPhone
1. Pubblica gli aggiornamenti del sito su GitHub Pages.
2. In Safari su iPhone apri il negozio, tocca Condividi e scegli Aggiungi alla schermata Home.
3. Apri il negozio dall'icona installata e accedi al profilo.
4. Tocca Invia notifica di prova e consenti gli avvisi.

Il suono e la vibrazione dipendono dalle impostazioni di notifica e dalle modalità Full immersion dell'iPhone. Questa prova mostra una notifica sul dispositivo; gli avvisi automatici per le vendite richiedono ancora un webhook Stripe live e un servizio push configurato.

## Importante
- Online i clienti vedono i prodotti ma non possono modificarli.
- Gli ordini sono di prova: nessun pagamento e nessun ordine ti viene inviato.
- Il repository è pubblico: non metterci password o dati privati.
