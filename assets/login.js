// Tela de senha compartilhada por todas as páginas.
// Uso: Login.exigir(async (chavePrivada) => { ...mostrar a página... })
(function () {
  "use strict";

  function el(html) {
    const t = document.createElement("template");
    t.innerHTML = html.trim();
    return t.content.firstElementChild;
  }

  async function exigir(aoAbrir) {
    const conteudo = document.getElementById("conteudo");
    const caixa = document.getElementById("login");

    const sessao = await Cofre.chaveDaSessao();
    if (sessao) {
      caixa.classList.add("oculto");
      conteudo.classList.remove("oculto");
      return aoAbrir(sessao);
    }

    try {
      await Cofre.carregarChaves();
    } catch (e) {
      caixa.replaceChildren(el(`
        <div class="card login aviso">
          <h1>Painéis</h1>
          <p>O site ainda não tem senha configurada.</p>
          <p class="muted small">Abra a <a href="setup.html">página de configuração</a>, escolha a senha e envie o arquivo <code>keys.json</code> ao repositório.</p>
        </div>`));
      return;
    }

    const form = el(`
      <div class="card login">
        <h1>Painéis</h1>
        <p class="muted">Digite a senha para abrir.</p>
        <form autocomplete="on">
          <input type="text" name="username" value="paineis" autocomplete="username" hidden>
          <input type="password" id="senha" autocomplete="current-password" placeholder="Senha" required>
          <button type="submit">Abrir</button>
          <div class="erro" role="alert"></div>
        </form>
      </div>`);
    caixa.replaceChildren(form);
    const f = form.querySelector("form");
    const campo = form.querySelector("#senha");
    const erro = form.querySelector(".erro");
    const botao = form.querySelector("button");
    campo.focus();

    f.addEventListener("submit", async (ev) => {
      ev.preventDefault();
      erro.textContent = "";
      botao.disabled = true;
      botao.textContent = "Abrindo…";
      try {
        const chave = await Cofre.abrir(campo.value);
        campo.value = "";
        caixa.classList.add("oculto");
        conteudo.classList.remove("oculto");
        await aoAbrir(chave);
      } catch (e) {
        erro.textContent = e.message === "senha-errada" ? "Senha incorreta." : "Não consegui abrir. Tente de novo.";
        botao.disabled = false;
        botao.textContent = "Abrir";
        campo.select();
      }
    });
  }

  function ligarSair() {
    document.querySelectorAll("[data-sair]").forEach((b) =>
      b.addEventListener("click", () => {
        Cofre.sair();
        location.href = "index.html";
      })
    );
  }

  window.Login = { exigir, ligarSair };
})();
