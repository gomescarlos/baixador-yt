/* Baixador YT: front end que conversa com o servidor local (servidor/servidor.py) */
(() => {
  'use strict';

  const PORTA = 8765;
  const local = ['127.0.0.1', 'localhost'].includes(location.hostname) && location.port === String(PORTA);
  const API = local ? '' : `http://127.0.0.1:${PORTA}`;

  const $ = (s) => document.querySelector(s);
  const el = {
    status: $('#status'), statusTexto: $('#statusTexto'), offline: $('#offline'),
    form: $('#form'), url: $('#url'), baixar: $('#baixar'), dicaQual: $('#dicaQual'),
    preview: $('#preview'), prevImg: $('#prevImg'), prevTitulo: $('#prevTitulo'), prevMeta: $('#prevMeta'),
    msg: $('#msg'), qualVideo: $('#qualVideo'), qualAudio: $('#qualAudio'), avisoFfmpeg: $('#avisoFfmpeg'),
    avisoJs: $('#avisoJs'), grupoLogin: $('#grupoLogin'),
    arquivoCookies: $('#arquivoCookies'), arquivoStatus: $('#arquivoStatus'),
    botaoArquivoTexto: $('#botaoArquivoTexto'), removerCookies: $('#removerCookies'),
    lista: $('#lista'), vazio: $('#vazio'), limpar: $('#limpar'), abrirPasta: $('#abrirPasta'), pasta: $('#pasta'),
    tpl: $('#tplItem'),
  };

  let online = false;
  let info = null;         // dados do vídeo do link atual
  let infoUrl = '';
  let infoPedido = 0;
  let timerInfo = null;
  let timerTarefas = null;
  const itens = new Map(); // id -> elemento da lista

  // ---------------------------------------------------------------- API
  async function api(caminho, opcoes = {}) {
    const r = await fetch(API + caminho, {
      ...opcoes,
      headers: opcoes.body ? { 'Content-Type': 'application/json' } : undefined,
      cache: 'no-store',
    });
    const dados = await r.json().catch(() => ({}));
    if (!r.ok) {
      const erro = new Error(dados.erro || `Erro ${r.status}`);
      erro.codigo = dados.codigo;
      throw erro;
    }
    return dados;
  }
  const post = (caminho, corpo) => api(caminho, { method: 'POST', body: JSON.stringify(corpo || {}) });

  // ---------------------------------------------------------------- Status do servidor
  async function verificar() {
    try {
      const s = await api('/api/status');
      if (!online) {
        online = true;
        el.status.dataset.estado = 'online';
        el.statusTexto.textContent = `Servidor local conectado · yt-dlp ${s.ytdlp}`;
        el.offline.hidden = true;
        el.abrirPasta.disabled = false;
        el.removerCookies.disabled = false;
        mostrarCookies(cookiesDoStatus(s));
        atualizarBotao();
        carregarTarefas();
        if (el.url.value.trim()) buscarInfo();
      }
      el.avisoFfmpeg.hidden = s.ffmpeg;
      el.avisoJs.hidden = Boolean(s.js);
      el.pasta.textContent = s.pasta;
    } catch {
      if (online || el.status.dataset.estado === 'verificando') {
        online = false;
        el.status.dataset.estado = 'offline';
        el.statusTexto.textContent = 'Servidor local desconectado';
        el.offline.hidden = false;
        el.abrirPasta.disabled = true;
        el.limpar.disabled = true;
        el.removerCookies.disabled = true;
        atualizarBotao();
      }
    }
  }

  // ---------------------------------------------------------------- Link e prévia
  const ehYoutube = (u) => /^(https?:\/\/)?((www|m|music)\.)?(youtube\.com|youtu\.be)\//i.test(u);

  function normalizar(u) {
    u = u.trim();
    if (u && !/^https?:\/\//i.test(u)) u = 'https://' + u;
    return u;
  }

  function mostrarMsg(texto, linkConfig = false) {
    el.msg.textContent = texto || '';
    if (texto && linkConfig) {
      const a = document.createElement('a');
      a.href = '#configuracoes';
      a.className = 'link';
      a.textContent = 'Abrir Configurações';
      el.msg.append(a);
    }
    el.msg.hidden = !texto;
  }

  // ---------------------------------------------------------------- Qualidades do vídeo
  const PADRAO = [
    { altura: 1080, p: 1080, fps: null },
    { altura: 720, p: 720, fps: null },
    { altura: 480, p: 480, fps: null },
  ];

  const rotuloQual = (q) => `${q.p}p`;

  function chip(valor, texto, fps, marcado) {
    const label = document.createElement('label');
    const input = document.createElement('input');
    input.type = 'radio'; input.name = 'qv'; input.value = valor; input.checked = marcado;
    input.dataset.rotulo = fps ? `${texto} ${fps} fps` : texto;
    const span = document.createElement('span');
    span.textContent = texto;
    if (fps) {
      const f = document.createElement('small');
      f.className = 'fps';
      f.textContent = `${fps} fps`;
      span.append(f);
    }
    label.append(input, span);
    return label;
  }

  // Monta os botões de qualidade. Com um vídeo carregado, mostra as resoluções e fps reais dele.
  function renderizarQualidades(lista) {
    const real = Boolean(lista && lista.length);
    const itens = real ? lista : PADRAO;
    const antes = el.form.qv ? el.form.qv.value : 'melhor';
    const temAntes = itens.some((q) => String(q.altura) === antes);
    const frag = document.createDocumentFragment();
    const topo = itens[0];
    frag.append(chip('melhor', real ? `Melhor · ${rotuloQual(topo)}` : 'Melhor', real ? topo.fps : null,
      antes === 'melhor' || !temAntes));
    const resto = real ? itens.slice(1) : itens;
    for (const q of resto) frag.append(chip(String(q.altura), rotuloQual(q), q.fps, String(q.altura) === antes));
    el.qualVideo.replaceChildren(frag);
    el.dicaQual.textContent = real
      ? 'Resoluções e quadros por segundo (fps) disponíveis neste vídeo em MP4.'
      : 'Cole um link para ver as resoluções e os quadros por segundo (fps) disponíveis nesse vídeo.';
  }

  function qualidadeEscolhida() {
    const input = el.form.querySelector('input[name="qv"]:checked');
    return { valor: input.value, rotulo: input.dataset.rotulo };
  }

  function duracao(seg) {
    if (!seg && seg !== 0) return '';
    seg = Math.round(seg);
    const h = Math.floor(seg / 3600), m = Math.floor((seg % 3600) / 60), s = seg % 60;
    const pad = (n) => String(n).padStart(2, '0');
    return h ? `${h}:${pad(m)}:${pad(s)}` : `${m}:${pad(s)}`;
  }

  async function buscarInfo() {
    const url = normalizar(el.url.value);
    mostrarMsg('');
    if (!url) { info = null; infoUrl = ''; el.preview.hidden = true; renderizarQualidades(); atualizarBotao(); return; }
    if (!ehYoutube(url)) {
      info = null; el.preview.hidden = true; atualizarBotao();
      mostrarMsg('Esse link não parece ser do YouTube.');
      return;
    }
    if (url === infoUrl && info) return;
    if (!online) { atualizarBotao(); return; }

    const pedido = ++infoPedido;
    info = null; infoUrl = url;
    el.preview.hidden = false;
    el.preview.classList.add('is-loading');
    el.prevImg.removeAttribute('src');
    el.prevTitulo.textContent = 'Carregando';
    el.prevMeta.textContent = 'Carregando';
    atualizarBotao();
    try {
      const d = await api('/api/info?url=' + encodeURIComponent(url));
      if (pedido !== infoPedido) return;
      info = d;
      el.preview.classList.remove('is-loading');
      if (d.miniatura) el.prevImg.src = d.miniatura;
      el.prevTitulo.textContent = d.titulo || 'Sem título';
      el.prevMeta.textContent = [d.canal, duracao(d.duracao)].filter(Boolean).join(' · ');
      renderizarQualidades(d.qualidades);
    } catch (e) {
      if (pedido !== infoPedido) return;
      el.preview.hidden = true;
      el.preview.classList.remove('is-loading');
      infoUrl = '';
      mostrarMsg(online ? `Não foi possível ler esse vídeo. ${e.message}` : '');
      if (['login', 'cookies'].includes(e.codigo)) {
        mostrarMsg(`Não foi possível ler esse vídeo. ${e.message}`, true);
        destacarLogin();
      }
    }
    atualizarBotao();
  }

  function atualizarBotao() {
    el.baixar.disabled = !(online && info);
  }

  el.url.addEventListener('input', () => {
    clearTimeout(timerInfo);
    timerInfo = setTimeout(buscarInfo, 500);
  });
  el.url.addEventListener('paste', () => { clearTimeout(timerInfo); setTimeout(buscarInfo, 0); });

  // ---------------------------------------------------------------- Login do YouTube
  function destacarLogin() {
    el.grupoLogin.classList.remove('is-alert');
    void el.grupoLogin.offsetWidth;
    el.grupoLogin.classList.add('is-alert');
  }

  function dataHora(ms) {
    const d = new Date(ms);
    return d.toLocaleDateString('pt-BR') + ' às ' + d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
  }

  // Servidores de ZIPs antigos avisam sobre o arquivo de outro jeito: no status, só com
  // "arquivo_cookies" e "navegador"; no envio, só com a quantidade de cookies.
  function cookiesDoStatus(s) {
    return s.cookies || { enviado: Boolean(s.arquivo_cookies) && s.navegador === 'arquivo', antigo: true };
  }

  function cookiesDoEnvio(r) {
    return r.cookies && typeof r.cookies === 'object'
      ? r.cookies
      : { enviado: true, data: Date.now(), antigo: true };
  }

  function mostrarCookies(c) {
    const enviado = Boolean(c && c.enviado);
    el.arquivoStatus.textContent = enviado
      ? (c.data ? `Arquivo enviado em ${dataHora(c.data)}.` : 'Arquivo enviado.')
      : 'Nenhum arquivo enviado.';
    el.arquivoStatus.className = 'arquivo-status' + (enviado ? ' ok' : '');
    el.botaoArquivoTexto.textContent = enviado ? 'Trocar arquivo' : 'Enviar arquivo';
    el.removerCookies.hidden = !enviado || Boolean(c.antigo); // o servidor antigo não sabe remover
  }

  el.arquivoCookies.addEventListener('change', async () => {
    const arquivo = el.arquivoCookies.files[0];
    el.arquivoCookies.value = '';
    if (!arquivo) return;
    if (arquivo.size > 1_500_000) {
      el.arquivoStatus.textContent = 'Arquivo grande demais para um arquivo de cookies.';
      el.arquivoStatus.className = 'arquivo-status err';
      return;
    }
    if (!online) {
      el.arquivoStatus.textContent = 'Inicie o servidor antes de enviar o arquivo.';
      el.arquivoStatus.className = 'arquivo-status err';
      return;
    }
    el.arquivoStatus.textContent = 'Enviando...';
    el.arquivoStatus.className = 'arquivo-status';
    try {
      const r = await post('/api/cookies', { conteudo: await arquivo.text() });
      mostrarCookies(cookiesDoEnvio(r));
      el.grupoLogin.classList.remove('is-alert');
      infoUrl = '';
      if (el.url.value.trim()) buscarInfo();
    } catch (e) {
      el.arquivoStatus.textContent = e.message;
      el.arquivoStatus.className = 'arquivo-status err';
    }
  });

  el.removerCookies.addEventListener('click', async () => {
    try {
      await post('/api/cookies/remover');
      mostrarCookies({ enviado: false });
    } catch (e) {
      el.arquivoStatus.textContent = e.message;
      el.arquivoStatus.className = 'arquivo-status err';
    }
  });

  // ---------------------------------------------------------------- Formato e qualidade
  el.form.addEventListener('change', (e) => {
    if (e.target.name === 'formato') {
      const mp3 = e.target.value === 'mp3';
      el.qualVideo.hidden = mp3;
      el.qualAudio.hidden = !mp3;
    }
  });

  el.form.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (el.baixar.disabled) return;
    const formato = el.form.formato.value;
    let qualidade, rotulo;
    if (formato === 'mp3') {
      qualidade = el.form.qa.value;
      rotulo = `MP3 ${qualidade} kbps`;
    } else {
      const q = qualidadeEscolhida();
      qualidade = q.valor;
      rotulo = `MP4 ${q.rotulo}`;
    }
    el.baixar.disabled = true;
    el.baixar.classList.add('is-busy');
    try {
      await post('/api/baixar', { url: info.url || infoUrl, formato, qualidade, rotulo, titulo: info.titulo });
      el.url.value = '';
      info = null; infoUrl = '';
      el.preview.hidden = true;
      renderizarQualidades();
      carregarTarefas();
      document.getElementById('downloads').scrollIntoView({ behavior: 'smooth', block: 'start' });
    } catch (err) {
      mostrarMsg(`Não foi possível iniciar o download. ${err.message}`);
    } finally {
      el.baixar.classList.remove('is-busy');
      atualizarBotao();
    }
  });

  // ---------------------------------------------------------------- Lista de downloads
  const ROTULO = {
    na_fila: 'Na fila',
    baixando: 'Baixando',
    processando: 'Convertendo e salvando',
    concluido: 'Concluído',
    erro: 'Erro',
  };

  function bytesPorSeg(v) {
    if (!v) return '';
    const mb = v / 1048576;
    return mb >= 1 ? `${mb.toFixed(1)} MB/s` : `${Math.round(v / 1024)} KB/s`;
  }

  function descrever(t) {
    const qual = t.rotulo || (t.formato === 'mp3' ? `MP3 ${t.qualidade} kbps` : `MP4 ${t.qualidade === 'melhor' ? 'melhor qualidade' : t.qualidade + 'p'}`);
    if (t.estado === 'baixando') {
      const partes = [qual, `${Math.round(t.progresso)}%`, bytesPorSeg(t.velocidade)];
      if (t.restante) partes.push(`faltam ${duracao(t.restante)}`);
      return partes.filter(Boolean).join(' · ');
    }
    if (t.estado === 'concluido') return `${qual} · ${t.nome_arquivo || 'salvo'}`;
    if (t.estado === 'erro') return t.erro || 'Falhou';
    return `${qual} · ${ROTULO[t.estado] || ''}`;
  }

  // Downloads com erro que já foram refeitos: o card novo toma o lugar do antigo na lista.
  // Fica guardado no navegador para o card antigo não voltar quando a página recarrega.
  const CHAVE_REFEITOS = 'baixador-yt-refeitos';
  let refeitos = new Set();
  try { refeitos = new Set(JSON.parse(localStorage.getItem(CHAVE_REFEITOS)) || []); } catch { /* sem armazenamento */ }

  function guardarRefeitos() {
    try { localStorage.setItem(CHAVE_REFEITOS, JSON.stringify([...refeitos])); } catch { /* sem armazenamento */ }
  }

  const erroDeLogin = (t) => t.estado === 'erro' && ['login', 'cookies'].includes(t.codigo_erro);

  async function tentarNovamente(t, no) {
    const botao = no.querySelector('.item-retry');
    botao.disabled = true;
    try {
      await post('/api/baixar', { url: t.url, formato: t.formato, qualidade: t.qualidade, rotulo: t.rotulo, titulo: t.titulo });
      refeitos.add(t.id);
      guardarRefeitos();
      carregarTarefas();
    } catch {
      botao.disabled = false;
      no.querySelector('.item-meta').textContent = 'Não foi possível tentar de novo. Confira se o servidor está aberto.';
    }
  }

  function renderizar(todas) {
    const tarefas = todas.filter((t) => !refeitos.has(t.id));
    const vistos = new Set();
    tarefas.forEach((t, i) => {
      vistos.add(t.id);
      let no = itens.get(t.id);
      if (!no) {
        no = el.tpl.content.firstElementChild.cloneNode(true);
        no.dataset.formato = t.formato;
        no.querySelector('.item-icon').textContent = t.formato.toUpperCase();
        no.querySelector('.item-open').addEventListener('click', () => post('/api/abrir', { id: t.id }).catch(() => {}));
        no.querySelector('.item-retry').addEventListener('click', () => tentarNovamente(t, no));
        itens.set(t.id, no);
      }
      no.dataset.estado = t.estado;
      no.querySelector('.item-title').textContent = t.titulo;
      no.querySelector('.item-meta').textContent = descrever(t);
      no.querySelector('.bar span').style.width = `${t.progresso || 0}%`;
      no.querySelector('.item-open').hidden = t.estado !== 'concluido';
      no.querySelector('.item-retry').hidden = !erroDeLogin(t);
      if (el.lista.children[i + 1] !== no) el.lista.insertBefore(no, el.lista.children[i + 1] || null);
    });
    for (const [id, no] of itens) if (!vistos.has(id)) { no.remove(); itens.delete(id); }
    el.vazio.hidden = tarefas.length > 0;
    el.limpar.disabled = !tarefas.some((t) => t.estado === 'concluido' || t.estado === 'erro');
  }

  async function carregarTarefas() {
    clearTimeout(timerTarefas);
    if (!online) return;
    try {
      const { tarefas } = await api('/api/tarefas');
      renderizar(tarefas);
      const ativas = tarefas.some((t) => !['concluido', 'erro'].includes(t.estado));
      timerTarefas = setTimeout(carregarTarefas, ativas ? 700 : 4000);
    } catch {
      timerTarefas = setTimeout(carregarTarefas, 3000);
    }
  }

  el.limpar.addEventListener('click', () => post('/api/limpar').then(carregarTarefas).catch(() => {}));
  el.abrirPasta.addEventListener('click', () => post('/api/abrir', {}).catch(() => {}));

  // ---------------------------------------------------------------- Copiar comandos
  document.querySelectorAll('.copiar').forEach((botao) => {
    const texto = botao.querySelector('span');
    const codigo = botao.parentElement.querySelector('code');
    let timer = null;
    botao.addEventListener('click', async () => {
      let copiou = true;
      try {
        await navigator.clipboard.writeText(codigo.textContent);
      } catch {
        // Sem permissão para copiar: deixa o código selecionado para a pessoa copiar à mão.
        copiou = false;
        getSelection().selectAllChildren(codigo);
      }
      botao.classList.toggle('is-ok', copiou);
      texto.textContent = copiou ? 'Copiado' : 'Selecionado';
      clearTimeout(timer);
      timer = setTimeout(() => {
        botao.classList.remove('is-ok');
        texto.textContent = 'Copiar';
      }, 2000);
    });
  });

  // ---------------------------------------------------------------- Início
  renderizarQualidades();
  // O botão de arquivo é um <label>: Enter e espaço também abrem a escolha do arquivo.
  document.getElementById('botaoArquivo').addEventListener('keydown', (e) => {
    if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); el.arquivoCookies.click(); }
  });
  verificar();
  setInterval(verificar, 3000);
})();
