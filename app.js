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

// Cambia qui le categorie principali
const CATEGORIE = ['Abbigliamento', 'Elettronica', 'Casa', 'Sport', 'Spedizione rapida', 'Lavoro', 'Altro'];
const SOTTOCATEGORIE_ABBIGLIAMENTO = ['Uomo', 'Donna', 'Bambino', 'Neonato', 'Scarpe', 'Maglie', 'Pantaloni', 'Giacche', 'Accessori'];
const CATEGORIE_PRODOTTO = [
  ...CATEGORIE,
  ...SOTTOCATEGORIE_ABBIGLIAMENTO.map(nome => 'Abbigliamento - ' + nome)
];

const $ = id => document.getElementById(id);
const euro = n => new Intl.NumberFormat('it-IT', {style:'currency', currency:'EUR'}).format(n);

let prodotti = [], categoria = 'Tutti', foto = [], idModifica = null, aperto = null, db = null;
let colori = [], coloreScelto = null, caricamenti = 0;

// Foto da mostrare: quelle del colore se ci sono, altrimenti quelle del prodotto
const fotoDi = (p, c) => c?.foto.length ? c.foto : p.foto.length ? p.foto : p.colori?.find(x => x.foto.length)?.foto || [];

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
  const elementi = ['Tutti', ...CATEGORIE].map(c => {
    const selezionata = c === 'Abbigliamento'
      ? categoria === c || categoria.startsWith('Abbigliamento -')
      : c === categoria;
    const b = elemento('button', c, selezionata ? 'attiva' : '');
    b.onclick = () => {
      categoria = c;
      disegnaCategorie();
      disegnaProdotti();
    };
    return b;
  });
  $('categorie').replaceChildren(...elementi);

  const sottoNav = $('sottocategorie');
  const mostraSottoCategorie = categoria === 'Abbigliamento' || categoria.startsWith('Abbigliamento -');
  sottoNav.hidden = !mostraSottoCategorie;
  if (mostraSottoCategorie) {
    const opzioni = [
      ['Tutto abbigliamento', 'Abbigliamento'],
      ...SOTTOCATEGORIE_ABBIGLIAMENTO.map(nome => [
        nome === 'Bambino' ? 'Bambini' : nome,
        'Abbigliamento - ' + nome
      ])
    ];
    sottoNav.replaceChildren(...opzioni.map(([etichetta, valore]) => {
      const b = elemento('button', etichetta, categoria === valore ? 'attiva' : '');
      b.onclick = () => {
        categoria = valore;
        disegnaCategorie();
        disegnaProdotti();
      };
      return b;
    }));
  }
}

