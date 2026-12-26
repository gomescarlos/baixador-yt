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
    avisoJs: $('#avisoJs'), navegador: $('#navegador'), grupoLogin: $('#grupoLogin'),
    caixaArquivo: $('#caixaArquivo'), arquivoCookies: $('#arquivoCookies'), arquivoStatus: $('#arquivoStatus'),
    lista: $('#lista'), vazio: $('#vazio'), limpar: $('#limpar'), abrirPasta: $('#abrirPasta'), pasta: $('#pasta'),
    tpl: $('#tplItem'),
  };

  let online = false;
  let detectado = '';      // navegador em que a página está aberta, se estiver instalado no computador
  let tentouAuto = false;  // já tentou usar o login desse navegador sozinho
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
        el.navegador.disabled = false;
        prepararNavegadores(s.instalados || []);
        el.navegador.value = s.navegador || '';
        mostrarArquivo(s.arquivo_cookies);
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
        el.navegador.disabled = true;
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
      if (e.codigo === 'login' && !el.navegador.value && detectado && !tentouAuto) {
        tentouAuto = true;
        mostrarMsg(`O YouTube pediu login. Tentando com o login do ${NOMES[detectado]}...`);
        await escolherNavegador(detectado);
        return;
      }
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

  const NOMES = {
    firefox: 'Firefox', chrome: 'Chrome', edge: 'Edge', brave: 'Brave', opera: 'Opera',
    operagx: 'Opera GX', vivaldi: 'Vivaldi', safari: 'Safari', chromium: 'Chromium',
  };

  // Descobre em qual navegador a página está aberta.
  function navegadorAtual() {
    const ua = navigator.userAgent;
    const marcas = (navigator.userAgentData?.brands || []).map((b) => b.brand).join('|');
    if (/Opera GX/i.test(marcas)) return 'operagx';
    if (/OPR\/|Opera/.test(ua) || /Opera/.test(marcas)) return 'opera';
    if (/Edg\//.test(ua)) return 'edge';
    if (navigator.brave) return 'brave';
    if (/Vivaldi/.test(ua)) return 'vivaldi';
    if (/Firefox\//.test(ua)) return 'firefox';
    if (/Safari\//.test(ua) && !/Chrome|Chromium/.test(ua)) return 'safari';
    if (/Chrome\//.test(ua)) return 'chrome';
    return '';
  }

  // Marca na lista os navegadores instalados e o que está em uso.
  function prepararNavegadores(instalados) {
    let atual = navegadorAtual();
    // O Opera e o Opera GX se identificam igual para os sites; o servidor sabe qual está instalado.
    if (atual === 'opera' && !instalados.includes('opera') && instalados.includes('operagx')) atual = 'operagx';
    if (atual === 'operagx' && !instalados.includes('operagx') && instalados.includes('opera')) atual = 'opera';
    detectado = instalados.includes(atual) ? atual : '';
    for (const op of el.navegador.options) {
      if (!op.dataset.nome) op.dataset.nome = op.textContent;
      const v = op.value;
      if (!v || v === 'arquivo') continue;
      const tem = instalados.includes(v);
      op.disabled = !tem;
      op.textContent = op.dataset.nome + (v === detectado ? ' (este navegador)' : tem ? '' : ' (não encontrado)');
    }
  }

  function mostrarArquivo(enviado) {
    el.caixaArquivo.hidden = el.navegador.value !== 'arquivo';
    if (enviado !== undefined) {
      el.arquivoStatus.textContent = enviado ? 'Arquivo enviado. Para trocar, escolha outro.' : 'Nenhum arquivo enviado.';
      el.arquivoStatus.className = 'arquivo-status' + (enviado ? ' ok' : '');
    }
  }

  async function escolherNavegador(valor) {
    el.grupoLogin.classList.remove('is-alert');
    el.navegador.value = valor;
    mostrarArquivo();
    try {
      await post('/api/config', { navegador: valor });
      infoUrl = '';
      if (valor === 'arquivo' && el.arquivoStatus.classList.contains('ok') === false) {
        mostrarMsg('');
        return;
      }
      if (el.url.value.trim()) buscarInfo();
      else mostrarMsg('');
    } catch (e) {
      mostrarMsg(`Não foi possível salvar a escolha. ${e.message}`);
    }
  }

  el.navegador.addEventListener('change', () => escolherNavegador(el.navegador.value));

  el.arquivoCookies.addEventListener('change', async () => {
    const arquivo = el.arquivoCookies.files[0];
    el.arquivoCookies.value = '';
    if (!arquivo) return;
    if (arquivo.size > 1_500_000) {
      el.arquivoStatus.textContent = 'Arquivo grande demais para um cookies.txt.';
      el.arquivoStatus.className = 'arquivo-status err';
      return;
    }
    el.arquivoStatus.textContent = 'Enviando...';
    el.arquivoStatus.className = 'arquivo-status';
    try {
      const r = await post('/api/cookies', { conteudo: await arquivo.text() });
      el.arquivoStatus.textContent = `Arquivo enviado: ${r.cookies} cookies do YouTube e do Google.`;
      el.arquivoStatus.className = 'arquivo-status ok';
      el.navegador.value = 'arquivo';
      infoUrl = '';
      if (el.url.value.trim()) buscarInfo();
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

  function renderizar(tarefas) {
    const vistos = new Set();
    tarefas.forEach((t, i) => {
      vistos.add(t.id);
      let no = itens.get(t.id);
      if (!no) {
        no = el.tpl.content.firstElementChild.cloneNode(true);
        no.querySelector('.item-icon').textContent = t.formato.toUpperCase();
        no.querySelector('.item-open').addEventListener('click', () => post('/api/abrir', { id: t.id }).catch(() => {}));
        itens.set(t.id, no);
      }
      no.dataset.estado = t.estado;
      no.querySelector('.item-title').textContent = t.titulo;
      no.querySelector('.item-meta').textContent = descrever(t);
      no.querySelector('.bar span').style.width = `${t.progresso || 0}%`;
      no.querySelector('.item-open').hidden = t.estado !== 'concluido';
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

  // ---------------------------------------------------------------- Início
  renderizarQualidades();
  // O botão de arquivo é um <label>: Enter e espaço também abrem a escolha do arquivo.
  document.getElementById('botaoArquivo').addEventListener('keydown', (e) => {
    if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); el.arquivoCookies.click(); }
  });
  verificar();
  setInterval(verificar, 3000);
})();
