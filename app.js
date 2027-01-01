// Incolla qui i dati di Firebase per attivare il vero accesso con Google
const FIREBASE_CONFIG = {
  apiKey: 'AIzaSyDSPBt5OgmY5JJFoIOaafWmyvqjKoWHfhU',
  authDomain: 'cai-corporation.firebaseapp.com',
  projectId: 'cai-corporation',
  appId: '1:952265206489:web:1f20ac46a149f8a46aacc8'
};
const FIREBASE_OWNER_EMAIL = '';

const MAX_FOTO = 5;

// Incolla qui l'indirizzo del tuo Worker Cloudflare
const PAGAMENTI_URL = 'https://cai-pagamenti.caibusiness012.workers.dev';

// Cambia qui le categorie principali
const CATEGORIE = ['Abbigliamento', 'Elettronica', 'Casa', 'Sport', 'Profumi', 'Accessori', 'Spedizione rapida', 'Lavoro', 'Best Finds', 'Altro'];
const SOTTOCATEGORIE_ABBIGLIAMENTO = ['Uomo', 'Donna', 'Bambino', 'Neonato', 'Scarpe', 'Maglie', 'Pantaloni', 'Giacche', 'Accessori'];
const CATEGORIE_PRODOTTO = [
  ...CATEGORIE,
  ...SOTTOCATEGORIE_ABBIGLIAMENTO.map(nome => 'Abbigliamento - ' + nome)
];

const $ = id => document.getElementById(id);
const euro = n => new Intl.NumberFormat('it-IT', {style:'currency', currency:'EUR'}).format(n);

let prodotti = [], categoria = 'Home', foto = [], idModifica = null, aperto = null, db = null, firestoreApi = null;
let colori = [], coloreScelto = null, tagliaScelta = null, caricamenti = 0;
let categorieEspanse = false;
let recensioni = [], stopRecensioni = null, stelleScelte = 0, versioneRecensioneForm = '';

const categorieDi = p => Array.isArray(p?.categoria)
  ? p.categoria
  : (p?.categoria ? [p.categoria] : []);
const eAbbigliamento = p => categorieDi(p).some(c =>
  c === 'Abbigliamento' || c.startsWith('Abbigliamento -'));
const taglieDi = p => Array.isArray(p?.taglie) ? p.taglie : [];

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
  const categorieRimanenti = CATEGORIE.filter(c => c !== 'Best Finds');
  const categorieVisibili = categorieEspanse
    ? CATEGORIE
    : ['Best Finds', ...categorieRimanenti.slice(0, 5)];
  const elementi = ['Home', ...categorieVisibili].map(c => {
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
  const espandi = elemento('button', categorieEspanse ? '▲ Meno' : '▼ Più');
  espandi.setAttribute('aria-expanded', String(categorieEspanse));
  espandi.onclick = () => {
    categorieEspanse = !categorieEspanse;
    disegnaCategorie();
  };
  elementi.push(espandi);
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
  if (categoria === 'Home' && !testo) {
    disegnaHome();
    decoraHome();
    return;
  }
  const lista = prodotti.filter(p => {
    const categorie = categorieDi(p);
    const categoriaCorretta = categoria === 'Home'
      || categorie.includes(categoria)
      || (categoria === 'Abbigliamento' && categorie.some(c => c === 'Abbigliamento' || c.startsWith('Abbigliamento -')));
    return categoriaCorretta
      && (p.titolo + ' ' + p.descrizione).toLowerCase().includes(testo);
  });

  $('homeNegozio').hidden = true;
  $('griglia').hidden = false;
  $('griglia').replaceChildren(...lista.map(creaSchedaProdotto));
  $('vuoto').hidden = lista.length > 0;
}

// Banner, categorie con foto e catalogo completo nella Home
function decoraHome() {
  const vai = c => { categoria = c; disegnaCategorie(); disegnaProdotti(); scrollTo({top: 0}); };
  const immagine = p => { const img = elemento('img'); img.src = fotoDi(p)[0] || 'logo.png'; img.alt = ''; return img; };

  $('vetrinaFoto').replaceChildren(...prodotti.filter(p => fotoDi(p).length).slice(0, 3).map(immagine));
  $('scopri').onclick = () => vai('Best Finds');

  const conProdotti = CATEGORIE.map(c => [c, prodotti.find(p => categorieDi(p).includes(c) && fotoDi(p).length)])
    .filter(([c, p]) => p && !c.startsWith('Abbigliamento -'));
  $('cerchiCategorie').replaceChildren(...conProdotti.map(([c, p]) => {
    const b = elemento('button');
    b.type = 'button';
    b.append(immagine(p), elemento('span', c));
    b.onclick = () => vai(c);
    return b;
  }));

  // I riquadri senza prodotti restano nascosti
  for (const id of ['prodottiRecenti', 'prodottiConsigliati']) {
    $(id).parentElement.hidden = !$(id).querySelector('.scheda');
  }
  $('tuttiProdotti').replaceChildren(...prodotti.map(creaSchedaProdotto));
  $('vuoto').hidden = prodotti.length > 0;
}

function creaSchedaProdotto(p) {
  const scheda = elemento('button', '', categorieDi(p).includes('Best Finds') ? 'scheda best' : 'scheda');
  const img = elemento('img'); img.src = fotoDi(p)[0]; img.alt = p.titolo;
  const info = elemento('div');
  info.append(elemento('h3', p.titolo), elemento('p', p.descrizione), elemento('strong', euro(p.prezzo)));
  scheda.append(img, info);
  scheda.onclick = () => mostraDettaglio(p);
  return scheda;
}

function disegnaHome() {
  $('homeNegozio').hidden = false;
  $('griglia').hidden = true;
  $('vuoto').hidden = true;

  const recenti = leggi('recenti', []);
  const prodottiRecenti = recenti
    .map(id => prodotti.find(p => String(p.id) === String(id)))
    .filter(Boolean);
  if (prodottiRecenti.length) {
    $('prodottiRecenti').replaceChildren(...prodottiRecenti.map(creaSchedaProdotto));
  } else {
    $('prodottiRecenti').replaceChildren(elemento('p', 'I prodotti visualizzati di recente appariranno qui.', 'nota-home'));
  }

  const interessi = leggi('interessi', {});
  const categorieOsservate = Object.entries(interessi)
    .filter(([, conteggio]) => conteggio > 0)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 3)
    .map(([c]) => c);

  if (!categorieOsservate.length) {
    $('prodottiConsigliati').replaceChildren(
      elemento('p', 'Esplora i prodotti: inizieremo a suggerirti categorie simili.', 'nota-home')
    );
    return;
  }

  const consigliati = [...prodotti]
    .map(p => {
      const punteggio = categorieDi(p).reduce((totale, c) => {
        const categorieDaValutare = c.startsWith('Abbigliamento')
          ? [c, 'Abbigliamento']
          : [c];
        const migliorIndice = categorieDaValutare
          .map(v => categorieOsservate.indexOf(v))
          .filter(v => v >= 0)
          .reduce((minimo, v) => Math.min(minimo, v), categorieOsservate.length);
        if (migliorIndice < categorieOsservate.length) {
          return totale + (categorieOsservate.length - migliorIndice);
        }
        return totale;
      }, 0);
      return {p, punteggio};
    })
    .filter(v => v.punteggio > 0)
    .sort((a, b) => b.punteggio - a.punteggio)
    .slice(0, 12)
    .map(v => v.p);

  if (consigliati.length) {
    $('prodottiConsigliati').replaceChildren(...consigliati.map(creaSchedaProdotto));
  } else {
    $('prodottiConsigliati').replaceChildren(
      elemento('p', 'Nessun prodotto disponibile nelle categorie osservate.', 'nota-home')
    );
  }
}

