"""Server del proprietario: python3 server.py  poi apri http://localhost:8000
Salva i prodotti in products.json e le foto in images/. Online (GitHub Pages) non serve."""
import base64, hashlib, json, os, re, shutil, socket, sys, time
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

CARTELLA = Path(__file__).resolve().parent
PORTA = 8000
HOST_AMMESSI = {f"localhost:{PORTA}", f"127.0.0.1:{PORTA}"}


def salva(prodotti):
    immagini = CARTELLA / "images"
    immagini.mkdir(exist_ok=True)
    usate = set()
    voci = [v for p in prodotti for v in [p, *p.get("colori", [])]]
    for v in voci:
        foto = []
        for f in v["foto"][:5]:
            if f.startswith("data:image/jpeg;base64,"):
                dati = base64.b64decode(f.split(",", 1)[1])
                nome = hashlib.sha1(dati).hexdigest()[:16] + ".jpg"
                (immagini / nome).write_bytes(dati)
                f = "images/" + nome
            foto.append(f)
            usate.add(f)
        v["foto"] = foto

    file = CARTELLA / "products.json"
    if file.exists():
        shutil.copy(file, CARTELLA / "products.backup.json")
    risultato = {"aggiornato": int(time.time() * 1000), "prodotti": prodotti}
    temporaneo = CARTELLA / "products.tmp"
    temporaneo.write_text(json.dumps(risultato, ensure_ascii=False, indent=2), encoding="utf-8")
    os.replace(temporaneo, file)

    # elimina le foto che nessun prodotto usa più
    for f in immagini.glob("*.jpg"):
        if re.fullmatch(r"[0-9a-f]{16}\.jpg", f.name) and "images/" + f.name not in usate:
            f.unlink()
    return risultato


class Gestore(SimpleHTTPRequestHandler):
    def end_headers(self):
        self.send_header("Cache-Control", "no-store")
        super().end_headers()

    def rispondi(self, dati):
        corpo = json.dumps(dati).encode()
        self.send_response(200)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(corpo)))
        self.end_headers()
        self.wfile.write(corpo)

    def do_GET(self):
        if self.path.split("?")[0] == "/api/owner":
            return self.rispondi({"owner": self.headers.get("Host") in HOST_AMMESSI})
        super().do_GET()

    def do_POST(self):
        # accetta solo richieste arrivate dalla tua pagina locale
        if (self.path != "/api/products" or self.headers.get("Host") not in HOST_AMMESSI
                or self.headers.get("X-Store") != "owner"):
            return self.send_error(403)
        try:
            lunghezza = int(self.headers["Content-Length"])
            self.rispondi(salva(json.loads(self.rfile.read(lunghezza))))
        except (ValueError, KeyError, TypeError) as errore:
            self.send_error(400, str(errore))


if __name__ == "__main__":
    for indirizzo in ("127.0.0.1", "::1"):
        try:
            socket.create_connection((indirizzo, PORTA), timeout=0.5).close()
        except OSError:
            continue
        sys.exit("La porta 8000 è già occupata: chiudi il vecchio server (Ctrl + C) e riprova.")
    print(f"Negozio aperto su http://localhost:{PORTA}  (Ctrl + C per chiudere)")
    ThreadingHTTPServer(("127.0.0.1", PORTA), partial(Gestore, directory=str(CARTELLA))).serve_forever()
