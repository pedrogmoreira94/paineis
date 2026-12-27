// Painel "Controle Financeiro Pedro".
// Lê data/financeiro.enc.json, decifra com a chave aberta e desenha o ciclo da fatura.
(function () {
  "use strict";

  const brl = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });
  const MESES = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];
  const $ = (id) => document.getElementById(id);

  let dados = null;
  let diaInicio = 24;
  let cicloSel = null; // "AAAA-MM-DD" do início do ciclo
  let filtro = { texto: "", tipo: "todos" };

  // ---------- datas (sempre em texto AAAA-MM-DD, sem fuso) ----------
  const pad = (n) => String(n).padStart(2, "0");
  const ymd = (y, m, d) => `${y}-${pad(m)}-${pad(d)}`;
  function partes(s) { const [y, m, d] = s.split("-").map(Number); return { y, m, d }; }
  function somaMes(s, n) {
    const p = partes(s);
    let m = p.m - 1 + n;
    const y = p.y + Math.floor(m / 12);
    m = ((m % 12) + 12) % 12;
    return ymd(y, m + 1, p.d);
  }
  function inicioDoCiclo(s) {
    const p = partes(s);
    if (p.d >= diaInicio) return ymd(p.y, p.m, diaInicio);
    return somaMes(ymd(p.y, p.m, diaInicio), -1);
  }
  function hoje() {
    const t = new Date();
    return ymd(t.getFullYear(), t.getMonth() + 1, t.getDate());
  }
  function diaMes(s) { const p = partes(s); return `${pad(p.d)}/${pad(p.m)}`; }
  function nomeCiclo(ini) {
    const fim = somaMes(ini, 1);
    const pf = partes(fim);
    const ultimo = new Date(pf.y, pf.m - 1, pf.d - 1);
    const pi = partes(ini);
    return `${pad(pi.d)} ${MESES[pi.m - 1]} – ${pad(ultimo.getDate())} ${MESES[ultimo.getMonth()]} ${ultimo.getFullYear()}`;
  }
  function diasRestantes(ini) {
    const fim = partes(somaMes(ini, 1));
    const t = new Date();
    const hojeD = new Date(t.getFullYear(), t.getMonth(), t.getDate());
    const fimD = new Date(fim.y, fim.m - 1, fim.d);
    return Math.round((fimD - hojeD) / 86400000);
  }

  // ---------- classificação ----------
  const ehParcela = (l) => /parcela/i.test(l.obs || "");
  const ehMae = (l) => (l.para || "Eu") === "Mãe";
  const ehAssinatura = (l) => l.categoria === "Assinaturas" || /mensal/i.test(l.obs || "");
  const noOrcamento = (l) => !ehMae(l) && !ehParcela(l);

  function doCiclo(ini) {
    const fim = somaMes(ini, 1);
    return dados.lancamentos.filter((l) => l.data >= ini && l.data < fim);
  }
  const soma = (ls) => ls.reduce((a, l) => a + l.valor, 0);

  // ---------- desenho ----------
  function el(tag, cls, texto) {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (texto !== undefined) e.textContent = texto;
    return e;
  }

  function medidor(gasto, limite, grande) {
    const m = el("div", "medidor" + (grande ? " grande" : ""));
    const s = el("span");
    let pct;
    if (limite > 0) pct = gasto / limite;
    else pct = gasto > 0 ? 1.01 : 0;
    s.style.width = Math.min(100, Math.max(0, pct * 100)) + "%";
    if (pct > 1) m.classList.add("acima");
    else if (pct >= 0.8) m.classList.add("atencao");
    m.append(s);
    m.setAttribute("role", "img");
    m.setAttribute("aria-label", limite > 0
      ? `${brl.format(gasto)} de ${brl.format(limite)}, ${Math.round(pct * 100)}%`
      : `${brl.format(gasto)} sem limite definido`);
    m.title = m.getAttribute("aria-label");
    return { m, pct };
  }

  function estadoTexto(gasto, limite) {
    const falta = limite - gasto;
    const pct = limite > 0 ? gasto / limite : (gasto > 0 ? 2 : 0);
    if (pct > 1) return { cls: "acima", txt: `✕ Passou ${brl.format(-falta)}` };
    if (pct >= 0.8) return { cls: "atencao", txt: `! Faltam ${brl.format(falta)}` };
    return { cls: "ok", txt: `✓ Faltam ${brl.format(falta)}` };
  }

  function linhaLista(l, mostrarCat) {
    const li = el("li");
    const esq = el("div", "esq");
    const local = el("div", "local", l.local || "(sem nome)");
    if (ehParcela(l)) local.append(el("span", "etiqueta", (l.obs.match(/parcela\s*[\d/]+/i) || ["Parcela"])[0]));
    if (ehMae(l)) local.append(el("span", "etiqueta", "Mãe"));
    const meta = [diaMes(l.data)];
    if (mostrarCat) meta.push(l.categoria);
    meta.push(l.forma + (/pix/i.test(l.obs || "") ? " (Pix)" : ""));
    esq.append(local, el("div", "meta", meta.join(" · ")));
    li.append(esq, el("div", "dir", brl.format(l.valor)));
    return li;
  }

  function listaComTotal(id, ls, vazio) {
    const ul = $(id);
    ul.replaceChildren();
    if (!ls.length) { ul.append(el("li", "muted small", vazio)); return; }
    ls.slice().sort((a, b) => b.valor - a.valor).forEach((l) => ul.append(linhaLista(l, true)));
    const t = el("li", "total-linha");
    t.append(el("span", "", "Total"), el("span", "", brl.format(soma(ls))));
    ul.append(t);
  }

  function desenhar() {
    const ls = doCiclo(cicloSel);
    $("ciclo-nome").textContent = nomeCiclo(cicloSel);
    const primeiro = inicioDoCiclo(dados.lancamentos.reduce((a, l) => (l.data < a ? l.data : a), hoje()));
    $("anterior").disabled = cicloSel <= primeiro;
    $("proximo").disabled = cicloSel >= inicioDoCiclo(hoje());

    // Orçamento total
    const orc = ls.filter(noOrcamento);
    const limiteTotal = dados.limites.reduce((a, g) => a + (g.limite || 0), 0);
    const gastoOrc = soma(orc);
    const caixa = $("orcamento");
    caixa.replaceChildren();
    caixa.append(el("div", "muted small", "Orçamento do mês"));
    const restam = limiteTotal - gastoOrc;
    caixa.append(el("div", "hero-valor", brl.format(Math.abs(restam))));
    const est = estadoTexto(gastoOrc, limiteTotal);
    const linha = el("div", "");
    linha.append(el("span", "estado " + est.cls, restam >= 0 ? "restam" : "acima do limite"));
    linha.append(document.createTextNode(` · gasto ${brl.format(gastoOrc)} de ${brl.format(limiteTotal)}`));
    caixa.append(linha);
    caixa.append(medidor(gastoOrc, limiteTotal, true).m);
    const dr = diasRestantes(cicloSel);
    if (cicloSel === inicioDoCiclo(hoje()) && dr > 0) {
      const porDia = restam > 0 ? ` (${brl.format(restam / dr)} por dia)` : "";
      caixa.append(el("div", "muted small", `${dr} ${dr === 1 ? "dia" : "dias"} até o fechamento${porDia}`));
    }

    // KPIs
    const parcelas = ls.filter(ehParcela);
    const assin = ls.filter((l) => !ehMae(l) && !ehParcela(l) && ehAssinatura(l));
    const mae = ls.filter(ehMae);
    const cred = soma(ls.filter((l) => l.forma === "Crédito"));
    const deb = soma(ls.filter((l) => l.forma === "Débito"));
    const kpis = $("kpis");
    kpis.replaceChildren();
    [
      ["Parcelas", soma(parcelas), `${parcelas.length} ${parcelas.length === 1 ? "parcela" : "parcelas"}`],
      ["Assinaturas", soma(assin), `${assin.length} no ciclo`],
      ["Compras da mãe", soma(mae), `${mae.length} ${mae.length === 1 ? "compra" : "compras"}`],
      ["Total do ciclo", soma(ls), `Crédito ${brl.format(cred)} · Débito ${brl.format(deb)}`]
    ].forEach(([r, v, d]) => {
      const k = el("div", "kpi");
      k.append(el("div", "rotulo", r), el("div", "valor", brl.format(v)), el("div", "detalhe", d));
      kpis.append(k);
    });

    // Limites por grupo
    const ul = $("limites");
    ul.replaceChildren();
    dados.limites.forEach((g) => {
      const gasto = soma(orc.filter((l) => g.categorias.includes(l.categoria)));
      const li = el("li");
      const topo = el("div", "limite-linha");
      topo.append(el("span", "nome", g.grupo));
      topo.append(el("span", "num", g.limite != null ? `${brl.format(gasto)} de ${brl.format(g.limite)}` : brl.format(gasto)));
      li.append(topo);
      if (g.limite != null) {
        li.append(medidor(gasto, g.limite).m);
        const sub = el("div", "limite-sub");
        const e = g.limite === 0 && gasto === 0 ? { cls: "ok", txt: "✓ Nada gasto" } : estadoTexto(gasto, g.limite);
        sub.append(el("span", "", g.categorias.length > 1 ? g.categorias.join(", ") : ""));
        sub.append(el("span", "estado " + e.cls, e.txt));
        li.append(sub);
      }
      ul.append(li);
    });

    listaComTotal("parcelas", parcelas, "Nenhuma parcela neste ciclo.");
    listaComTotal("mae", mae, "Nenhuma compra para a mãe neste ciclo.");
    desenharLancamentos(ls);
  }

  function desenharLancamentos(ls) {
    const tipos = [["todos", "Todos"], ["dia", "Dia a dia"], ["parcelas", "Parcelas"], ["mae", "Mãe"]];
    const f = $("filtros");
    if (!f.childElementCount) {
      tipos.forEach(([id, nome]) => {
        const b = el("button", "chip", nome);
        b.type = "button";
        b.dataset.tipo = id;
        b.addEventListener("click", () => { filtro.tipo = id; desenhar(); });
        f.append(b);
      });
    }
    f.querySelectorAll(".chip").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.tipo === filtro.tipo)));

    const t = filtro.texto.trim().toLowerCase();
    const lista = ls.filter((l) => {
      if (filtro.tipo === "dia" && !noOrcamento(l)) return false;
      if (filtro.tipo === "parcelas" && !ehParcela(l)) return false;
      if (filtro.tipo === "mae" && !ehMae(l)) return false;
      if (t && !`${l.local} ${l.categoria} ${l.obs || ""}`.toLowerCase().includes(t)) return false;
      return true;
    }).sort((a, b) => (a.data === b.data ? 0 : a.data < b.data ? 1 : -1));

    const ul = $("lancamentos");
    ul.replaceChildren();
    if (!lista.length) { ul.append(el("li", "muted small", "Nenhum lançamento.")); return; }
    lista.forEach((l) => ul.append(linhaLista(l, true)));
    const tot = el("li", "total-linha");
    tot.append(el("span", "", `${lista.length} ${lista.length === 1 ? "lançamento" : "lançamentos"}`), el("span", "", brl.format(soma(lista))));
    ul.append(tot);
  }

  function desenharContas() {
    const ul = $("contas");
    ul.replaceChildren();
    const cs = (dados.contasFixas || []).slice().sort((a, b) => (a.dia || 99) - (b.dia || 99));
    if (!cs.length) { ul.append(el("li", "muted small", "Nenhuma conta fixa cadastrada.")); return; }
    cs.forEach((c) => {
      const li = el("li");
      const esq = el("div", "esq");
      esq.append(el("div", "local", c.conta));
      if (c.comoPaga || c.obs) esq.append(el("div", "meta", [c.comoPaga, c.obs].filter(Boolean).join(" · ")));
      li.append(esq, el("div", "dir", c.dia ? `dia ${c.dia}` : "—"));
      ul.append(li);
    });
  }

  function mostrarEstado(msg) {
    const e = $("estado");
    e.textContent = msg;
    e.classList.remove("oculto");
  }

  async function iniciar(chave) {
    try {
      dados = await Cofre.carregarPainel(chave, "data/financeiro.enc.json");
    } catch (e) {
      if (e.message === "sem-dados") mostrarEstado("Ainda não há dados publicados para este painel.");
      else mostrarEstado("Não consegui abrir os dados. Se a senha foi trocada há pouco, os dados precisam ser cifrados de novo com a chave nova.");
      return;
    }
    diaInicio = dados.cicloDiaInicio || 24;
    cicloSel = inicioDoCiclo(hoje());
    $("subtitulo").textContent = `Ciclo da fatura, do dia ${diaInicio} ao dia ${diaInicio - 1}.`;
    const g = new Date(dados.geradoEm);
    $("atualizado").textContent = `Dados da planilha atualizados em ${g.toLocaleDateString("pt-BR")} às ${g.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}.`;
    $("anterior").addEventListener("click", () => { cicloSel = somaMes(cicloSel, -1); desenhar(); });
    $("proximo").addEventListener("click", () => { cicloSel = somaMes(cicloSel, 1); desenhar(); });
    $("busca").addEventListener("input", (ev) => { filtro.texto = ev.target.value; desenhar(); });
    $("painel").classList.remove("oculto");
    desenharContas();
    desenhar();
  }

  window.Financeiro = { iniciar };
})();
