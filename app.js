// Incolla qui i dati di Firebase per attivare il vero accesso con Google
const FIREBASE_CONFIG = {
  apiKey: 'AIzaSyDSPBt5OgmY5JJFoIOaafWmyvqjKoWHfhU',
  authDomain: 'cai-corporation.firebaseapp.com',
  projectId: 'cai-corporation',
  appId: '1:952265206489:web:1f20ac46a149f8a46aacc8'
};

const MAX_FOTO = 5;

// Incolla qui l'indirizzo del tuo Worker Cloudflare
const PAGAMENTI_URL = 'https://cai-pagamenti.caibusiness012.workers.dev';

// Cambia qui le tue categorie
const CATEGORIE = ['Abbigliamento', 'Elettronica', 'Casa', 'Sport', 'Altro'];

const $ = id => document.getElementById(id);
const euro = n => new Intl.NumberFormat('it-IT', {style:'currency', currency:'EUR'}).format(n);

let prodotti = [], categoria = 'Tutti', foto = [], idModifica = null, aperto = null, db = null;

/* ---------- Salvataggio (solo sul computer del proprietario, con server.py) ---------- */
let owner = false;
async function salvaLista(lista) {
  const risposta = await fetch('api/products', {
    method: 'POST',
    headers: {'Content-Type': 'application/json', 'X-Store': 'owner'},
    body: JSON.stringify(lista)
  });
  if (!risposta.ok) throw new Error('salvataggio');
  prodotti = (await risposta.json()).prodotti;
}
function avvisa(testo) {
  $('avviso').textContent = testo; $('avviso').hidden = false;
  clearTimeout(avvisa.timer);
  avvisa.timer = setTimeout(() => $('avviso').hidden = true, 6000);
}
// Recupera i prodotti creati con la versione precedente (salvati nel browser)
function vecchiProdotti() {
  return new Promise(ok => {
    const r = indexedDB.open('mioStore');
    r.onerror = () => ok([]);
    r.onsuccess = () => {
      const db = r.result;
      if (!db.objectStoreNames.contains('prodotti')) { db.close(); return ok([]); }
      const q = db.transaction('prodotti').objectStore('prodotti').getAll();
      q.onsuccess = () => { db.close(); ok(q.result.reverse()); };
      q.onerror = () => { db.close(); ok([]); };
    };
  });
}

/* ---------- Pagina ---------- */
function elemento(tag, testo, classe) {
  const e = document.createElement(tag);
  if (testo) e.textContent = testo;
  if (classe) e.className = classe;
  return e;
}

function disegnaCategorie() {
  $('categorie').replaceChildren(...['Tutti', ...CATEGORIE].map(c => {
    const b = elemento('button', c, c === categoria ? 'attiva' : '');
    b.onclick = () => { categoria = c; disegnaCategorie(); disegnaProdotti(); };
    return b;
  }));
}

function disegnaProdotti() {
  const testo = $('cerca').value.trim().toLowerCase();
  const lista = prodotti.filter(p =>
    (categoria === 'Tutti' || p.categoria === categoria) &&
    (p.titolo + ' ' + p.descrizione).toLowerCase().includes(testo));

  $('griglia').replaceChildren(...lista.map(p => {
    const scheda = elemento('button', '', 'scheda');
    const img = elemento('img'); img.src = p.foto[0]; img.alt = p.titolo;
    const info = elemento('div');
    info.append(elemento('h3', p.titolo), elemento('p', p.descrizione), elemento('strong', euro(p.prezzo)));
    scheda.append(img, info);
    scheda.onclick = () => mostraDettaglio(p);
    return scheda;
  }));
  $('vuoto').hidden = lista.length > 0;
}

/* ---------- Immagini ---------- */
// Ridimensiona le foto per non occupare troppo spazio
function riduci(file) {
  return new Promise((ok, ko) => {
    const url = URL.createObjectURL(file), img = new Image();
    img.onload = () => {
      const s = Math.min(1, 1200 / Math.max(img.width, img.height));
      const c = document.createElement('canvas');
      c.width = Math.round(img.width * s); c.height = Math.round(img.height * s);
      const x = c.getContext('2d');
      x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height);
      x.drawImage(img, 0, 0, c.width, c.height);
      URL.revokeObjectURL(url);
      ok(c.toDataURL('image/jpeg', 0.85));
    };
    img.onerror = () => { URL.revokeObjectURL(url); ko(); };
    img.src = url;
  });
}