function disegnaProdotti() {
  const testo = $('cerca').value.trim().toLowerCase();
  const lista = prodotti.filter(p =>
    (categoria === 'Tutti' ||
      p.categoria === categoria ||
      (categoria === 'Abbigliamento' && typeof p.categoria === 'string' && p.categoria.startsWith('Abbigliamento'))) &&
    (p.titolo + ' ' + p.descrizione).toLowerCase().includes(testo));

  $('griglia').replaceChildren(...lista.map(p => {
    const scheda = elemento('button', '', 'scheda');
    const img = elemento('img'); img.src = fotoDi(p)[0]; img.alt = p.titolo;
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

// Crea il riquadro per caricare le foto (file o link) e le mette nella lista indicata
function selettoreFoto(lista) {
  const box = elemento('div'), miniature = elemento('div', '', 'miniature');
  const etichettaFile = elemento('label', 'Immagini (massimo ' + MAX_FOTO + ')'), file = elemento('input');
  file.type = 'file'; file.accept = 'image/*'; file.multiple = true;
  etichettaFile.append(file);
  const etichettaLink = elemento('label', "Oppure incolla il link di un'immagine"), campo = elemento('input');
  campo.type = 'url'; campo.placeholder = 'https://…';
  etichettaLink.append(campo);
  const bottone = elemento('button', 'Aggiungi link');
  bottone.type = 'button'; bottone.style.marginBottom = '12px';
  const troppe = () => $('errore').textContent = 'Puoi mettere al massimo ' + MAX_FOTO + ' immagini.';

  function disegna() {
    miniature.replaceChildren(...lista.map((src, i) => {
      const m = elemento('div'), img = elemento('img'), x = elemento('button', '×');
      img.src = src; img.alt = 'Foto ' + (i + 1);
      x.type = 'button'; x.title = 'Rimuovi';
      x.onclick = () => { lista.splice(i, 1); disegna(); };
      m.append(img, x);
      return m;
    }));
  }
  file.onchange = async () => {
    const files = [...file.files];
    file.value = ''; $('errore').textContent = '';
    caricamenti++;
    for (const f of files) {
      if (lista.length >= MAX_FOTO) { troppe(); break; }
      try {
        const foto = await riduci(f);
        if (lista.length < MAX_FOTO) lista.push(foto); else troppe();
      } catch { $('errore').textContent = 'Formato non supportato: ' + f.name; }
    }
    caricamenti--;
    disegna();
  };
  function aggiungiLink() {
    const link = campo.value.trim();
    if (!link) return;
    if (lista.length >= MAX_FOTO) return troppe();
    if (!/^https?:\/\//i.test(link)) { $('errore').textContent = 'Il link deve iniziare con https://'; return; }
    const prova = new Image();
    $('errore').textContent = 'Controllo il link…';
    caricamenti++;
    prova.onload = () => {
      caricamenti--;
      if (lista.length >= MAX_FOTO) return troppe();
      lista.push(link);
      campo.value = ''; $('errore').textContent = '';
      disegna();
    };
    prova.onerror = () => {
      caricamenti--;
      $('errore').textContent = 'Il link non apre un\'immagine. Copia l\'indirizzo dell\'immagine, non della pagina.';
    };
    prova.src = link;
  }
  bottone.onclick = aggiungiLink;
  campo.onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); aggiungiLink(); } };
  disegna();
  box.append(etichettaFile, etichettaLink, bottone, miniature);
  return box;
}

function disegnaColori() {
  $('listaColori').replaceChildren(...colori.map(c => {
    const box = elemento('div', '', 'colore');
    const etichettaNome = elemento('label', 'Nome del colore'), nome = elemento('input');
    nome.value = c.nome; nome.maxLength = 30; nome.required = true; nome.placeholder = 'es. Nero';
    nome.oninput = () => c.nome = nome.value;
    etichettaNome.append(nome);
    const etichettaTesto = elemento('label', 'Descrizione per questo colore (facoltativa)'), testo = elemento('textarea');
    testo.value = c.descrizione; testo.rows = 3;
    testo.oninput = () => c.descrizione = testo.value;
    etichettaTesto.append(testo);
    const togli = elemento('button', 'Rimuovi colore');
    togli.type = 'button';
    togli.onclick = () => { colori.splice(colori.indexOf(c), 1); disegnaColori(); };
    box.append(etichettaNome, etichettaTesto, selettoreFoto(c.foto), togli);
    return box;
  }));
}
$('aggiungiColore').onclick = () => { colori.push({nome: '', descrizione: '', foto: []}); disegnaColori(); };

/* ---------- Aggiungi / modifica ---------- */
function apriModulo(p) {
  $('form').reset();
  idModifica = p ? p.id : null;
  foto = p ? [...p.foto] : [];
  colori = (p?.colori || []).map(c => ({...c, foto: [...c.foto]}));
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
  $('fotoProdotto').replaceChildren(selettoreFoto(foto));
  disegnaColori();
  $('modulo').showModal();
}

$('form').onsubmit = async e => {
  e.preventDefault();
  if (caricamenti) { $('errore').textContent = 'Attendi il caricamento delle immagini e riprova.'; return; }
  const nomi = colori.map(c => c.nome.trim().toLowerCase());
  if (nomi.some(n => !n)) { $('errore').textContent = 'Scrivi il nome di ogni colore.'; return; }
  if (new Set(nomi).size !== nomi.length) { $('errore').textContent = 'Due colori hanno lo stesso nome.'; return; }
  if (!foto.length && (!colori.length || colori.some(c => !c.foto.length))) {
    $('errore').textContent = 'Aggiungi le immagini del prodotto, oppure almeno una per ogni colore.'; return;
  }
  const p = {
    id: idModifica ?? Date.now(),
    titolo: $('fTitolo').value.trim(),
    descrizione: $('fDescrizione').value.trim(),
    prezzo: Number($('fPrezzo').value),
    categoria: $('fCategoria').value,
    foto: [...foto],
    colori: colori.map(c => ({nome: c.nome.trim(), descrizione: c.descrizione.trim(), foto: [...c.foto]}))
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
  coloreScelto = p.colori?.[0] || null;
  $('dTitolo').textContent = p.titolo;
  $('dPrezzo').textContent = euro(p.prezzo);
  $('sceltaColori').hidden = !coloreScelto;
  $('bottoniColore').replaceChildren(...(p.colori || []).map(c => {
    const b = elemento('button', c.nome);
    b.type = 'button';
    b.onclick = () => { coloreScelto = c; mostraColore(); };
    return b;
  }));
  $('elimina').textContent = 'Elimina';
  $('alCarrello').textContent = 'Aggiungi al carrello';
  $('dettaglio').showModal();
  mostraColore();
  $('dettaglio').scrollTop = 0;
}
// Aggiorna foto e descrizione in base al colore scelto
function mostraColore() {
  const foto = fotoDi(aperto, coloreScelto);
  $('carosello').replaceChildren(...foto.map((src, i) => {
    const img = elemento('img'); img.src = src; img.alt = aperto.titolo + ' - foto ' + (i + 1);
    return img;
  }));
  $('galleria').replaceChildren(...(foto.length > 1 ? foto : []).map((src, i) => {
    const img = elemento('img'); img.src = src; img.alt = 'Foto ' + (i + 1);
    img.onclick = () => $('carosello').scrollTo({left: i * $('carosello').clientWidth, behavior: 'smooth'});
    return img;
  }));
  $('carosello').scrollLeft = 0;
  contaFoto(0);
  $('dDescrizione').textContent = coloreScelto?.descrizione || aperto.descrizione;
  $('nomeColore').textContent = coloreScelto?.nome || '';
  [...$('bottoniColore').children].forEach(b => b.classList.toggle('attivo', b.textContent === coloreScelto?.nome));
  $('alCarrello').textContent = 'Aggiungi al carrello';
}
function contaFoto(i) {
  const totale = fotoDi(aperto, coloreScelto).length;
  $('contaFoto').textContent = totale > 1 ? (i + 1) + ' / ' + totale : '';
}
$('carosello').onscroll = () => contaFoto(Math.round($('carosello').scrollLeft / $('carosello').clientWidth));

$('condividi').onclick = async () => {
  const url = new URL(location.href);
  url.searchParams.set('prodotto', String(aperto.id));
  url.searchParams.delete('pagamento');
  const dati = {
    title: aperto.titolo,
    text: aperto.titolo + ' · ' + euro(aperto.prezzo),
    url: url.href
  };

  if (navigator.share) {
    try { await navigator.share(dati); }
    catch (errore) {
      if (errore.name !== 'AbortError') avvisa('Condivisione non riuscita: ' + errore.message);
    }
    return;
  }

  try {
    await navigator.clipboard.writeText(dati.url);
    avvisa('Link del prodotto copiato.');
  } catch {
    window.prompt('Copia il link del prodotto:', dati.url);
  }
};

$('modifica').onclick = () => { $('dettaglio').close(); apriModulo(aperto); };
$('elimina').onclick = async () => {
  // Serve un secondo clic per confermare
  if ($('elimina').textContent === 'Elimina') { $('elimina').textContent = 'Confermi?'; return; }
  try { await salvaLista(prodotti.filter(p => p.id !== aperto.id)); }
  catch { $('dettaglio').close(); avvisa('Eliminazione non riuscita: controlla che server.py sia acceso.'); return; }
  $('dettaglio').close();
  disegnaProdotti();
  for (const chiave of Object.keys(carrello)) if (chiave.split('|')[0] === String(aperto.id)) delete carrello[chiave];
  scrivi('carrello', carrello); aggiornaTestata();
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
$('provaNotifica').onclick = async () => {
  const bottone = $('provaNotifica');
  bottone.disabled = true;
  try {
    if (!('serviceWorker' in navigator) || !('Notification' in window)) {
      throw new Error('Questo browser non supporta le notifiche.');
    }
    if (!window.isSecureContext) throw new Error('Apri il negozio tramite HTTPS.');
    const ios = /iPhone|iPad|iPod/i.test(navigator.userAgent);
    const installata = matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
    if (ios && !installata) {
      throw new Error('Su iPhone aggiungi prima il negozio alla schermata Home.');
    }
    const permesso = await Notification.requestPermission();
    if (permesso !== 'granted') {
      throw new Error('Consenti le notifiche nelle impostazioni di questo dispositivo.');
    }
    const registrazione = await navigator.serviceWorker.register(
      new URL('service-worker.js', document.baseURI)
    );
    await registrazione.showNotification('Cai Corporation', {
      body: 'Notifica di prova: il negozio può inviare avvisi su questo dispositivo.',
      icon: new URL('icons/app-icon.svg', document.baseURI).href,
      badge: new URL('icons/app-icon.svg', document.baseURI).href,
      tag: 'cai-notifica-prova',
      renotify: true,
      vibrate: [250, 120, 250],
      data: {url: location.href}
    });
    avvisa('Notifica di prova inviata su questo dispositivo.');
  } catch (errore) {
    avvisa('Notifica non inviata: ' + errore.message);
  } finally {
    bottone.disabled = false;
  }
};
$('esci').onclick = () => {
  if (auth) fb.signOut(auth);
  profilo = null; carrello = {};
  scrivi('profilo', null); scrivi('carrello', {});
  $('accesso').close();
  aggiornaTestata();
};

// Nel carrello ogni voce è "id" oppure "id|colore"
const chiaveDi = (p, c) => c ? p.id + '|' + c.nome : String(p.id);
const nelCarrello = () => Object.entries(carrello).map(([chiave, quantita]) => {
  const p = prodotti.find(x => chiave.split('|')[0] === String(x.id));
  if (!p) return null;
  const colore = p.colori?.find(c => chiaveDi(p, c) === chiave) || null;
  if (chiaveDi(p, colore) !== chiave || (p.colori?.length && !colore)) return null;
  return {chiave, p, colore, quantita};
}).filter(Boolean);
function aggiornaTestata() {
  if (profilo) $('apriProfilo').textContent = profilo.nome[0].toUpperCase();
  else $('apriProfilo').innerHTML = iconaUtente;
  const n = nelCarrello().reduce((t, v) => t + v.quantita, 0);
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
  $('righe').replaceChildren(...lista.map(({chiave, p, colore, quantita}) => {
    const riga = elemento('div', '', 'riga'), img = elemento('img');
    img.src = fotoDi(p, colore)[0]; img.alt = '';
    const meno = elemento('button', '−'), piu = elemento('button', '+');
    meno.onclick = () => { cambia(chiave, -1); disegnaCarrello(); };
    piu.onclick = () => { cambia(chiave, 1); disegnaCarrello(); };
    const nome = p.titolo + (colore ? ' (' + colore.nome + ')' : '');
    riga.append(img, elemento('span', nome + ' · ' + euro(p.prezzo)), meno, elemento('b', quantita), piu);
    return riga;
  }));
  $('totale').textContent = lista.length ? 'Totale: ' + euro(lista.reduce((t, v) => t + v.p.prezzo * v.quantita, 0)) : 'Il carrello è vuoto.';
  $('ordina').hidden = !lista.length;
}

$('apriProfilo').onclick = () => apriAccesso();
$('apriCarrello').onclick = () => conProfilo(() => { $('esito').textContent = ''; disegnaCarrello(); $('carrello').showModal(); });
$('alCarrello').onclick = () => conProfilo(() => { cambia(chiaveDi(aperto, coloreScelto), 1); $('alCarrello').textContent = 'Aggiunto ✓'; });
$('ordina').textContent = 'Paga con carta';
$('ordina').onclick = () => conProfilo(async () => {
  if (!PAGAMENTI_URL) { $('esito').textContent = 'Pagamenti non ancora attivi.'; return; }
  $('ordina').disabled = true;
  $('esito').textContent = 'Apro la pagina di pagamento…';
  try {
    const risposta = await fetch(PAGAMENTI_URL, {
      method: 'POST',
      headers: {'Content-Type': 'application/json'},
      body: JSON.stringify({articoli: nelCarrello().map(v => ({id: v.p.id, colore: v.colore?.nome, quantita: v.quantita})), email: profilo.contatto})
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
$('fCategoria').replaceChildren(...CATEGORIE_PRODOTTO.map(c => {
  const sottocategoria = c.replace('Abbigliamento - ', '');
  const etichetta = c.startsWith('Abbigliamento - ')
    ? 'Abbigliamento — ' + (sottocategoria === 'Bambino' ? 'Bambini' : sottocategoria)
    : c;
  return new Option(etichetta, c);
}));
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
  const idCondiviso = new URLSearchParams(location.search).get('prodotto');
  if (idCondiviso) {
    const prodottoCondiviso = prodotti.find(p => String(p.id) === idCondiviso);
    if (prodottoCondiviso) mostraDettaglio(prodottoCondiviso);
    else avvisa('Il prodotto condiviso non è più disponibile.');
  }
  aggiornaTestata();
})();
