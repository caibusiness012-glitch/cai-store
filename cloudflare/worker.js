// Cai Corporation — Cloudflare Worker + Stripe Checkout + D1
// Required bindings/secrets:
//   STRIPE_SECRET_KEY (Secret): sk_test_... or sk_live_...
//   STRIPE_WEBHOOK_SECRET (Secret): whsec_...
//   SITE_URL (Variable): https://caibusiness012-glitch.github.io/cai-store/
//   FIREBASE_PROJECT_ID (Variable): cai-corporation
//   SHIPPING_AMOUNT_CENTS (Variable): shipping amount in cents; set "0" if included/free
//   DB (D1 database binding)

const JSON_HEADERS = { 'Content-Type': 'application/json; charset=utf-8' };
const json = (data, status=200, headers={}) => new Response(JSON.stringify(data), {status, headers:{...JSON_HEADERS,...headers}});
const b64url = s => s.replace(/-/g,'+').replace(/_/g,'/').padEnd(Math.ceil(s.length/4)*4,'=');
const decodePart = s => JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(b64url(s)), c => c.charCodeAt(0))));

async function verifyFirebaseToken(token, projectId) {
  if (!token || !projectId) throw new Error('Accesso non valido. Accedi di nuovo.');
  const parts = token.split('.');
  if (parts.length !== 3) throw new Error('Token di accesso non valido.');
  const header = decodePart(parts[0]), claims = decodePart(parts[1]);
  if (header.alg !== 'RS256' || !header.kid) throw new Error('Token di accesso non valido.');
  if (claims.aud !== projectId || claims.iss !== `https://securetoken.google.com/${projectId}` || !claims.sub || claims.exp <= Math.floor(Date.now()/1000)) {
    throw new Error('Sessione scaduta o non valida. Accedi di nuovo.');
  }
  const jwksResponse = await fetch('https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com', {cf:{cacheTtl:3600}});
  if (!jwksResponse.ok) throw new Error('Impossibile verificare l’accesso Firebase.');
  const jwks = await jwksResponse.json();
  const jwk = jwks.keys.find(k => k.kid === header.kid);
  if (!jwk) throw new Error('Chiave di accesso Firebase non riconosciuta.');
  const key = await crypto.subtle.importKey('jwk', jwk, {name:'RSASSA-PKCS1-v1_5', hash:'SHA-256'}, false, ['verify']);
  const signature = Uint8Array.from(atob(b64url(parts[2])), c => c.charCodeAt(0));
  const valid = await crypto.subtle.verify('RSASSA-PKCS1-v1_5', key, signature, new TextEncoder().encode(parts[0]+'.'+parts[1]));
  if (!valid) throw new Error('Firma del token non valida.');
  return {uid:claims.sub, email:claims.email || '', emailVerified:claims.email_verified === true};
}

async function stripeRequest(env, path, method='GET', body=null) {
  const response = await fetch('https://api.stripe.com/v1/'+path, {
    method, headers:{Authorization:'Bearer '+env.STRIPE_SECRET_KEY, ...(body ? {'Content-Type':'application/x-www-form-urlencoded'} : {})}, body
  });
  const data = await response.json();
  if (!response.ok) throw new Error(data.error?.message || 'Errore Stripe.');
  return data;
}

async function salvaOrdine(env, session) {
  if (session.payment_status !== 'paid') return false;
  const uid = session.metadata?.firebase_uid || session.client_reference_id;
  if (!uid) throw new Error('Ordine senza identificativo cliente.');
  let lineItems = [];
  try {
    const result = await stripeRequest(env, `checkout/sessions/${encodeURIComponent(session.id)}/line_items?limit=100`);
    lineItems = (result.data || []).map(x => ({nome:x.description, quantita:x.quantity, totale:x.amount_total, valuta:x.currency}));
  } catch {}
  const shipping = session.shipping_details || {};
  const customer = session.customer_details || {};
  const address = shipping.address || customer.address || {};
  const fullAddress = [address.line1,address.line2,address.postal_code,address.city,address.state,address.country].filter(Boolean).join(', ');
  const amount = session.amount_total || 0;
  const number = session.id.replace(/^cs_/, '').slice(-12).toUpperCase();
  const summary = lineItems.length ? lineItems.map(x => `${x.quantita}x ${x.nome}`).join('; ') : (session.metadata?.riepilogo || 'Ordine pagato');
  await env.DB.prepare(`INSERT OR IGNORE INTO orders (stripe_session_id, firebase_uid, email, order_number, created_at, total_cents, currency, status, items_json, shipping_name, shipping_address, tracking, carrier, recesso_at) VALUES (?, ?, ?, ?, ?, ?, ?, 'Ricevuto', ?, ?, ?, NULL, NULL, NULL)`)
    .bind(session.id, uid, customer.email || session.customer_email || '', number, Math.floor((session.created || Date.now()/1000)), amount, session.currency || 'eur', JSON.stringify(lineItems), shipping.name || customer.name || '', fullAddress).run();
  return true;
}