function disegnaAnteprime() {
  $('anteprime').replaceChildren(...foto.map((src, i) => {
    const box = elemento('div'), img = elemento('img'), x = elemento('button', '×');
    img.src = src; img.alt = 'Foto ' + (i + 1);
    x.type = 'button'; x.title = 'Rimuovi';
    x.onclick = () => { foto.splice(i, 1); disegnaAnteprime(); };
    box.append(img, x);
    return box;
  }));
}

$('fImmagini').onchange = async e => {
  const files = [...e.target.files];
  e.target.value = '';
  $('salva').disabled = true;
  $('errore').textContent = '';
  if (foto.length + files.length > MAX_FOTO) $('errore').textContent = 'Puoi mettere al massimo ' + MAX_FOTO + ' immagini.';
  for (const f of files.slice(0, MAX_FOTO - foto.length)) {
    try { foto.push(await riduci(f)); }
    catch { $('errore').textContent = 'Formato non supportato: ' + f.name; }
  }
  disegnaAnteprime();
  $('salva').disabled = false;
};

function aggiungiLink() {
  const link = $('fLink').value.trim();
  if (!link) return;
  if (foto.length >= MAX_FOTO) { $('errore').textContent = 'Puoi mettere al massimo ' + MAX_FOTO + ' immagini.'; return; }
  if (!/^https?:\/\//i.test(link)) { $('errore').textContent = 'Il link deve iniziare con https://'; return; }
  const prova = new Image(), modulo = foto;
  $('errore').textContent = 'Controllo il link…';
  prova.onload = () => {
    if (modulo !== foto || foto.length >= MAX_FOTO) return;
    foto.push(link);
    $('fLink').value = ''; $('errore').textContent = '';
    disegnaAnteprime();
  };
  prova.onerror = () => $('errore').textContent = 'Il link non apre un\'immagine. Copia l\'indirizzo dell\'immagine, non della pagina.';
  prova.src = link;
}
$('aggiungiLink').onclick = aggiungiLink;
$('fLink').onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); aggiungiLink(); } };

/* ---------- Aggiungi / modifica ---------- */
function apriModulo(p) {
  $('form').reset();
  idModifica = p ? p.id : null;
  foto = p ? [...p.foto] : [];
  $('titoloModulo').textContent = p ? 'Modifica prodotto' : 'Nuovo prodotto';
  $('errore').textContent = '';
  if (p) {
    $('fTitolo').value = p.titolo;
    $('fDescrizione').value = p.descrizione;
    $('fPrezzo').value = p.prezzo;
    $('fCategoria').value = p.categoria;
  } else if (categoria !== 'Tutti') {
    $('fCategoria').value = categoria;
  }
  disegnaAnteprime();
  $('modulo').showModal();
}

$('form').onsubmit = async e => {
  e.preventDefault();
  if (!foto.length) { $('errore').textContent = 'Aggiungi almeno un\'immagine.'; return; }
  const p = {
    id: idModifica ?? Date.now(),
    titolo: $('fTitolo').value.trim(),
    descrizione: $('fDescrizione').value.trim(),
    prezzo: Number($('fPrezzo').value),
    categoria: $('fCategoria').value,
    foto: [...foto]
  };
  const lista = [...prodotti];
  const i = lista.findIndex(x => x.id === p.id);
  i < 0 ? lista.unshift(p) : lista[i] = p;
  $('salva').disabled = true;
  try { await salvaLista(lista); }
  catch { $('errore').textContent = 'Salvataggio non riuscito: controlla che server.py sia acceso.'; return; }
  finally { $('salva').disabled = false; }
  $('modulo').close();
  disegnaProdotti();
  avvisa('Salvato in products.json');
};