function registraVisualizzazione(p) {
  const recenti = leggi('recenti', []).filter(id => String(id) !== String(p.id));
  recenti.unshift(String(p.id));
  scrivi('recenti', recenti.slice(0, 12));

  const interessi = leggi('interessi', {});
  categorieDi(p).forEach(c => {
    interessi[c] = (interessi[c] || 0) + 1;
    if (c.startsWith('Abbigliamento')) interessi.Abbigliamento = (interessi.Abbigliamento || 0) + 1;
  });
  scrivi('interessi', interessi);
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
  $('fLinkOrigine').value = p?.linkOrigine || '';
  $('titoloModulo').textContent = p ? 'Modifica prodotto' : 'Nuovo prodotto';
  $('errore').textContent = '';
  if (p) {
    $('fTitolo').value = p.titolo;
    $('fDescrizione').value = p.descrizione;
    $('fPrezzo').value = p.prezzo;
    [...$('listaCategorie').querySelectorAll('input')].forEach(casella =>
      casella.checked = categorieDi(p).includes(casella.value));
  } else if (categoria !== 'Home') {
    [...$('listaCategorie').querySelectorAll('input')].forEach(casella =>
      casella.checked = casella.value === categoria);
  }
  aggiornaLimiteCategorie();
  aggiornaCampoTaglie();
  $('fTaglieDisponibili').value = p ? taglieDi(p).join(', ') : '';
  $('fotoProdotto').replaceChildren(selettoreFoto(foto));
  disegnaColori();
  $('modulo').showModal();
}

function aggiornaCampoTaglie() {
  const selezionate = [...$('listaCategorie').querySelectorAll('input:checked')].map(casella => casella.value);
  const abbigliamento = eAbbigliamento({categoria: selezionate});
  $('fTaglie').hidden = !abbigliamento;
  $('fTaglieDisponibili').required = abbigliamento;
}

function aggiornaLimiteCategorie() {
  const caselle = [...$('listaCategorie').querySelectorAll('input')];
  const selezionatePrincipali = caselle.filter(casella =>
    casella.checked && !casella.value.startsWith('Abbigliamento -')
  ).length;
  caselle.forEach(casella => {
    const sottocategoria = casella.value.startsWith('Abbigliamento -');
    casella.disabled = !sottocategoria
      && selezionatePrincipali >= 3
      && !casella.checked;
  });
  $('errore').textContent = '';
  aggiornaCampoTaglie();
}