async function webhook(request, env) {
  const signature = request.headers.get('Stripe-Signature');
  if (!signature || !env.STRIPE_WEBHOOK_SECRET) return json({errore:'Webhook non configurato.'}, 400);
  const raw = await request.text();
  const parts = signature.split(',').map(x=>x.split('='));
  const timestamp = parts.find(x=>x[0]==='t')?.[1];
  const signatures = parts.filter(x=>x[0]==='v1').map(x=>x[1]);
  if (!timestamp || !signatures.length || Math.abs(Date.now()/1000-Number(timestamp)) > 300) return json({errore:'Firma webhook non valida.'}, 400);
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(env.STRIPE_WEBHOOK_SECRET), {name:'HMAC',hash:'SHA-256'}, false, ['sign']);
  const digest = new Uint8Array(await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(`${timestamp}.${raw}`)));
  const expected = [...digest].map(x=>x.toString(16).padStart(2,'0')).join('');
  const match = signatures.some(s => s.length===expected.length && [...s].every((c,i)=>c===expected[i]));
  if (!match) return json({errore:'Firma webhook non valida.'}, 400);
  const event = JSON.parse(raw);
  if (event.type === 'checkout.session.completed' || event.type === 'checkout.session.async_payment_succeeded') {
    await salvaOrdine(env, event.data.object);
  }
  return json({received:true});
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname.endsWith('/webhook')) {
      if (request.method !== 'POST') return json({errore:'Metodo non ammesso.'},405);
      try { return await webhook(request, env); } catch (e) { return json({errore:e.message || 'Errore webhook.'},500); }
    }
    const site = (env.SITE_URL || '').replace(/\/*$/, '/');
    if (!site || !env.STRIPE_SECRET_KEY || !env.DB || !env.FIREBASE_PROJECT_ID) return json({errore:'Configurazione Cloudflare incompleta.'},500);
    const allowed = [new URL(site).origin, 'http://localhost:8000'];
    const origin = request.headers.get('Origin');
    const cors = {'Access-Control-Allow-Origin':allowed.includes(origin)?origin:allowed[0], 'Access-Control-Allow-Methods':'POST, OPTIONS', 'Access-Control-Allow-Headers':'Content-Type', 'Vary':'Origin'};
    if (request.method === 'OPTIONS') return new Response(null,{headers:cors});
    if (request.method !== 'POST' || !allowed.includes(origin)) return json({errore:'Richiesta non ammessa.'},403,cors);
    if (!/^sk_(test|live)_/.test(env.STRIPE_SECRET_KEY)) return json({errore:'Chiave Stripe non valida.'},500,cors);
    try {
      const body = await request.json();
      if (body.azione === 'recesso') {
        const user = await verifyFirebaseToken(body.token, env.FIREBASE_PROJECT_ID);
        if (!body.ordine || !body.email || body.email.toLowerCase() !== user.email.toLowerCase()) return json({errore:'Dati della richiesta non validi.'},400,cors);
        const result = await env.DB.prepare('UPDATE orders SET recesso_at = ? WHERE order_number = ? AND firebase_uid = ?').bind(new Date().toISOString(),body.ordine.toUpperCase(),user.uid).run();
        if (!result.meta.changes) return json({errore:'Ordine non trovato nel tuo account.'},404,cors);
        return json({data:new Date().toISOString()},200,cors);
      }
      if (body.azione === 'ordini') {
        const user = await verifyFirebaseToken(body.token, env.FIREBASE_PROJECT_ID);
        if (!user.emailVerified) return json({errore:'Conferma prima il tuo indirizzo email.'},403,cors);
        const result = await env.DB.prepare('SELECT order_number AS numero, created_at AS data, total_cents, currency, status AS stato, items_json, tracking, carrier, recesso_at FROM orders WHERE firebase_uid = ? ORDER BY created_at DESC LIMIT 100').bind(user.uid).all();
        const ordini = (result.results || []).map(o => ({numero:o.numero,data:o.data,totale:o.total_cents/100,stato:o.stato,articoli:(JSON.parse(o.items_json||'[]').map(x=>`${x.quantita}x ${x.nome}`).join('; ') || 'Ordine'),tracking:o.tracking,corriere:o.carrier,recesso:o.recesso_at}));
        return json({ordini},200,cors);
      }
      if (body.azione === 'verifica-pagamento') {
        const user = await verifyFirebaseToken(body.token, env.FIREBASE_PROJECT_ID);
        if (typeof body.session_id !== 'string' || !body.session_id.startsWith('cs_')) return json({errore:'Sessione di pagamento non valida.'},400,cors);
        const session = await stripeRequest(env,`checkout/sessions/${encodeURIComponent(body.session_id)}`);
        if ((session.metadata?.firebase_uid || session.client_reference_id) !== user.uid) return json({errore:'Questa sessione non appartiene al tuo account.'},403,cors);
        if (session.payment_status !== 'paid') return json({pagato:false,errore:'Pagamento non ancora confermato.'},200,cors);
        await salvaOrdine(env,session);
        return json({pagato:true},200,cors);
      }
      // Checkout
      const user = await verifyFirebaseToken(body.token, env.FIREBASE_PROJECT_ID);
      if (!user.emailVerified) return json({errore:'Conferma prima il tuo indirizzo email.'},403,cors);
      const articoli = body.articoli;
      if (!Array.isArray(articoli) || !articoli.length || articoli.length>50) return json({errore:'Carrello non valido.'},400,cors);
      const file = await fetch(site+'products.json',{cache:'no-store'});
      if (!file.ok) throw new Error('Catalogo prodotti non disponibile.');
      const {prodotti=[]} = await file.json();
      const shippingCents = Number(env.SHIPPING_AMOUNT_CENTS);
      if (!Number.isInteger(shippingCents) || shippingCents < 0) throw new Error('Imposta SHIPPING_AMOUNT_CENTS in Cloudflare (usa 0 se la spedizione è inclusa).');
      const params = new URLSearchParams({mode:'payment', client_reference_id:user.uid, customer_email:user.email, 'metadata[firebase_uid]':user.uid, 'shipping_address_collection[allowed_countries][0]':'IT', success_url:site+'?pagamento=ok&session_id={CHECKOUT_SESSION_ID}', cancel_url:site+'?pagamento=annullato'});
      const riepilogo=[];
      articoli.forEach(({id,colore,taglia,quantita},i)=>{
        const p=prodotti.find(x=>String(x.id)===String(id));
        const selected=p?.colori?.find(c=>c.nome===colore);
        if(!p || (p.colori?.length && !selected) || !Number.isInteger(quantita) || quantita<1 || quantita>99) throw new Error('Un prodotto del carrello non è più disponibile.');
        const sizes=p.taglie||[];
        if(sizes.length && !sizes.includes(taglia)) throw new Error('Seleziona di nuovo la taglia di '+p.titolo+'.');
        let price=Number(p.prezzo);
        if(taglia){ if(Array.isArray(p.variantiTaglie)){const v=p.variantiTaglie.find(x=>x.nome===taglia);if(v)price=Number(v.prezzo);} else if(p.prezziTaglie?.[taglia]!==undefined) price=Number(p.prezziTaglie[taglia]); }
        if(!Number.isFinite(price)||price<=0) throw new Error('Prezzo non valido per '+p.titolo+'.');
        const variant=[selected&&'Colore: '+selected.nome,sizes.length&&'Taglia: '+taglia].filter(Boolean).join(', ');
        const name=(p.titolo+(variant?' ('+variant+')':'')).slice(0,250);
        riepilogo.push(`${quantita}x ${name}`);
        const k=`line_items[${i}]`;
        params.set(`${k}[quantity]`,String(quantita)); params.set(`${k}[price_data][currency]`,'eur'); params.set(`${k}[price_data][unit_amount]`,String(Math.round(price*100))); params.set(`${k}[price_data][product_data][name]`,name);
      });
      params.set('metadata[riepilogo]',riepilogo.join('; ').slice(0,450));
      if(shippingCents>0){params.set('shipping_options[0][shipping_rate_data][type]','fixed_amount');params.set('shipping_options[0][shipping_rate_data][fixed_amount][amount]',String(shippingCents));params.set('shipping_options[0][shipping_rate_data][fixed_amount][currency]','eur');params.set('shipping_options[0][shipping_rate_data][display_name]','Spedizione');}
      const session=await stripeRequest(env,'checkout/sessions','POST',params);
      return json({url:session.url},200,cors);
    } catch(e) { return json({errore:e.message||'Errore durante il pagamento.'},400,cors); }
  }
};