/* ---------- Dettaglio ---------- */
function mostraDettaglio(p) {
  aperto = p;
  $('carosello').replaceChildren(...p.foto.map((src, i) => {
    const img = elemento('img'); img.src = src; img.alt = p.titolo + ' - foto ' + (i + 1);
    return img;
  }));
  contaFoto(0);
  $('galleria').replaceChildren(...(p.foto.length > 1 ? p.foto : []).map((src, i) => {
    const img = elemento('img'); img.src = src; img.alt = 'Foto ' + (i + 1);
    img.onclick = () => $('carosello').scrollTo({left: i * $('carosello').clientWidth, behavior: 'smooth'});
    return img;
  }));
  $('dTitolo').textContent = p.titolo;
  $('dPrezzo').textContent = euro(p.prezzo);
  $('dDescrizione').textContent = p.descrizione;
  $('elimina').textContent = 'Elimina';
  $('alCarrello').textContent = 'Aggiungi al carrello';
  $('dettaglio').showModal();
  $('carosello').scrollLeft = 0;
  $('dettaglio').scrollTop = 0;
}
function contaFoto(i) {
  $('contaFoto').textContent = aperto.foto.length > 1 ? (i + 1) + ' / ' + aperto.foto.length : '';
}
$('carosello').onscroll = () => contaFoto(Math.round($('carosello').scrollLeft / $('carosello').clientWidth));

$('modifica').onclick = () => { $('dettaglio').close(); apriModulo(aperto); };
$('elimina').onclick = async () => {
  // Serve un secondo clic per confermare
  if ($('elimina').textContent === 'Elimina') { $('elimina').textContent = 'Confermi?'; return; }
  try { await salvaLista(prodotti.filter(p => p.id !== aperto.id)); }
  catch { $('dettaglio').close(); avvisa('Eliminazione non riuscita: controlla che server.py sia acceso.'); return; }
  $('dettaglio').close();
  disegnaProdotti();
  delete carrello[aperto.id]; scrivi('carrello', carrello); aggiornaTestata();
};

/* ---------- Profilo e carrello ---------- */
function leggi(chiave, base) {
  try { return JSON.parse(localStorage.getItem(chiave)) ?? base; } catch { return base; }
}
function scrivi(chiave, valore) {
  try { localStorage.setItem(chiave, JSON.stringify(valore)); } catch {}
}
let profilo = leggi('profilo', null), carrello = leggi('carrello', {}), metodo = '', inSospeso = null;
const iconaUtente = $('apriProfilo').innerHTML = '<svg viewBox="0 0 24 24"><circle cx="12" cy="8" r="4"/><path d="M4 21c0-4 4-6 8-6s8 2 8 6"/></svg>';

function mostraParte(id) {
  ['scelta','formAccesso','profiloAttivo'].forEach(x => $(x).hidden = x !== id);
}
function apriAccesso() {
  if (profilo) {
    $('pNome').textContent = profilo.nome;
    $('pInfo').textContent = 'Accesso con ' + profilo.metodo + (profilo.contatto ? ' · ' + profilo.contatto : '') + (profilo.vero ? '' : ' (simulato)');
    mostraParte('profiloAttivo');
  } else mostraParte('scelta');
  $('accesso').showModal();
}
// Esegue l'azione solo se c'è un profilo, altrimenti chiede di accedere
function conProfilo(azione) {
  if (profilo) return azione();
  inSospeso = azione;
  apriAccesso();
}

