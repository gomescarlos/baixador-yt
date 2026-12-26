#!/usr/bin/env python3
"""
Servidor local do Baixador YT.

Roda só no seu computador (127.0.0.1) e faz os downloads com o yt-dlp.
A página publicada no GitHub Pages conversa com ele pelo endereço
http://127.0.0.1:8765. A mesma página também fica disponível direto em
http://127.0.0.1:8765, para navegadores que bloqueiam o acesso a partir do site.

Uso:
  python servidor.py                 inicia e abre a página no navegador
  python servidor.py --sem-navegador inicia sem abrir o navegador
  python servidor.py --pasta "D:/Músicas"  muda a pasta onde os arquivos são salvos
"""

import argparse
import json
import mimetypes
import os
import platform
import re
import shutil
import subprocess
import sys
import threading
import time
import uuid
import webbrowser
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import parse_qs, urlparse

try:
    import yt_dlp
except ImportError:
    print("A biblioteca yt-dlp não está instalada.\nInstale com:  pip install -U yt-dlp")
    sys.exit(1)

PORTA = 8765
SITE_PUBLICADO = "https://gomescarlos.github.io/baixador-yt/"
ORIGENS_PERMITIDAS = {
    "https://gomescarlos.github.io",
    f"http://127.0.0.1:{PORTA}",
    f"http://localhost:{PORTA}",
}
HOSTS_PERMITIDOS = {f"127.0.0.1:{PORTA}", f"localhost:{PORTA}"}
RAIZ_SITE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PASTA_PADRAO = os.path.join(os.path.expanduser("~"), "Downloads", "Baixador YT")

QUALIDADES_AUDIO = {"128", "192", "256", "320"}
PASTA_SERVIDOR = os.path.dirname(os.path.abspath(__file__))
ARQUIVO_COOKIES = os.path.join(PASTA_SERVIDOR, "cookies.txt")
DOMINIOS_COOKIES = ("youtube.com", "google.com")

tarefas = {}
trava = threading.Lock()
config = {"pasta": PASTA_PADRAO}


def tem_arquivo_cookies():
    return os.path.isfile(ARQUIVO_COOKIES)


def info_arquivo_cookies():
    """Data de envio e quantidade de cookies do arquivo salvo, para mostrar na página."""
    if not tem_arquivo_cookies():
        return {"enviado": False}
    try:
        with open(ARQUIVO_COOKIES, encoding="utf-8") as f:
            total = sum(1 for linha in f if len(linha.rstrip("\n").split("\t")) == 7
                        and (not linha.startswith("#") or linha.startswith("#HttpOnly_")))
        return {"enviado": True, "quantidade": total, "data": int(os.path.getmtime(ARQUIVO_COOKIES) * 1000)}
    except OSError:
        return {"enviado": False}


def filtrar_cookies(texto):
    """Fica só com os cookies do YouTube e do Google, no formato Netscape (cookies.txt).

    Retorna o texto filtrado e quantos cookies sobraram."""
    linhas = ["# Netscape HTTP Cookie File", "# Gerado pelo Baixador YT. Contém o seu login do YouTube: não compartilhe.", ""]
    total = 0
    for linha in texto.replace("\r", "").split("\n"):
        campos = linha.split("\t")
        if len(campos) != 7:
            continue
        dominio = campos[0].removeprefix("#HttpOnly_").lstrip(".").lower()
        if linha.startswith("#") and not linha.startswith("#HttpOnly_"):
            continue
        if any(dominio == d or dominio.endswith("." + d) for d in DOMINIOS_COOKIES):
            linhas.append(linha)
            total += 1
    return "\n".join(linhas) + "\n", total


def ffmpeg_disponivel():
    return shutil.which("ffmpeg") is not None


def js_disponivel():
    """O yt-dlp precisa de um interpretador de JavaScript para o YouTube. Deno é o recomendado."""
    for nome in ("deno", "node"):
        if shutil.which(nome):
            return nome
    return None


ANSI = re.compile(r"\x1b\[[0-9;]*m")


