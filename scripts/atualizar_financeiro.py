#!/usr/bin/env python3
"""Gera data/financeiro.enc.json a partir da planilha de gastos.

Lê a planilha, monta o JSON do painel e cifra com a chave pública de keys.json
(RSA-OAEP-3072/SHA-256 embrulhando uma chave AES-256-GCM aleatória).
Nada em texto puro é gravado no repositório.

Uso:
  python3 scripts/atualizar_financeiro.py --planilha CAMINHO.xlsx [--repo .]
  python3 scripts/atualizar_financeiro.py --planilha CAMINHO.xlsx --somente-json SAIDA.plain.json
      (gera o JSON aberto só para conferência, fora do repositório; não cifra)

Requer: openpyxl, cryptography.
"""
import argparse
import base64
import datetime as dt
import json
import os
import re
import sys

import openpyxl
from cryptography.hazmat.primitives import hashes, serialization
from cryptography.hazmat.primitives.asymmetric import padding
from cryptography.hazmat.primitives.ciphers.aead import AESGCM

ABA_LANC = "Lançamentos"
ABA_RESUMO = "Resumo"
ABA_CONTAS = "Contas fixas"


def _txt(v):
    if v is None:
        return ""
    return str(v).strip()


def _data(v):
    if isinstance(v, dt.datetime):
        return v.date().isoformat()
    if isinstance(v, dt.date):
        return v.isoformat()
    return None


def ler_planilha(caminho):
    wb = openpyxl.load_workbook(caminho, data_only=False)

    # Lançamentos: Data, Local, Valor, Forma, Categoria, Observação, Para quem
    ws = wb[ABA_LANC]
    cab = [_txt(c.value).lower() for c in ws[1]]
    esperado = ["data", "local", "valor", "forma", "categoria", "observa", "para quem"]
    for i, e in enumerate(esperado):
        if i >= len(cab) or not cab[i].startswith(e):
            raise SystemExit(f"Cabeçalho inesperado em {ABA_LANC}: coluna {i + 1} = {cab[i] if i < len(cab) else '?'}")
    lancamentos, ignorados = [], 0
    for r in ws.iter_rows(min_row=2, values_only=True):
        if r[0] is None and r[1] is None and r[2] is None:
            continue
        d = _data(r[0])
        if d is None or not isinstance(r[2], (int, float)):
            ignorados += 1
            continue
        lancamentos.append({
            "data": d,
            "local": _txt(r[1]),
            "valor": round(float(r[2]), 2),
            "forma": _txt(r[3]),
            "categoria": _txt(r[4]) or "Outros",
            "obs": _txt(r[5]),
            "para": _txt(r[6]) or "Eu",
        })
    lancamentos.sort(key=lambda l: l["data"])

    # Resumo: início do ciclo em B2; categorias em A11:A20 com limites em E.
    wr = wb[ABA_RESUMO]
    inicio = _data(wr["B2"].value)
    dia_inicio = int(inicio[8:10]) if inicio else 24
    grupos, ordem, categorias = {}, [], []
    for linha in range(11, 40):
        cat = _txt(wr[f"A{linha}"].value)
        if not cat or cat.lower() == "total":
            break
        categorias.append(cat)
        lim = wr[f"E{linha}"].value
        m = re.match(r"conta em (.+)", _txt(lim), re.I)
        grupo = m.group(1).strip() if m else cat
        if grupo not in grupos:
            grupos[grupo] = {"grupo": grupo, "categorias": [], "limite": None}
            ordem.append(grupo)
        grupos[grupo]["categorias"].append(cat)
        if isinstance(lim, (int, float)):
            grupos[grupo]["limite"] = round(float(lim), 2)
    limites = [grupos[g] for g in ordem]

    # Contas fixas: só nome, dia, forma e observação (valores médios em branco hoje).
    contas = []
    if ABA_CONTAS in wb.sheetnames:
        wc = wb[ABA_CONTAS]
        for r in wc.iter_rows(min_row=2, values_only=True):
            nome = _txt(r[0])
            if not nome or nome.lower().startswith("total") or len(nome) > 60:
                continue
            contas.append({
                "conta": nome,
                "dia": int(r[1]) if isinstance(r[1], (int, float)) else None,
                "comoPaga": _txt(r[2]),
                "obs": _txt(r[4]) if len(r) > 4 else "",
            })

    dados = {
        "versao": 1,
        "geradoEm": dt.datetime.now(dt.timezone.utc).isoformat(timespec="seconds"),
        "cicloDiaInicio": dia_inicio,
        "cicloAtualInicio": inicio,
        "categorias": categorias,
        "limites": limites,
        "lancamentos": lancamentos,
        "contasFixas": contas,
    }
    return dados, ignorados


def cifrar(dados, chave_publica_b64):
    pub = serialization.load_der_public_key(base64.b64decode(chave_publica_b64))
    chave = AESGCM.generate_key(bit_length=256)
    iv = os.urandom(12)
    texto = json.dumps(dados, ensure_ascii=False, separators=(",", ":")).encode("utf-8")
    cifrado = AESGCM(chave).encrypt(iv, texto, None)
    embrulhada = pub.encrypt(
        chave,
        padding.OAEP(mgf=padding.MGF1(algorithm=hashes.SHA256()), algorithm=hashes.SHA256(), label=None),
    )
    b = lambda x: base64.b64encode(x).decode("ascii")
    return {"versao": 1, "chaveEmbrulhada": b(embrulhada), "iv": b(iv), "cifrado": b(cifrado)}


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--planilha", required=True)
    ap.add_argument("--repo", default=os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
    ap.add_argument("--keys", help="keys.json a usar (padrão: <repo>/keys.json)")
    ap.add_argument("--somente-json", metavar="SAIDA", help="grava o JSON aberto (fora do repositório) e não cifra")
    a = ap.parse_args()

    dados, ignorados = ler_planilha(a.planilha)
    resumo = f"{len(dados['lancamentos'])} lançamentos, {len(dados['limites'])} grupos de limite, {len(dados['contasFixas'])} contas fixas"
    if ignorados:
        resumo += f", {ignorados} linhas ignoradas (sem data ou valor)"

    repo = os.path.abspath(a.repo)
    if a.somente_json:
        saida = os.path.abspath(a.somente_json)
        if saida.startswith(repo + os.sep):
            raise SystemExit("Recusei: o JSON aberto não pode ficar dentro do repositório.")
        with open(saida, "w", encoding="utf-8") as f:
            json.dump(dados, f, ensure_ascii=False, indent=2)
        print(f"JSON aberto em {saida}: {resumo}")
        return

    keys = a.keys or os.path.join(repo, "keys.json")
    if not os.path.exists(keys):
        raise SystemExit("keys.json não encontrado: configure a senha em setup.html antes de cifrar dados.")
    with open(keys, encoding="utf-8") as f:
        k = json.load(f)
    if k.get("versao") != 1 or not k.get("chavePublica"):
        raise SystemExit("keys.json inválido.")

    pacote = cifrar(dados, k["chavePublica"])
    destino = os.path.join(repo, "data", "financeiro.enc.json")
    os.makedirs(os.path.dirname(destino), exist_ok=True)
    with open(destino, "w", encoding="utf-8") as f:
        json.dump(pacote, f)
        f.write("\n")
    print(f"Cifrado em {destino}: {resumo}")


if __name__ == "__main__":
    sys.exit(main())