document.querySelectorAll('[data-metodo]').forEach(b => b.onclick = () => {
  metodo = b.dataset.metodo;
  $('formAccesso').reset();
  $('titoloAccesso').textContent = 'Profilo con ' + metodo;
  const serve = metodo === 'Email';
  $('etichettaContatto').hidden = !serve;
  $('etichettaContatto').firstElementChild.textContent = metodo;
  $('aContatto').required = serve;
  $('aContatto').type = metodo === 'Email' ? 'email' : 'text';
  mostraParte('formAccesso');
});
/* ---------- Accesso vero con Google (Firebase) ---------- */
let fb = null, auth = null;
if (FIREBASE_CONFIG.apiKey) {
  const base = 'https://www.gstatic.com/firebasejs/12.0.0/';
  const bottone = document.querySelector('[data-metodo=Google]');
  bottone.disabled = true;
  Promise.all([import(base + 'firebase-app.js'), import(base + 'firebase-auth.js')]).then(([app, a]) => {
    fb = a;
    auth = a.getAuth(app.initializeApp(FIREBASE_CONFIG));
    bottone.disabled = false;
    bottone.onclick = async () => {
      try {
        const {user} = await fb.signInWithPopup(auth, new fb.GoogleAuthProvider());
        profilo = {nome: user.displayName || user.email, metodo: 'Google', contatto: user.email, vero: true};
        scrivi('profilo', profilo);
        const azione = inSospeso;
        $('accesso').close();
        aggiornaTestata();
        if (azione) azione();
      } catch (err) {
        alert('Accesso non riuscito: ' + err.code);
      }
    };

    /* ---------- Email e password ---------- */
    let nuovoUtente = true;
    const messaggi = {
      'auth/email-already-in-use': 'Email già registrata: premi "Ho già un account".',
      'auth/invalid-credential': 'Email o password errate.',
      'auth/invalid-email': 'Email non valida.',
      'auth/weak-password': 'Password troppo debole.',
      'auth/operation-not-allowed': 'Attiva "Email/Password" nella console Firebase.'
    };
    const spiega = err => $('erroreAccesso').textContent = messaggi[err.code] || 'Errore: ' + err.code;
    function modoEmail(nuovo) {
      nuovoUtente = nuovo;
      $('titoloAccesso').textContent = nuovo ? 'Crea un account' : 'Accedi';
      $('inviaAccesso').textContent = nuovo ? 'Registrati' : 'Accedi';
      $('cambiaModo').textContent = nuovo ? 'Ho già un account' : 'Crea un account';
      $('aNome').parentElement.hidden = !nuovo;
      $('aNome').required = nuovo;
      $('recupera').hidden = nuovo;
      $('erroreAccesso').textContent = '';
    }
    document.querySelector('[data-metodo=Email]').onclick = () => {
      $('formAccesso').reset();
      $('etichettaContatto').hidden = $('etichettaPassword').hidden = $('extraEmail').hidden = false;
      $('etichettaContatto').firstElementChild.textContent = 'Email';
      $('aContatto').type = 'email';
      $('aContatto').required = $('aPassword').required = true;
      modoEmail(true);
      mostraParte('formAccesso');
    };
    $('cambiaModo').onclick = () => modoEmail(!nuovoUtente);
    $('recupera').onclick = async () => {
      if (!$('aContatto').reportValidity()) return;
      try {
        await a.sendPasswordResetEmail(auth, $('aContatto').value.trim());
        $('erroreAccesso').textContent = 'Se l\'email è registrata, riceverai un link (controlla anche lo spam).';
      } catch (err) { spiega(err); }
    };
    $('formAccesso').onsubmit = async e => {
      e.preventDefault();
      const email = $('aContatto').value.trim(), password = $('aPassword').value;
      $('erroreAccesso').textContent = '';
      $('inviaAccesso').disabled = true;
      try {
        const {user} = await (nuovoUtente ? a.createUserWithEmailAndPassword : a.signInWithEmailAndPassword)(auth, email, password);
        if (nuovoUtente) await a.updateProfile(user, {displayName: $('aNome').value.trim()});
        profilo = {nome: user.displayName || $('aNome').value.trim() || email, metodo: 'Email', contatto: email, vero: true};
        scrivi('profilo', profilo);
        const azione = inSospeso;
        $('formAccesso').reset();
        $('accesso').close();
        aggiornaTestata();
        if (azione) azione();
      } catch (err) { spiega(err); }
      $('inviaAccesso').disabled = false;
    };
  }).catch(() => alert('Impossibile caricare Firebase: controlla la connessione.'));
}
$('indietro').onclick = () => mostraParte('scelta');
$('formAccesso').onsubmit = e => {
  e.preventDefault();
  const nome = $('aNome').value.trim();
  if (!nome) return;
  profilo = {nome, metodo, contatto: $('aContatto').required ? $('aContatto').value.trim() : ''};
  scrivi('profilo', profilo);
  const azione = inSospeso;
  $('accesso').close();
  aggiornaTestata();
  if (azione) azione();
};
$('accesso').onclose = () => { inSospeso = null; scrivi('accessoVisto', true); };
$('esci').onclick = () => {
  if (auth) fb.signOut(auth);
  profilo = null; carrello = {};
  scrivi('profilo', null); scrivi('carrello', {});
  $('accesso').close();
  aggiornaTestata();
};