def traduzir_erro(e):
    """Transforma o erro do yt-dlp numa mensagem em português e num código para a página."""
    bruto = ANSI.sub("", str(e)).replace("ERROR: ", "").strip()
    bruto = re.sub(r"^\[[\w:]+\] [\w-]+: ", "", bruto)
    tem = tem_arquivo_cookies()
    baixo = bruto.lower()
    if "confirm you" in baixo and "not a bot" in baixo:
        if tem:
            return ("login", "O YouTube recusou o arquivo de cookies. Ele provavelmente expirou. "
                    "Em Configurações, exporte um arquivo novo pela janela anônima e envie de novo.")
        return ("login", "O YouTube pediu login para confirmar que você não é um robô. "
                "Em Configurações, envie o arquivo de cookies de uma conta secundária do YouTube e tente de novo.")
    if "cookie" in baixo:
        return ("cookies", "Não consegui ler o arquivo de cookies. Exporte de novo no formato Netscape "
                "(o padrão da extensão) e envie em Configurações.")
    if "javascript runtime" in baixo or "n challenge" in baixo or "signature" in baixo:
        return ("js", "Falta o Deno, que o yt-dlp usa para ler o YouTube. Instale (veja \"Como usar\") "
                "e abra o servidor de novo.")
    if "private video" in baixo or "video unavailable" in baixo:
        return ("indisponivel", "Este vídeo é privado ou não está disponível.")
    if "sign in to confirm your age" in baixo or "age-restricted" in baixo:
        return ("login", "Este vídeo tem restrição de idade e só baixa com login. "
                "Envie o arquivo de cookies em Configurações.")
    if "unsupported url" in baixo:
        return ("url", "Esse link não é de um vídeo do YouTube.")
    bruto = bruto.split("; please report this issue")[0].split(". See  https://")[0].split(". See https://")[0]
    return ("outro", bruto[:300])


def formato_video(qualidade):
    if qualidade == "melhor":
        return "bv*[ext=mp4]+ba[ext=m4a]/b[ext=mp4]/bv*+ba/b"
    h = int(qualidade)
    return (f"bv*[height<={h}][ext=mp4]+ba[ext=m4a]/b[height<={h}][ext=mp4]/"
            f"bv*[height<={h}]+ba/b[height<={h}]/b")


class _LoggerSilencioso:
    """Evita que o yt-dlp imprima erros no terminal; eles aparecem na página."""
    def debug(self, msg): pass
    def info(self, msg): pass
    def warning(self, msg): pass
    def error(self, msg): pass


def opcoes_base():
    opcoes = {
        "noplaylist": True,
        "quiet": True,
        "no_warnings": True,
        "noprogress": True,
        "windowsfilenames": True,
        "logger": _LoggerSilencioso(),
        "js_runtimes": {"deno": {}, "node": {}},
    }
    if tem_arquivo_cookies():
        opcoes["cookiefile"] = ARQUIVO_COOKIES
    return opcoes


def qualidade_video_valida(q):
    return q == "melhor" or (q.isdigit() and 100 <= int(q) <= 5000)


def qualidades_video(formatos):
    """Lista as resoluções que o download em MP4 consegue entregar, com os fps de cada uma.

    Segue a mesma preferência do download: vídeo em MP4 primeiro e, se o vídeo não tiver
    nenhum em MP4, qualquer formato. Em vídeos na vertical, o nome usa o lado menor (1080p)."""
    videos = [f for f in formatos or []
              if f.get("vcodec") not in (None, "none") and f.get("height")]
    base = [f for f in videos if f.get("ext") == "mp4"] or videos
    por_altura = {}
    for f in base:
        h = int(f["height"])
        fps = f.get("fps") or 0
        if h not in por_altura or fps > por_altura[h]["fps_bruto"]:
            por_altura[h] = {"fps_bruto": fps, "largura": f.get("width") or 0}
    lista = []
    for h in sorted(por_altura, reverse=True):
        d = por_altura[h]
        lado = min(h, d["largura"]) if d["largura"] else h
        if lado < 144:
            continue
        lista.append({"altura": h, "p": lado, "fps": round(d["fps_bruto"]) if d["fps_bruto"] else None})
    return lista[:6]


