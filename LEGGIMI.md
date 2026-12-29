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

## Importante
- Online i clienti vedono i prodotti ma non possono modificarli.
- Gli ordini sono di prova: nessun pagamento e nessun ordine ti viene inviato.
- Il repository è pubblico: non metterci password o dati privati.
