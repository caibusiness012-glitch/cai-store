// Programma per Cloudflare Workers: crea la pagina di pagamento Stripe.
// Nelle impostazioni del Worker servono:
//   STRIPE_SECRET_KEY (tipo "Secret")  chiave di prova, inizia con sk_test_
//   SITE_URL (testo)                   es. https://tuonome.github.io/cai-store/
export default {
  async fetch(request, env) {
    const sito = env.SITE_URL.replace(/\/*$/, '/');
    const ammessi = [new URL(sito).origin, 'http://localhost:8000'];
    const origine = request.headers.get('Origin');
    const cors = {
      'Access-Control-Allow-Origin': ammessi.includes(origine) ? origine : ammessi[0],
      'Access-Control-Allow-Methods': 'POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type',
      'Vary': 'Origin'
    };
    const rispondi = (dati, stato = 200) => Response.json(dati, {status: stato, headers: cors});

    if (request.method === 'OPTIONS') return new Response(null, {headers: cors});
    if (request.method !== 'POST' || !ammessi.includes(origine)) return rispondi({errore: 'Richiesta non ammessa'}, 403);
    // Protezione: finché siamo in prova accetta solo la chiave di test
    if (!env.STRIPE_SECRET_KEY?.startsWith('sk_test_')) return rispondi({errore: 'Manca la chiave di prova di Stripe'}, 500);

    try {
      const {articoli, email} = await request.json();
      if (!Array.isArray(articoli) || !articoli.length || articoli.length > 50) throw new Error('Carrello non valido');

      // I prezzi si leggono dal sito, mai dal browser del cliente
      const file = await fetch(sito + 'products.json', {cache: 'no-store'});
      if (!file.ok) throw new Error('Prodotti non trovati: controlla SITE_URL');
      const {prodotti} = await file.json();

      const ritorno = origine === 'http://localhost:8000' ? origine + '/' : sito;
      const dati = new URLSearchParams({
        mode: 'payment',
        success_url: ritorno + '?pagamento=ok',
        cancel_url: ritorno + '?pagamento=annullato',
        'shipping_address_collection[allowed_countries][0]': 'IT'
      });
      if (typeof email === 'string' && /^\S+@\S+\.\S+$/.test(email)) dati.set('customer_email', email);

      const riepilogo = [];
      articoli.forEach(({id, colore, taglia, quantita}, i) => {
        const p = prodotti.find(x => x.id === id);
        const scelto = p?.colori?.find(c => c.nome === colore);
        if (!p || (p.colori?.length && !scelto) || !Number.isInteger(quantita) || quantita < 1 || quantita > 99) {
          throw new Error('Un prodotto del carrello non è più disponibile');
        }
        const taglie = p.taglie || [];
        if (taglie.length && !taglie.includes(taglia)) throw new Error('Scegli di nuovo la taglia di: ' + p.titolo);

        // Colore e taglia compaiono nel nome dell'articolo e nella descrizione del pagamento
        const variante = [scelto && 'Colore: ' + scelto.nome, taglie.length && 'Taglia: ' + taglia].filter(Boolean).join(', ');
        const fine = variante ? ` (${variante})` : '';
        const nome = p.titolo.slice(0, 250 - fine.length) + fine;
        riepilogo.push(`${quantita}x ${nome}`);
        const voce = `line_items[${i}]`;
        dati.set(`${voce}[quantity]`, quantita);
        dati.set(`${voce}[price_data][currency]`, 'eur');
        let prezzo = p.prezzo;
        if (taglia) {
          if (Array.isArray(p.variantiTaglie)) {
            const variante = p.variantiTaglie.find(v => v.nome === taglia);
            if (variante) prezzo = variante.prezzo;
          } else if (p.prezziTaglie && p.prezziTaglie[taglia] !== undefined) {
            prezzo = p.prezziTaglie[taglia];
          }
        }
        dati.set(`${voce}[price_data][unit_amount]`, Math.round(Number(prezzo) * 100));
        dati.set(`${voce}[price_data][product_data][name]`, nome);
      });
      dati.set('payment_intent_data[description]', riepilogo.join('; ').slice(0, 1000));

      const stripe = await fetch('https://api.stripe.com/v1/checkout/sessions', {
        method: 'POST',
        headers: {Authorization: 'Bearer ' + env.STRIPE_SECRET_KEY},
        body: dati
      });
      const sessione = await stripe.json();
      if (!stripe.ok) throw new Error(sessione.error?.message || 'Errore di Stripe');
      return rispondi({url: sessione.url});
    } catch (err) {
      return rispondi({errore: err.message}, 400);
    }
  }
};