def obter_info(url):
    with yt_dlp.YoutubeDL({**opcoes_base(), "skip_download": True}) as ydl:
        info = ydl.extract_info(url, download=False)
    return {
        "titulo": info.get("title"),
        "canal": info.get("uploader") or info.get("channel"),
        "duracao": info.get("duration"),
        "miniatura": info.get("thumbnail"),
        "url": info.get("webpage_url") or url,
        "qualidades": qualidades_video(info.get("formats")),
    }


def atualizar(tid, **campos):
    with trava:
        tarefas[tid].update(campos)


def executar_tarefa(tid):
    t = tarefas[tid]
    pasta = config["pasta"]
    os.makedirs(pasta, exist_ok=True)

    def ao_progredir(d):
        if d["status"] == "downloading":
            total = d.get("total_bytes") or d.get("total_bytes_estimate") or 0
            feito = d.get("downloaded_bytes") or 0
            atualizar(tid, estado="baixando",
                      progresso=round(feito * 100 / total, 1) if total else 0,
                      velocidade=d.get("speed"), restante=d.get("eta"))
        elif d["status"] == "finished":
            atualizar(tid, estado="processando", progresso=100)

    opcoes = {
        **opcoes_base(),
        "outtmpl": os.path.join(pasta, "%(title)s.%(ext)s"),
        "progress_hooks": [ao_progredir],
    }
    if t["formato"] == "mp3":
        opcoes["format"] = "bestaudio/best"
        opcoes["postprocessors"] = [
            {"key": "FFmpegExtractAudio", "preferredcodec": "mp3",
             "preferredquality": t["qualidade"]},
            {"key": "FFmpegMetadata"},
        ]
    else:
        opcoes["format"] = formato_video(t["qualidade"])
        opcoes["merge_output_format"] = "mp4"
        opcoes["postprocessors"] = [{"key": "FFmpegVideoRemuxer", "preferedformat": "mp4"}]

    try:
        with yt_dlp.YoutubeDL(opcoes) as ydl:
            info = ydl.extract_info(t["url"], download=True)
        caminho = None
        baixados = info.get("requested_downloads") or []
        if baixados:
            caminho = baixados[-1].get("filepath")
        if t["formato"] == "mp3" and caminho:
            caminho = os.path.splitext(caminho)[0] + ".mp3"
        atualizar(tid, estado="concluido", progresso=100, titulo=info.get("title") or t["titulo"],
                  arquivo=caminho, nome_arquivo=os.path.basename(caminho) if caminho else None,
                  terminou=time.time())
    except Exception as e:  # noqa: BLE001
        codigo, msg = traduzir_erro(e)
        atualizar(tid, estado="erro", erro=msg, codigo_erro=codigo, terminou=time.time())


def abrir_no_gerenciador(caminho):
    sistema = platform.system()
    if sistema == "Windows":
        if os.path.isfile(caminho):
            subprocess.Popen(["explorer", "/select,", os.path.normpath(caminho)])
        else:
            os.startfile(caminho)  # type: ignore[attr-defined]
    elif sistema == "Darwin":
        subprocess.Popen(["open", "-R", caminho] if os.path.isfile(caminho) else ["open", caminho])
    else:
        pasta = os.path.dirname(caminho) if os.path.isfile(caminho) else caminho
        subprocess.Popen(["xdg-open", pasta])


def resumo_tarefa(t):
    return {k: v for k, v in t.items() if k != "arquivo"}


