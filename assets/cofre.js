// Cofre: abre a chave privada com a senha e decifra os pacotes de dados.
// Tudo acontece no navegador. A senha nunca é guardada nem enviada a lugar nenhum.
// Depois de aberta, a chave privada fica só no sessionStorage desta aba
// (some ao fechar a aba ou ao tocar em "Sair").
(function () {
  "use strict";
  const enc = new TextEncoder();
  const dec = new TextDecoder();
  const SESSAO = "paineis.chave";

  const b64d = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
  const b64e = (buf) => {
    const b = new Uint8Array(buf);
    let s = "";
    for (let i = 0; i < b.length; i += 0x8000) {
      s += String.fromCharCode.apply(null, b.subarray(i, i + 0x8000));
    }
    return btoa(s);
  };

  const RSA = { name: "RSA-OAEP", hash: "SHA-256" };

  async function chaveDaSenha(senha, salt, iteracoes, usos) {
    const base = await crypto.subtle.importKey("raw", enc.encode(senha), "PBKDF2", false, ["deriveKey"]);
    return crypto.subtle.deriveKey(
      { name: "PBKDF2", hash: "SHA-256", salt, iterations: iteracoes },
      base,
      { name: "AES-GCM", length: 256 },
      false,
      usos
    );
  }

  async function carregarChaves() {
    const r = await fetch("keys.json", { cache: "no-store" });
    if (!r.ok) throw new Error("sem-chaves");
    const k = await r.json();
    if (!k || k.versao !== 1 || !k.chavePublica || !k.chavePrivada) throw new Error("sem-chaves");
    return k;
  }

  async function importarPrivada(pkcs8) {
    return crypto.subtle.importKey("pkcs8", pkcs8, RSA, false, ["decrypt"]);
  }

  // Abre a chave privada com a senha. Lança "senha-errada" se não bater.
  async function abrir(senha) {
    const chaves = await carregarChaves();
    const p = chaves.chavePrivada;
    const k = await chaveDaSenha(senha, b64d(p.salt), p.iteracoes, ["decrypt"]);
    let pkcs8;
    try {
      pkcs8 = await crypto.subtle.decrypt({ name: "AES-GCM", iv: b64d(p.iv) }, k, b64d(p.cifrado));
    } catch (e) {
      throw new Error("senha-errada");
    }
    sessionStorage.setItem(SESSAO, b64e(pkcs8));
    return importarPrivada(pkcs8);
  }

  // Chave já aberta nesta aba, ou null.
  async function chaveDaSessao() {
    const s = sessionStorage.getItem(SESSAO);
    if (!s) return null;
    try {
      return await importarPrivada(b64d(s));
    } catch (e) {
      sessionStorage.removeItem(SESSAO);
      return null;
    }
  }

  function sair() {
    sessionStorage.removeItem(SESSAO);
  }

  // Decifra um pacote gerado pelo script (RSA-OAEP embrulha uma chave AES-GCM).
  async function decifrar(privada, pacote) {
    if (!pacote || pacote.versao !== 1) throw new Error("pacote-invalido");
    const bruta = await crypto.subtle.decrypt({ name: "RSA-OAEP" }, privada, b64d(pacote.chaveEmbrulhada));
    const k = await crypto.subtle.importKey("raw", bruta, "AES-GCM", false, ["decrypt"]);
    const texto = await crypto.subtle.decrypt({ name: "AES-GCM", iv: b64d(pacote.iv) }, k, b64d(pacote.cifrado));
    return JSON.parse(dec.decode(texto));
  }

  async function carregarPainel(privada, caminho) {
    const r = await fetch(caminho, { cache: "no-store" });
    if (r.status === 404) throw new Error("sem-dados");
    if (!r.ok) throw new Error("falha-rede");
    return decifrar(privada, await r.json());
  }

  // Usado só pela página de configuração.
  async function gerarChaves(senha, iteracoes) {
    const par = await crypto.subtle.generateKey(
      { name: "RSA-OAEP", modulusLength: 3072, publicExponent: new Uint8Array([1, 0, 1]), hash: "SHA-256" },
      true,
      ["encrypt", "decrypt"]
    );
    const spki = await crypto.subtle.exportKey("spki", par.publicKey);
    const pkcs8 = await crypto.subtle.exportKey("pkcs8", par.privateKey);
    const salt = crypto.getRandomValues(new Uint8Array(16));
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const k = await chaveDaSenha(senha, salt, iteracoes, ["encrypt"]);
    const cifrado = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, k, pkcs8);
    return {
      versao: 1,
      criadoEm: new Date().toISOString(),
      algoritmo: "RSA-OAEP-3072-SHA256 + AES-256-GCM",
      chavePublica: b64e(spki),
      chavePrivada: {
        kdf: "PBKDF2-SHA256",
        iteracoes,
        salt: b64e(salt),
        iv: b64e(iv),
        cifrado: b64e(cifrado)
      }
    };
  }

  // Confere um keys.json recém-gerado: abre com a senha e testa cifrar/decifrar.
  async function testarChaves(chaves, senha) {
    const p = chaves.chavePrivada;
    const k = await chaveDaSenha(senha, b64d(p.salt), p.iteracoes, ["decrypt"]);
    const pkcs8 = await crypto.subtle.decrypt({ name: "AES-GCM", iv: b64d(p.iv) }, k, b64d(p.cifrado));
    const priv = await importarPrivada(pkcs8);
    const pub = await crypto.subtle.importKey("spki", b64d(chaves.chavePublica), RSA, false, ["encrypt"]);
    const amostra = crypto.getRandomValues(new Uint8Array(32));
    const c = await crypto.subtle.encrypt({ name: "RSA-OAEP" }, pub, amostra);
    const d = new Uint8Array(await crypto.subtle.decrypt({ name: "RSA-OAEP" }, priv, c));
    return d.every((v, i) => v === amostra[i]);
  }

  window.Cofre = { abrir, chaveDaSessao, sair, carregarChaves, carregarPainel, decifrar, gerarChaves, testarChaves };
})();