$('form').onsubmit = async e => {
  e.preventDefault();
  if (caricamenti) { $('errore').textContent = 'Attendi il caricamento delle immagini e riprova.'; return; }
  const categorie = [...$('listaCategorie').querySelectorAll('input:checked')].map(casella => casella.value);
  if (!categorie.length) { $('errore').textContent = 'Seleziona almeno una categoria.'; return; }
  const categoriePrincipali = categorie.filter(c => !c.startsWith('Abbigliamento -'));
  if (categoriePrincipali.length > 3) { $('errore').textContent = 'Puoi selezionare al massimo 3 categorie principali.'; return; }
  const nomi = colori.map(c => c.nome.trim().toLowerCase());
  if (nomi.some(n => !n)) { $('errore').textContent = 'Scrivi il nome di ogni colore.'; return; }
  if (new Set(nomi).size !== nomi.length) { $('errore').textContent = 'Due colori hanno lo stesso nome.'; return; }
  if (!foto.length && (!colori.length || colori.some(c => !c.foto.length))) {
    $('errore').textContent = 'Aggiungi le immagini del prodotto, oppure almeno una per ogni colore.'; return;
  }
  const abbigliamento = eAbbigliamento({categoria: categorie});
  const taglie = abbigliamento
    ? [...new Set($('fTaglieDisponibili').value.split(',').map(t => t.trim()).filter(Boolean))]
    : [];
  if (abbigliamento && !taglie.length) {
    $('errore').textContent = 'Inserisci almeno una taglia disponibile.';
    return;
  }
  const p = {
    id: idModifica ?? Date.now(),
    titolo: $('fTitolo').value.trim(),
    descrizione: $('fDescrizione').value.trim(),
    prezzo: Number($('fPrezzo').value),
    categoria: categorie,
    foto: [...foto],
    linkOrigine: $('fLinkOrigine').value.trim(),
    taglie,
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

function disegnaInfoProdotti() {
  $('listaInfoProdotti').replaceChildren(...prodotti.map(p => {
    const riga = elemento('div', '', 'info-prodotto');
    const img = elemento('img');
    img.src = fotoDi(p)[0] || '';
    img.alt = p.titolo;
    img.onerror = () => img.hidden = true;

    const dati = elemento('div', '', 'info-prodotto-dati');
    dati.append(
      elemento('b', p.titolo),
      elemento('span', euro(p.prezzo)),
      elemento('span', categorieDi(p).join(', ') || 'Nessuna categoria')
    );

    if (p.linkOrigine) {
      const link = elemento('a', 'Apri link prodotto', 'primario');
      link.href = p.linkOrigine;
      link.target = '_blank';
      link.rel = 'noopener noreferrer';
      riga.append(img, dati, link);
    } else {
      riga.append(img, dati, elemento('button', 'Link non inserito'));
      riga.lastElementChild.disabled = true;
    }
    return riga;
  }));
  if (!prodotti.length) {
    $('listaInfoProdotti').replaceChildren(elemento('p', 'Nessun prodotto disponibile.', 'nota'));
  }
}

$('visualizzaInfoProdotti').onclick = () => {
  disegnaInfoProdotti();
  $('infoProdottiModulo').showModal();
};

/* ---------- Dettaglio ---------- */
function mostraDettaglio(p) {
  aperto = p;
  segnaPreferito();
  registraVisualizzazione(p);
  coloreScelto = p.colori?.[0] || null;
  tagliaScelta = taglieDi(p)[0] || null;
  $('dTitolo').textContent = p.titolo;
  $('dPrezzo').textContent = euro(p.prezzo);
  $('sceltaColori').hidden = !coloreScelto;
  $('bottoniColore').replaceChildren(...(p.colori || []).map(c => {
    const b = elemento('button', c.nome);
    b.type = 'button';
    b.onclick = () => { coloreScelto = c; mostraColore(); };
    return b;
  }));
  const taglie = taglieDi(p);
  $('sceltaTaglie').hidden = !taglie.length;
  $('tagliaProdotto').replaceChildren(...taglie.map(t => new Option(t, t)));
  $('tagliaProdotto').value = tagliaScelta || '';
  $('tagliaProdotto').onchange = () => { tagliaScelta = $('tagliaProdotto').value; $('alCarrello').textContent = 'Aggiungi al carrello'; };
  $('elimina').textContent = 'Elimina';
  $('alCarrello').textContent = 'Aggiungi al carrello';
  $('dettaglio').showModal();
  mostraColore();
  caricaRecensioni(p);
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

function disegnaStelleRecensione() {
  [...$('stelleRecensione').children].forEach((b, i) => {
    b.setAttribute('aria-pressed', String(i < stelleScelte));
  });
}
$('stelleRecensione').replaceChildren(...Array.from({length: 5}, (_, i) => {
  const valore = i + 1;
  const b = elemento('button', '★', 'stella-recensione');
  b.type = 'button';
  b.setAttribute('aria-label', valore + (valore === 1 ? ' stella' : ' stelle'));
  b.setAttribute('aria-pressed', 'false');
  b.onclick = () => { stelleScelte = valore; disegnaStelleRecensione(); };
  return b;
}));

function puoModerareRecensioni() {
  return owner && FIREBASE_OWNER_EMAIL
    && auth?.currentUser?.email?.toLowerCase() === FIREBASE_OWNER_EMAIL.toLowerCase();
}

function aggiornaVistaRecensioni() {
  const media = recensioni.length
    ? recensioni.reduce((somma, r) => somma + r.stelle, 0) / recensioni.length
    : 0;
  const riepilogo = $('riepilogoRecensioni');
  if (!recensioni.length) {
    riepilogo.textContent = 'Ancora nessuna recensione.';
  } else {
    const stelle = elemento('span', '★'.repeat(Math.round(media)) + '☆'.repeat(5 - Math.round(media)), 'stelle-lettura');
    stelle.setAttribute('aria-label', 'Valutazione media ' + media.toLocaleString('it-IT', {maximumFractionDigits: 1}) + ' su 5');
    const testo = elemento('span', media.toLocaleString('it-IT', {maximumFractionDigits: 1}) + ' su 5 · ' +
      recensioni.length + (recensioni.length === 1 ? ' recensione' : ' recensioni'));
    riepilogo.replaceChildren(stelle, testo);
  }

  const utente = auth?.currentUser;
  $('formRecensione').hidden = !utente;
  $('invitoRecensione').hidden = Boolean(utente);
  $('accediRecensione').hidden = Boolean(utente);
  const mia = utente && recensioni.find(r => r.uid === utente.uid);
  const versione = utente?.uid + ':' + (mia?.versione || (mia ? 'esistente' : 'nuova'));
  if (versione !== versioneRecensioneForm) {
    versioneRecensioneForm = versione;
    stelleScelte = mia?.stelle || 0;
    $('testoRecensione').value = mia?.testo || '';
    $('inviaRecensione').textContent = mia ? 'Aggiorna recensione' : 'Pubblica recensione';
    disegnaStelleRecensione();
  }

  $('listaRecensioni').replaceChildren(...recensioni.map(r => {
    const scheda = elemento('article', '', 'recensione');
    const intestazione = elemento('div', '', 'intestazione-recensione');
    const autore = elemento('strong', r.autore);
    const voto = elemento('span', '★'.repeat(r.stelle) + '☆'.repeat(5 - r.stelle), 'stelle-lettura');
    voto.setAttribute('aria-label', r.stelle + (r.stelle === 1 ? ' stella su 5' : ' stelle su 5'));
    intestazione.append(autore, voto);
    const testo = elemento('p', r.testo);
    const dettagli = elemento('div', '', 'dettagli-recensione');
    const data = r.creata?.toDate?.();
    if (data) dettagli.append(elemento('time', data.toLocaleDateString('it-IT')));
    const utenteProprietario = utente?.uid === r.uid;
    if (utenteProprietario || puoModerareRecensioni()) {
      const elimina = elemento('button', 'Elimina', 'elimina-recensione');
      elimina.type = 'button';
      elimina.onclick = () => eliminaRecensione(r);
      dettagli.append(elimina);
    }
    scheda.append(intestazione, testo, dettagli);
    return scheda;
  }));
}

function caricaRecensioni(p) {
  stopRecensioni?.();
  stopRecensioni = null;
  recensioni = [];
  stelleScelte = 0;
  versioneRecensioneForm = '';
  $('testoRecensione').value = '';
  $('esitoRecensione').textContent = '';
  $('riepilogoRecensioni').textContent = 'Carico le recensioni…';
  $('listaRecensioni').replaceChildren();
  aggiornaVistaRecensioni();
  if (!db || !firestoreApi) {
    $('esitoRecensione').textContent = 'Servizio recensioni non disponibile: controlla la configurazione Firebase.';
    return;
  }

  const raccolta = firestoreApi.collection(db, 'products', String(p.id), 'reviews');
  stopRecensioni = firestoreApi.onSnapshot(
    firestoreApi.query(raccolta, firestoreApi.orderBy('creata', 'desc')),
    snapshot => {
      recensioni = snapshot.docs.map(documento => ({
        id: documento.id,
        ...documento.data(),
        versione: documento.updateTime?.toMillis()
      }));
      aggiornaVistaRecensioni();
    },
    errore => {
      $('esitoRecensione').textContent = 'Impossibile caricare le recensioni: ' + errore.message;
    }
  );
}

async function eliminaRecensione(recensione) {
  const puoEliminare = auth?.currentUser?.uid === recensione.uid || puoModerareRecensioni();
  if (!puoEliminare || !db || !firestoreApi) return;
  if (!confirm('Vuoi eliminare questa recensione?')) return;
  try {
    await firestoreApi.deleteDoc(firestoreApi.doc(db, 'products', String(aperto.id), 'reviews', recensione.id));
    $('esitoRecensione').textContent = 'Recensione eliminata.';
  } catch (errore) {
    $('esitoRecensione').textContent = 'Eliminazione non riuscita: ' + errore.message;
  }
}

$('accediRecensione').onclick = async () => {
  try {
    await firebasePronto;
    if (auth) await auth.authStateReady();
    if (auth?.currentUser) return;
    profilo = null;
    scrivi('profilo', null);
    aggiornaTestata();
    apriAccesso();
  } catch (errore) {
    $('esitoRecensione').textContent = 'Accesso non disponibile: ' + errore.message;
  }
};

$('formRecensione').onsubmit = async evento => {
  evento.preventDefault();
  const testo = $('testoRecensione').value.trim();
  if (!stelleScelte) {
    $('esitoRecensione').textContent = 'Seleziona da una a cinque stelle.';
    return;
  }
  if (!testo) {
    $('esitoRecensione').textContent = 'Scrivi il testo della recensione.';
    return;
  }

  $('inviaRecensione').disabled = true;
  $('esitoRecensione').textContent = 'Salvataggio in corso…';
  try {
    const utente = await utenteFirebase();
    if (!db || !firestoreApi || !aperto) throw new Error('Servizio recensioni non disponibile.');
    const precedente = recensioni.find(r => r.uid === utente.uid);
    await firestoreApi.setDoc(
      firestoreApi.doc(db, 'products', String(aperto.id), 'reviews', utente.uid),
      {
        uid: utente.uid,
        autore: (utente.displayName || profilo?.nome || 'Cliente').trim().slice(0, 40),
        stelle: stelleScelte,
        testo: testo.slice(0, 1000),
        creata: precedente?.creata || firestoreApi.serverTimestamp(),
        modificata: firestoreApi.serverTimestamp()
      }
    );
    $('esitoRecensione').textContent = 'Recensione salvata.';
  } catch (errore) {
    $('esitoRecensione').textContent = 'Salvataggio non riuscito: ' + errore.message;
  } finally {
    $('inviaRecensione').disabled = false;
  }
};

$('dettaglio').addEventListener('close', () => {
  stopRecensioni?.();
  stopRecensioni = null;
  recensioni = [];
});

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
  ['scelta','formAccesso'].forEach(x => $(x).hidden = x !== id);
}
function apriAccesso() {
  if (profilo) return apriAccount('menu');
  mostraParte('scelta');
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
let fb = null, auth = null, firebasePronto = null;
if (FIREBASE_CONFIG.apiKey) {
  const base = 'https://www.gstatic.com/firebasejs/12.0.0/';
  const bottone = document.querySelector('[data-metodo=Google]');
  bottone.disabled = true;
  firebasePronto = Promise.all([
    import(base + 'firebase-app.js'),
    import(base + 'firebase-auth.js'),
    import(base + 'firebase-firestore.js')
  ]).then(async ([app, a, firestore]) => {
    fb = a;
    const firebaseApp = app.initializeApp(FIREBASE_CONFIG);
    auth = a.getAuth(firebaseApp);
    db = firestore.getFirestore(firebaseApp);
    firestoreApi = firestore;
    await auth.authStateReady();
    aggiornaVistaRecensioni();
    if (aperto && $('dettaglio').open) caricaRecensioni(aperto);
    bottone.disabled = false;
    bottone.onclick = async () => {
      try {
        const {user} = await fb.signInWithPopup(auth, new fb.GoogleAuthProvider());
        profilo = {nome: user.displayName || user.email, metodo: 'Google', contatto: user.email, vero: true};
        scrivi('profilo', profilo);
        const azione = inSospeso;
        $('accesso').close();
        aggiornaTestata();
        aggiornaVistaRecensioni();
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
        aggiornaVistaRecensioni();
        if (azione) azione();
      } catch (err) { spiega(err); }
      $('inviaAccesso').disabled = false;
    };
  }).catch(err => {
    $('esitoRecensione').textContent = 'Firebase non disponibile: ' + err.message;
    alert('Impossibile caricare Firebase: controlla la connessione.');
  });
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
      icon: new URL('icons/app-icon-192.png', document.baseURI).href,
      badge: new URL('icons/app-icon-192.png', document.baseURI).href,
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
  $('account').close();
  aggiornaTestata();
  aggiornaVistaRecensioni();
};

// Nel carrello ogni voce contiene id, colore e, per l'abbigliamento, taglia.
const chiaveDi = (p, c, t = null) => {
  if (t) return p.id + '|' + (c?.nome || '') + '|' + t;
  return c ? p.id + '|' + c.nome : String(p.id);
};
const nelCarrello = () => Object.entries(carrello).map(([chiave, quantita]) => {
  const p = prodotti.find(x => chiave.split('|')[0] === String(x.id));
  if (!p) return null;
  if (taglieDi(p).length) {
    const colori = p.colori?.length ? p.colori : [null];
    for (const colore of colori) {
      for (const taglia of taglieDi(p)) {
        if (chiaveDi(p, colore, taglia) === chiave) return {chiave, p, colore, taglia, quantita};
      }
    }
    return null;
  }
  const colore = p.colori?.find(c => chiaveDi(p, c) === chiave) || null;
  if (chiaveDi(p, colore) !== chiave || (p.colori?.length && !colore)) return null;
  return {chiave, p, colore, taglia: null, quantita};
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
  $('righe').replaceChildren(...lista.map(({chiave, p, colore, taglia, quantita}) => {
    const riga = elemento('div', '', 'riga'), img = elemento('img');
    img.src = fotoDi(p, colore)[0]; img.alt = '';
    const meno = elemento('button', '−'), piu = elemento('button', '+');
    meno.onclick = () => { cambia(chiave, -1); disegnaCarrello(); };
    piu.onclick = () => { cambia(chiave, 1); disegnaCarrello(); };
    const variante = [
      colore ? colore.nome : null,
      taglia ? 'Taglia ' + taglia : null
    ].filter(Boolean).join(', ');
    const nome = p.titolo + (variante ? ' (' + variante + ')' : '');
    riga.append(img, elemento('span', nome + ' · ' + euro(p.prezzo)), meno, elemento('b', quantita), piu);
    return riga;
  }));
  $('totale').textContent = lista.length ? 'Totale: ' + euro(lista.reduce((t, v) => t + v.p.prezzo * v.quantita, 0)) : 'Il carrello è vuoto.';
  $('ordina').hidden = $('rigaAccetto').hidden = !lista.length;
}

$('apriProfilo').onclick = () => apriAccesso();
$('apriCarrello').onclick = () => conProfilo(() => { $('esito').textContent = ''; disegnaCarrello(); $('carrello').showModal(); });
$('alCarrello').onclick = () => conProfilo(() => {
  if (taglieDi(aperto).length && !tagliaScelta) {
    avvisa('Seleziona una taglia prima di aggiungere al carrello.');
    return;
  }
  cambia(chiaveDi(aperto, coloreScelto, tagliaScelta), 1);
  $('alCarrello').textContent = 'Aggiunto ✓';
});
$('ordina').textContent = 'Ordina e paga';
$('ordina').onclick = () => conProfilo(async () => {
  if (!PAGAMENTI_URL) { $('esito').textContent = 'Pagamenti non ancora attivi.'; return; }
  if (!$('accettoTermini').checked) { $('esito').textContent = 'Per continuare spunta la casella delle Condizioni di vendita.'; return; }
  $('ordina').disabled = true;
  $('esito').textContent = 'Apro la pagina di pagamento…';
  try {
    const risposta = await fetch(PAGAMENTI_URL, {
      method: 'POST',
      headers: {'Content-Type': 'application/json'},
      body: JSON.stringify({articoli: nelCarrello().map(v => ({id: v.p.id, colore: v.colore?.nome, taglia: v.taglia, quantita: v.quantita})), email: profilo.contatto})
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

/* ---------- I miei ordini e tracciamento ---------- */
const PASSI = ['Ricevuto', 'Spedito', 'In consegna', 'Consegnato'];
function schedaOrdine(o) {
  const scheda = elemento('article', '', 'ordine');
  const stato = o.stato.toLowerCase().replaceAll('_', ' ');
  const passo = Math.max(0, PASSI.findIndex(p => p.toLowerCase() === stato));
  scheda.append(
    elemento('h3', 'Ordine ' + o.numero + ' · ' + new Date(o.data * 1000).toLocaleDateString('it-IT')),
    elemento('p', o.articoli),
    elemento('strong', euro(o.totale))
  );
  if (o.recesso) scheda.append(elemento('p', 'Recesso richiesto il ' + new Date(o.recesso).toLocaleString('it-IT'), 'nota'));
  const barra = elemento('ol', '', 'passi');
  barra.append(...PASSI.map((nome, i) => elemento('li', nome, i <= passo ? 'fatto' : '')));
  scheda.append(barra);
  if (o.tracking) {
    scheda.append(elemento('p', (o.corriere ? o.corriere + ' · ' : '') + 'Codice: ' + o.tracking));
    const link = elemento('a', 'Segui il pacco →');
    link.href = 'https://t.17track.net/it#nums=' + encodeURIComponent(o.tracking);
    link.target = '_blank';
    link.rel = 'noopener';
    scheda.append(link);
  }
  return scheda;
}
async function mostraOrdini() {
  $('account').close();
  $('listaOrdini').replaceChildren();
  $('confermaEmail').hidden = true;
  $('notaOrdini').textContent = 'Carico i tuoi ordini…';
  $('ordini').showModal();
  try {
    await firebasePronto;
    if (!auth) throw new Error('Accesso non ancora pronto, riprova tra poco.');
    await auth.authStateReady();
    const utente = auth.currentUser;
    if (!utente) throw new Error('Esci e accedi di nuovo.');
    await utente.reload();
    if (!utente.emailVerified) {
      $('notaOrdini').textContent = 'Per vedere gli ordini conferma la tua email, poi riapri questa finestra.';
      $('confermaEmail').hidden = false;
      $('confermaEmail').onclick = async () => {
        try {
          await fb.sendEmailVerification(utente);
          $('notaOrdini').textContent = 'Email inviata a ' + utente.email + ' (controlla anche lo spam).';
        } catch { $('notaOrdini').textContent = 'Email non inviata, riprova più tardi.'; }
      };
      return;
    }
    const risposta = await fetch(PAGAMENTI_URL, {
      method: 'POST',
      headers: {'Content-Type': 'application/json'},
      body: JSON.stringify({azione: 'ordini', token: await utente.getIdToken(true)})
    });
    const dati = await risposta.json();
    if (dati.errore === 'Carrello non valido') throw new Error('Il programma su Cloudflare non è aggiornato.');
    if (!dati.ordini) throw new Error(dati.errore);
    $('notaOrdini').textContent = dati.ordini.length ? '' : 'Non hai ancora ordini.';
    $('listaOrdini').replaceChildren(...dati.ordini.map(schedaOrdine));
  } catch (err) {
    $('notaOrdini').textContent = 'Non riesco a mostrare gli ordini. ' + (err.message || '');
  }
}
$('apriOrdini').onclick = mostraOrdini;
$('iconaOrdini').onclick = () => conProfilo(mostraOrdini);

/* ---------- Area account ---------- */
const TITOLI = {menu: 'Il mio account', preferiti: 'Preferiti', impostazioni: 'Impostazioni', gestione: 'Gestione account', recesso: 'Recesso', documenti: 'Privacy e condizioni'};
function apriAccount(pagina) {
  if ($('accesso').open) $('accesso').close();
  document.querySelectorAll('[data-pagina]').forEach(s => s.hidden = s.dataset.pagina !== pagina);
  $('titoloAccount').textContent = TITOLI[pagina];
  $('indietroAccount').hidden = pagina === 'menu' || !profilo;
  if (profilo) {
    $('pNome').textContent = profilo.nome;
    $('pInfo').textContent = 'Accesso con ' + profilo.metodo + (profilo.contatto ? ' · ' + profilo.contatto : '');
  }
  if (pagina === 'preferiti') disegnaPreferiti();
  if (pagina === 'gestione') {
    $('nuovoNome').value = profilo.nome;
    $('cambiaPassword').hidden = profilo.metodo !== 'Email';
    $('esitoGestione').textContent = '';
  }
  if (pagina === 'recesso') {
    $('formRecesso').reset();
    $('formRecesso').hidden = false;
    $('confermaRecessoBox').hidden = $('ricevutaRecesso').hidden = true;
    $('continuaRecesso').hidden = false;
    $('esitoRecesso').textContent = '';
    if (profilo) { $('rNome').value = profilo.nome; $('rEmail').value = profilo.contatto || ''; }
  }
  if (!$('account').open) $('account').showModal();
  $('account').scrollTop = 0;
}
$('indietroAccount').onclick = () => apriAccount('menu');
document.querySelectorAll('[data-vai]').forEach(b => b.onclick = () => apriAccount(b.dataset.vai));
$('recessoPiede').onclick = () => apriAccount('recesso');

// Preferiti: salvati su questo dispositivo, separati per email
const chiavePreferiti = () => profilo?.contatto || 'ospite';
const preferitiDi = () => (leggi('preferiti', {}) || {})[chiavePreferiti()] || [];
function segnaPreferito() {
  const si = !!profilo && preferitiDi().includes(String(aperto.id));
  $('preferito').textContent = si ? '♥ Salvato' : '♡ Preferiti';
  $('preferito').setAttribute('aria-pressed', si);
}
$('preferito').onclick = () => conProfilo(() => {
  const tutti = leggi('preferiti', {}) || {}, id = String(aperto.id), lista = preferitiDi();
  tutti[chiavePreferiti()] = lista.includes(id) ? lista.filter(x => x !== id) : [...lista, id];
  scrivi('preferiti', tutti);
  segnaPreferito();
});
function disegnaPreferiti() {
  const lista = preferitiDi().map(id => prodotti.find(p => String(p.id) === id)).filter(Boolean);
  $('listaPreferiti').replaceChildren(...lista.map(p => {
    const scheda = creaSchedaProdotto(p), apri = scheda.onclick;
    scheda.onclick = e => { $('account').close(); apri.call(scheda, e); };
    return scheda;
  }));
  $('notaPreferiti').textContent = lista.length ? '' : 'Non hai ancora preferiti: apri un prodotto e premi ♡.';
}

// Impostazioni
function applicaTema(tema) {
  if (tema) document.documentElement.dataset.tema = tema;
  else delete document.documentElement.dataset.tema;
}
applicaTema(leggi('tema', ''));
$('sceltaTema').value = leggi('tema', '') || '';
$('sceltaTema').onchange = () => { scrivi('tema', $('sceltaTema').value); applicaTema($('sceltaTema').value); };
$('cancellaCronologia').onclick = () => {
  try { localStorage.removeItem('recenti'); localStorage.removeItem('interessi'); } catch {}
  location.reload();
};

// Gestione account
async function utenteFirebase() {
  await firebasePronto;
  if (auth) await auth.authStateReady();
  if (!auth?.currentUser) throw new Error('Esci e accedi di nuovo.');
  return auth.currentUser;
}
$('formNome').onsubmit = async e => {
  e.preventDefault();
  const nome = $('nuovoNome').value.trim();
  if (!nome) return;
  try {
    await fb.updateProfile(await utenteFirebase(), {displayName: nome});
    profilo.nome = nome;
    scrivi('profilo', profilo);
    aggiornaTestata();
    $('esitoGestione').textContent = 'Nome salvato.';
  } catch (err) { $('esitoGestione').textContent = 'Nome non salvato. ' + err.message; }
};
$('cambiaPassword').onclick = async () => {
  try {
    const utente = await utenteFirebase();
    await fb.sendPasswordResetEmail(auth, utente.email);
    $('esitoGestione').textContent = 'Ti abbiamo inviato un link per cambiare password (controlla anche lo spam).';
  } catch (err) { $('esitoGestione').textContent = 'Email non inviata. ' + err.message; }
};
$('eliminaAccount').onclick = async () => {
  if (!confirm('Eliminare definitivamente il tuo account? I dati degli ordini già fatti restano per gli obblighi fiscali.')) return;
  try {
    await fb.deleteUser(await utenteFirebase());
    const tutti = leggi('preferiti', {}) || {};
    delete tutti[chiavePreferiti()];
    scrivi('preferiti', tutti);
    $('esci').onclick();
    avvisa('Account eliminato.');
  } catch (err) {
    $('esitoGestione').textContent = err.code === 'auth/requires-recent-login'
      ? 'Per sicurezza esci, accedi di nuovo e ripeti.' : 'Account non eliminato. ' + err.message;
  }
};

// Recesso: due passaggi, poi ricevuta con data e ora
$('formRecesso').onsubmit = e => {
  e.preventDefault();
  $('continuaRecesso').hidden = true;
  $('confermaRecessoBox').hidden = false;
};
$('confermaRecesso').onclick = async () => {
  if (!$('formRecesso').reportValidity()) return;
  const dati = {nome: $('rNome').value.trim(), ordine: $('rOrdine').value.trim().toUpperCase(), email: $('rEmail').value.trim()};
  $('confermaRecesso').disabled = true;
  $('esitoRecesso').textContent = 'Invio in corso…';
  try {
    const risposta = await fetch(PAGAMENTI_URL, {
      method: 'POST',
      headers: {'Content-Type': 'application/json'},
      body: JSON.stringify({azione: 'recesso', ...dati})
    });
    const esito = await risposta.json();
    if (!esito.data) throw new Error(esito.errore);
    const quando = new Date(esito.data).toLocaleString('it-IT', {timeZone: 'Europe/Rome'});
    $('formRecesso').hidden = true;
    $('esitoRecesso').textContent = 'Recesso ricevuto il ' + quando + '. Scarica e conserva la ricevuta.';
    $('ricevutaRecesso').href = URL.createObjectURL(new Blob([
      `Cai Corporation - Ricevuta di recesso\n\nDichiaro di recedere dal contratto relativo all'ordine ${dati.ordine}.\nNome: ${dati.nome}\nEmail: ${dati.email}\nTrasmesso il: ${quando} (ora italiana)\n`
    ], {type: 'text/plain'}));
    $('ricevutaRecesso').hidden = false;
  } catch (err) {
    $('esitoRecesso').textContent = 'Invio non riuscito. ' + (err.message || '') + ' Puoi recedere anche scrivendo ai contatti del venditore.';
  }
  $('confermaRecesso').disabled = false;
};

/* ---------- Avvio ---------- */
$('nuovo').onclick = () => apriModulo();
$('cerca').oninput = disegnaProdotti;
document.querySelectorAll('[data-chiudi]').forEach(b => b.onclick = () => b.closest('dialog').close());
document.querySelectorAll('dialog').forEach(dialog => {
  dialog.onclick = evento => {
    if (evento.target === dialog) dialog.close();
  };
});
$('listaCategorie').replaceChildren(...CATEGORIE_PRODOTTO.map(c => {
  const sottocategoria = c.replace('Abbigliamento - ', '');
  const etichetta = c.startsWith('Abbigliamento - ')
    ? 'Abbigliamento — ' + (sottocategoria === 'Bambino' ? 'Bambini' : sottocategoria)
    : c;
  const opzione = elemento('label', '', 'categoria-opzione');
  const casella = elemento('input');
  casella.type = 'checkbox';
  casella.value = c;
  casella.onchange = () => { aggiornaLimiteCategorie(); };
  opzione.append(casella, document.createTextNode(etichetta));
  return opzione;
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
    if (esito === 'ok') { carrello = {}; scrivi('carrello', carrello); avvisa('Grazie! Pagamento di prova completato.'); if (profilo) mostraOrdini(); }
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