class Manipulador(BaseHTTPRequestHandler):
    server_version = "BaixadorYT/1.0"

    def log_message(self, fmt, *args):
        pass

    # ---------- segurança ----------
    def origem_valida(self):
        if self.headers.get("Host", "") not in HOSTS_PERMITIDOS:
            return False
        origem = self.headers.get("Origin")
        return origem is None or origem in ORIGENS_PERMITIDAS

    def cabecalhos_cors(self):
        origem = self.headers.get("Origin")
        if origem in ORIGENS_PERMITIDAS:
            self.send_header("Access-Control-Allow-Origin", origem)
            self.send_header("Vary", "Origin")
            self.send_header("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
            self.send_header("Access-Control-Allow-Headers", "Content-Type")
            self.send_header("Access-Control-Allow-Private-Network", "true")

    def responder(self, codigo, dados):
        corpo = json.dumps(dados, ensure_ascii=False).encode("utf-8")
        self.send_response(codigo)
        self.cabecalhos_cors()
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(corpo)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(corpo)

    def ler_json(self, limite=10_000):
        tamanho = int(self.headers.get("Content-Length") or 0)
        if tamanho > limite:
            return None
        try:
            return json.loads(self.rfile.read(tamanho) or b"{}")
        except json.JSONDecodeError:
            return None

    # ---------- métodos ----------
    def do_OPTIONS(self):
        if not self.origem_valida():
            self.send_response(403)
            self.end_headers()
            return
        self.send_response(204)
        self.cabecalhos_cors()
        self.send_header("Access-Control-Max-Age", "600")
        self.end_headers()

    def do_GET(self):
        if not self.origem_valida():
            return self.responder(403, {"erro": "Origem não permitida."})
        rota = urlparse(self.path)

        if rota.path == "/api/status":
            return self.responder(200, {
                "ok": True,
                "ffmpeg": ffmpeg_disponivel(),
                "js": js_disponivel(),
                "cookies": info_arquivo_cookies(),
                "ytdlp": yt_dlp.version.__version__,
                "pasta": config["pasta"],
            })

        if rota.path == "/api/info":
            url = (parse_qs(rota.query).get("url") or [""])[0].strip()
            if not url.startswith(("http://", "https://")):
                return self.responder(400, {"erro": "Link inválido."})
            try:
                return self.responder(200, obter_info(url))
            except Exception as e:  # noqa: BLE001
                codigo, msg = traduzir_erro(e)
                return self.responder(422, {"erro": msg, "codigo": codigo})

        if rota.path == "/api/tarefas":
            with trava:
                lista = [resumo_tarefa(t) for t in tarefas.values()]
            lista.sort(key=lambda t: t["criada"], reverse=True)
            return self.responder(200, {"tarefas": lista})

        if rota.path.startswith("/api/"):
            return self.responder(404, {"erro": "Rota não encontrada."})

        return self.servir_estatico(rota.path)

    def do_POST(self):
        if not self.origem_valida():
            return self.responder(403, {"erro": "Origem não permitida."})
        if not (self.headers.get("Content-Type") or "").startswith("application/json"):
            return self.responder(415, {"erro": "Envie JSON."})
        rota = urlparse(self.path).path
        dados = self.ler_json(2_000_000 if rota == "/api/cookies" else 10_000)
        if dados is None:
            return self.responder(400, {"erro": "JSON inválido."})

        if rota == "/api/baixar":
            url = str(dados.get("url", "")).strip()
            formato = dados.get("formato")
            qualidade = str(dados.get("qualidade", ""))
            if not url.startswith(("http://", "https://")):
                return self.responder(400, {"erro": "Link inválido."})
            if formato == "mp4" and not qualidade_video_valida(qualidade):
                return self.responder(400, {"erro": "Qualidade de vídeo inválida."})
            if formato == "mp3" and qualidade not in QUALIDADES_AUDIO:
                return self.responder(400, {"erro": "Qualidade de áudio inválida."})
            if formato not in ("mp4", "mp3"):
                return self.responder(400, {"erro": "Formato inválido."})
            tid = uuid.uuid4().hex[:12]
            with trava:
                tarefas[tid] = {
                    "id": tid, "url": url, "formato": formato, "qualidade": qualidade,
                    "titulo": str(dados.get("titulo") or url)[:300],
                    "rotulo": str(dados.get("rotulo") or "")[:60],
                    "estado": "na_fila", "progresso": 0, "criada": time.time(),
                }
            threading.Thread(target=executar_tarefa, args=(tid,), daemon=True).start()
            return self.responder(202, {"id": tid})

        if rota == "/api/abrir":
            tid = dados.get("id")
            with trava:
                t = tarefas.get(tid)
            alvo = t.get("arquivo") if t else None
            if not alvo or not os.path.exists(alvo):
                alvo = config["pasta"]
                os.makedirs(alvo, exist_ok=True)
            try:
                abrir_no_gerenciador(alvo)
                return self.responder(200, {"ok": True})
            except Exception as e:  # noqa: BLE001
                return self.responder(500, {"erro": str(e)})

        if rota == "/api/cookies/remover":
            try:
                if tem_arquivo_cookies():
                    os.remove(ARQUIVO_COOKIES)
            except OSError as e:
                return self.responder(500, {"erro": f"Não consegui remover o arquivo. {e}"})
            return self.responder(200, {"ok": True})

        if rota == "/api/cookies":
            texto, total = filtrar_cookies(str(dados.get("conteudo", "")))
            if not total:
                return self.responder(400, {"erro": "Esse arquivo não tem cookies do YouTube. Exporte com o "
                                                    "YouTube aberto e logado, no formato cookies.txt."})
            try:
                with open(ARQUIVO_COOKIES, "w", encoding="utf-8") as f:
                    f.write(texto)
                if os.name != "nt":
                    os.chmod(ARQUIVO_COOKIES, 0o600)
            except OSError as e:
                return self.responder(500, {"erro": f"Não consegui salvar o arquivo. {e}"})
            return self.responder(200, {"ok": True, "cookies": info_arquivo_cookies()})

        if rota == "/api/limpar":
            with trava:
                for tid in [k for k, t in tarefas.items() if t["estado"] in ("concluido", "erro")]:
                    del tarefas[tid]
            return self.responder(200, {"ok": True})

        return self.responder(404, {"erro": "Rota não encontrada."})

    # ---------- página ----------
    def servir_estatico(self, caminho):
        if caminho in ("", "/"):
            caminho = "/index.html"
        alvo = os.path.normpath(os.path.join(RAIZ_SITE, caminho.lstrip("/")))
        partes = os.path.relpath(alvo, RAIZ_SITE).split(os.sep)
        publico = partes[0] in ("index.html", "assets", "font", "img") and not any(p.startswith(".") for p in partes)
        if not alvo.startswith(RAIZ_SITE + os.sep) or not publico or not os.path.isfile(alvo):
            self.send_response(404)
            self.end_headers()
            return
        tipo = mimetypes.guess_type(alvo)[0] or "application/octet-stream"
        with open(alvo, "rb") as f:
            corpo = f.read()
        self.send_response(200)
        self.send_header("Content-Type", tipo)
        self.send_header("Content-Length", str(len(corpo)))
        self.end_headers()
        self.wfile.write(corpo)


def main():
    parser = argparse.ArgumentParser(description="Servidor local do Baixador YT")
    parser.add_argument("--pasta", default=PASTA_PADRAO, help="Pasta onde os arquivos são salvos")
    parser.add_argument("--sem-navegador", action="store_true", help="Não abrir o navegador ao iniciar")
    parser.add_argument("--local", action="store_true",
                        help="Abrir a página local (127.0.0.1) em vez do site publicado")
    args = parser.parse_args()
    config["pasta"] = os.path.abspath(os.path.expanduser(args.pasta))

    try:
        servidor = ThreadingHTTPServer(("127.0.0.1", PORTA), Manipulador)
    except OSError:
        print(f"A porta {PORTA} já está em uso. O servidor talvez já esteja aberto em outra janela.")
        sys.exit(1)

    print("Baixador YT rodando.")
    print(f"  Site:    {SITE_PUBLICADO}")
    print(f"  Local:   http://127.0.0.1:{PORTA}")
    print(f"  Arquivos salvos em: {config['pasta']}")
    if tem_arquivo_cookies():
        print("  Login do YouTube: arquivo de cookies enviado")
    if not js_disponivel():
        print("  Aviso: Deno não encontrado. O YouTube pode recusar os downloads. Veja \"Como usar\" na página.")
    if not ffmpeg_disponivel():
        print("  Aviso: FFmpeg não encontrado. MP3 não vai funcionar e o MP4 pode sair em qualidade menor.")
    print("Para encerrar, feche esta janela ou aperte Ctrl+C.")

    if not args.sem_navegador:
        destino = f"http://127.0.0.1:{PORTA}" if args.local else SITE_PUBLICADO
        threading.Timer(0.8, lambda: webbrowser.open(destino)).start()
    try:
        servidor.serve_forever()
    except KeyboardInterrupt:
        print("\nEncerrado.")


if __name__ == "__main__":
    main()
