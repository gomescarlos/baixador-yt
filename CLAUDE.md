# CLAUDE.md

Instruções para quem trabalhar neste repositório com o Claude.

## Projeto

Baixador YT: baixa vídeos do YouTube em MP4 ou áudio em MP3. A página (`index.html`, `assets/`) é
publicada no GitHub Pages em https://gomescarlos.github.io/baixador-yt/ e conversa com um servidor
Python que cada usuário roda no próprio computador (`servidor/servidor.py`, em 127.0.0.1:8765).

## Regras

- Português do Brasil em tudo: interface, mensagens de erro, commits.
- Não usar travessão (—) em nenhum texto.
- Visual igual ao portfólio (gomescarlos.github.io): usar os tokens de `assets/app.css`, sem novas cores.
- Página em HTML, CSS e JS puros, sem framework e sem build.
- Servidor só com biblioteca padrão do Python + `yt-dlp[default]`.
- Tudo roda localmente: nenhum dado do usuário vai para servidores de terceiros.
- Login do YouTube só por arquivo de cookies (`servidor/cookies.txt`, fora do Git). Não voltar a ler
  cookies direto dos navegadores.
- Sempre recomendar conta secundária do YouTube ao falar de cookies.
- Não afrouxar a segurança do servidor: escuta em 127.0.0.1, confere `Host`, aceita só as origens
  `https://gomescarlos.github.io`, `http://127.0.0.1:8765` e `http://localhost:8765`.
- Não contornar proteções do YouTube além do que o yt-dlp oferece oficialmente.

## Raios e espaçamento

- Campo do link e botão Baixar: 12 px. Botões menores e chips: 8 px.
- Blocos principais: padding 32 px 40 px 40 px (24 px 20 px 28 px no celular).

## Antes de entregar

1. `python3 -m py_compile servidor/servidor.py` e `node --check assets/app.js`.
2. Simular o servidor (substituindo `obter_info` e `executar_tarefa`) e conferir a página em 1440 px
   e 390 px, sem rolagem horizontal.
3. Conferir que não há travessão: `grep -c "—" index.html assets/* servidor/servidor.py README.md`.
4. Se o servidor mudou, avisar que é preciso baixar o ZIP de novo. Se só a página mudou, o site
   atualiza sozinho.
