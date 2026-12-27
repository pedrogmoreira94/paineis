# Painéis

Site estático (GitHub Pages) com painéis pessoais abertos por senha. O primeiro
painel é o **Controle Financeiro Pedro**.

O repositório é público, mas só guarda dados **cifrados**. Nenhum dado em texto
puro entra aqui, e a senha nunca sai do navegador.

## Como funciona

- `setup.html` roda no navegador: gera um par de chaves RSA-OAEP 3072, tranca a
  chave privada com a senha (PBKDF2-SHA256, 600 mil iterações, AES-256-GCM) e
  baixa `keys.json`. O arquivo tem só a chave pública e a chave privada trancada.
- `scripts/atualizar_financeiro.py` lê a planilha de gastos, monta o JSON do
  painel e cifra com a **chave pública** (chave AES-256-GCM aleatória embrulhada
  com RSA-OAEP). Quem atualiza os dados não precisa saber a senha.
- Nas páginas, a senha destranca a chave privada no navegador, que decifra os
  dados. A chave aberta fica só no `sessionStorage` da aba (some ao fechar a aba
  ou ao tocar em Sair). A senha não é guardada.

Limite conhecido: quem baixar `keys.json` pode tentar adivinhar a senha offline,
sem limite de tentativas. Por isso a senha precisa ser longa (uma frase de 4 a 5
palavras sem relação entre si).

## Arquivos

| Caminho | O que é |
|---|---|
| `index.html` | Página inicial com os cards dos painéis |
| `setup.html` | Configuração da senha (gera `keys.json`) |
| `financeiro.html`, `assets/financeiro.js` | Painel Controle Financeiro Pedro |
| `assets/cofre.js` | Criptografia (WebCrypto) e sessão |
| `assets/login.js` | Tela de senha usada por todas as páginas |
| `assets/paineis.js` | Lista de painéis da página inicial |
| `keys.json` | Chave pública + chave privada trancada pela senha |
| `data/*.enc.json` | Dados cifrados de cada painel |
| `scripts/atualizar_financeiro.py` | Gera `data/financeiro.enc.json` a partir da planilha |

## Atualizar o painel financeiro

```bash
pip install openpyxl cryptography
python3 scripts/atualizar_financeiro.py --planilha /mnt/project-files/financas/controle-de-gastos.xlsx
git add data/financeiro.enc.json
git commit -m "Atualiza dados do painel financeiro"
git push
```

O script se recusa a rodar sem `keys.json` e nunca grava JSON aberto dentro do
repositório. Para conferir o conteúdo antes de cifrar, use
`--somente-json /tmp/financeiro.plain.json` (fora do repositório).

O que o painel lê da planilha:

- Aba **Lançamentos**: Data, Local, Valor, Forma, Categoria, Observação, Para quem.
  Observação com "Parcela" conta como parcela; "Para quem" = Mãe vai para a seção
  da mãe. O orçamento do mês soma as compras do Pedro sem parcelas (como a coluna
  D do Resumo).
- Aba **Resumo**: início do ciclo em B2 (dia 24) e limites em A11:E20. Uma
  categoria com "conta em Outros" no limite entra no grupo Outros.
- Aba **Contas fixas**: nome, dia de vencimento e forma de pagamento.

## Trocar a senha

1. Abra `setup.html`, crie a nova senha e envie o novo `keys.json`.
2. Rode o script de novo para cifrar os dados com a chave nova.

Se a senha for esquecida, é o mesmo processo: os dados vêm da planilha, então
nada se perde.

## Novo painel

1. Copie `financeiro.html` e crie `assets/<nome>.js` com o desenho do painel.
2. Crie um script que gere `data/<nome>.enc.json` com a mesma função `cifrar`.
3. Acrescente o painel em `assets/paineis.js`.
