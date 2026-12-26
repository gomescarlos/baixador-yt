# Baixador YT

Baixa vídeos do YouTube em MP4 ou só o áudio em MP3.

A página fica em **https://gomescarlos.github.io/baixador-yt/** e usa o mesmo visual do
[portfólio](https://gomescarlos.github.io/). Os downloads são feitos por um servidor pequeno
que roda no seu próprio computador, com o [yt-dlp](https://github.com/yt-dlp/yt-dlp).
O GitHub Pages só publica arquivos estáticos, por isso a página precisa desse servidor local.

## Como usar

1. Instale o **Python 3** ([python.org](https://www.python.org/downloads/)). No Windows, marque
   *Add Python to PATH*.
2. Instale o **FFmpeg**, que converte os arquivos, e o **Deno**, que o yt-dlp usa para ler o YouTube.
   Depois feche e abra o terminal de novo.
   - Windows: `winget install ffmpeg` e `winget install DenoLand.Deno`
   - Mac: `brew install ffmpeg deno`
   - Linux: `sudo apt install ffmpeg` e `curl -fsSL https://deno.land/install.sh | sh`
3. Baixe este repositório (**Code > Download ZIP**) e extraia em qualquer pasta.
4. Dê dois cliques em `iniciar.bat` (Windows) ou `iniciar.command` (Mac).
   Na primeira vez ele instala o yt-dlp. Depois abre a página, que conecta sozinha.
5. Cole o link, escolha o formato e clique em **Baixar**. Os arquivos vão para
   `Downloads/Baixador YT`.

Deixe a janela do servidor aberta enquanto estiver usando.

### Opções do servidor

```
python servidor/servidor.py --pasta "D:/Videos"   muda a pasta de destino
python servidor/servidor.py --local               abre a página local em vez do site
python servidor/servidor.py --sem-navegador       não abre o navegador
```

### Se aparecer "confirme que você não é um robô"

O YouTube às vezes exige login. Na página, em **Login do YouTube**, escolha o navegador em que você
está logado no YouTube. O servidor lê o login direto desse navegador, e ele não sai do seu computador.
A escolha fica salva em `servidor/config.json`.

- O **Firefox** é o que funciona melhor.
- No Windows, o Chrome e o Edge costumam bloquear a leitura do login. Se for usá-los, feche o
  navegador por completo antes de baixar.
- O login é da sua conta. Evite baixar muitos vídeos em sequência, para o YouTube não estranhar.

### Se a página não conectar

- **Chrome e Edge** pedem permissão de *acesso à rede local* na primeira vez. Aceite.
- **Safari** bloqueia o acesso do site ao seu computador. Use a versão local da página em
  http://127.0.0.1:8765, que o próprio servidor publica.
- Se os downloads começarem a falhar, atualize o yt-dlp: `python -m pip install -U yt-dlp`.
  O `iniciar` já faz isso toda vez que é aberto.

## Segurança

O servidor escuta só em `127.0.0.1`, então não fica acessível por outras máquinas da rede.
Ele só aceita pedidos vindos desta página (gomescarlos.github.io) ou da versão local.

## Estrutura

```
index.html              página
assets/app.css          estilo, com os tokens do portfólio
assets/app.js           lógica da página
servidor/servidor.py    servidor local (Python + yt-dlp)
iniciar.bat             atalho para Windows
iniciar.command         atalho para Mac e Linux
font/  img/             fontes e logo do portfólio
```

## Aviso

Use para os seus próprios vídeos, conteúdo liberado pelo autor ou uso pessoal. Os termos do
YouTube não permitem baixar e redistribuir conteúdo de terceiros.
