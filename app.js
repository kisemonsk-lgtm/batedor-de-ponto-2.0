/* =========================================================
   Ponto Digital — CAS Construtora de Armazéns e Silos
   Dados salvos no navegador (localStorage)
   ========================================================= */
(function () {
  "use strict";

  const CHAVE = "cas-ponto-v1";
  const MESES = ["Janeiro", "Fevereiro", "Março", "Abril", "Maio", "Junho",
                 "Julho", "Agosto", "Setembro", "Outubro", "Novembro", "Dezembro"];
  const MESES_CURTO = ["Jan", "Fev", "Mar", "Abr", "Mai", "Jun", "Jul", "Ago", "Set", "Out", "Nov", "Dez"];
  /* nomes reais com semana começando no DOMINGO (getDay 0 = domingo) */
  const SEMANA = ["dom", "seg", "ter", "qua", "qui", "sex", "sáb"];
  const SEMANA_EXT = ["domingo", "segunda", "terça", "quarta", "quinta", "sexta", "sábado"];

  /* versão da lista oficial do funcionarios.js — é usada já no carregamento */
  const LISTA_VERSAO = 12;
  /* se o funcionarios.js não carregar, o app não quebra: segue com a lista já salva */
  const LISTA_INICIAL = (typeof FUNCIONARIOS_INICIAIS !== "undefined" && Array.isArray(FUNCIONARIOS_INICIAIS))
    ? FUNCIONARIOS_INICIAIS : [];

  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
  const hoje = new Date();
  const HOJE_ISO = `${hoje.getFullYear()}-${String(hoje.getMonth() + 1).padStart(2, "0")}-${String(hoje.getDate()).padStart(2, "0")}`;

  /* ---------------- estado ---------------- */
  let estado = carregar();
  let diaSelecionado = hoje.getDate();
  let editandoId = null;
  /* ciclo da aba "Folha do mês": fecha no dia 25 e abre no dia 26 */
  let cicloRef = null;        // data ISO de referência dentro do ciclo exibido
  let cicloManual = false;    // true depois que o usuário navega entre ciclos

  function carregar() {
    try {
      const bruto = localStorage.getItem(CHAVE);
      if (bruto) {
        const dados = JSON.parse(bruto);
        if (dados && Array.isArray(dados.funcionarios) && dados.funcionarios.length) {
          const pronto = normalizar(dados);
          atualizarListaOficial(pronto);     // nomes e cargos da lista oficial (mantém ids/histórico)
          if (pronto.registrosImportados !== 1) {
            importarRegistrosOficiais(pronto);
            pronto.registrosImportados = 1;   // roda uma única vez por aparelho
          }
          return pronto;
        }
      }
      // lista principal vazia ou corrompida: tenta o backup automático
      const reserva = lerBackupFuncionarios();
      if (reserva) {
        console.warn("Restaurando lista de funcionários do backup automático");
        const doBackup = normalizar({ funcionarios: reserva, registros: {}, config: {} });
        atualizarListaOficial(doBackup);
        return doBackup;
      }
    } catch (e) { console.warn("Falha ao ler dados salvos", e); }
    const novo = normalizar({
      funcionarios: LISTA_INICIAL.map(([nome, funcao], i) => ({
        id: "f" + (i + 1), nome, funcao, ativo: true
      })),
      registros: {},
      config: { horaEntrada: "07:00", horaSaida: "16:30", cargaDiaria: 8, tolerancia: 5, valorHora: 0, diasUteis: 22, fator: 50, horaPadrao: "07:00", saidaPadrao: "16:30", almocoPadrao: "11:30", retornoPadrao: "13:00", horaExtra: "18:00" }
    });
    // primeira abertura (ou dados perdidos): traz os lançamentos oficiais já conhecidos
    importarRegistrosOficiais(novo);
    novo.registrosImportados = 1;
    novo.listaVersao = LISTA_VERSAO;
    return novo;
  }

  function lerBackupFuncionarios() {
    try {
      const bruto = localStorage.getItem("cas-ponto-funcionarios");
      if (!bruto) return null;
      const d = JSON.parse(bruto);
      if (d && Array.isArray(d.lista) && d.lista.length) return d.lista;
    } catch (e) {}
    return null;
  }

  function normalizar(d) {
    d.funcionarios = (d.funcionarios || []).map((f, i) => {
      const o = {
        id: f.id || "f" + (i + 1),
        nome: String(f.nome || "").trim(),
        funcao: String(f.funcao || "").trim(),
        ativo: f.ativo !== false
      };
      if (f.novo) o.novo = true;      // mantém a marca "novo" de quem foi cadastrado na tela
      return o;
    });
    // quem foi excluído numa tela (ou em outro aparelho) não volta
    const exc = d.excluidos || {};
    if (Object.keys(exc).length) {
      const chaveExc = (n) => String(n || "").toLowerCase().normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "").replace(/[^a-z ]/g, " ").replace(/\s+/g, " ").trim();
      d.funcionarios = d.funcionarios.filter((f) => {
        const e = exc[f.id];
        if (!e) return true;
        // o id pode ter sido reaproveitado por outra pessoa: só barra se for a mesma
        if (e.nome && chaveExc(e.nome) !== chaveExc(f.nome)) return true;
        return !!(f.recriadoEm && f.recriadoEm > (e.em || 0));
      });
    }
    d.registros = d.registros || {};
    // o carimbo (at) de cada lançamento é mantido: é ele que decide quem vence na nuvem
    d.config = Object.assign({ horaEntrada: "07:00", horaSaida: "16:30", cargaDiaria: 8, tolerancia: 5, valorHora: 0, diasUteis: 22, fator: 50, horaPadrao: "07:00", saidaPadrao: "16:30", almocoPadrao: "11:30", retornoPadrao: "13:00", horaExtra: "18:00" }, d.config || {});
    return d;
  }

  /* ---- backup automático da lista de funcionários (nunca se perde) ---- */
  function backupFuncionarios(imediato) {
    const lista = (estado.funcionarios || []).map((f) => ({ id: f.id, nome: f.nome, funcao: f.funcao, ativo: f.ativo }));
    try {
      localStorage.setItem("cas-ponto-funcionarios", JSON.stringify({ quando: new Date().toISOString(), lista }));
    } catch (e) {}
    // também guarda uma cópia em arquivo (quando o navegador permitir)
    try {
      const blob = new Blob([JSON.stringify({ funcionarios: lista }, null, 2)], { type: "application/json" });
      localStorage.setItem("cas-ponto-funcionarios-arquivo", JSON.stringify({ tamanho: blob.size }));
    } catch (e) {}
  }

  /* ---- atualiza a lista salva quando sai versão nova do funcionarios.js ---- */
  /* só ADICIONA quem entrou na lista; não apaga nem altera quem já está */
  /** importa os lançamentos de 26 a 31/10/2026 (arquivo oficial), casando pelo nome */
  function importarRegistrosOficiais(d) {
    if (typeof REGISTROS_IMPORTADOS === "undefined") return d;
    const chave = (n) => String(n || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z ]/g, " ").replace(/\s+/g, " ").trim();
    const idPorNome = new Map(d.funcionarios.map((f) => [chave(f.nome), f.id]));
    let n = 0;
    Object.keys(REGISTROS_IMPORTADOS).forEach((dia) => {
      const doDia = REGISTROS_IMPORTADOS[dia];
      Object.keys(doDia).forEach((fid) => {
        const f = d.funcionarios.find((x) => x.id === fid)
          || d.funcionarios.find((x) => chave(x.nome) === chave((doDia[fid] && doDia[fid].nome) || ""));
        const alvo = f ? f.id : null;
        if (!alvo) return;
        d.registros[dia] = d.registros[dia] || {};
        if (d.registros[dia][alvo]) return;          // já lançado: não sobrescreve
        const r = Object.assign({}, doDia[fid]);
        delete r.nome;
        d.registros[dia][alvo] = r;
        n++;
      });
    });
    if (n) console.info(n + " lançamento(s) importado(s) de outubro");
    return d;
  }

  /* ---- lista oficial de funcionários (nomes e cargos) ----
     Roda uma vez por aparelho quando LISTA_VERSAO muda:
     - quem já existe é casado pelo nome e mantém o id (histórico e lançamentos)
     - nome e cargo passam a ser os da lista oficial
     - quem entrou na lista é acrescentado no fim
     - quem saiu é desativado (nada é apagado) */
  function atualizarListaOficial(d) {
    if (!d || d.listaVersao === LISTA_VERSAO) return d;
    const chave = (n) => String(n || "").toLowerCase().normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "").replace(/[^a-z ]/g, " ").replace(/\s+/g, " ").trim();
    // mesma pessoa com grafia diferente entre a lista antiga e a nova
    const APELIDOS = {
      "janio de sousa santos": "janyo de sousa santos",
      "rubemte costa franca": "rubenite costa franca",
      "lucas pereira de sosusa": "lucas pereira de sousa"
    };
    const ch = (n) => APELIDOS[chave(n)] || chave(n);

    const antigos = (d.funcionarios || []).slice();
    const excluidos = d.excluidos || {};
    const porChave = new Map();
    antigos.forEach((f) => {
      const k = ch(f.nome);
      if (!porChave.has(k)) porChave.set(k, f);
    });

    const usados = new Set();
    let proximo = 1;
    const novoId = () => {
      // nunca reusa o id de quem já foi excluído: senão o "excluídos" apaga de novo
      while (antigos.some((x) => x.id === "f" + proximo) || usados.has("f" + proximo) || excluidos["f" + proximo]) proximo++;
      const id = "f" + proximo;
      usados.add(id);
      return id;
    };

    const lista = LISTA_INICIAL.map(([nome, funcao]) => {
      const achado = porChave.get(ch(nome));
      if (achado && !usados.has(achado.id)) {
        usados.add(achado.id);
        achado.nome = nome;
        achado.funcao = funcao;
        achado.ativo = true;
        return achado;
      }
      return { id: novoId(), nome, funcao, ativo: true, recriadoEm: Date.now() };
    });

    // exclusão antiga não vale contra quem está na lista oficial (mesmo nome)
    if (d.excluidos) {
      const oficiais = new Set(LISTA_INICIAL.map(([nome]) => ch(nome)));
      Object.keys(d.excluidos).forEach((id) => {
        const e = d.excluidos[id] || {};
        if (e.nome && oficiais.has(ch(e.nome))) delete d.excluidos[id];
      });
    }

    // quem não está na lista oficial fica desativado no fim, sem perder nada
    const agora = Date.now();
    antigos.forEach((f) => {
      if (usados.has(f.id)) return;
      if (f.ativo !== false) { f.ativo = false; f.desativadoEm = agora; }
      lista.push(f);
    });

    d.funcionarios = lista;
    d.listaVersao = LISTA_VERSAO;
    return d;
  }

  function sincronizarListaInicial(d) {
    if (!d || d.listaVersao === LISTA_VERSAO) return d;
    const chave = (n) => String(n || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z ]/g, " ").replace(/\s+/g, " ").trim();
    const oficiais = LISTA_INICIAL.map(([nome, funcao]) => ({ nome, funcao, ch: chave(nome) }));
    const porChave = new Map(oficiais.map((o) => [o.ch, o]));
    const antigos = d.funcionarios.slice();
    const usados = new Set(antigos.map((f) => f.id));
    const novo = [];

    // 1) mantém a mesma pessoa (mesmo id, casando pelo nome normalizado)
    oficiais.forEach((o) => {
      const achado = antigos.find((f) => chave(f.nome) === o.ch && !novo.some((x) => x.id === f.id));
      if (achado) {
        achado.nome = o.nome;                 // nome oficial
        if (o.funcao) achado.funcao = o.funcao;
        achado.ativo = achado.ativo !== false;
        novo.push(achado);
      }
    });

    // 2) completa com quem está na lista oficial e ainda não entrou
    let proximo = 1;
    oficiais.forEach((o) => {
      if (novo.some((f) => chave(f.nome) === o.ch)) return;
      while (usados.has("f" + proximo)) proximo++;
      const id = "f" + proximo;
      usados.add(id);
      novo.push({ id, nome: o.nome, funcao: o.funcao, ativo: true });
    });

    // 3) reordena pela lista oficial (a ordem das folhas segue a lista)
    const ordemOficial = new Map(oficiais.map((o, i) => [o.ch, i]));
    novo.sort((x, y) => {
      const ix = ordemOficial.has(chave(x.nome)) ? ordemOficial.get(chave(x.nome)) : 9999;
      const iy = ordemOficial.has(chave(y.nome)) ? ordemOficial.get(chave(y.nome)) : 9999;
      return ix - iy;
    });

    // 4) quem não está na lista oficial fica no fim, como inativo (nada é apagado)
    antigos.forEach((f) => {
      if (novo.some((x) => x.id === f.id)) return;
      if (porChave.has(chave(f.nome))) return;
      f.ativo = false;
      novo.push(f);
    });

    d.funcionarios = novo;
    d.listaVersao = LISTA_VERSAO;
    return d;
  }

  let salvarTimer = null;
  /** grava SÓ no navegador (usado quando a nuvem já tem a versão boa) */
  function salvarLocal() {
    clearTimeout(salvarTimer);
    try {
      estado.atualizadoEm = Date.now();
      localStorage.setItem(CHAVE, JSON.stringify(estado));
      backupFuncionarios();
    } catch (e) { console.warn("Não foi possível salvar neste navegador", e); }
  }

  function salvar(imediato) {
    clearTimeout(salvarTimer);
    const status = $("#statusSalvo");
    status.textContent = "salvando…";
    status.classList.add("pendente");
    const gravar = () => {
      try {
        estado.atualizadoEm = Date.now();
        localStorage.setItem(CHAVE, JSON.stringify(estado));
        backupFuncionarios();
        status.textContent = "salvo";
        status.classList.remove("pendente");
        if (window.CASNuvem) window.CASNuvem.agendarSalvar(estado);
      } catch (e) {
        status.textContent = "erro ao salvar";
        toast("Não foi possível salvar os dados neste navegador.");
      }
    };
    if (imediato) gravar(); else salvarTimer = setTimeout(gravar, 400);
  }

  /* ---------------- utilidades ---------------- */
  const pad = (n) => String(n).padStart(2, "0");
  // m é 0..11 (janeiro = 0), como em todo o app
  const chaveData = (a, m, d) => `${a}-${pad(m + 1)}-${pad(d)}`;
  const diasNoMes = (a, m) => new Date(a, m + 1, 0).getDate();
  const nomeDia = (a, m, d) => new Date(a, m, d).getDay();  // m é 0..11

  function minutos(hhmm) {
    if (!hhmm || !/^\d{1,2}:\d{2}/.test(hhmm)) return null;
    const [h, mi] = hhmm.split(":").map(Number);
    if (isNaN(h) || isNaN(mi)) return null;
    return h * 60 + mi;
  }
  function paraHoras(min) {
    if (min === null || isNaN(min)) return "";
    const sinal = min < 0 ? "-" : "";
    const abs = Math.abs(min);
    return `${sinal}${Math.floor(abs / 60)}:${pad(abs % 60)}`;
  }
  function fmtDataCurta(a, m, d) { return `${pad(d)}/${pad(m + 1)}/${a}`; }

  function toast(msg) {
    const t = $("#toast");
    t.textContent = msg;
    t.classList.add("on");
    clearTimeout(t._t);
    t._t = setTimeout(() => t.classList.remove("on"), 2200);
  }

  /* ---------------- cálculos ---------------- */
  /** registro sem nenhum dado lançado */
  function rVazio(r) {
    return !r || (!r.e && !r.sa && !r.r && !r.s && !r.obs && !r.marca && !r.extra && !r.fator);
  }

  function reg(fid, a, m, d) {
    const k = chaveData(a, m, d);
    const dia = estado.registros[k];
    if (!dia) return null;
    if (dia[fid]) return dia[fid];
    // compatibilidade: se o dia estiver guardado como um único registro (sem separar por pessoa)
    if (dia.e !== undefined || dia.s !== undefined || dia.marca !== undefined) {
      const dono = dia.fid || dia.id;
      if (!dono || dono === fid) return dia;
    }
    return null;
  }

  function garantirReg(fid, a, m, d) {
    const k = chaveData(a, m, d);
    if (!estado.registros[k]) estado.registros[k] = {};
    if (!estado.registros[k][fid]) estado.registros[k][fid] = { e: "", sa: "", r: "", s: "", obs: "", marca: "", extra: "", fator: "" };
    const r = estado.registros[k][fid];
    r.at = Date.now();          // carimbo: diz qual aparelho lançou por último
    return r;
  }

  /** minutos trabalhados; null quando não há dados suficientes */
  function minutosTrabalhados(r, cargaDia) {
    if (!r) return null;
    const e = minutos(r.e), sa = minutos(r.sa), ret = minutos(r.r), s = minutos(r.s);
    if (e === null || s === null) return null;
    let total = s - e;
    const carga = cargaDia || cargaDiariaMin();
    // dia de expediente curto (sábado): conta só a manhã, sem descontar almoço
    if (carga < cargaDiariaMin()) return Math.max(0, Math.min(total, carga));
    if (ret !== null && sa !== null && ret > sa && s > sa) total -= (ret - sa);
    else if (sa !== null && ret === null && s > sa) total -= 60; // saiu para almoço e não voltou: desconta 1h
    return total;
  }

  /** carga diária em minutos (config pode ter 7.33 para 7h20) */
  function cargaDiariaMin() {
    const v = Number(estado.config.cargaDiaria) || 7;
    return Math.round(v * 60);
  }

  /* ---------------- horas extras ---------------- */
  /** "2:00", "2h", "1,5", "1.5" -> minutos */
  function lerHoraExtra(txt) {
    if (txt === null || txt === undefined) return null;
    let t = String(txt).trim().toLowerCase().replace(/h$/, "").replace(",", ".").replace(/\s+/g, "");
    if (!t) return null;
    let m;
    if ((m = t.match(/^(\d+):([0-5]?\d)$/))) return Number(m[1]) * 60 + Number(m[2]);
    if ((m = t.match(/^(\d+)$/))) return Number(m[1]) * 60; // "2" = 2 horas
    if ((m = t.match(/^(\d+)[.,](\d{1,2})$/))) {
      const h = Number(m[1]);
      const frac = Number("0." + m[2]);
      return Math.round((h + frac) * 60);
    }
    return null;
  }
  function fmtHoraExtra(min) { return min ? paraHoras(min) : ""; }

  /** minutos extras do dia: usa o campo extra; se vazio, calcula pela saída real */
  function minutosExtras(r, cargaDia) {
    if (!r || r.marca) return 0;
    const manual = lerHoraExtra(r.extra);
    if (manual !== null) return manual;
    const carga = cargaDia || cargaDiariaMin();
    const min = minutosTrabalhados(r, carga);
    if (min === null) return 0;
    return Math.max(0, min - carga);
  }
  /** carga do dia: sábado = 4h30 (07:00–11:30) */
  function cargaDoDia(a, m, d) {
    if (d && new Date(a, m, d).getDay() === 6) return 270; // sábado: 07:00–11:30 = 4h30
    return cargaDiariaMin();
  }
  function fatorDe(r) {
    const f = r && r.fator ? Number(r.fator) : Number(estado.config.fator);
    return f === 100 ? 100 : 50;
  }
  /** horas normais e extras do mês de um funcionário */
  function totaisMes(fid, a, m, ateDia) {
    const total = ateDia || diasNoMes(a, m);
    let normais = 0, extras = 0, extras50 = 0, extras100 = 0, presentes = 0;
    for (let d = 1; d <= total; d++) {
      const r = reg(fid, a, m, d);
      if (!r) continue;
      const sit = situacao(r);
      if (["F", "AT", "FE", "FO", "FZ", "vazio"].includes(sit)) continue;
      const carga = cargaDoDia(a, m, d);
      const min = minutosTrabalhados(r, carga);
      if (min === null) continue;
      presentes++;
      const ex = minutosExtras(r, carga);
      const normal = Math.min(min, carga);
      normais += normal;
      extras += ex;
      if (fatorDe(r) === 100) extras100 += ex; else extras50 += ex;
    }
    const valorHora = Number(estado.config.valorHora) || 0;
    const valor = (extras50 / 60) * valorHora * 1.5 + (extras100 / 60) * valorHora * 2;
    return { normais, extras, extras50, extras100, valor, presentes };
  }

  /** marcados no Ponto do dia */

  /* ================= lançamento em massa: início de trabalho ================= */
  /* funcionários que começaram DEPOIS (lista da foto) — os demais começam em 26/10 */
  const INICIO_TRABALHO = {
    "rian": "2026-10-28", "vladimir": "2026-10-28",
    "kleniton": "2026-10-29", "klenitom": "2026-10-29",
    "anderson": "2026-11-03", "anderson souza": "2026-11-03",
    "edemilson": "2026-11-09",
    "dione": "2026-11-10", "diones": "2026-11-10",
    "ramon": "2026-11-11", "ramom": "2026-11-11", "ramão": "2026-11-11",
    "robson": "2026-11-12", "jose robson": "2026-11-12", "josé robson": "2026-11-12"
  };
  const INICIO_PADRAO = "2026-10-26";
  /* feriados nacionais no período (não trabalha) */
  const FERIADOS = ["2026-11-02", "2026-11-15", "2026-11-20"];

  /* horários usados no lançamento em massa (podem ser trocados na tela) */
  /* sábado: trabalha só a manhã, de 07:00 até 11:30 (sem almoço)
     saSabado = saída do sábado; saAlmocoSabado = saída para o almoço no sábado */
  const HORARIOS_PADRAO = { e: "07:00", sa: "11:30", r: "13:00", s: "16:30",
    saSabado: "11:30", saAlmocoSabado: "11:30" };

  function chaveNome(nome) {
    return (nome || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim();
  }

  function dataISO(a, m, d) {
    return `${a}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
  }

  /** data de início de cada funcionário (nome parecido com a chave de INICIO_TRABALHO) */
  function inicioDoFuncionario(f) {
    const ch = chaveNome(f.nome);
    let inicio = null;
    Object.keys(INICIO_TRABALHO).forEach((k) => {
      if (ch.includes(k)) inicio = INICIO_TRABALHO[k];
    });
    return inicio || INICIO_PADRAO;
  }

  /** "YYYY-MM-DD" -> Date local */
  function dataDeISO(iso) {
    const [a, m, d] = String(iso).split("-").map(Number);
    return new Date(a, (m || 1) - 1, d || 1);
  }

  /** hoje, sem horas */
  function hojeZero() {
    const h = new Date();
    return new Date(h.getFullYear(), h.getMonth(), h.getDate());
  }

  /** data ISO da tela (input type=date) */
  function dataInputISO(sel) {
    const v = $(sel) ? $(sel).value : "";
    return /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : "";
  }

  /** data de hoje em ISO (fuso local) */
  function hojeISO() {
    const h = hojeZero();
    return `${h.getFullYear()}-${pad(h.getMonth() + 1)}-${pad(h.getDate())}`;
  }

  /** horários digitados na tela (com o padrão quando vazio) */
  function horariosLancamento() {
    const ler = (sel, padrao) => { const v = $(sel) ? $(sel).value : ""; return /^\d{1,2}:\d{2}$/.test(v) ? v : padrao; };
    return {
      e: ler("#lpEntrada", HORARIOS_PADRAO.e),
      sa: ler("#lpSaidaAlmoco", HORARIOS_PADRAO.sa),
      r: ler("#lpRetorno", HORARIOS_PADRAO.r),
      s: ler("#lpSaida", HORARIOS_PADRAO.s),
      saSabado: ler("#lpSaidaSabado", HORARIOS_PADRAO.saSabado),
      saAlmocoSabado: ler("#lpSaidaAlmocoSabado", HORARIOS_PADRAO.saAlmocoSabado)
    };
  }

  /**
   * Lança dia(s) de trabalho para os funcionários escolhidos.
   * deISO/ateISO: período (inclusive). soFuncionarios: Set de ids (vazio = todos).
   * padraoInicio: data usada quando o funcionário não tem data própria em INICIO_TRABALHO.
   */
  function lancarPeriodo(deISO, ateISO, soFuncionarios, padraoInicio) {
    const de = deISO ? dataDeISO(deISO) : null;
    const ate = ateISO ? dataDeISO(ateISO) : hojeZero();
    const h = horariosLancamento();
    const hoje = hojeZero();
    let total = 0, nomes = 0;
    estado.funcionarios.forEach((f) => {
      if (soFuncionarios && soFuncionarios.size && !soFuncionarios.has(f.id)) return;
      let inicio = padraoInicio ? dataDeISO(padraoInicio) : dataDeISO(inicioDoFuncionario(f));
      if (de && inicio < de) inicio = de;
      nomes++;
      for (let data = new Date(inicio); data <= ate; data.setDate(data.getDate() + 1)) {
        const a = data.getFullYear(), m = data.getMonth() + 1, d = data.getDate();
        if (data > hoje) continue;
        if (data.getDay() === 0) continue;                  // domingo = folga
        if (FERIADOS.includes(dataISO(a, m, d))) continue;  // feriado
        const r = garantirReg(f.id, a, m - 1, d);           // garantirReg usa m de 0 a 11
        if (r.marca === "F" || r.marca === "FE") continue;  // respeita falta/férias já lançadas
        if (data.getDay() === 6) {          // sábado: 07:00 → 11:30 (sem almoço)
          r.e = h.e; r.sa = h.saAlmocoSabado; r.r = ""; r.s = h.saSabado;
          if (r.sa === r.s) r.sa = "";      // saída do almoço igual à saída do dia: não repete
        } else {
          r.e = h.e; r.sa = h.sa; r.r = h.r; r.s = h.s;
        }
        r.marca = ""; r.extra = ""; r.fator = "";
        total++;
      }
    });
    salvar(true);
    renderDia(); renderResumo(); renderMes();
    toast(`Lançados ${total} dia(s) de trabalho para ${nomes} funcionário(s).`);
    return total;
  }

  /** lança SOMENTE os sábados do período: entrada 07:00 → saída 11:30, sem almoço */
  function lancarSabados(deISO, ateISO, soFuncionarios) {
    const de = deISO ? dataDeISO(deISO) : null;
    const ate = ateISO ? dataDeISO(ateISO) : hojeZero();
    const h = horariosLancamento();
    const hoje = hojeZero();
    let total = 0, nomes = 0;
    estado.funcionarios.forEach((f) => {
      if (soFuncionarios && soFuncionarios.size && !soFuncionarios.has(f.id)) return;
      let inicio = de ? new Date(de) : dataDeISO(inicioDoFuncionario(f));
      nomes++;
      for (let data = new Date(inicio); data <= ate; data.setDate(data.getDate() + 1)) {
        if (data.getDay() !== 6) continue;                  // só sábado
        if (data > hoje) continue;
        const a = data.getFullYear(), m = data.getMonth() + 1, d = data.getDate();
        if (FERIADOS.includes(dataISO(a, m, d))) continue;  // feriado
        const r = garantirReg(f.id, a, m - 1, d);           // garantirReg usa m de 0 a 11
        if (r.marca === "F" || r.marca === "FE") continue;  // respeita falta/férias já lançadas
        r.e = h.e;
        r.sa = h.saAlmocoSabado;
        r.r = "";                                            // sábado não tem almoço
        r.s = h.saSabado;
        if (r.sa === r.s) r.sa = "";                         // saída igual: não repete
        r.marca = ""; r.extra = ""; r.fator = "";
        total++;
      }
    });
    salvar(true);
    renderDia(); renderResumo(); renderMes();
    toast(total
      ? `Sábados lançados: ${total} dia(s) para ${nomes} funcionário(s).`
      : "Nenhum sábado no período escolhido.");
    return total;
  }

  /** botão antigo: do início de cada um até hoje, em todos os meses do caminho */
  function lancarDoInicioAteHoje() {
    const hoje = hojeZero();
    let total = 0;
    const a0 = new Date(hoje);
    a0.setMonth(a0.getMonth() - 6);
    estado.funcionarios.forEach((f) => {
      const inicio = dataDeISO(inicioDoFuncionario(f));
      for (let data = new Date(inicio); data <= hoje; data.setDate(data.getDate() + 1)) {
        const a = data.getFullYear(), m = data.getMonth() + 1, d = data.getDate();
        if (data.getDay() === 0) continue;
        if (FERIADOS.includes(dataISO(a, m, d))) continue;
        const r = garantirReg(f.id, a, m - 1, d);           // garantirReg usa m de 0 a 11
        if (r.marca === "F" || r.marca === "FE") continue;
        if (data.getDay() === 6) {
          r.e = HORARIOS_PADRAO.e; r.sa = HORARIOS_PADRAO.saAlmocoSabado; r.r = ""; r.s = HORARIOS_PADRAO.saSabado;
        } else {
          r.e = HORARIOS_PADRAO.e; r.sa = HORARIOS_PADRAO.sa; r.r = HORARIOS_PADRAO.r; r.s = HORARIOS_PADRAO.s;
        }
        r.marca = ""; r.extra = ""; r.fator = "";
        total++;
      }
    });
    salvar(true);
    renderDia(); renderResumo(); renderMes();
    toast(`Lançados ${total} dia(s) de trabalho (do início até hoje).`);
  }

  function idsSelecionados() {
    if (!Array.isArray(estado.selecionados)) estado.selecionados = [];
    return new Set(estado.selecionados);
  }

  function situacao(r) {
    if (!r) return "vazio";
    if (r.marca) return r.marca;              // F, AT, FE, FO
    if (r.e) return "ok";
    return "vazio";
  }

  /* ---------------- filtros, grupos e ordenação ---------------- */
  /** setor de cada função (usado na ordem por setor) */
  const GRUPOS_FUNCAO = {
    "Gerente administrativo": "Administrativo",
    "Comprador": "Administrativo",
    "TST adm": "Administrativo",
    "Almoxarife": "Administrativo",
    "Técnico de Segurança do Trabalho": "Segurança e Técnica",
    "Mestre de obras": "Segurança e Técnica",
    "Operador de retroescavadeira": "Segurança e Técnica",
    "Motorista de caminhão": "Segurança e Técnica",
    "Pedreiro": "Produção de campo",
    "Servente de obras": "Produção de campo",
    "Servente": "Produção de campo",
    "Carpinteiro": "Produção de campo",
    "Armador de ferragens": "Produção de campo",
    "Soldador": "Produção de campo",
    "Montador": "Produção de campo",
    "Auxiliar de montagem": "Produção de campo"
  };
  const ORDEM_GRUPOS = ["Administrativo", "Segurança e Técnica", "Produção de campo", "Outros"];

  function grupoDe(f) { return GRUPOS_FUNCAO[f.funcao] || "Outros"; }

  const cmp = (a, b) => String(a).localeCompare(String(b), "pt-BR", { sensitivity: "base" });

  /** lista filtrada e ordenada conforme o seletor "Ordenar por" */
  function funcionariosFiltrados() {
    const busca = $("#busca").value.trim().toLowerCase();
    const funcao = $("#filtroFuncao").value;
    const filtroSel = $("#filtroSel").value;
    const ordem = ($("#ordem") && $("#ordem").value) || "cadastro";
    const sel = new Set(estado.selecionados || []);

    const lista = estado.funcionarios.filter((f) => {
      if (busca && !(f.nome + " " + f.funcao).toLowerCase().includes(busca)) return false;
      if (funcao && f.funcao !== funcao) return false;
      if (filtroSel === "sel" && !sel.has(f.id)) return false;
      if (filtroSel === "nosel" && sel.has(f.id)) return false;
      return true;
    });

    const num = (f) => estado.funcionarios.findIndex((x) => x.id === f.id) + 1;

    if (ordem === "nome") {
      lista.sort((a, b) => cmp(a.nome, b.nome) || num(a) - num(b));
    } else if (ordem === "funcao") {
      lista.sort((a, b) => cmp(a.funcao, b.funcao) || cmp(a.nome, b.nome) || num(a) - num(b));
    } else if (ordem === "setor") {
      lista.sort((a, b) => {
        const ga = ORDEM_GRUPOS.indexOf(grupoDe(a)), gb = ORDEM_GRUPOS.indexOf(grupoDe(b));
        if (ga !== gb) return ga - gb;
        const fa = cmp(a.funcao, b.funcao);
        if (fa) return fa;
        return cmp(a.nome, b.nome) || num(a) - num(b);
      });
    } else {
      lista.sort((a, b) => num(a) - num(b));
    }
    return lista;
  }

  /* ---------------- selects de data ---------------- */
  function montarSelectsData() {
    const sMes = $("#mes"), sAno = $("#ano");
    sMes.innerHTML = MESES.map((n, i) => `<option value="${i}">${n}</option>`).join("");
    const anos = [];
    for (let a = hoje.getFullYear() - 3; a <= hoje.getFullYear() + 2; a++) anos.push(a);
    sAno.innerHTML = anos.map((a) => `<option value="${a}">${a}</option>`).join("");
    const lembrado = lerMesEscolhido();
    sMes.value = lembrado ? lembrado.m - 1 : hoje.getMonth();
    sAno.value = lembrado ? lembrado.a : hoje.getFullYear();
    diaSelecionado = hoje.getDate();
    montarDias();
    sMes.addEventListener("change", () => { ajustarDiaAoMes(); });
    sAno.addEventListener("change", () => { ajustarDiaAoMes(); });
    $("#dia").addEventListener("change", (e) => {
      diaSelecionado = Number(e.target.value);
      renderDia(); renderResumo(); renderMes(); renderTitulos();
    });
  }

  function ajustarDiaAoMes() {
    const a = Number($("#ano").value), m = Number($("#mes").value);
    const h = new Date();
    diaSelecionado = (a === h.getFullYear() && m === h.getMonth() + 1) ? h.getDate() : 1;
    montarDias();
    gravarMesEscolhido(a, m + 1);
    const novo = `${a}-${pad(m + 1)}-${pad(diaSelecionado)}`;
    if ($("#lpDe")) $("#lpDe").value = novo;          // o lançamento segue o mês escolhido no topo
    if ($("#lpAte")) $("#lpAte").value = novo;
    renderDia(); renderResumo(); renderMes(); renderTitulos();
  }

  /* ---- memória do mês escolhido (não volta sozinho para outro mês) ---- */
  const CHAVE_MES = "cas-ponto-mes";
  function lerMesEscolhido() {
    try {
      const d = JSON.parse(localStorage.getItem(CHAVE_MES) || "null");
      if (d && d.a >= 2000 && d.m >= 1 && d.m <= 12) return d;
    } catch (e) {}
    return null;
  }
  function gravarMesEscolhido(a, m) {
    try { localStorage.setItem(CHAVE_MES, JSON.stringify({ a, m })); } catch (e) {}
  }

  /** muda o mês/ano na tela e redesenha tudo */
  function irParaMesAno(iso) {
    const [a, m] = String(iso).split("-").map(Number);
    if ($("#ano")) $("#ano").value = String(a);
    if ($("#mes")) $("#mes").value = String(m - 1);
    // quando o mês vem de uma data, o dia é o da data (não "hoje" nem 1)
    const dia = Number(String(iso).split("-")[2]) || 1;
    ajustarDiaAoMes();
    diaSelecionado = Math.min(dia, diasNoMes(a, m));
    montarDias();
    renderDia(); renderResumo(); renderMes(); renderTitulos();
    return { a, m };
  }

  function montarDias() {
    const a = Number($("#ano").value), m = Number($("#mes").value);
    const total = diasNoMes(a, m);
    const h = new Date();
    const ehMesAtual = a === h.getFullYear() && m === h.getMonth() + 1;
    if (ehMesAtual) diaSelecionado = h.getDate();          // mês de hoje: abre no dia de hoje
    if (diaSelecionado > total) diaSelecionado = total;
    if (diaSelecionado < 1) diaSelecionado = 1;
    $("#dia").innerHTML = Array.from({ length: total }, (_, i) => {
      const d = i + 1;
      const wd = SEMANA[nomeDia(a, m, d)];
      return `<option value="${d}">${pad(d)} — ${wd}</option>`;
    }).join("");
    $("#dia").value = diaSelecionado;
  }

  function renderTitulos() {
    const a = Number($("#ano").value), m = Number($("#mes").value);
    $("#tituloDia").textContent = `Ponto do dia — ${pad(diaSelecionado)}/${pad(m + 1)}/${a} (${SEMANA_EXT[nomeDia(a, m, diaSelecionado)]}, ${MESES[m]})`;

    const ciclo = cicloExibido();
    const [ia, im, id] = ciclo.de.split("-");
    const [fa, fm, fd] = ciclo.ate.split("-");
    $("#tituloMes").textContent = `Folha do mês — ${id}/${im}/${ia} a ${fd}/${fm}/${fa}`;
    if ($("#diasInfo")) {
      const qtd = diasDaFolha(0, 0, ciclo).length;
      $("#diasInfo").textContent = `${qtd} dias • ${MESES[Number(fm) - 1]} / ${fa}`;
    }
    pintarCiclo();
  }

  /* ---------------- PRESENÇA: QUEM VEIO / QUEM FALTOU ---------------- */
  function horaPadrao() {
    const el = $("#horaPadrao");
    return (el && el.value) || estado.config.horaPadrao || "07:00";
  }

  function garantirConfigPresenca() {
    const c = estado.config;
    if (Number(c.cargaDiaria) === 7) c.cargaDiaria = 8;
    
    
    if (c.almocoPadrao === "12:00") c.almocoPadrao = "11:30";
    if (c.retornoPadrao === "12:30") c.retornoPadrao = "13:00";
    if (!c.horaPadrao) c.horaPadrao = "07:00";
    if (!c.almocoPadrao) c.almocoPadrao = "11:30";
    if (!c.retornoPadrao) c.retornoPadrao = "13:00";
    if (!c.saidaPadrao) c.saidaPadrao = "16:30";
    if (!c.horaExtra) c.horaExtra = "18:00";
  }

  /** marca como PRESENTE: horários fixos (entrada, almoço e retorno) — só a saída varia */
  function marcarPresente(fid, a, m, d, hora) {
    const r = garantirReg(fid, a, m, d);
    const c = estado.config;
    const sabado = new Date(a, m, d).getDay() === 6;   // m é 0..11 (novembro = 10)
    r.e = hora || horaPadrao();        // 07:00
    if (sabado) { r.sa = HORARIOS_PADRAO.saAlmocoSabado; r.r = ""; } else { r.sa = c.almocoPadrao; r.r = c.retornoPadrao; }
    r.s = r.s || (sabado ? HORARIOS_PADRAO.saSabado : (c.saidaPadrao || "16:30"));
    if (r.sa === r.s) r.sa = "";       // sábado: saída do almoço igual à saída — não repete
    r.marca = "";
    return r;
  }

  /** marca como FALTA (não veio) */
  function marcarFalta(fid, a, m, d) {
    const r = garantirReg(fid, a, m, d);
    r.e = r.sa = r.r = r.s = "";
    r.marca = "F";
    return r;
  }

  function atualizarInfoPresenca() {
    const a = Number($("#ano").value), m = Number($("#mes").value), d = diaSelecionado;
    const sel = idsSelecionados();
    let vieram = 0, faltaram = 0, semReg = 0;
    estado.funcionarios.forEach((f) => {
      const r = reg(f.id, a, m, d);
      const sit = situacao(r);
      if (sit === "F") faltaram++;
      else if (sit === "ok") vieram++;
      else semReg++;
    });
    const info = $("#pbInfo");
    if (info) {
      info.innerHTML = `<b>${vieram}</b> vieram · <b class="pf">${faltaram}</b> faltaram · <b>${semReg}</b> sem registro · <b>${sel.size}</b> marcados na lista`;
    }
  }

  /** registra a saída de quem foi embora em um horário fixo (16:00, 18:00…) */
  function marcarSaidaSelecionados(horaSaida) {
    const a = Number($("#ano").value), m = Number($("#mes").value), d = diaSelecionado;
    const c = estado.config;
    const sabado = new Date(a, m, d).getDay() === 6;
    // No sábado a saída padrão da semana (16:30) vira a saída do sábado (11:30).
    // Horário extra ou personalizado continua valendo.
    const horaEfetiva = (sabado && horaSaida === (c.saidaPadrao || "16:30"))
      ? (HORARIOS_PADRAO.saSabado || "11:30")
      : horaSaida;

    const aplicar = (r) => {
      r.e = r.e || horaPadrao();
      if (sabado) {
        r.sa = "";                    // sábado: sem almoço
        r.r = "";
      } else {
        r.sa = r.sa || c.almocoPadrao || "11:30";
        r.r = r.r || c.retornoPadrao || "13:00";
      }
      r.s = horaEfetiva;
      r.marca = "";
    };

    const sel = idsSelecionados();
    if (!sel.size) {
      // nenhum marcado: aplica em TODOS os que já têm entrada lançada no dia
      const comEntrada = estado.funcionarios.filter((f) => {
        const r = reg(f.id, a, m, d);
        return r && r.e && !r.marca;
      });
      if (!comEntrada.length) {
        toast("Marque quem saiu (☑) ou registre a entrada primeiro.");
        return;
      }
      comEntrada.forEach((f) => aplicar(garantirReg(f.id, a, m, d)));
      salvar(true);
      renderDia(); renderResumo(); renderMes();
      toast(`Saída ${horaEfetiva} aplicada em todos os ${comEntrada.length} que já tinham entrada.`);
      return;
    }

    let n = 0;
    estado.funcionarios.forEach((f) => {
      if (!sel.has(f.id)) return;
      aplicar(garantirReg(f.id, a, m, d));
      n++;
    });
    salvar(true);
    renderDia(); renderResumo(); renderMes();
    toast(`Saída ${horaEfetiva} registrada para ${n} funcionário(s)${sabado ? " (sábado, sem almoço)" : ""}.`);
  }

  /** marca ocorrência (F, AT, FE, FO, FZ) nos funcionários selecionados */
  function marcarOcorrenciaSelecionados(tipo) {
    const a = Number($("#ano").value), m = Number($("#mes").value), d = diaSelecionado;
    const sel = idsSelecionados();
    if (!sel.size) { toast("Marque primeiro os funcionários na lista (☑)."); return; }
    const rotulos = { F: "falta", AT: "atestado", FE: "férias", FO: "folga", FZ: "feriado" };
    let n = 0;
    estado.funcionarios.forEach((f) => {
      if (!sel.has(f.id)) return;
      const r = garantirReg(f.id, a, m, d);
      r.e = r.sa = r.r = r.s = "";
      r.marca = tipo;
      r.obs = rotulos[tipo] || "";
      n++;
    });
    salvar(true);
    renderDia(); renderResumo(); renderMes();
    toast(`${n} funcionário(s) marcados como ${rotulos[tipo] || tipo}.`);
  }

  /* ---------------- ABA: PONTO DO DIA ---------------- */
  function renderDia() {
    const a = Number($("#ano").value), m = Number($("#mes").value), d = diaSelecionado;
    const tbody = $("#tabelaDia tbody");
    const lista = funcionariosFiltrados();
    const sel = new Set(estado.selecionados || []);
    tbody.innerHTML = "";

    if (!lista.length) {
      tbody.innerHTML = `<tr><td colspan="11" style="padding:28px;text-align:center;color:#6b7280">Nenhum funcionário encontrado com esses filtros.</td></tr>`;
      return;
    }

    lista.forEach((f) => {
      const num = estado.funcionarios.findIndex((x) => x.id === f.id) + 1;
      const r = reg(f.id, a, m, d) || {};
      const tr = document.createElement("tr");
      tr.dataset.id = f.id;
      if (sel.has(f.id)) tr.classList.add("linha-sel");
      if (!f.ativo) tr.style.opacity = ".55";

      const marcaOpts = [["", "—"], ["F", "F"], ["AT", "AT"], ["FE", "FE"], ["FO", "FO"], ["FZ", "FZ"]].map(([v, rot]) =>
        `<option value="${v}" ${(r.marca || "") === v ? "selected" : ""}>${rot}</option>`).join("");

      tr.innerHTML = `
        <td class="c-sel"><input type="checkbox" data-sel ${sel.has(f.id) ? "checked" : ""}></td>
        <td class="c-num">${num}</td>
        <td class="c-nome">${escapar(f.nome)}${f.ativo ? "" : ' <span style="color:#9aa1ac">(inativo)</span>'}</td>
        <td class="c-func">${escapar(f.funcao)}</td>
        <td class="c-h"><input type="time" data-campo="e" value="${r.e || ""}" aria-label="Entrada"></td>
        <td class="c-h"><input type="time" data-campo="sa" value="${r.sa || ""}" aria-label="Saída almoço"></td>
        <td class="c-h"><input type="time" data-campo="r" value="${r.r || ""}" aria-label="Retorno"></td>
        <td class="c-h"><input type="time" data-campo="s" value="${r.s || ""}" aria-label="Saída"></td>
        <td class="c-h"><input type="text" data-campo="extra" value="${escapar(r.extra || "")}" placeholder="+0:00" aria-label="Horas extras"></td>
        <td class="c-h horas" data-horas></td>
        <td class="c-obs" style="display:flex;gap:6px;align-items:center">
          <select data-campo="marca" style="width:64px" aria-label="Ocorrência">${marcaOpts}</select>
          <input type="text" data-campo="obs" value="${escapar(r.obs || "")}" placeholder="observação…" aria-label="Observação">
        </td>`;
      tbody.appendChild(tr);
      pintarHoras(tr, r, a, m, d);
    });
    atualizarInfoPresenca();
    renderResumo();                              // mantém os cartões de cima sempre em dia
  }

  function pintarHoras(tr, r, a, m, d) {
    if (a === undefined) {                       // compatibilidade: descobre a data na tela
      a = Number($("#ano").value); m = Number($("#mes").value); d = diaSelecionado;
    }
    const cel = tr.querySelector("[data-horas]");
    if (!cel) return;
    const sit = situacao(r);
    if (sit === "F") { cel.innerHTML = '<span class="marca f">FALTA</span>'; return; }
    if (["AT", "FE", "FO", "FZ"].includes(sit)) {
      cel.innerHTML = `<span class="marca ${sit.toLowerCase()}">${sit}</span>`;
      return;
    }
    const carga = cargaDoDia(a, m, d);
    const min = minutosTrabalhados(r, carga);
    const ex = minutosExtras(r);
    cel.innerHTML = paraHoras(min) + (ex > 0 ? `<div class="extra-mini">+${paraHoras(ex)}</div>` : "");
    cel.className = "c-h horas " + (min >= carga || ex > 0 ? "extra" : "falta");
  }

  function escapar(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  }

  /* eventos da tabela do dia (delegação) */
  $("#tabelaDia").addEventListener("change", (ev) => {
    const tr = ev.target.closest("tr[data-id]");
    if (!tr) return;
    const id = tr.dataset.id;
    const a = Number($("#ano").value), m = Number($("#mes").value), d = diaSelecionado;

    if (ev.target.hasAttribute("data-sel")) {
      estado.selecionados = estado.selecionados || [];
      const i = estado.selecionados.indexOf(id);
      if (ev.target.checked && i < 0) estado.selecionados.push(id);
      if (!ev.target.checked && i >= 0) estado.selecionados.splice(i, 1);
      tr.classList.toggle("linha-sel", ev.target.checked);
      salvar(true); renderResumo(); atualizarInfoPresenca();
      return;
    }

    const campo = ev.target.dataset.campo;
    if (!campo) return;
    const r = garantirReg(id, a, m, d);
    r[campo] = ev.target.value;
    if (campo === "s" && ev.target.value && !r.marca) {
      r.e = r.e || horaPadrao();
      r.sa = r.sa || estado.config.almocoPadrao;
      r.r = r.r || estado.config.retornoPadrao;
    }
    if (campo === "marca" && ev.target.value) { r.e = r.sa = r.r = r.s = ""; }
    if (campo === "marca" && ev.target.value === "FO" && !r.obs) r.obs = "folga";
    if (campo === "marca" && ev.target.value === "FZ" && !r.obs) r.obs = "feriado";
    if (campo === "marca" && ev.target.value === "FE" && !r.obs) r.obs = "férias";
    if (campo === "marca" && ev.target.value === "AT" && !r.obs) r.obs = "atestado";
    if (campo === "marca" && ev.target.value === "F" && !r.obs) r.obs = "falta";
    if (["e", "sa", "r", "s"].includes(campo) && ev.target.value) r.marca = "";
    if (rVazio(r) && estado.registros[chaveData(a, m, d)]) {
      delete estado.registros[chaveData(a, m, d)][id];
    }
    ev.target.blur();                 // solta o campo antes de redesenhar a tabela
    salvar();
    pintarHoras(tr, reg(id, a, m, d) || {});
    renderResumo(); renderMes(); renderExtra(); renderIndividual();
  });

  $("#selTodosDia").addEventListener("change", (e) => {
    const lista = funcionariosFiltrados();
    estado.selecionados = e.target.checked ? lista.map((f) => f.id) : [];
    salvar(true); renderDia(); renderResumo();
  });

  $("#btnTudoPresente").addEventListener("click", () => {
    const a = Number($("#ano").value), m = Number($("#mes").value), d = diaSelecionado;
    const sel = new Set(estado.selecionados || []);
    const alvo = sel.size ? funcionariosFiltrados().filter((f) => sel.has(f.id)) : funcionariosFiltrados();
    if (!alvo.length) { toast("Nenhum funcionário selecionado."); return; }
    const agora = new Date();
    const hora = pad(agora.getHours()) + ":" + pad(agora.getMinutes());
    alvo.forEach((f) => {
      const r = garantirReg(f.id, a, m, d);
      if (!r.e && !r.marca) r.e = hora;
    });
    salvar(true); renderDia(); renderResumo(); renderMes();
    toast(`Entrada ${hora} lançada para ${alvo.length} funcionário(s).`);
  });

  $("#btnRegistrarPresenca").addEventListener("click", () => {
    const a = Number($("#ano").value), m = Number($("#mes").value), d = diaSelecionado;
    const sel = idsSelecionados();
    if (!sel.size) { toast("Marque primeiro quem veio (☑ na lista)."); return; }
    const hora = horaPadrao();
    let n = 0;
    estado.funcionarios.forEach((f) => {
      if (!sel.has(f.id)) return;
      marcarPresente(f.id, a, m, d, hora);
      n++;
    });
    estado.config.horaPadrao = hora;
    salvar(true);
    renderDia(); renderResumo(); renderMes();
    toast(`Ponto registrado para ${n} funcionário(s) — entrada ${hora}.`);
  });

  $("#btnFecharDia").addEventListener("click", () => {
    const a = Number($("#ano").value), m = Number($("#mes").value), d = diaSelecionado;
    const sel = idsSelecionados();
    const wd = nomeDia(a, m, d);
    const nomeSem = ["domingo", "segunda", "terça", "quarta", "quinta", "sexta", "sábado"][wd];
    const lista = estado.funcionarios.filter((f) => !sel.has(f.id));
    if (!lista.length) { toast("Todos estão selecionados — ninguém para marcar como falta."); return; }
    if (!confirm(`Marcar FALTA em ${lista.length} funcionário(s) não selecionado(s) em ${pad(d)}/${pad(m + 1)}/${a} (${nomeSem})?`)) return;

    lista.forEach((f) => marcarFalta(f.id, a, m, d));
    salvar(true);
    renderDia(); renderResumo(); renderMes();
    toast(`${lista.length} falta(s) registrada(s).`);
  });

  function renderSaidas() {
    const c = estado.config;
    if ($("#cfgSaida")) $("#cfgSaida").value = c.saidaPadrao || "16:30";
    if ($("#cfgExtra")) $("#cfgExtra").value = c.horaExtra || "18:00";
    if ($("#lblSaidaPadrao")) $("#lblSaidaPadrao").textContent = c.saidaPadrao || "16:30";
    if ($("#horaSaidaCustom") && !$("#horaSaidaCustom").value) $("#horaSaidaCustom").value = c.saidaPadrao || "16:30";
  }
  $("#cfgSaida").addEventListener("change", (ev) => {
    estado.config.saidaPadrao = ev.target.value || "16:30";
    estado.config.horaSaida = estado.config.saidaPadrao;
    salvar(true); renderSaidas();
    toast(`Saída padrão: ${estado.config.saidaPadrao}.`);
  });
  $("#cfgExtra").addEventListener("change", (ev) => {
    estado.config.horaExtra = ev.target.value || "18:00";
    salvar(true); renderSaidas();
    toast(`Hora extra até ${estado.config.horaExtra}.`);
  });

  /* ---- lançar período escolhido na tela ---- */
  function renderLancarPeriodo() {
    const hoje = hojeZero();
    const iso = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
    const diaAtual = (() => {                     // data que já está na tela (mês/ano/dia escolhidos)
      const a = Number($("#ano") && $("#ano").value), m = Number($("#mes") && $("#mes").value) + 1;
      if (!a || !m) return iso(hoje);
      return `${a}-${pad(m)}-${pad(Math.min(diaSelecionado || 1, diasNoMes(a, m)))}`;
    })();
    if ($("#lpDe") && !$("#lpDe").value) $("#lpDe").value = diaAtual;
    if ($("#lpAte")) $("#lpAte").value = diaAtual;    // "até" já vem com o dia escolhido no topo
    if ($("#lpAte")) $("#lpAte").max = iso(hoje);
    if ($("#lpDe")) $("#lpDe").max = iso(hoje);
    if ($("#lpEntrada") && !$("#lpEntrada").value) $("#lpEntrada").value = HORARIOS_PADRAO.e;
    if ($("#lpSaidaAlmoco") && !$("#lpSaidaAlmoco").value) $("#lpSaidaAlmoco").value = HORARIOS_PADRAO.sa;
    if ($("#lpRetorno") && !$("#lpRetorno").value) $("#lpRetorno").value = HORARIOS_PADRAO.r;
    if ($("#lpSaida") && !$("#lpSaida").value) $("#lpSaida").value = HORARIOS_PADRAO.s;
    if ($("#lpSaidaSabado") && !$("#lpSaidaSabado").value) $("#lpSaidaSabado").value = HORARIOS_PADRAO.saSabado;
    if ($("#lpSaidaAlmocoSabado") && !$("#lpSaidaAlmocoSabado").value) $("#lpSaidaAlmocoSabado").value = HORARIOS_PADRAO.saAlmocoSabado;
  }

  function executarLancarPeriodo() {
    const de = dataInputISO("#lpDe");
    const ate = dataInputISO("#lpAte");
    if (!de) { toast("Escolha a data de início."); return; }
    if (!ate) { toast("Escolha a data final."); return; }
    if (dataDeISO(de) > dataDeISO(ate)) { toast("A data de início é depois da data final."); return; }
    const sel = idsSelecionados();
    const escopo = sel.size ? `${sel.size} selecionado(s)` : `TODOS os ${estado.funcionarios.length} funcionários`;
    const h = horariosLancamento();
    const msg = `Lançar trabalho de ${de.split("-").reverse().join("/")} até ${ate.split("-").reverse().join("/")}\n` +
      `para ${escopo}?\n\n${h.e}–${h.sa} / ${h.r}–${h.s} (sábado: ${h.e}–${h.saSabado}, sem almoço)\n` +
      `Sem domingos e sem feriados. Os dias já lançados serão substituídos.`;
    if (!confirm(msg)) return;
    lancarPeriodo(de, ate, sel, null);
    // não mexe no mês escolhido na tela: o usuário fica onde ele selecionou
  }

  function executarLancarSabados() {
    const de = dataInputISO("#lpDe");
    const ate = dataInputISO("#lpAte");
    if (!de) { toast("Escolha a data de início."); return; }
    if (!ate) { toast("Escolha a data final."); return; }
    if (dataDeISO(de) > dataDeISO(ate)) { toast("A data de início é depois da data final."); return; }
    const sel = idsSelecionados();
    const escopo = sel.size ? `${sel.size} selecionado(s)` : `TODOS os ${estado.funcionarios.length} funcionários`;
    const h = horariosLancamento();
    const msg = `Lançar SÓ OS SÁBADOS de ${de.split("-").reverse().join("/")} até ${ate.split("-").reverse().join("/")}\n` +
      `para ${escopo}?\n\nSábado: ${h.e} → ${h.saSabado}, sem almoço.\n` +
      `Sem feriados. Os sábados já lançados serão substituídos.`;
    if (!confirm(msg)) return;
    lancarSabados(de, ate, sel);
  }

  if ($("#btnLancarEscolhido")) $("#btnLancarEscolhido").addEventListener("click", executarLancarPeriodo);
  if ($("#btnLancarSabados")) $("#btnLancarSabados").addEventListener("click", executarLancarSabados);
  renderLancarPeriodo();
  $("#btnSaidaPadrao").addEventListener("click", () => marcarSaidaSelecionados(estado.config.saidaPadrao || "16:30"));
  $("#btnSaida16").addEventListener("click", () => { marcarSaidaSelecionados("16:00"); });
  $("#btnSaida18").addEventListener("click", () => { marcarSaidaSelecionados(estado.config.horaExtra || "18:00"); });
  $("#btnSaidaCustom").addEventListener("click", () => {
    const h = $("#horaSaidaCustom").value;
    if (!h) { toast("Digite a hora de saída."); return; }
    marcarSaidaSelecionados(h);
  });
  /* a legenda (F, AT, FE, FO, FZ) fecha ao clicar fora dela */
  (function fecharLegenda() {
    const det = document.getElementById && document.getElementById("legendaOcorr");
    if (!det || !det.contains) return;
    document.addEventListener("click", (ev) => {
      if (!det.open) return;
      if (det.contains(ev.target)) return;
      det.open = false;
    });
  })();

  $("#btnMarcarFolga").addEventListener("click", () => marcarOcorrenciaSelecionados("FO"));
  $("#btnMarcarFeriado").addEventListener("click", () => marcarOcorrenciaSelecionados("FZ"));

  /* hora do retorno do almoço: alimenta o preenchimento automático */
  function renderRetorno() { const el = $("#cfgRetorno"); if (el) el.value = estado.config.retornoPadrao || "13:00"; }
  $("#cfgRetorno").addEventListener("change", (ev) => {
    estado.config.retornoPadrao = ev.target.value || "13:00";
    estado.config.horaSaida = estado.config.horaSaida || "16:30";
    salvar(true);
    renderDia(); renderResumo(); renderMes();
    toast(`Retorno do almoço: ${estado.config.retornoPadrao}.`);
  });

  $("#horaPadrao").addEventListener("change", (ev) => {
    estado.config.horaPadrao = ev.target.value || "07:00";
    salvar(true);
  });

  $("#btnLimparDia").addEventListener("click", () => {
    const a = Number($("#ano").value), m = Number($("#mes").value), d = diaSelecionado;
    if (!confirm(`Apagar todos os registros de ${pad(d)}/${pad(m + 1)}/${a}?`)) return;
    if (estado.registros[chaveData(a, m, d)]) delete estado.registros[chaveData(a, m, d)];
    salvar(true); renderDia(); renderResumo(); renderMes();
    toast("Registros do dia apagados.");
  });

  /* ---------------- ABA: FOLHA DO MÊS ---------------- */
  /* A folha do mês segue o ciclo da empresa: do dia 26 ao dia 25 do mês
     seguinte. Ex.: ciclo que fecha em 25/11/2026 = 26/10/2026 a 25/11/2026. */
  function renderMes() {
    const ciclo = cicloExibido();
    const dias = diasDaFolha(0, 0, ciclo);
    const lista = funcionariosFiltrados();
    const thead = $("#tabelaMes thead"), tbody = $("#tabelaMes tbody");
    const hojeIso = hojeISO();

    let cab = `<tr><th class="c-num">Nº</th><th style="text-align:left">Funcionário</th>`;
    dias.forEach(({ a, m, d }) => {
      const wd = nomeDia(a, m - 1, d);
      const iso = dataISO(a, m, d);
      const ehHoje = iso === hojeIso;
      const virada = (d === 26 || d === 1);
      cab += `<th class="${wd === 0 ? "domingo" : ""} ${ehHoje ? "hoje" : ""}" title="${pad(d)}/${pad(m)}/${a}">
        <div>${pad(d)}</div><div style="font-size:9px;opacity:.7">${SEMANA[wd]}</div>${
          virada ? `<div class="mes-mini">${MESES_CURTO[m - 1]}</div>` : ""
        }</th>`;
    });
    cab += `<th>Total</th><th>Saldo</th><th>Extras</th></tr>`;
    thead.innerHTML = cab;

    let linhas = "";

    const ordemAtual = ($("#ordem") && $("#ordem").value) || "cadastro";
    let grupoAnterior = null;

    lista.forEach((f) => {
      const num = estado.funcionarios.findIndex((x) => x.id === f.id) + 1;
      let totalMin = 0, extrasMin = 0, celulas = "";

      if (ordemAtual === "setor") {
        const g = grupoDe(f);
        if (g !== grupoAnterior) {
          grupoAnterior = g;
          linhas += `<tr class="linha-grupo"><td colspan="${dias.length + 5}">${escapar(g)}</td></tr>`;
        }
      }

      dias.forEach(({ a, m, d }) => {
        const r = reg(f.id, a, m - 1, d);
        const sit = situacao(r);
        const wd = nomeDia(a, m - 1, d);
        const iso = dataISO(a, m, d);
        const cls = ["dia-cel"];
        if (wd === 0) cls.push("domingo");
        let texto = "";

        if (sit === "ok" || (r && r.e && !r.marca)) {
          const min = minutosTrabalhados(r, cargaDoDia(a, m - 1, d));
          const ex = minutosExtras(r, cargaDoDia(a, m - 1, d));
          if (min !== null) { totalMin += min; extrasMin += ex; texto = paraHoras(min).replace(":00", "h") + (ex > 0 ? `<sup class="ex-sup">+${paraHoras(ex)}</sup>` : ""); }
          else texto = r.e;
          cls.push("ok");
          if (ex > 0) cls.push("tem-extra");
        } else if (sit === "F") { texto = "F"; cls.push("falta"); }
        else if (sit === "AT") { texto = "AT"; cls.push("at"); }
        else if (sit === "FE") { texto = "FE"; cls.push("fe"); }
        else if (sit === "FO") { texto = "FO"; cls.push("fo"); }
        else if (sit === "FZ") { texto = "FZ"; cls.push("fz"); }
        else { texto = "·"; cls.push("vazio"); }

        celulas += `<td class="${cls.join(" ")}" data-iso="${iso}" title="${pad(d)}/${pad(m)}/${a} — clique para lançar">${texto}</td>`;
      });

      // carga real do ciclo: dia útil 8h, sábado 4h30, domingos e feriados fora
      let cargaMes = 0;
      dias.forEach(({ a, m, d }) => {
        if (nomeDia(a, m - 1, d) === 0) return;
        if (FERIADOS.includes(dataISO(a, m, d))) return;
        cargaMes += cargaDoDia(a, m - 1, d);
      });
      const saldo = totalMin - cargaMes;
      linhas += `<tr data-id="${f.id}">
        <td class="c-num">${num}</td>
        <td class="nome">${escapar(f.nome)}</td>
        ${celulas}
        <td class="total">${paraHoras(totalMin) || "0:00"}</td>
        <td class="total ${saldo > 0 ? "saldo-pos" : saldo < 0 ? "saldo-neg" : ""}">${paraHoras(saldo)}</td>
        <td class="total ${extrasMin > 0 ? "total-extra" : ""}">${extrasMin ? "+" + paraHoras(extrasMin) : "0:00"}</td>
      </tr>`;
    });

    if (!linhas) linhas = `<tr><td colspan="${dias.length + 5}" style="padding:28px;text-align:center;color:#6b7280">Nenhum funcionário encontrado.</td></tr>`;
    tbody.innerHTML = linhas;
  }

  $("#tabelaMes").addEventListener("click", (ev) => {
    const cel = ev.target.closest("td[data-iso]");
    if (!cel) return;
    irParaMesAno(cel.dataset.iso);
    trocarTab("dia");
    window.scrollTo({ top: 0, behavior: "smooth" });
  });

  /* ---------------- RESUMO ---------------- */
  function renderResumo() {
    const a = Number($("#ano").value), m = Number($("#mes").value), d = diaSelecionado;
    const lista = funcionariosFiltrados();
    const sel = new Set(estado.selecionados || []);
    let presentes = 0, problemas = 0, totalMin = 0, folgas = 0;

    estado.funcionarios.forEach((f) => {
      const r = reg(f.id, a, m, d);
      const sit = situacao(r);
      if (sit === "ok") { presentes++; const min = minutosTrabalhados(r, cargaDoDia(a, m, d)); if (min) totalMin += min; }
      if (sit === "F") problemas++;
      if (sit === "FO" || sit === "FZ") folgas++;
    });

    const selDia = $("#dia");
    if (selDia && d && String(selDia.value) !== String(d)) selDia.value = String(d);
    $("#rData").textContent = fmtDataCurta(a, m, d);
    $("#rTotal").textContent = lista.length;
    // se um filtro está escondendo funcionários, avisa na tela em vez de parecer "sumiram"
    const filtroAtivo = ($("#busca").value || "").trim() || $("#filtroFuncao").value
      || ($("#filtroSel").value && $("#filtroSel").value !== "todos");
    const dica = $("#dicaFiltro");
    if (dica) {
      if (filtroAtivo && lista.length !== estado.funcionarios.length) {
        dica.innerHTML = `Mostrando <b>${lista.length}</b> de ${estado.funcionarios.length} funcionários por causa do filtro. ` +
          `<button class="btn mini ghost" type="button" id="btnLimparFiltros">Limpar filtros</button>`;
        dica.classList.remove("oculto");
      } else {
        dica.innerHTML = "";
        dica.classList.add("oculto");
      }
    }
    $("#rSel").textContent = sel.size;
    $("#rPres").textContent = presentes;
    $("#rFalta").textContent = problemas;
    $("#rHoras").textContent = paraHoras(totalMin) || "0:00";
  }


  /** CSS usado na impressão da folha individual */
  function estiloImpressao() {
    const base = Array.from(document.querySelectorAll('link[rel="stylesheet"]'))
      .map((l) => `@import url("${l.href}");`).join("\n");
    // usa exatamente o mesmo desenho do PDF (título, cabeçalhos, faixa do mês, fonte)
    return `${base}
      ${CSS_FOLHA}
      @page { size: A4 portrait; margin: 10mm; }
      /* nada de "atualizar toda hora": impressão sempre em fundo branco */
      html, body { background: #fff !important; color: #000 !important; margin: 0; padding: 0; }
      .folha-individual { break-after: auto !important; page-break-after: auto !important; }
      .folha-individual + .folha-individual { break-before: page; page-break-before: always; }
      .fi-topo img { width: 20mm; }
      table.fi-tabela tfoot td { background: #f0f0f0 !important; }
      .folha-individual td.falta, .folha-individual td.at, .folha-individual td.fe,
      .folha-individual td.fo, .folha-individual td.fz { color: #000 !important; }`;
  }


  /* ---------------- PDF ---------------- */
  const CSS_FOLHA = `
    @page { size: A4 portrait; margin: 10mm; }
    html, body { background: #fff !important; color: #000 !important; margin: 0; padding: 0; }
    body { font-family: "Segoe UI", Roboto, Arial, Helvetica, sans-serif; -webkit-font-smoothing: antialiased; }
    .folha-individual { border: none !important; box-shadow: none !important; padding: 0 !important; margin: 0 !important; max-width: 190mm !important; width: 190mm !important; background: #fff !important; color: #000 !important; }
    .fi-topo { display: flex; align-items: center; gap: 6mm; border-bottom: 1.5px solid #000; padding-bottom: 2.5mm; }
    .fi-topo img { width: 20mm; }
    .fi-empresa { flex: 1; display: flex; flex-direction: column; }
    .fi-empresa strong { font-size: 11.5pt; }
    .fi-empresa .fi-doc { font-size: 8pt; font-weight: 700; letter-spacing: .8px; margin-top: .5mm; }
    .fi-mes { text-align: right; }
    .fi-mes-txt { font-size: 11pt; font-weight: 700; }
    .fi-num { font-size: 9pt; color: #444; margin-top: 1mm; }
    .fi-campos { display: flex; flex-wrap: wrap; gap: 2mm 8mm; padding: 2.5mm 0; border-bottom: 1px solid #000; margin-bottom: 2mm; }
    .fi-campos div { display: flex; flex-direction: column; }
    .fi-campos .fi-campo-nome { flex: 1 1 100%; }
    .fi-campos span { font-size: 6.4pt; text-transform: uppercase; letter-spacing: .4px; color: #444; }
    .fi-campos b { font-size: 9.5pt; font-weight: 600; }
    table.fi-tabela { width: 100%; border-collapse: collapse; font-size: 8.2pt; }
    table.fi-tabela th, table.fi-tabela td { border: 1px solid #000; padding: .8mm 1.2mm; text-align: center; line-height: 1.15; }
    table.fi-tabela th { font-size: 6.6pt; text-transform: uppercase; background: #f0f0f0; color: #000; }
    table.fi-tabela td.d-num, table.fi-tabela td.d-sem { width: 12mm; }
    table.fi-tabela td.d-sem { color: #444; font-size: 7.2pt; }
    table.fi-tabela td.d-tot, table.fi-tabela td.d-ex { width: 16mm; font-weight: 600; }
    table.fi-tabela td.d-oc { text-align: left; }
    table.fi-tabela tfoot td { background: #f0f0f0; font-weight: 700; }
    table.fi-tabela tr.linha-dom td { color: #555; }
    .fi-tot-rot { text-align: right !important; font-size: 8pt; }
    .fi-resumo { display: flex; flex-wrap: wrap; gap: 2mm 5mm; margin-top: 2.5mm; padding: 1.6mm 2.4mm; border: 1px solid #999; font-size: 8.4pt; align-items: center; }
    .fi-resumo span { display: inline-flex; gap: 1.2mm; align-items: baseline; }
    .fi-resumo i { font-style: normal; font-size: 6.4pt; text-transform: uppercase; color: #444; }
    .fi-resumo b { font-size: 9pt; }
    .fi-resumo .fi-data { margin-left: auto; }
    table.fi-assinaturas { width: 100%; table-layout: fixed; border-collapse: collapse; border-spacing: 0; margin-top: 9mm; }
    table.fi-assinaturas td.fi-ass { width: 44%; text-align: center; vertical-align: bottom; font-size: 7.6pt; color: #333; padding: 0; border: 0; }
    table.fi-assinaturas td.fi-ass-sep { width: 12%; border: 0; padding: 0; }
    .fi-ass span { display: block; border-top: 1px solid #000; margin: 0 auto 1.2mm; height: 10mm; width: 100%; }
    .folha-individual td.falta, .folha-individual td.at, .folha-individual td.fe,
    .folha-individual td.fo, .folha-individual td.fz { color: #000 !important; font-weight: 700; }
  `;

  /** monta a folha em um contêiner fora da tela para gerar o PDF */
  function montarFolhaOculta(html) {
    const caixa = document.createElement("div");
    caixa.id = "caixaPDF";
    caixa.style.cssText = "position:fixed;left:-10000px;top:0;width:190mm;background:#fff;color:#000;z-index:-1";
    caixa.innerHTML = `<style>${CSS_FOLHA}</style>${html}`;
    document.body.appendChild(caixa);
    return caixa;
  }

  /** gera o PDF da folha do funcionário escolhido */
  async function gerarPDFFolha() {
    const a = Number($("#ano").value), m = Number($("#mes").value);
    const id = preencherSelectFunc();
    const f = estado.funcionarios.find((x) => x.id === id);
    if (!f) { toast("Escolha um funcionário."); return; }

    if (!window.html2canvas || !window.jspdf) { toast("Biblioteca de PDF não carregou — usando a impressão do navegador."); window.print(); return; }

    const num = estado.funcionarios.findIndex((x) => x.id === f.id) + 1;
    const per = periodoFolha(a, m);
    const modo = modoFolhaPeriodo();
    const folhas = per ? folhasDoPeriodo(per.de, per.ate, modo) : [{ a, m }];
    const caixa = montarFolhaOculta(folhas.map((h) => folhaHTML(f, num, h.a, h.m, h.de ? h : null, null,
      { porMes: modo === "porMes" })).join(""));
    toast(`Gerando PDF de ${folhas.length} folha(s)…`);

    try {
      // aguarda a logo carregar
      await Promise.all(Array.from(caixa.querySelectorAll("img")).map((img) =>
        img.complete ? Promise.resolve() : new Promise((ok) => { img.onload = img.onerror = ok; })));

      const tela = await window.html2canvas(caixa, { scale: 2, backgroundColor: "#ffffff", useCORS: true, logging: false });
      const { jsPDF } = window.jspdf;
      // o PDF sai no tamanho escolhido: A4, A5 ou cartão 3 × 4 cm
      const papel = estado.config.papel || "a4";
      const formato = papel === "cartao" ? [30, 40] : (papel === "a5" ? "a5" : "a4");
      const pdf = new jsPDF({ unit: "mm", format: formato, orientation: "portrait" });
      const larguraPagina = pdf.internal.pageSize.getWidth(), alturaPagina = pdf.internal.pageSize.getHeight();
      const margem = papel === "cartao" ? 1 : (papel === "a5" ? 5 : 8);
      const larg = larguraPagina - margem * 2;
      const alt = (tela.height * larg) / tela.width;

      if (alt <= alturaPagina - margem * 2) {
        pdf.addImage(tela.toDataURL("image/jpeg", 0.95), "JPEG", margem, margem, larg, alt);
      } else {
        // não deveria acontecer (folha cabe em 1 página), mas garante a quebra correta
        const alturaUtil = alturaPagina - margem * 2;
        let restante = tela.height, y = 0;
        while (restante > 0) {
          const alturaRecorte = Math.min(restante, (alturaUtil * tela.width) / larg);
          const canvas = document.createElement("canvas");
          canvas.width = tela.width;
          canvas.height = alturaRecorte;
          canvas.getContext("2d").drawImage(tela, 0, y, tela.width, alturaRecorte, 0, 0, tela.width, alturaRecorte);
          pdf.addImage(canvas.toDataURL("image/jpeg", 0.95), "JPEG", margem, margem,
            larg, (alturaRecorte * larg) / tela.width);
          restante -= alturaRecorte; y += alturaRecorte;
          if (restante > 0) pdf.addPage();
        }
      }

      const nomeArquivo = `folha-ponto-${f.nome.split(" ")[0].toLowerCase()}-${String(num).padStart(2, "0")}-${pad(m + 1)}-${a}.pdf`;
      pdf.save(nomeArquivo);
      toast("PDF salvo.");
    } catch (e) {
      console.error(e);
      toast("Não foi possível gerar o PDF — use Imprimir e escolha “Salvar como PDF”.");
    } finally {
      caixa.remove();
    }
  }

  /** PDF/impressão de TODOS os cartões de ponto num arquivo só (pode atravessar meses) */
  async function gerarPDFTodos() {
    if (!window.html2canvas || !window.jspdf) {
      toast("Biblioteca de PDF não carregou — usando a impressão do navegador.");
      window.print();
      return;
    }
    const de = ($("#indDe") && $("#indDe").value) || INICIO_PADRAO;
    const ate = ($("#indAte") && $("#indAte").value) || isoDeHoje();
    if (de > ate) { toast("A data inicial não pode ser maior que a final."); return; }

    const sel = idsSelecionados();
    const alvo = sel.size ? estado.funcionarios.filter((f) => sel.has(f.id)) : estado.funcionarios.slice();
    if (!alvo.length) { toast("Nenhum funcionário para gerar."); return; }

    const { jsPDF } = window.jspdf;
    const papelTodos = estado.config.papel || "a4";
    const formatoTodos = papelTodos === "cartao" ? [30, 40] : (papelTodos === "a5" ? "a5" : "a4");
    const pdf = new jsPDF({ unit: "mm", format: formatoTodos, orientation: "portrait" });
    const larguraPagina = pdf.internal.pageSize.getWidth(), alturaPagina = pdf.internal.pageSize.getHeight();
    const margem = papelTodos === "cartao" ? 1 : (papelTodos === "a5" ? 5 : 8);
    const larg = larguraPagina - margem * 2;
    const alturaUtil = alturaPagina - margem * 2;

    // uma folha por mês do período (ou o ciclo inteiro, conforme o modo escolhido)
    const modo = modoFolhaPeriodo();
    const folhas = folhasDoPeriodo(de, ate, modo);

    toast(`Gerando PDF de ${alvo.length * folhas.length} folha(s)…`);
    let primeira = true;

    try {
      for (const f of alvo) {
        const num = estado.funcionarios.findIndex((x) => x.id === f.id) + 1;
        for (const h of folhas) {
          const a = h.a, m = h.m;
          const html = folhaHTML(f, num, a, m, { de: h.de, ate: h.ate }, null, { porMes: modo === "porMes" });
          const caixa = montarFolhaOculta(html);
          await Promise.all(Array.from(caixa.querySelectorAll("img")).map((img) =>
            img.complete ? Promise.resolve() : new Promise((ok) => { img.onload = img.onerror = ok; })));
          const tela = await window.html2canvas(caixa, { scale: 2, backgroundColor: "#ffffff", useCORS: true, logging: false });
          caixa.remove();

          const alt = (tela.height * larg) / tela.width;
          if (!primeira) pdf.addPage();
          primeira = false;

          if (alt <= alturaUtil) {
            pdf.addImage(tela.toDataURL("image/jpeg", 0.9), "JPEG", margem, margem, larg, alt);
          } else {
            let restante = tela.height, y = 0, pag = 0;
            while (restante > 0) {
              const alturaRecorte = Math.min(restante, (alturaUtil * tela.width) / larg);
              const canvas = document.createElement("canvas");
              canvas.width = tela.width;
              canvas.height = alturaRecorte;
              canvas.getContext("2d").drawImage(tela, 0, y, tela.width, alturaRecorte, 0, 0, tela.width, alturaRecorte);
              if (pag > 0) pdf.addPage();
              pdf.addImage(canvas.toDataURL("image/jpeg", 0.9), "JPEG", margem, margem,
                larg, (alturaRecorte * larg) / tela.width);
              restante -= alturaRecorte; y += alturaRecorte; pag++;
            }
          }
        }
      }
      const nome = `folhas-ponto-${de}-a-${ate}.pdf`;
      pdf.save(nome);
      toast(`PDF com ${alvo.length * folhas.length} folha(s) salvo.`);
    } catch (e) {
      console.error(e);
      toast("Não foi possível gerar o PDF — use Imprimir e escolha “Salvar como PDF”.");
    }
  }

  /** PDF das abas de tabela (dia, mês, extras): usa a impressão do navegador */
  function imprimirOuPDF(aba) {
    const alvo = ["mes", "extra"].includes(aba) ? aba : "dia";
    if (alvo === "mes") renderMes();
    if (alvo === "extra") renderExtra();
    const anterior = $(".tab.ativo").dataset.tab;
    $$(".painel").forEach((p) => p.classList.toggle("oculto", p.id !== "tab-" + alvo));
    window.print();
    setTimeout(() => trocarTab(anterior), 300);
  }

  $("#btnPDF").addEventListener("click", () => {
    const aba = $(".tab.ativo").dataset.tab;
    if (aba === "individual") { gerarPDFFolha(); return; }
    imprimirOuPDF(aba);
  });

  $("#btnIndPDF").addEventListener("click", gerarPDFFolha);
  window.__folha = { folhaHTML: folhaHTML, CSS_FOLHA: CSS_FOLHA, totaisPeriodo: totaisPeriodo,
    funcionarios: LISTA_INICIAL,
    setRegistros: function (r) { Object.assign(estado.registros, r); },
    setConfig: function (c) { estado.config = Object.assign(estado.config || {}, c); },
    regT: function (fid) { return JSON.stringify(reg(fid, 2026, 9, 26)); },
    regT2: function (fid) { return JSON.stringify(estado.registros["2026-10-26"] && estado.registros["2026-10-26"][fid]); },
    regT3: function (a, m, d, fid) { const k = a + "-" + String(m).padStart(2, "0") + "-" + String(d).padStart(2, "0"); return k + " -> " + JSON.stringify(estado.registros[k] && estado.registros[k][fid]); },
    regT4: function (a, m, d, fid) { const k = a + "-" + pad(m) + "-" + pad(d); return k + " -> " + JSON.stringify(estado.registros[k] && estado.registros[k][fid]); },
    chaves26: function () { return JSON.stringify(Object.keys(estado.registros["2026-10-26"] || {})); },
    dia26: function () { return JSON.stringify(estado.registros["2026-10-26"]).slice(0, 200); },
    mesmoEstado: function (e) { return e === estado; },
    estadoInterno: estado,
    chaveT: function (a, m, d) { return chaveData(a, m, d); },
    config: function () { return estado.config; },
    dias: function () { return JSON.stringify(Object.keys(estado.registros).slice(0,8)); } };
  if ($("#btnIndTodosPDF")) $("#btnIndTodosPDF").addEventListener("click", gerarPDFTodos);
  window.gerarPDFTodos = gerarPDFTodos;

  /* ---------------- ABA: HORAS EXTRAS ---------------- */
  function renderExtra() {
    const a = Number($("#ano").value), m = Number($("#mes").value), d = diaSelecionado;
    const carga = cargaDoDia(a, m, d);
    const busca = ($("#exBusca").value || "").trim().toLowerCase();
    const lista = estado.funcionarios.filter((f) =>
      !busca || (f.nome + " " + f.funcao).toLowerCase().includes(busca));
    const tbody = $("#tabelaExtra tbody");
    const tfoot = $("#tabelaExtra tfoot");
    $("#tituloExtra").textContent = `Horas extras — ${pad(d)}/${pad(m + 1)}/${a} (${MESES[m]})`;

    $("#exValorHora").value = estado.config.valorHora || "";
    $("#exDiasUteis").value = estado.config.diasUteis || "";
    $("#exFator").value = String(estado.config.fator || 50);

    let somaExtra = 0, soma50 = 0, soma100 = 0, somaValor = 0;

    tbody.innerHTML = lista.map((f) => {
      const num = estado.funcionarios.findIndex((x) => x.id === f.id) + 1;
      const r = reg(f.id, a, m, d) || {};
      const min = minutosTrabalhados(r, carga);
      const ex = minutosExtras(r, carga);
      const fat = fatorDe(r);
      somaExtra += ex;
      if (fat === 100) soma100 += ex; else soma50 += ex;

      const tm = totaisMes(f.id, a, m);
      somaValor += (ex / 60) * (Number(estado.config.valorHora) || 0) * (fat === 100 ? 2 : 1.5);

      const normal = min === null ? null : Math.min(min, carga);
      const opcoes = [50, 100].map((v) => `<option value="${v}" ${fat === v ? "selected" : ""}>${v}%</option>`).join("");
      return `<tr data-id="${f.id}">
        <td class="c-num">${num}</td>
        <td class="nome">${escapar(f.nome)}</td>
        <td class="func">${escapar(f.funcao)}</td>
        <td><input type="time" data-campo="s" value="${r.s || ""}" aria-label="Saída real"></td>
        <td><input type="text" data-campo="extra" value="${escapar(r.extra || "")}" placeholder="${min !== null && min > carga ? "+" + paraHoras(min - carga) : "+0:00"}" aria-label="Horas extras"></td>
        <td><select data-campo="fator" aria-label="Fator">${opcoes}</select></td>
        <td class="valor">${normal === null ? '<span class="vazio-txt">—</span>' : paraHoras(normal)}</td>
        <td class="valor">${fat === 50 && ex ? paraHoras(ex) : '<span class="vazio-txt">—</span>'}</td>
        <td class="valor">${fat === 100 && ex ? paraHoras(ex) : '<span class="vazio-txt">—</span>'}</td>
        <td class="valor ${ex ? "total-extra" : ""}">${ex ? "R$ " + (((ex / 60) * (Number(estado.config.valorHora) || 0) * (fat === 100 ? 2 : 1.5)).toFixed(2)).replace(".", ",") : '<span class="vazio-txt">—</span>'}</td>
      </tr>`;
    }).join("") || `<tr><td colspan="10" style="padding:24px;text-align:center;color:var(--suave)">Nenhum funcionário encontrado.</td></tr>`;

    tfoot.innerHTML = `<tr>
      <td colspan="4" style="text-align:right">Totais do dia (${lista.length} funcionário${lista.length === 1 ? "" : "s"})</td>
      <td class="valor total-extra">${somaExtra ? "+" + paraHoras(somaExtra) : "0:00"}</td>
      <td></td>
      <td class="valor">${carga ? paraHoras(carga) + " / dia" : ""}</td>
      <td class="valor">${soma50 ? paraHoras(soma50) : "0:00"}</td>
      <td class="valor">${soma100 ? paraHoras(soma100) : "0:00"}</td>
      <td class="valor total-extra">R$ ${somaValor.toFixed(2).replace(".", ",")}</td>
    </tr>`;
  }

  $("#tabelaExtra").addEventListener("change", (ev) => {
    const tr = ev.target.closest("tr[data-id]");
    const campo = ev.target.dataset.campo;
    if (!tr || !campo) return;
    const id = tr.dataset.id;
    const a = Number($("#ano").value), m = Number($("#mes").value), d = diaSelecionado;
    const r = garantirReg(id, a, m, d);
    if (campo === "extra") {
      const bruto = ev.target.value.trim();
      const min = lerHoraExtra(bruto);
      if (bruto && min === null) { toast("Use o formato 2:00 ou 1:30."); ev.target.value = r.extra || ""; return; }
      r.extra = min ? paraHoras(min) : "";
    } else {
      r[campo] = ev.target.value;
    }
    if (rVazio(r) && estado.registros[chaveData(a, m, d)]) {
      delete estado.registros[chaveData(a, m, d)][id];
    }
    salvar(true);
    renderExtra(); renderDia(); renderResumo(); renderMes();
  });

  ["#exValorHora", "#exDiasUteis", "#exFator"].forEach((sel) => {
    $(sel).addEventListener("change", () => {
      estado.config.valorHora = Number($("#exValorHora").value) || 0;
      estado.config.diasUteis = Number($("#exDiasUteis").value) || 0;
      estado.config.fator = Number($("#exFator").value) || 50;
      salvar(true); renderExtra(); renderMes();
    });
  });
  $("#exBusca").addEventListener("input", renderExtra);

  $("#btnExtraPadrao").addEventListener("click", () => {
    const a = Number($("#ano").value), m = Number($("#mes").value), d = diaSelecionado;
    const fator = Number($("#exFator").value) || 50;
    const busca = ($("#exBusca").value || "").trim().toLowerCase();
    let n = 0;
    estado.funcionarios.forEach((f) => {
      if (busca && !(f.nome + " " + f.funcao).toLowerCase().includes(busca)) return;
      if (!reg(f.id, a, m, d)) return;
      garantirReg(f.id, a, m, d).fator = String(fator);
      n++;
    });
    salvar(true); renderExtra(); renderMes();
    toast(n ? `Fator ${fator}% aplicado em ${n} funcionário(s).` : "Nenhum lançamento neste dia.");
  });

  $("#btnExtraLimpar").addEventListener("click", () => {
    const a = Number($("#ano").value), m = Number($("#mes").value), d = diaSelecionado;
    if (!confirm(`Limpar as horas extras de ${pad(d)}/${pad(m + 1)}/${a}?`)) return;
    const dia = estado.registros[chaveData(a, m, d)];
    if (dia) Object.keys(dia).forEach((id) => { dia[id].extra = ""; dia[id].fator = ""; });
    salvar(true); renderExtra(); renderDia(); renderMes();
    toast("Extras do dia limpos.");
  });


  /* ---------------- ABA: FOLHA INDIVIDUAL ---------------- */
  const MESES_EXT = ["janeiro", "fevereiro", "março", "abril", "maio", "junho",
                     "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];

  function preencherSelectFunc() {
    const sel = $("#indFunc");
    const atual = sel.value || (estado.funcionarios[0] && estado.funcionarios[0].id) || "";
    sel.disabled = false;
    sel.innerHTML = estado.funcionarios.map((f, i) =>
      `<option value="${f.id}" ${f.id === atual ? "selected" : ""}>${String(i + 1).padStart(2, "0")} — ${escapar(f.nome)}${f.ativo ? "" : " (inativo)"}</option>`
    ).join("");
    return sel.value;
  }

  /* ---------------- folha individual em período (De/Até) ---------------- */
  const isoDeHoje = () => {
    const h = hojeZero();
    return dataISO(h.getFullYear(), h.getMonth() + 1, h.getDate());
  };

  const fmtBR = (iso) => {
    const [a, m, d] = iso.split("-");
    return `${d}/${m}/${a}`;
  };

  /** lista de dias que aparecem na folha: mês inteiro ou período */
  /* opções da folha individual: em quantos meses ela se divide
     - "ciclo"   : uma folha só, do dia 26 ao dia 25 (ex.: 26/10 a 25/11)
     - "porMes"  : uma folha por mês-calendário dentro do período
     - "periodo" : o período inteiro numa folha só (comportamento antigo) */
  function modoFolhaPeriodo() {
    const el = $("#modoPeriodoInd");
    return (el && el.value) || "periodo";
  }

  /** folhas que o período pede.
      "porMes"  -> uma folha por mês-calendário (pode dar 2 ou 3 páginas)
      "periodo" -> UMA folha só com todos os meses do período (padrão) */
  function folhasDoPeriodo(deISO, ateISO, modo) {
    const de = dataDeISO(deISO), ate = dataDeISO(ateISO);
    if (modo === "porMes") return mesesDoPeriodo(deISO, ateISO).map((x) => ({ de: x.de, ate: x.ate, a: x.a, m: x.m }));
    return [{ de: dataISO(de.getFullYear(), de.getMonth() + 1, de.getDate()),
              ate: dataISO(ate.getFullYear(), ate.getMonth() + 1, ate.getDate()),
              a: de.getFullYear(), m: de.getMonth() + 1 }];
  }

  /* quebra um período em pedaços de UM mês: [{de:"2026-10-26", ate:"2026-10-31", a, m}, ...]
     (m de 1 a 12) — usado no PDF de vários meses */
  function mesesDoPeriodo(deISO, ateISO) {
    const de = dataDeISO(deISO), ate = dataDeISO(ateISO);
    const out = [];
    let cursor = new Date(de.getFullYear(), de.getMonth(), 1);
    while (cursor <= ate) {
      const a = cursor.getFullYear(), m = cursor.getMonth() + 1;
      const iniMes = new Date(a, m - 1, 1), fimMes = new Date(a, m, 0);
      const de1 = de > iniMes ? de : iniMes;
      const ate1 = ate < fimMes ? ate : fimMes;
      out.push({
        a, m,
        de: dataISO(de1.getFullYear(), de1.getMonth() + 1, de1.getDate()),
        ate: dataISO(ate1.getFullYear(), ate1.getMonth() + 1, ate1.getDate())
      });
      cursor = new Date(a, m, 1);
    }
    return out;
  }

  /* dias da folha.
     - Sem período: dia 1 ao último do mês (a, m).
     - Com período: TODOS os dias do período, mesmo atravessando meses
       (ex.: 26/10/2026 até 25/11/2026 = 31 dias numa folha só).
     Cada item é { d, m, a, primeiro } — "primeiro" marca o dia 1º de um mês. */
  function diasDaFolha(a, m, periodo) {
    const out = [];
    if (!periodo || !periodo.de || !periodo.ate) {
      for (let d = 1; d <= diasNoMes(a, m); d++) out.push({ d, m, a, primeiro: d === 1 });   // m aqui é 1..12
      return out;
    }
    const de = dataDeISO(periodo.de), ate = dataDeISO(periodo.ate);
    for (let data = new Date(de); data <= ate; data.setDate(data.getDate() + 1)) {
      out.push({
        d: data.getDate(),
        m: data.getMonth() + 1,
        a: data.getFullYear(),
        primeiro: data.getDate() === 1
      });
    }
    return out;
  }

  /** totais de um funcionário entre duas datas ISO (inclusive) */
  function totaisPeriodo(fid, deISO, ateISO) {
    const de = dataDeISO(deISO), ate = dataDeISO(ateISO);
    let normais = 0, extras = 0, extras50 = 0, extras100 = 0, presentes = 0;
    for (let data = new Date(de); data <= ate; data.setDate(data.getDate() + 1)) {
      const a = data.getFullYear(), m = data.getMonth() + 1, d = data.getDate();
      const r = reg(fid, a, m - 1, d);          // reg() usa m de 0 a 11
      if (!r) continue;
      const sit = situacao(r);
      if (["F", "AT", "FE", "FO", "FZ", "vazio"].includes(sit)) continue;
      const carga = cargaDoDia(a, m - 1, d);
      const min = minutosTrabalhados(r, carga);
      if (min === null) continue;
      presentes++;
      const ex = minutosExtras(r, carga);
      // sábado: vale só o que foi trabalhado (sem "buracos" da tarde), então não sobra extra
      const usado = Math.min(min, carga);
      normais += usado;
      extras += ex;
      if (fatorDe(r) === 100) extras100 += ex; else extras50 += ex;
    }
    const valorHora = Number(estado.config.valorHora) || 0;
    const valor = (extras50 / 60) * valorHora * 1.5 + (extras100 / 60) * valorHora * 2;
    return { normais, extras, extras50, extras100, valor, presentes };
  }

  /** totais de um funcionário dentro de um mês, limitados ao período De/Até */
  function totaisPeriodoMes(fid, deISO, ateISO, a, m) {
    const de = dataDeISO(deISO), ate = dataDeISO(ateISO);
    const iniMes = new Date(a, m - 1, 1), fimMes = new Date(a, m, 0);
    const de1 = de > iniMes ? de : iniMes;
    const ate1 = ate < fimMes ? ate : fimMes;
    if (de1 > ate1) return { normais: 0, extras: 0, extras50: 0, extras100: 0, valor: 0, presentes: 0 };
    return totaisPeriodo(fid, dataISO(de1.getFullYear(), de1.getMonth() + 1, de1.getDate()),
      dataISO(ate1.getFullYear(), ate1.getMonth() + 1, ate1.getDate()));
  }

  /** uma folha (página A4) por funcionário */
  /** folha individual: mês inteiro (dia 1 ao último dia) ou período De/Até */
  function folhaHTML(f, num, a, m, periodo, periodoTexto, opcoes) {
    const opt = opcoes || {};
    const modoPeriodo = !!(periodo && periodo.de && periodo.ate);
    const carga = cargaDiariaMin();
    let tm, linhas = "", tituloDoc;

    if (modoPeriodo) {
      // o período inteiro numa folha só (ex.: 26/10/2026 a 25/11/2026)
      tm = totaisPeriodo(f.id, periodo.de, periodo.ate);
      // vários meses: uma folha por mês, com o subtotal só daquele mês
      tituloDoc = opt.porMes
        ? `FOLHA DE PONTO INDIVIDUAL — ${MESES[m - 1].toUpperCase()} / ${a} (${fmtBR(periodo.de)} A ${fmtBR(periodo.ate)})`
        : `FOLHA DE PONTO INDIVIDUAL — ${fmtBR(periodo.de)} A ${fmtBR(periodo.ate)}`;
    } else {
      const total = diasNoMes(a, m);
      tm = totaisMes(f.id, a, m - 1, total);       // totaisMes usa m de 0 a 11
      tituloDoc = `FOLHA DE PONTO INDIVIDUAL — DIA 1 AO ${total}`;
    }

    let mesNaFolha = -1;   // para saber quando o mês vira dentro da folha
    let lista = diasDaFolha(a, m, periodo);
    if (opt.porMes) lista = lista.filter((d) => d.m === m && d.a === a);   // um mês por folha
    for (const dia of lista) {
      const d = dia.d, dm = dia.m, da = dia.a;
      const r = reg(f.id, da, dm - 1, d);          // reg() usa m de 0 a 11
      const sit = situacao(r);
      const wd = new Date(da, dm - 1, d).getDay();
      const cls = ["dia-cel"];
      if (wd === 0) cls.push("domingo");
      if (sit === "F") cls.push("falta");
      if (sit === "AT") cls.push("at");
      if (sit === "FE") cls.push("fe");
      if (sit === "FO") cls.push("fo");
      if (sit === "FZ") cls.push("fz");

      const cargaDia = cargaDoDia(da, dm - 1, d);
      const ex = r ? minutosExtras(r, cargaDia) : 0;

      // faixa com o nome do mês: antes do dia 26 e antes do dia 1º de cada mês
      if (modoPeriodo && !opt.porMes && (dm !== mesNaFolha) && (d === 26 || d === 1)) {
        mesNaFolha = dm;
        linhas += `<tr class="linha-mes-folha"><td colspan="8">${MESES[dm - 1].toUpperCase()} / ${da}</td></tr>`;
      } else if (modoPeriodo && !opt.porMes && dm !== mesNaFolha) {
        mesNaFolha = dm;   // período que começa no meio do mês: marca o mês na primeira linha
        linhas += `<tr class="linha-mes-folha"><td colspan="8">${MESES[dm - 1].toUpperCase()} / ${da}</td></tr>`;
      }

      const mesCurto = MESES_CURTO[dm - 1];
      // no modo período a coluna mostra "26 Out", "01 Nov", "1º Nov"… para não confundir os meses
      let rotuloDia = modoPeriodo
        ? (dia.primeiro ? `1º ${mesCurto}` : `${pad(d)} ${mesCurto}`)
        : pad(d);
      // domingo: o número continua na coluna do dia e a palavra "Domingo"
      // aparece na área da saída do almoço
      const ehDomingo = wd === 0;

      linhas += `<tr class="${ehDomingo ? "linha-dom" : ""}${dia.primeiro ? " linha-dia1" : ""}">
        <td class="d-num" title="${pad(d)}/${pad(dm)}/${da}${ehDomingo ? " — domingo" : ""}">${rotuloDia}</td>
        <td>${ehDomingo ? "" : (r ? escapar(r.e || "") : "")}</td>
        <td class="d-dom">${ehDomingo ? "Domingo" : (r ? escapar(r.sa || "") : "")}</td>
        <td>${ehDomingo ? "" : (r ? escapar(r.r || "") : "")}</td>
        <td>${ehDomingo ? "" : (r ? escapar(r.s || "") : "")}</td>
        <td class="d-tot">${!ehDomingo && r && r.e && r.s ? paraHoras(minutosTrabalhados(r, cargaDia) || 0) : ""}</td>
        <td class="d-ex">${ex ? "+" + paraHoras(ex) : ""}</td>
        <td class="d-oc">${["F", "AT", "FE", "FO", "FZ"].includes(sit) ? sit + (r && r.obs ? " — " + escapar(r.obs) : "") : (r && r.obs ? escapar(r.obs) : "")}</td>
      </tr>`;
    }

    const valorHora = Number(estado.config.valorHora) || 0;
    const saldo = tm.extras - 0;

    return `<article class="folha-individual">
      <header class="fi-topo">
        <img src="logo-cas.png" alt="CAS">
        <div class="fi-empresa">
          <strong>CAS CONSTRUTORA DE ARMAZÉNS E SILOS</strong>
          <span class="fi-doc">${tituloDoc}</span>
        </div>
        <div class="fi-mes">
          <div class="fi-mes-txt">${modoPeriodo
            ? `${fmtBR(periodo.de)} – ${fmtBR(periodo.ate)}`
            : (String(periodoTexto || "").trim() || `${MESES_EXT[m].toUpperCase()} / ${a}`)}</div>
          <div class="fi-num">Nº ${String(num).padStart(2, "0")}</div>
        </div>
      </header>

      <div class="fi-campos">
        <div class="fi-campo-nome"><span>Funcionário</span><b>${escapar(f.nome)}</b></div>
        <div><span>Função</span><b>${escapar(f.funcao)}</b></div>
        <div><span>Jornada</span><b>${estado.config.horaEntrada}–${estado.config.horaSaida} • ${paraHoras(cargaDiariaMin())}</b></div>
      </div>

      <table class="fi-tabela">
        <thead>
          <tr>
            <th>Dia</th><th>Entrada</th><th>Saída Almoço</th><th>Retorno</th><th>Saída</th>
            <th>Horas</th><th>Extras</th><th>Ocorrência / Obs</th>
          </tr>
        </thead>
        <tbody>${linhas}</tbody>
        <tfoot>
          <tr>
            <td colspan="5" class="fi-tot-rot">${modoPeriodo ? "TOTAIS DO PERÍODO" : "TOTAIS DO MÊS"}</td>
            <td class="d-tot">${paraHoras(tm.normais + tm.extras)}</td>
            <td class="d-ex">${tm.extras ? "+" + paraHoras(tm.extras) : "0:00"}</td>
            <td class="d-oc">${tm.presentes} dia(s) trabalhado(s)</td>
          </tr>
        </tfoot>
      </table>

      <div class="fi-resumo">
        <span><i>Normais</i> <b>${paraHoras(tm.normais) || "0:00"}</b></span>
        <span><i>Extra 50%</i> <b>${tm.extras50 ? paraHoras(tm.extras50) : "0:00"}</b></span>
        <span><i>Extra 100%</i> <b>${tm.extras100 ? paraHoras(tm.extras100) : "0:00"}</b></span>
        <span><i>Total extras</i> <b>${tm.extras ? paraHoras(tm.extras) : "0:00"}</b></span>
        ${valorHora ? `<span><i>Valor extras</i> <b>R$ ${tm.valor.toFixed(2).replace(".", ",")}</b></span>` : ""}
        <span class="fi-data"><i>Emitido</i> <b>${fmtDataCurta(hoje.getFullYear(), hoje.getMonth(), hoje.getDate())}</b></span>
      </div>

      <table class="fi-assinaturas"><tr>
        <td class="fi-ass"><span></span>Assinatura do funcionário</td>
        <td class="fi-ass-sep"></td>
        <td class="fi-ass"><span></span>Assinatura do responsável</td>
      </tr></table>
    </article>`;
  }

  /** marcados no Ponto do dia */
  let gerarTodos = false;

  function renderListaSelecao() {
    const sel = idsSelecionados();
    const lista = $("#srLista");
    $("#qtdSel").textContent = sel.size;
    $("#btnIndSel").classList.toggle("ativo", !gerarTodos);
    $("#btnIndTodos").classList.toggle("ativo", gerarTodos);
    if (!lista) return;
    lista.innerHTML = estado.funcionarios.map((f, i) => `
      <label class="sr-item ${sel.has(f.id) ? "on" : ""}">
        <input type="checkbox" data-id="${f.id}" ${sel.has(f.id) ? "checked" : ""}>
        <span class="sr-num">${String(i + 1).padStart(2, "0")}</span>
        <span class="sr-nome">${escapar(f.nome)}</span>
        <span class="sr-func">${escapar(f.funcao)}</span>
      </label>`).join("");
  }

  /** período escolhido na aba Folha individual (null = mês inteiro) */
  let periodoIndividual = null;

  function periodoFolha(a, m) {
    if (!periodoIndividual) return null;
    const p = periodoIndividual;
    const de = dataDeISO(p.de), ate = dataDeISO(p.ate);
    const iniMes = new Date(a, m - 1, 1), fimMes = new Date(a, m, 0);
    if (ate < iniMes || de > fimMes) return null;
    // o período inteiro (pode atravessar meses) — a folha mostra os dias do mês e o total do período
    return { de: p.de, ate: p.ate };
  }

  /** preenche/limpa os campos De/Até da aba */
  /* ciclo de ponto da empresa: fecha dia 25 e abre outro no dia 26
     (ex.: 26/10/2026 até 25/11/2026) */
  function cicloDePonto(iso) {
    const base = dataDeISO(iso);
    const a = base.getFullYear(), m = base.getMonth() + 1, d = base.getDate();
    let iniAno = a, iniMes = m;
    if (d < 26) {           // ainda está no ciclo que começou no mês anterior
      iniMes -= 1;
      if (iniMes < 1) { iniMes = 12; iniAno -= 1; }
    }
    const de = `${iniAno}-${String(iniMes).padStart(2, "0")}-26`;
    let fimAno = iniAno, fimMes = iniMes + 1;
    if (fimMes > 12) { fimMes = 1; fimAno += 1; }
    const ate = `${fimAno}-${String(fimMes).padStart(2, "0")}-25`;
    return { de, ate };
  }

  /* ciclo exibido na aba "Folha do mês" — acompanha o dia de hoje
     até o usuário navegar manualmente entre ciclos */
  function cicloExibido() {
    if (!cicloManual) cicloRef = hojeISO();
    if (!cicloRef) cicloRef = hojeISO();
    return cicloDePonto(cicloRef);
  }

  function moverCiclo(passo) {
    const base = dataDeISO(cicloExibido().de);
    base.setMonth(base.getMonth() + passo);
    cicloRef = dataISO(base.getFullYear(), base.getMonth() + 1, 26);
    cicloManual = true;
    renderMes();
    renderTitulos();
  }

  function voltarCicloAtual() {
    cicloManual = false;
    cicloRef = hojeISO();
    renderMes();
    renderTitulos();
    toast("Ciclo atual.");
  }

  function pintarCiclo() {
    const ciclo = cicloExibido();
    const [ia, im, id] = ciclo.de.split("-");
    const [fa, fm, fd] = ciclo.ate.split("-");
    const label = $("#cicloLabel");
    if (label) label.textContent = `${id}/${im}/${ia} → ${fd}/${fm}/${fa}`;
    const status = $("#cicloStatus");
    if (status) {
      const fechado = ciclo.ate < hojeISO();
      status.textContent = fechado ? "Fechado" : "Em andamento";
      status.classList.toggle("fechado", fechado);
    }
  }

  /* virada automática: se a página ficar aberta na noite do dia 25,
     o dia 26 já abre o ciclo novo sozinho */
  let cicloAutoAnterior = cicloDePonto(hojeISO()).de;
  setInterval(() => {
    const atual = cicloDePonto(hojeISO()).de;
    if (atual !== cicloAutoAnterior) {
      cicloAutoAnterior = atual;
      if (!cicloManual) { renderMes(); renderTitulos(); }
    }
  }, 60000);

  (function ligarNavCiclo() {
    const ant = $("#btnCicloAnterior");
    const prox = $("#btnCicloProximo");
    const atual = $("#btnCicloHoje");
    if (ant) ant.addEventListener("click", () => moverCiclo(-1));
    if (prox) prox.addEventListener("click", () => moverCiclo(1));
    if (atual) atual.addEventListener("click", voltarCicloAtual);
  })();

  function renderPeriodoIndividual() {
    const de = $("#indDe"), ate = $("#indAte");
    if (!de || !ate) return;
    de.value = periodoIndividual ? periodoIndividual.de : "";
    ate.value = periodoIndividual ? periodoIndividual.ate : "";
    if ($("#btnIndMes")) $("#btnIndMes").classList.toggle("ativo", !periodoIndividual);
  }

  function renderIndividual() {
    const a = Number($("#ano").value), m = Number($("#mes").value);
    preencherSelectFunc();
    const cont = $("#folhasIndividuais");
    const sel = idsSelecionados();

    let alvo;
    if (gerarTodos) alvo = estado.funcionarios.slice();
    else alvo = estado.funcionarios.filter((f) => sel.has(f.id));
    if (!alvo.length && !gerarTodos) {
      cont.innerHTML = `<div class="aviso-vazio">
        <b>Nenhum funcionário selecionado.</b>
        <span>Marque quem vai receber folha na lista acima (ou na aba “Ponto do dia”) e a folha de cada um aparece aqui.</span>
      </div>`;
      renderListaSelecao();
      return;
    }
    renderListaSelecao();

    const per = periodoFolha(a, m);
    const modo = modoFolhaPeriodo();
    const folhas = per ? folhasDoPeriodo(per.de, per.ate, modo) : [{ a, m }];
    cont.innerHTML = alvo.map((f) => {
      const num = estado.funcionarios.findIndex((x) => x.id === f.id) + 1;
      return folhas.map((h) => folhaHTML(f, num, h.a, h.m, h.de ? h : null, null,
        { porMes: modo === "porMes" })).join("");
    }).join("")
      || `<p style="padding:24px;text-align:center;color:var(--suave)">Nenhum funcionário cadastrado.</p>`;
  }

  $("#btnIndPeriodo").addEventListener("click", () => {
    const ate = $("#indAte").value || isoDeHoje();
    const de = $("#indDe").value || INICIO_PADRAO;
    if (de > ate) { toast("A data inicial não pode ser maior que a final."); return; }
    periodoIndividual = { de, ate };
    irParaMesAno(ate);
    renderPeriodoIndividual();
    renderIndividual();
    toast(`Folha de ${fmtBR(de)} a ${fmtBR(ate)}.`);
  });
  $("#btnIndMes").addEventListener("click", () => {
    periodoIndividual = null;
    renderPeriodoIndividual();
    renderIndividual();
  });
  $("#indDe").addEventListener("change", () => {
    if (!$("#indDe").value || !$("#indAte").value) return;
    $("#btnIndPeriodo").click();
  });
  $("#indAte").addEventListener("change", () => {
    if (!$("#indDe").value || !$("#indAte").value) return;
    $("#btnIndPeriodo").click();
  });
  /* botão do ciclo de ponto (dia 26 ao dia 25 do mês seguinte) */
  (function criarBotaoCiclo() {
    const alvo = $("#btnIndMes");
    if (!alvo || $("#btnIndCiclo")) return;
    const b = document.createElement("button");
    b.id = "btnIndCiclo";
    b.type = "button";
    b.className = "btn ghost";
    b.textContent = "🗓 26 → 25 (ciclo)";
    b.title = "Folha do ciclo de ponto: do dia 26 ao dia 25 do mês seguinte";
    alvo.parentNode.insertBefore(b, alvo.nextSibling);
    b.addEventListener("click", () => {
      const ref = $("#indAte") && $("#indAte").value ? $("#indAte").value : isoDeHoje();
      const c = cicloDePonto(ref);
      periodoIndividual = null;          // o período já vem completo do ciclo
      if ($("#modoPeriodoInd")) $("#modoPeriodoInd").value = "periodo";
      if ($("#indDe")) $("#indDe").value = c.de;
      if ($("#indAte")) $("#indAte").value = c.ate;
      renderPeriodoIndividual();
      renderIndividual();
      toast(`Ciclo de ${fmtBR(c.de)} a ${fmtBR(c.ate)} numa folha só.`);
    });
  })();

  renderPeriodoIndividual();
  $("#btnIndSel").addEventListener("click", () => { gerarTodos = false; renderIndividual(); });
  $("#btnIndTodos").addEventListener("click", () => { gerarTodos = true; renderIndividual(); });

  $("#srLista").addEventListener("change", (ev) => {
    const id = ev.target.dataset.id;
    if (!id) return;
    estado.selecionados = estado.selecionados || [];
    const i = estado.selecionados.indexOf(id);
    if (ev.target.checked && i < 0) estado.selecionados.push(id);
    if (!ev.target.checked && i >= 0) estado.selecionados.splice(i, 1);
    gerarTodos = false;
    salvar(true);
    renderIndividual();
    renderDia(); renderResumo();
  });

  $("#srTodos").addEventListener("click", () => {
    estado.selecionados = estado.funcionarios.map((f) => f.id);
    salvar(true); renderIndividual(); renderDia(); renderResumo();
    toast(`${estado.selecionados.length} funcionário(s) marcado(s).`);
  });
  $("#srNenhum").addEventListener("click", () => {
    estado.selecionados = [];
    salvar(true); renderIndividual(); renderDia(); renderResumo();
  });
  $("#srFiltrados").addEventListener("click", () => {
    const ids = funcionariosFiltrados().map((f) => f.id);
    estado.selecionados = [...new Set([...(estado.selecionados || []), ...ids])];
    salvar(true); renderIndividual(); renderDia(); renderResumo();
    toast(`${ids.length} funcionário(s) do filtro marcado(s).`);
  });

  function moverFuncionario(passo) {
    gerarTodos = false;
    const sel = $("#indFunc");
    const i = estado.funcionarios.findIndex((f) => f.id === sel.value);
    const novo = estado.funcionarios[Math.min(Math.max(i + passo, 0), estado.funcionarios.length - 1)];
    if (novo) {
      sel.value = novo.id;
      estado.selecionados = [novo.id];
      salvar(true);
      renderIndividual(); renderDia(); renderResumo();
    }
  }
  $("#btnIndAnterior").addEventListener("click", () => moverFuncionario(-1));
  $("#btnIndProximo").addEventListener("click", () => moverFuncionario(1));

  /** imprime somente a folha do funcionário escolhido (sempre 1 página A4) */
  $("#btnIndImprimir").addEventListener("click", () => {
    const a = Number($("#ano").value), m = Number($("#mes").value);
    const id = preencherSelectFunc();
    const f = estado.funcionarios.find((x) => x.id === id);
    if (!f) { toast("Escolha um funcionário."); return; }
    const num = estado.funcionarios.findIndex((x) => x.id === f.id) + 1;

    let quadro = document.getElementById("quadroImpressao");
    if (!quadro) {
      quadro = document.createElement("iframe");
      quadro.id = "quadroImpressao";
      quadro.setAttribute("aria-hidden", "true");
      quadro.style.cssText = "position:fixed;right:0;bottom:0;width:0;height:0;border:0;opacity:0;pointer-events:none";
      document.body.appendChild(quadro);
    }

    // todas as folhas do período (um mês por folha, ou o ciclo inteiro)
    const per = periodoFolha(a, m);
    const modo = modoFolhaPeriodo();
    const folhas = per ? folhasDoPeriodo(per.de, per.ate, modo) : [{ a, m }];
    const corpo = folhas.map((h) => folhaHTML(f, num, h.a, h.m, h.de ? h : null, null,
      { porMes: modo === "porMes" })).join("");

    const doc = quadro.contentWindow.document;
    doc.open();
    doc.write(`<!DOCTYPE html><html lang="pt-BR" data-tema="claro"><head><meta charset="utf-8">
      <title>Folha de ponto — ${escapar(f.nome).replace(/[<>&]/g, "")}</title>
      <style>${estiloImpressao()}</style></head>
      <body>${corpo}</body></html>`);
    doc.close();

    const disparar = () => {
      try {
        quadro.contentWindow.focus();
        quadro.contentWindow.print();
      } catch (e) { toast("Não foi possível abrir a impressão."); }
    };
    if (doc.readyState === "complete") setTimeout(disparar, 150);
    else quadro.onload = () => setTimeout(disparar, 150);
  });

  /* ---------------- ABA: FUNCIONÁRIOS ---------------- */
  function renderFuncionarios() {
    const tbody = $("#tabelaFunc tbody");
    tbody.innerHTML = estado.funcionarios.map((f, i) => `
      <tr data-id="${f.id}">
        <td class="c-num">${i + 1}</td>
        <td class="c-nome">${escapar(f.nome)}${f.novo ? ' <span class="tag-novo">novo</span>' : ""}</td>
        <td class="c-func">${escapar(f.funcao)}</td>
        <td class="c-h" style="text-align:center">${f.ativo ? "Sim" : "Não"}</td>
        <td class="c-acoes">
          <button class="btn mini ghost" data-acao="editar" type="button">Editar</button>
          <button class="btn mini ghost danger" data-acao="excluir" type="button">Excluir</button>
        </td>
      </tr>`).join("") || `<tr><td colspan="5" style="padding:24px;text-align:center;color:#6b7280">Nenhum funcionário cadastrado.</td></tr>`;
    renderFiltroFuncoes();
    const info = $("#infoFunc");
    if (info) {
      const ativos = estado.funcionarios.filter((f) => f.ativo).length;
      const novos = estado.funcionarios.filter((f) => f.novo).length;
      let quando = "";
      try {
        const b = JSON.parse(localStorage.getItem("cas-ponto-funcionarios") || "null");
        if (b && b.quando) quando = " · backup " + new Date(b.quando).toLocaleString("pt-BR");
      } catch (e) {}
      info.textContent = `${estado.funcionarios.length} cadastrado(s) · ${ativos} ativo(s)${novos ? ` · ${novos} novo(s)` : ""} · salvos automaticamente${quando}`;
    }
  }

  /* ---- manter a lista de funcionários segura ---- */
  $("#btnBaixarLista").addEventListener("click", () => {
    const dados = { funcionarios: estado.funcionarios };
    const blob = new Blob([JSON.stringify(dados, null, 2)], { type: "application/json" });
    const link = document.createElement("a");
    link.href = URL.createObjectURL(blob);
    link.download = "funcionarios-CAS.json";
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 2000);
    toast("Lista de funcionários baixada.");
  });

  $("#btnRestaurarLista").addEventListener("click", () => {
    const lista = lerBackupFuncionarios();
    if (!lista) { toast("Nenhum backup encontrado."); return; }
    if (!confirm(`Restaurar ${lista.length} funcionário(s) do backup automático? A lista atual será substituída.`)) return;
    estado.funcionarios = normalizar({ funcionarios: lista }).funcionarios;
    salvar(true);
    renderFuncionarios(); renderDia(); renderMes(); renderResumo();
    toast("Lista restaurada do backup.");
  });

  $("#fileLista").addEventListener("change", (ev) => {
    const arq = ev.target.files[0];
    if (!arq) return;
    const leitor = new FileReader();
    leitor.onload = () => {
      try {
        const d = JSON.parse(leitor.result);
        const lista = Array.isArray(d) ? d : (d.funcionarios || (d.lista || null));
        if (!Array.isArray(lista) || !lista.length) throw new Error("sem lista");
        if (!confirm(`Carregar ${lista.length} funcionário(s) deste arquivo? A lista atual será substituída.`)) return;
        estado.funcionarios = normalizar({ funcionarios: lista }).funcionarios;
        salvar(true);
        renderFuncionarios(); renderDia(); renderMes(); renderResumo();
        toast("Lista carregada.");
      } catch (e) { toast("Arquivo inválido."); }
      ev.target.value = "";
    };
    leitor.readAsText(arq);
  });

  function renderFiltroFuncoes() {
    const atual = $("#filtroFuncao").value;
    const funcoes = [...new Set(estado.funcionarios.map((f) => f.funcao).filter(Boolean))].sort((a, b) => a.localeCompare(b, "pt-BR"));
    $("#filtroFuncao").innerHTML = `<option value="">Todas</option>` +
      funcoes.map((f) => `<option value="${escapar(f)}" ${f === atual ? "selected" : ""}>${escapar(f)}</option>`).join("");
  }

  $("#formFunc").addEventListener("submit", (ev) => {
    ev.preventDefault();
    const nome = $("#fNome").value.trim();
    const funcao = $("#fFuncao").value.trim();
    if (!nome || !funcao) return;

    if (editandoId) {
      const f = estado.funcionarios.find((x) => x.id === editandoId);
      if (f) {
        const ficouAtivo = $("#fAtivo").checked;
        if (f.ativo && !ficouAtivo) f.desativadoEm = Date.now();
        f.nome = nome; f.funcao = funcao; f.ativo = ficouAtivo;
      }
      toast("Funcionário atualizado.");
    } else {
      const mesmoNome = (estado.funcionarios || []).find((x) => x.nome.toLowerCase() === nome.toLowerCase());
      estado.funcionarios.push({
        id: "f" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
        nome, funcao, ativo: $("#fAtivo").checked, novo: true,
        recriadoEm: mesmoNome ? Date.now() : undefined
      });
      toast(`${nome} adicionado — confira na aba Ponto do dia (fim da lista).`);
    }
    cancelarEdicao();
    salvar(true);
    renderFuncionarios(); renderDia(); renderMes(); renderResumo();
  });

  $("#tabelaFunc").addEventListener("click", (ev) => {
    const btn = ev.target.closest("button[data-acao]");
    if (!btn) return;
    const tr = btn.closest("tr[data-id]");
    const f = estado.funcionarios.find((x) => x.id === tr.dataset.id);
    if (!f) return;

    if (btn.dataset.acao === "editar") {
      editandoId = f.id;
      $("#fNome").value = f.nome;
      $("#fFuncao").value = f.funcao;
      $("#fAtivo").checked = f.ativo;
      $("#btnSalvarFunc").textContent = "Salvar alterações";
      $("#fNome").focus();
      window.scrollTo({ top: 0, behavior: "smooth" });
    }

    if (btn.dataset.acao === "excluir") {
      if (!confirm(`Excluir "${f.nome}"? Os registros de ponto dele também serão removidos.`)) return;
      // fica marcado como excluído para a nuvem não trazer ele de volta de outro aparelho
      estado.excluidos = estado.excluidos || {};
      estado.excluidos[f.id] = { nome: f.nome, em: Date.now() };
      estado.funcionarios = estado.funcionarios.filter((x) => x.id !== f.id);
      Object.values(estado.registros).forEach((dia) => delete dia[f.id]);
      estado.selecionados = (estado.selecionados || []).filter((id) => id !== f.id);
      salvar(true);
      renderFuncionarios(); renderDia(); renderMes(); renderResumo();
      toast("Funcionário excluído.");
    }
  });

  function cancelarEdicao() {
    editandoId = null;
    $("#formFunc").reset();
    $("#fAtivo").checked = true;
    $("#btnSalvarFunc").textContent = "Adicionar";
  }
  $("#btnCancelarEdit").addEventListener("click", cancelarEdicao);

  /* ================= BATER PONTO ================= */
  const PONTO_PASSOS = [
    { campo: "e", tipo: "Entrada" },
    { campo: "sa", tipo: "Saída para almoço" },
    { campo: "r", tipo: "Volta do almoço" },
    { campo: "s", tipo: "Saída" }
  ];

  /** data e hora atuais no fuso de Brasília (não depende do fuso do aparelho) */
  function agoraBrasilia() {
    const partes = {};
    new Intl.DateTimeFormat("pt-BR", {
      timeZone: "America/Sao_Paulo",
      year: "numeric", month: "2-digit", day: "2-digit",
      hour: "2-digit", minute: "2-digit", hour12: false
    }).formatToParts(new Date()).forEach((p) => { partes[p.type] = p.value; });
    const hora = (partes.hour === "24" ? "00" : partes.hour) + ":" + partes.minute;
    return { iso: `${partes.year}-${partes.month}-${partes.day}`, hora };
  }

  let pontoEscolhido = null;
  let pontoDiaVisto = null;

  function pontoFuncionarios() {
    return estado.funcionarios.filter((f) => f.ativo !== false);
  }

  function pontoRegistro(fid, iso) {
    return (estado.registros[iso] && estado.registros[iso][fid]) || null;
  }

  /** primeiro horário vazio do dia: entrada → saída almoço → volta → saída */
  function pontoProximoPasso(r) {
    for (let i = 0; i < PONTO_PASSOS.length; i++) {
      if (!r || !String(r[PONTO_PASSOS[i].campo] || "").trim()) return PONTO_PASSOS[i];
    }
    return null;
  }

  /** hora que o passo grava: almoço e volta são fixos; entrada e saída são a hora do toque */
  function horaDoPasso(passo, horaAgora) {
    if (!passo) return "";
    if (passo.campo === "sa") return estado.config.almocoPadrao || "11:30";
    if (passo.campo === "r") return estado.config.retornoPadrao || "13:00";
    return horaAgora || "";
  }

  function semAcento(s) {
    return String(s || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  }

  function renderPontoLista() {
    const alvo = $("#pontoLista");
    if (!alvo) return;
    const termos = semAcento(($("#pontoBusca") && $("#pontoBusca").value) || "").split(/\s+/).filter(Boolean);
    const lista = pontoFuncionarios().filter((f) => {
      if (!termos.length) return true;
      const texto = semAcento(f.nome + " " + (f.funcao || ""));
      return termos.every((t) => texto.includes(t));
    });
    // quem começa com o que foi digitado aparece primeiro
    if (termos.length) {
      const t0 = termos[0];
      lista.sort((a, b) => (semAcento(a.nome).startsWith(t0) ? 0 : 1) - (semAcento(b.nome).startsWith(t0) ? 0 : 1));
    }
    if (!lista.length) {
      alvo.innerHTML = '<p class="ponto-vazio">Nenhum funcionário encontrado.</p>';
      return;
    }
    alvo.innerHTML = lista.map((f) => `
      <button type="button" class="ponto-pessoa-item${pontoEscolhido === f.id ? " sel" : ""}" data-fid="${escapar(f.id)}">
        <span class="pp-nome">${escapar(f.nome)}</span>
        <span class="pp-func">${escapar(f.funcao || "")}</span>
      </button>`).join("");
  }

  function renderPontoSelecionado() {
    const caixa = $("#pontoSelecionado");
    if (!caixa) return;
    const f = estado.funcionarios.find((x) => x.id === pontoEscolhido);
    if (!f) {
      pontoEscolhido = null;
      caixa.classList.add("oculto");
      return;
    }
    const passo = pontoProximoPasso(pontoRegistro(f.id, agoraBrasilia().iso));
    caixa.classList.remove("oculto");
    $("#ppNome").textContent = f.nome;
    $("#ppFuncao").textContent = f.funcao || "";
    const btn = $("#btnBaterPonto");
    if (passo) {
      const hora = horaDoPasso(passo);
      btn.disabled = false;
      btn.textContent = "Bater Ponto — " + passo.tipo + (hora ? " (" + hora + ")" : "");
      $("#ppStatus").textContent = "Próximo registro: " + passo.tipo + (hora ? " às " + hora : " (hora do toque)");
    } else {
      btn.disabled = true;
      btn.textContent = "Ponto do dia completo";
      $("#ppStatus").textContent = "Os 4 pontos de hoje já foram registrados.";
    }
  }

  function renderPontoHoje() {
    const corpo = $("#tabelaPontoHoje tbody");
    if (!corpo) return;
    const doDia = estado.registros[agoraBrasilia().iso] || {};
    const linhas = [];
    Object.keys(doDia).forEach((fid) => {
      const f = estado.funcionarios.find((x) => x.id === fid);
      if (!f) return;
      const r = doDia[fid] || {};
      PONTO_PASSOS.forEach((p) => {
        const hora = String(r[p.campo] || "").trim();
        if (hora) linhas.push({ hora, nome: f.nome, tipo: p.tipo });
      });
    });
    linhas.sort((a, b) => a.hora.localeCompare(b.hora) || a.nome.localeCompare(b.nome, "pt-BR"));
    corpo.innerHTML = linhas.length
      ? linhas.map((l) => `<tr><td class="c-h">${escapar(l.hora)}</td><td class="c-nome">${escapar(l.nome)}</td><td class="c-func">${escapar(l.tipo)}</td></tr>`).join("")
      : '<tr><td colspan="3" class="ponto-vazio">Nenhum ponto registrado hoje ainda.</td></tr>';
  }

  function renderPonto() {
    renderPontoLista();
    renderPontoSelecionado();
    renderPontoHoje();
    const agora = agoraBrasilia();
    pontoDiaVisto = agora.iso;
    const elDia = $("#pontoDataHoje");
    if (elDia) {
      const d = dataDeISO(agora.iso);
      elDia.textContent = SEMANA_EXT[d.getDay()] + ", " + pad(d.getDate()) + "/" + pad(d.getMonth() + 1) + "/" + d.getFullYear();
    }
    const elHora = $("#pontoAgora");
    if (elHora) elHora.textContent = agora.hora;
    const elAlmoco = $("#pontoAlmoco"), elRetorno = $("#pontoRetorno");
    if (elAlmoco) elAlmoco.value = estado.config.almocoPadrao || "11:30";
    if (elRetorno) elRetorno.value = estado.config.retornoPadrao || "13:00";
  }

  function baterPonto() {
    const f = estado.funcionarios.find((x) => x.id === pontoEscolhido);
    if (!f) { toast("Escolha quem vai bater o ponto."); return; }
    const agora = agoraBrasilia();
    const [a, m, d] = agora.iso.split("-").map(Number);
    const r = garantirReg(f.id, a, m - 1, d);
    const passo = pontoProximoPasso(r);
    if (!passo) { toast(f.nome + " já bateu os 4 pontos de hoje."); return; }

    const horaReg = horaDoPasso(passo, agora.hora);
    r[passo.campo] = horaReg;
    r.at = Date.now();
    salvar(true);

    const aviso = $("#pontoConfirma");
    if (aviso) {
      aviso.innerHTML = "✅ <b>" + escapar(passo.tipo) + "</b> de " + escapar(f.nome) + " registrada às <b>" + horaReg + "</b>.";
      aviso.classList.remove("oculto");
      aviso.classList.remove("flash");
      void aviso.offsetWidth;
      aviso.classList.add("flash");
    }
    toast(passo.tipo + " de " + f.nome + " registrada às " + horaReg);
    renderPontoSelecionado();
    renderPontoHoje();
  }

  function celulaCSV(v) {
    return '"' + String(v == null ? "" : v).replace(/"/g, '""') + '"';
  }

  function exportarPlanilhaPonto() {
    const agora = agoraBrasilia();
    const [ano, mes] = agora.iso.split("-").map(Number);
    const lerData = (sel) => {
      const v = $(sel) ? $(sel).value : "";
      return /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : "";
    };
    const de = lerData("#pontoDe") || `${ano}-${pad(mes)}-01`;
    const ate = lerData("#pontoAte") || `${ano}-${pad(mes)}-${pad(new Date(ano, mes, 0).getDate())}`;
    const inicio = dataDeISO(de), fim = dataDeISO(ate);
    if (inicio > fim) { toast("A data inicial é maior que a final."); return; }

    const linhas = [];
    for (const d = new Date(inicio); d <= fim; d.setDate(d.getDate() + 1)) {
      const iso = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
      const doDia = estado.registros[iso] || {};
      Object.keys(doDia).forEach((fid) => {
        const f = estado.funcionarios.find((x) => x.id === fid);
        if (!f) return;
        const r = doDia[fid] || {};
        PONTO_PASSOS.forEach((p) => {
          const hora = String(r[p.campo] || "").trim();
          if (!hora) return;
          linhas.push([f.nome, `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()}`, p.tipo, hora]);
        });
      });
    }
    if (!linhas.length) { toast("Nenhum ponto no período escolhido."); return; }

    const csv = "\uFEFF" + [["Funcionário", "Data", "Tipo", "Horário"]].concat(linhas)
      .map((l) => l.map(celulaCSV).join(";")).join("\r\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
    const link = document.createElement("a");
    link.href = URL.createObjectURL(blob);
    link.download = `pontos-CAS-${de}_a_${ate}.csv`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 3000);
    toast(linhas.length + " ponto(s) exportado(s).");
  }

  if ($("#pontoBusca")) {
    $("#pontoBusca").addEventListener("input", renderPontoLista);
    $("#pontoBusca").addEventListener("keydown", (ev) => {
      if (ev.key !== "Enter") return;
      ev.preventDefault();
      const primeiro = $("#pontoLista .ponto-pessoa-item");
      if (primeiro) primeiro.click();
    });
  }
  $("#btnPontoLimpar").addEventListener("click", () => {
    pontoEscolhido = null;
    $("#pontoBusca").value = "";
    $("#pontoConfirma").classList.add("oculto");
    renderPonto();
    $("#pontoBusca").focus();
  });
  $("#pontoLista").addEventListener("click", (ev) => {
    const b = ev.target.closest ? ev.target.closest(".ponto-pessoa-item") : null;
    if (!b) return;
    pontoEscolhido = b.dataset.fid;
    renderPontoLista();
    renderPontoSelecionado();
    // em tela pequena o botão pode ficar abaixo da dobra: leva até ele sem exagerar
    const btn = $("#btnBaterPonto");
    if (btn) {
      const r = btn.getBoundingClientRect();
      if (r.bottom > window.innerHeight - 8 || r.top < 0) {
        btn.scrollIntoView({ block: "nearest", behavior: "smooth" });
      }
    }
  });
  $("#btnBaterPonto").addEventListener("click", baterPonto);
  $("#btnExportarPlanilha").addEventListener("click", exportarPlanilhaPonto);

  /* horário fixo do almoço (o mesmo usado no resto do site) */
  function salvarHorarioAlmoco() {
    const saida = $("#pontoAlmoco").value, volta = $("#pontoRetorno").value;
    if (/^\d{1,2}:\d{2}$/.test(saida)) estado.config.almocoPadrao = saida;
    if (/^\d{1,2}:\d{2}$/.test(volta)) estado.config.retornoPadrao = volta;
    salvar(true);
    if ($("#cfgRetorno")) $("#cfgRetorno").value = estado.config.retornoPadrao;
    renderPontoSelecionado();
    toast("Almoço: saída " + estado.config.almocoPadrao + " · volta " + estado.config.retornoPadrao);
  }
  if ($("#pontoAlmoco")) $("#pontoAlmoco").addEventListener("change", salvarHorarioAlmoco);
  if ($("#pontoRetorno")) $("#pontoRetorno").addEventListener("change", salvarHorarioAlmoco);

  /* relógio da tela + troca de dia à meia-noite */
  setInterval(() => {
    const agora = agoraBrasilia();
    const el = $("#pontoAgora");
    if (el) el.textContent = agora.hora;
    if (pontoDiaVisto && pontoDiaVisto !== agora.iso) renderPonto();
  }, 15000);

  /* ---------------- tabs ---------------- */
  function trocarTab(nome) {
    $$(".tab").forEach((t) => t.classList.toggle("ativo", t.dataset.tab === nome));
    $$(".menu-item").forEach((b) => b.classList.toggle("ativo", b.dataset.tab === nome));
    $$(".painel").forEach((p) => p.classList.toggle("oculto", p.id !== "tab-" + nome));
    if (nome === "extra") renderExtra();
    if (nome === "mes") renderMes();
    if (nome === "dia") renderDia();
    if (nome === "ponto") renderPonto();
    if (nome === "cadastro") renderFuncionarios();
    if (nome === "individual") renderIndividual();
  }
  $$(".tab").forEach((t) => t.addEventListener("click", () => trocarTab(t.dataset.tab)));

  /* ---------------- menu lateral (hambúrguer) ---------------- */
  const menuLateral = $("#menuLateral"), menuFundo = $("#menuFundo"), btnMenu = $("#btnMenu");
  function abrirMenu(abrir) {
    const on = abrir === undefined ? !menuLateral.classList.contains("on") : !!abrir;
    menuLateral.classList.toggle("on", on);
    menuFundo.classList.toggle("on", on);
    btnMenu.classList.toggle("aberto", on);
    btnMenu.setAttribute("aria-expanded", on ? "true" : "false");
    menuLateral.setAttribute("aria-hidden", on ? "false" : "true");
    document.body.classList.toggle("menu-aberto", on);
  }
  btnMenu.addEventListener("click", () => abrirMenu());
  menuFundo.addEventListener("click", () => abrirMenu(false));
  document.addEventListener("keydown", (ev) => { if (ev.key === "Escape") abrirMenu(false); });
  $$(".menu-item").forEach((b) => b.addEventListener("click", () => {
    trocarTab(b.dataset.tab);
    abrirMenu(false);
    // no celular/tablet leva direto ao conteúdo, deixando a barra de abas abaixo do botão fixo
    if (window.innerWidth <= 1024) {
      const abas = $(".tabs");
      if (abas) {
        const y = abas.getBoundingClientRect().top + window.scrollY - 58;
        window.scrollTo({ top: Math.max(0, y), behavior: "smooth" });
      }
    }
  }));
  const abaInicial = $(".tab.ativo");
  if (abaInicial) $$(".menu-item").forEach((b) => b.classList.toggle("ativo", b.dataset.tab === abaInicial.dataset.tab));

  /* limpar filtros pela dica de aviso */
  document.addEventListener("click", (ev) => {
    const b = ev.target && ev.target.closest ? ev.target.closest("#btnLimparFiltros") : null;
    if (!b) return;
    $("#busca").value = "";
    $("#filtroFuncao").value = "";
    if ($("#filtroSel")) $("#filtroSel").value = "todos";
    renderDia(); renderMes(); renderResumo();
    toast("Filtros limpos.");
  });

  /* ---------------- jornada diária ---------------- */
  /* ---------------- tamanho da folha impressa ---------------- */
  function aplicarPapel(v) {
    const papel = ["a4", "a5", "cartao"].includes(v) ? v : "a4";
    document.documentElement.setAttribute("data-papel", papel);
    estado.config.papel = papel;
    try { localStorage.setItem("cas-papel", papel); } catch (e) {}
    const sel = $("#cfgPapel");
    if (sel) sel.value = papel;
    return papel;
  }
  function renderPapel() {
    let v = estado.config.papel;
    try { v = v || localStorage.getItem("cas-papel") || "a4"; } catch (e) { v = v || "a4"; }
    aplicarPapel(v);
  }

  function renderJornada() {
    const v = String(estado.config.cargaDiaria || 7);
    const sel = $("#cfgJornada");
    sel.value = [...sel.options].some((o) => o.value === v) ? v : "7";
  }
  $("#cfgPapel").addEventListener("change", (ev) => {
    const papel = aplicarPapel(ev.target.value);
    salvar(true);
    toast(papel === "cartao" ? "Folha em cartão 3 × 4 cm." : "Folha em " + papel.toUpperCase() + ".");
  });

  $("#cfgJornada").addEventListener("change", (ev) => {
    estado.config.cargaDiaria = Number(ev.target.value) || 7;
    salvar(true);
    renderDia(); renderResumo(); renderMes();
    toast(`Jornada definida em ${paraHoras(cargaDiariaMin())} por dia.`);
  });

  /* ---------------- filtros ---------------- */
  ["#busca", "#filtroFuncao", "#filtroSel", "#ordem"].forEach((s) => {
    $(s).addEventListener("input", () => { renderDia(); renderMes(); renderResumo(); });
    $(s).addEventListener("change", () => { renderDia(); renderMes(); renderResumo(); });
  });

  $("#btnMarcarTodos").addEventListener("click", () => {
    estado.selecionados = funcionariosFiltrados().map((f) => f.id);
    salvar(); renderDia(); renderResumo();
    toast(`${estado.selecionados.length} funcionário(s) selecionado(s).`);
  });
  $("#btnLimparSel").addEventListener("click", () => {
    estado.selecionados = [];
    salvar(); renderDia(); renderResumo();
  });

  /* ---------------- exportar / importar ---------------- */
  $("#btnExportar").addEventListener("click", () => {
    const a = Number($("#ano").value), m = Number($("#mes").value);
    const conteudo = JSON.stringify(estado, null, 2);
    const blob = new Blob([conteudo], { type: "application/json" });
    const link = document.createElement("a");
    link.href = URL.createObjectURL(blob);
    link.download = `ponto-CAS-${a}-${pad(m + 1)}.json`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 2000);
    toast("Backup exportado.");
  });

  $("#btnImportar").addEventListener("click", () => $("#fileImport").click());
  $("#fileImport").addEventListener("change", (ev) => {
    const arq = ev.target.files[0];
    if (!arq) return;
    const leitor = new FileReader();
    leitor.onload = () => {
      try {
        const dados = JSON.parse(leitor.result);
        if (!dados.funcionarios) throw new Error("formato inválido");
        if (!confirm("Importar este arquivo? Os dados atuais serão substituídos.")) return;
        estado = normalizar(dados);
        salvar(true);
        montarDias(); renderFuncionarios(); renderDia(); renderMes(); renderResumo(); renderTitulos();
        toast("Dados importados.");
      } catch (e) { toast("Arquivo inválido."); }
      ev.target.value = "";
    };
    leitor.readAsText(arq);
  });

  /* ---------------- imprimir ---------------- */
  $("#btnImprimir").addEventListener("click", () => {
    const abaAtiva = $(".tab.ativo").dataset.tab;
    const alvo = ["mes", "individual", "extra"].includes(abaAtiva) ? abaAtiva : "dia";
    if (alvo === "individual") renderIndividual();
    $$(".painel").forEach((p) => p.classList.toggle("oculto", p.id !== "tab-" + alvo));
    window.print();
    setTimeout(() => trocarTab(abaAtiva), 300);
  });

  /* ---------------- tema claro / escuro ---------------- */
  const raiz = document.documentElement;
  function aplicarTema(t) {
    raiz.setAttribute("data-tema", t);
    const btn = $("#btnTema");
    if (btn) {
      btn.textContent = t === "escuro" ? "☀" : "🌙";
      btn.title = t === "escuro" ? "Mudar para modo claro" : "Mudar para modo escuro";
    }
    try { localStorage.setItem("cas-tema", t); } catch (e) {}
  }
  $("#btnTema").addEventListener("click", () => {
    const atual = raiz.getAttribute("data-tema") === "escuro" ? "claro" : "escuro";
    aplicarTema(atual);
    toast(atual === "escuro" ? "Modo escuro ativado" : "Modo claro ativado");
  });
  aplicarTema(raiz.getAttribute("data-tema") || "claro");

  /* ---------------- início ---------------- */
  let jaDesenhou = false;
  function desenharTudo() {
    // o navegador pode restaurar valores antigos nos campos de filtro ao reabrir a página;
    // começamos sempre com "todos", senão a lista aparece vazia ou com 1 pessoa só
    try {
      if (!jaDesenhou) {              // só na primeira abertura, não a cada atualização da nuvem
        if ($("#busca")) $("#busca").value = "";
        if ($("#filtroFuncao")) $("#filtroFuncao").value = "";
        if ($("#filtroSel")) $("#filtroSel").value = "todos";
      }
    } catch (e) {}
    jaDesenhou = true;
    estado.selecionados = estado.selecionados || [];
    montarSelectsData();
    garantirConfigPresenca();
    renderJornada();
    renderPapel();
    renderRetorno();
    renderSaidas();
    if ($("#horaPadrao")) $("#horaPadrao").value = estado.config.horaPadrao;
    renderFuncionarios();
    renderTitulos();
    renderDia();
    renderResumo();
    renderMes();
    renderExtra();
    renderIndividual();
    renderPonto();
  }

  /* ---------------- ponte para a nuvem (nuvem.js) ---------------- */
  let desenhando = false;
  function ligarNuvem() {
    if (!window.CASNuvem) return;
    window.CASPonto = {
      estado: () => estado,
      // troca os dados locais pelos da nuvem e redesenha a tela
      aplicar: (dados, quem) => {
        if (!dados || !Array.isArray(dados.funcionarios) || !dados.funcionarios.length) return;
        desenhando = true;
        // guarda os filtros/busca e a aba aberta para não pular a tela
        const aba = ($(".tab.ativo") && $(".tab.ativo").dataset.tab) || "dia";
        estado = normalizar(dados);
        atualizarListaOficial(estado);         // nuvem antiga: sobe para a lista oficial
        estado.registrosImportados = 1;
        salvarLocal();
        desenharTudo();
        if (aba && typeof trocarTab === "function") trocarTab(aba);
        desenhando = false;
        toast(quem ? `Dados recebidos do ${quem}.` : "Dados atualizados da nuvem.");
      },
      // true enquanto a pessoa está digitando ou a aba está escondida:
      // a nuvem não pode redesenhar a tela nesse momento
      ocupado: () => {
        const el = document.activeElement;
        if (document.hidden) return true;
        if (!el || el === document.body) return false;
        return /^(INPUT|SELECT|TEXTAREA)$/.test(el.tagName) || el.isContentEditable === true;
      },
      dispositivo: () => {
        const u = navigator.userAgent || "";
        if (/iPad|Tablet/i.test(u) || (/Android/i.test(u) && !/Mobi/i.test(u))) return "tablet";
        if (/Mobi/i.test(u)) return "celular";
        return "computador";
      }
    };
    const selo = $("#statusNuvem");
    function pintarSeloNuvem() {
      if (!selo) return;
      const ap = (window.CASNuvem.aparelhos && window.CASNuvem.aparelhos()) || {};
      const nomes = Object.keys(ap);
      if (!window.CASNuvem.ligada()) {
        selo.className = "status nuvem off";
        selo.textContent = "☁️ desligada";
        selo.title = "Sem as chaves do Firebase os dados ficam só neste aparelho. Veja COMO-COLOCAR-NA-NUVEM.md";
        return;
      }
      selo.className = "status nuvem on";
      selo.textContent = nomes.length > 1 ? `☁️ ${nomes.length} aparelhos` : "☁️ nuvem";
      selo.title = nomes.length
        ? "Aparelhos que já gravaram:\n" + nomes.map((n) => "• " + n + " — " + new Date(ap[n]).toLocaleString("pt-BR")).join("\n")
        : "Aguardando a primeira gravação";
    }
    window.CASNuvem.aoMudarStatus((txt, erro) => {
      pintarSeloNuvem();
      const el = $("#statusSalvo");
      if (!el) return;
      el.textContent = txt;
      el.classList.toggle("pendente", !erro);
      if (erro) el.style.color = "#c0392b"; else el.style.color = "";
    });
    window.CASNuvem.iniciar();
    pintarSeloNuvem();
    setInterval(pintarSeloNuvem, 5000);
    if (!window.CASNuvem.configurada()) {
      const el = $("#statusSalvo");
      if (el) { el.textContent = "salvo"; el.classList.remove("pendente"); el.style.color = ""; }
      return;
    }
    // ao abrir: se a nuvem tem a versão mais nova, ela manda
    const localEm = Number(estado.atualizadoEm) || 0;
    window.CASNuvem.baixar().then((dados) => {
      if (!dados || !Array.isArray(dados.funcionarios) || !dados.funcionarios.length) {
        salvar(true);            // primeira vez: manda o que existe aqui para a nuvem
        return;
      }
      const nuvemEm = Number(dados.atualizadoEm) || 0;
      if (nuvemEm > localEm) {
        const quando = nuvemEm ? new Date(nuvemEm).toLocaleString("pt-BR") : "";
        if (localEm && !confirm("A nuvem tem dados mais novos" + (quando ? " (" + quando + ")" : "") + ".\n\n" +
            "OK = usar os dados da NUVEM\nCancelar = manter os dados DESTE aparelho e enviá-los para a nuvem")) {
          salvar(true);          // fica com o deste aparelho e sobe para a nuvem
          return;
        }
        window.CASPonto.aplicar(dados);
      } else {
        salvar(true);
      }
    });
  }

  desenharTudo();
  ligarNuvem();
  salvar(true);
})();
