/* Baixador YT: front end que conversa com o servidor local (servidor/servidor.py) */
(() => {
  'use strict';

  const PORTA = 8765;
  const local = ['127.0.0.1', 'localhost'].includes(location.hostname) && location.port === String(PORTA);
  const API = local ? '' : `http://127.0.0.1:${PORTA}`;

  const $ = (s) => document.querySelector(s);
  const el = {
    status: $('#status'), statusTexto: $('#statusTexto'), offline: $('#offline'),
    form: $('#form'), url: $('#url'), colar: $('#colar'), baixar: $('#baixar'),
    preview: $('#preview'), prevImg: $('#prevImg'), prevTitulo: $('#prevTitulo'), prevMeta: $('#prevMeta'),
    msg: $('#msg'), qualVideo: $('#qualVideo'), qualAudio: $('#qualAudio'), avisoFfmpeg: $('#avisoFfmpeg'),
    avisoJs: $('#avisoJs'), navegador: $('#navegador'), grupoLogin: $('#grupoLogin'),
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
        el.navegador.disabled = false;
        el.navegador.value = s.navegador || '';
        atualizarBotao();
        carregarTarefas();
        if (el.url.value.trim()) buscarInfo();
      }
      el.avisoFfmpeg.hidden = s.ffmpeg;
      el.avisoJs.hidden = Boolean(s.js);
      el.pasta.hidden = false;
      el.pasta.textContent = `Os arquivos são salvos em ${s.pasta}`;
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

  function mostrarMsg(texto) {
    el.msg.textContent = texto || '';
    el.msg.hidden = !texto;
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
    if (!url) { info = null; infoUrl = ''; el.preview.hidden = true; atualizarBotao(); return; }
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
    } catch (e) {
      if (pedido !== infoPedido) return;
      el.preview.hidden = true;
      el.preview.classList.remove('is-loading');
      infoUrl = '';
      mostrarMsg(online ? `Não foi possível ler esse vídeo. ${e.message}` : '');
      if (['login', 'cookies'].includes(e.codigo)) destacarLogin();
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

  el.colar.addEventListener('click', async () => {
    try {
      const texto = await navigator.clipboard.readText();
      if (texto) { el.url.value = texto.trim(); buscarInfo(); }
    } catch {
      el.url.focus();
      mostrarMsg('O navegador não liberou a área de transferência. Cole com Ctrl+V ou Cmd+V.');
    }
  });

  // ---------------------------------------------------------------- Login do YouTube
  function destacarLogin() {
    el.grupoLogin.classList.remove('is-alert');
    void el.grupoLogin.offsetWidth;
    el.grupoLogin.classList.add('is-alert');
  }

  el.navegador.addEventListener('change', async () => {
    el.grupoLogin.classList.remove('is-alert');
    try {
      await post('/api/config', { navegador: el.navegador.value });
      infoUrl = '';
      if (el.url.value.trim()) buscarInfo();
      else mostrarMsg('');
    } catch (e) {
      mostrarMsg(`Não foi possível salvar a escolha. ${e.message}`);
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
    const qualidade = formato === 'mp3' ? el.form.qa.value : el.form.qv.value;
    el.baixar.disabled = true;
    el.baixar.classList.add('is-busy');
    try {
      await post('/api/baixar', { url: info.url || infoUrl, formato, qualidade, titulo: info.titulo });
      el.url.value = '';
      info = null; infoUrl = '';
      el.preview.hidden = true;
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
    const qual = t.formato === 'mp3' ? `MP3 ${t.qualidade} kbps` : `MP4 ${t.qualidade === 'melhor' ? 'melhor qualidade' : t.qualidade + 'p'}`;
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
  verificar();
  setInterval(verificar, 3000);
})();