const nelCarrello = () => prodotti.filter(p => carrello[p.id] > 0);
function aggiornaTestata() {
  if (profilo) $('apriProfilo').textContent = profilo.nome[0].toUpperCase();
  else $('apriProfilo').innerHTML = iconaUtente;
  const n = nelCarrello().reduce((t, p) => t + carrello[p.id], 0);
  $('conta').textContent = n;
  $('conta').hidden = !n;
}
function cambia(id, quanto) {
  carrello[id] = Math.max(0, (carrello[id] || 0) + quanto);
  if (!carrello[id]) delete carrello[id];
  scrivi('carrello', carrello);
  aggiornaTestata();
}
function disegnaCarrello() {
  const lista = nelCarrello();
  $('righe').replaceChildren(...lista.map(p => {
    const riga = elemento('div', '', 'riga'), img = elemento('img');
    img.src = p.foto[0]; img.alt = '';
    const meno = elemento('button', '−'), piu = elemento('button', '+');
    meno.onclick = () => { cambia(p.id, -1); disegnaCarrello(); };
    piu.onclick = () => { cambia(p.id, 1); disegnaCarrello(); };
    riga.append(img, elemento('span', p.titolo + ' · ' + euro(p.prezzo)), meno, elemento('b', carrello[p.id]), piu);
    return riga;
  }));
  $('totale').textContent = lista.length ? 'Totale: ' + euro(lista.reduce((t, p) => t + p.prezzo * carrello[p.id], 0)) : 'Il carrello è vuoto.';
  $('ordina').hidden = !lista.length;
}

$('apriProfilo').onclick = () => apriAccesso();
$('apriCarrello').onclick = () => conProfilo(() => { $('esito').textContent = ''; disegnaCarrello(); $('carrello').showModal(); });
$('alCarrello').onclick = () => conProfilo(() => { cambia(aperto.id, 1); $('alCarrello').textContent = 'Aggiunto ✓'; });
$('ordina').textContent = 'Paga con carta';
$('ordina').onclick = () => conProfilo(async () => {
  if (!PAGAMENTI_URL) { $('esito').textContent = 'Pagamenti non ancora attivi.'; return; }
  $('ordina').disabled = true;
  $('esito').textContent = 'Apro la pagina di pagamento…';
  try {
    const risposta = await fetch(PAGAMENTI_URL, {
      method: 'POST',
      headers: {'Content-Type': 'application/json'},
      body: JSON.stringify({articoli: nelCarrello().map(p => ({id: p.id, quantita: carrello[p.id]})), email: profilo.contatto})
    });
    const dati = await risposta.json();
    if (!dati.url) throw new Error(dati.errore);
    location.href = dati.url;
  } catch (err) {
    $('esito').textContent = 'Pagamento non avviato. ' + (err.message || '');
    $('ordina').disabled = false;
  }
});
// Tornando indietro da Stripe il pulsante deve funzionare di nuovo
window.addEventListener('pageshow', () => { $('ordina').disabled = false; $('esito').textContent = ''; });
if (FIREBASE_CONFIG.apiKey && profilo && !profilo.vero) profilo = null;
aggiornaTestata();
if (!profilo && !leggi('accessoVisto', false)) apriAccesso();

/* ---------- Avvio ---------- */
$('nuovo').onclick = () => apriModulo();
$('cerca').oninput = disegnaProdotti;
document.querySelectorAll('[data-chiudi]').forEach(b => b.onclick = () => b.closest('dialog').close());
$('fCategoria').replaceChildren(...CATEGORIE.map(c => new Option(c)));
disegnaCategorie();
disegnaProdotti();

(async () => {
  let dati = {aggiornato: 0, prodotti: []};
  try {
    const r = await fetch('products.json', {cache: 'no-store'});
    if (!r.ok) throw new Error();
    dati = await r.json();
  } catch { avvisa('Impossibile leggere i prodotti.'); }
  prodotti = dati.prodotti;
  if (['localhost', '127.0.0.1'].includes(location.hostname)) {
    try { owner = (await (await fetch('api/owner', {cache: 'no-store'})).json()).owner === true; } catch {}
  }
  if (owner && !dati.aggiornato) {
    const vecchi = await vecchiProdotti();
    if (vecchi.length) try { await salvaLista(vecchi); avvisa('Ho recuperato ' + vecchi.length + ' prodotti.'); } catch {}
  }
  document.body.classList.toggle('owner', owner);
  const esito = new URLSearchParams(location.search).get('pagamento');
  if (esito) {
    if (esito === 'ok') { carrello = {}; scrivi('carrello', carrello); avvisa('Grazie! Pagamento di prova completato.'); }
    else avvisa('Pagamento annullato: il carrello è ancora qui.');
    history.replaceState(null, '', location.pathname);
  }
  disegnaProdotti();
  aggiornaTestata();
})();