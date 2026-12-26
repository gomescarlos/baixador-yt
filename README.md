# Baixador YT

Baixa vídeos do YouTube em MP4 ou só o áudio em MP3.

A página fica em **https://gomescarlos.github.io/baixador-yt/** e usa o mesmo visual do
[portfólio](https://gomescarlos.github.io/). Os downloads são feitos por um servidor pequeno
que roda no seu próprio computador, com o [yt-dlp](https://github.com/yt-dlp/yt-dlp).
O GitHub Pages só publica arquivos estáticos, por isso a página precisa desse servidor local.

## Como usar

Qualquer pessoa pode usar: basta instalar o servidor no próprio computador seguindo os passos
abaixo e abrir a página. Cada pessoa baixa com o próprio computador e a própria conexão.

1. Instale o **Python 3** ([python.org](https://www.python.org/downloads/)). No Windows, marque
   *Add Python to PATH*.
2. Instale o **FFmpeg**, que converte os arquivos, e o **Deno**, que o yt-dlp usa para ler o YouTube.
   Depois feche e abra o terminal de novo.
   - Windows: `winget install ffmpeg` e `winget install DenoLand.Deno`
   - Mac: `brew install ffmpeg deno`
   - Linux: `sudo apt install ffmpeg` e `curl -fsSL https://deno.land/install.sh | sh`
3. Baixe o [arquivo ZIP](https://github.com/gomescarlos/baixador-yt/archive/refs/heads/main.zip) e extraia em qualquer pasta.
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

O YouTube às vezes exige login. Quando isso acontece, a página tenta sozinha usar o login do
navegador em que ela está aberta. Você também pode escolher em **Login do YouTube**. A escolha fica
salva em `servidor/config.json`.

Uma página na internet não consegue ler o login de outro site, nem do YouTube. Por isso quem lê o
login é o servidor, direto dos arquivos do navegador no seu computador. Isso tem um limite:

- O **Firefox** funciona mesmo aberto.
- **Chrome, Edge, Brave, Opera e Opera GX** travam esses arquivos enquanto estão abertos no Windows,
  e o Chrome e o Edge ainda protegem o login contra leitura de outros programas.
  Nesses navegadores, use a opção **Arquivo de cookies**.

#### Arquivo de cookies

1. Instale a extensão [Get cookies.txt LOCALLY](https://github.com/kairi003/Get-cookies.txt-LOCALLY)
   (no Opera GX, pela Chrome Web Store).
2. Abra o YouTube logado, clique na extensão e em **Export**.
3. Na página, escolha **Arquivo de cookies** e envie o arquivo.

O servidor guarda só os cookies do YouTube e do Google em `servidor/cookies.txt`, que fica fora do
Git. Esse arquivo é o seu login: não compartilhe. Se o YouTube voltar a pedir login, envie um novo.

O login é da sua conta. Evite baixar muitos vídeos em sequência, para o YouTube não estranhar.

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
