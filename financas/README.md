# Meu Caixa — controle financeiro pessoal

App de finanças pessoais em um único arquivo HTML (sem build, sem dependências).

**Versão online (recomendada):** https://claude.ai/artifact/DeUVfBgRnEJkJK7vKaUdoF
Os dados ficam salvos na nuvem, na conta Claude do dono, e sincronizam entre computador e celular. O link é privado.

## O que tem

- **Painel**: saldo em contas, receitas, despesas e sobra do mês; gráfico dos últimos 6 meses; despesas por categoria; contas a pagar (com aviso de vencida / vence logo); saldo por conta.
- **Transações**: lançar receitas e despesas, marcar como pago/recebido, compras parceladas (divide o valor) e lançamentos mensais repetidos, filtros por tipo, categoria e busca.
- **Orçamento**: limite mensal por categoria com alerta em 80% e quando estoura.
- **Metas**: valor alvo, prazo, quanto guardar por mês, botões de guardar/resgatar.
- **Ajustes**: contas (com saldo inicial), categorias, exportação para CSV (Excel / Google Planilhas).

## Arquivos

- `meu-caixa.html` — fonte publicada como Artifact no Claude (usa o armazenamento `db` do Claude).
- `index.html` — mesma página com cabeçalho HTML completo, para abrir direto no navegador ou hospedar (GitHub Pages etc.). Fora do Claude os dados ficam salvos só no navegador (localStorage).

Para regenerar o `index.html` depois de editar o `meu-caixa.html`, envolva o conteúdo com o mesmo `<!doctype html>…<body>` do topo do `index.html`.
