# ANALISE DO PROJETO — BAHIA STRIKE

Documento exigido antes da FASE 1. Registra o que foi analisado, as
contradicoes encontradas na especificacao e as decisoes tomadas para resolve-las.

---

## 1. ANALISE DO PROJETO

O pedido e coerente e viavel, mas tem um centro de gravidade claro:
**o multiplayer autoritativo**. Graficos, mapa, audio e armas sao periferia; se
o multiplayer nao estiver certo, nada mais importa. A especificacao ja diz isso
na secao 50, e o projeto inteiro foi organizado em volta disso.

O ponto mais dificil nao e "sincronizar dois jogadores". E conciliar tres
exigencias que se contradizem na pratica:

1. **o servidor decide tudo** (secao 12);
2. **o jogo tem que responder na hora** ao apertar W (secao 5);
3. **tem que funcionar com 200ms de ping** (secao 27).

Servidor autoritativo puro, sem predicao, da 200ms de atraso em cada passo —
injogavel. Predicao sem reconciliacao faz cliente e servidor divergirem.
A unica saida honesta e a combinacao classica: **predicao no cliente +
reconciliacao + interpolacao do adversario + compensacao de lag no servidor**.
Isso foi decidido antes da primeira linha de codigo porque contamina a
arquitetura inteira — nao da para "adicionar depois".

Consequencia direta: **a fisica de movimento precisa ser o mesmo codigo nos dois
lados**. Dai o pacote `shared/`.

## 2. POSSIVEIS FALHAS ANTECIPADAS

| Risco | Por que aconteceria | Como foi tratado |
|---|---|---|
| Cliente e servidor calculando movimento diferente | duas implementacoes da mesma fisica divergem sempre | uma funcao so, em `shared/movement.ts`, chamada pelos dois |
| Jogador com ping alto nunca acerta | ele atira onde viu, o alvo ja saiu | compensacao de lag com rebobinagem limitada a 250ms |
| Tremor/rubber-band na tela | correcao seca a cada snapshot | erro pequeno vira offset visual que decai; erro grande (respawn) e assumido na hora |
| Speed hack trivial | cliente manda `dt` inflado ou muitos comandos | `dt` clampado + orcamento de tempo simulado (1.15x do tempo real) |
| Round contado duas vezes | morte + timeout + desconexao no mesmo tick | um unico caminho de encerramento com guarda de fase |
| "Quem atirou primeiro" em morte simultanea | ordem de processamento decide arbitrariamente | quem estava vivo no inicio do tick pode atirar; empate e resultado legitimo |
| Jogador fantasma na sala | desconexao sem limpeza | janela de reconexao + expiracao explicita + W.O. |
| Tiro atravessando parede | efeito visual desacoplado do raycast | o raycast do servidor para na primeira parede; o cliente so desenha o que o servidor devolveu |
| Mapa com spawn injusto | geometria desenhada "no olho" | mapa gerado por simetria rotacional de 180 graus, com teste automatico |
| Personagem andando com a janela minimizada | tecla presa sem foco | perder foco/pointer lock zera todas as teclas |

## 3. CONTRADICOES ENCONTRADAS NA ESPECIFICACAO

Encontradas antes de implementar, com a decisao tomada:

1. **Armas no MVP.** A secao 16 pede pistola + rifle + escopeta; a secao 49 diz
   "uma arma" no MVP e as outras depois.
   **Decisao:** o sistema de tiro e unico e orientado a dados — tres armas
   custam praticamente o mesmo que uma. As tres entram, mas o criterio da secao
   50 vale: tiro funcionando vem antes de variedade.

2. **Codigo da sala.** A secao 24 usa `BAH123` como exemplo. Um alfabeto com
   `0/O` e `1/I` e ruim para ditar por telefone.
   **Decisao:** a **geracao** evita caracteres ambiguos; a **validacao** aceita
   qualquer alfanumerico. Assim `BAH123` continua um codigo valido e o jogador
   recebe "essa sala nao existe" em vez de "codigo invalido" — que o faria
   conferir a digitacao a toa. *(Esta contradicao foi pega por um teste que
   falhou, nao por leitura.)*

3. **Sprint.** A secao 14 pede Shift para correr, mas nao diz se vale em
   qualquer direcao. Correr de re seria um exploit de peek.
   **Decisao:** sprint so com W, sem S.

4. **Recarga durante troca de arma.** A secao 10 pergunta o que acontece, sem
   definir.
   **Decisao:** trocar de arma **cancela** a recarga, e existe tempo de saque de
   250ms. Regra unica, aplicada no servidor.

5. **Empate no round.** A secao 46 pergunta se morte simultanea e empate, sem
   responder.
   **Decisao:** empate, ninguem pontua, o contador de rounds avanca. Existe
   teto de 15 rounds para a partida nao ficar infinita.

6. **Valores nao especificados.** Vida (100) e colete (50) nao aparecem na
   especificacao; a HUD exige colete (secao 23).
   **Decisao:** 100 + 50, com o colete absorvendo metade do dano ate zerar —
   150 de dano bruto para matar. As armas foram balanceadas a partir disso.

7. **Rounds para vencer.** Citado como 5 em dois lugares, sem conflito real.
   **Decisao:** 5, em `GAME.ROUNDS_TO_WIN`, usado por cliente, servidor e HUD.

## 4. DECISOES TECNICAS

| Decisao | Alternativa descartada | Motivo |
|---|---|---|
| Socket.IO | `ws` puro | reconexao, salas e fallback prontos; o custo em 1v1 e irrelevante |
| Tick de 60Hz, snapshot de 20Hz | snapshot a 60Hz | 3x menos banda sem perda perceptivel, ja que ha interpolacao |
| Tiro dentro do `InputCommand` | evento separado de tiro | garante que o disparo acontece na mira e no instante exatos do comando |
| Colisao por AABB | capsula/malha | deterministico, barato e simples de auditar; suficiente para o estilo |
| Mapa como dado compartilhado | mapa no cliente, colisao no servidor | impossivel existir parede que se ve mas nao bloqueia |
| Dispersao decidida no servidor | dispersao no cliente | tira do cliente a chance de zerar o spread |
| Audio sintetizado | arquivos de som | licenca resolvida, download zero, timbre proprio |
| Separacao de jogadores so no servidor | prever no cliente | o cliente ve o adversario 110ms atrasado; prever contra isso geraria rubber-band constante |

## 5. ARQUITETURA

```
/shared   contratos + regras que os dois lados precisam concordar
/server   autoridade: salas, simulacao, combate, rounds
/client   entrada, predicao, renderizacao, som, HUD
```

Regra que organiza tudo: **se cliente e servidor precisam concordar sobre algo,
esse algo mora em `shared/`.** Movimento, colisao, hitbox, dano, armas, mapa e
constantes estao la. Nada e duplicado.

## 6. PLANO DO MVP

Fases 1-4 (contratos, servidor, salas, dois jogadores conectados) -> 5-8 (mapa,
camera, movimentacao, sincronizacao) -> 9-14 (arma, tiro, dano, morte, rounds,
placar) -> 15-17 (mapa detalhado, audio, polimento) -> 18-20 (performance,
seguranca, deploy).

Criterio de pronto (secao 63): dois computadores diferentes criam sala, entram,
se movem, atiram, tomam dano, morrem, terminam o round, veem o placar atualizar
e podem jogar de novo. **Verificado** — ver `AUDITORIA.md`.

## 7. PLANO DE AUDITORIA

Tres camadas, porque cada uma pega um tipo diferente de erro:

1. **Testes de unidade** (`shared`): fisica, colisao, dano, hitbox, simetria do
   mapa, sanitizacao. Pegam erro de regra.
2. **Testes da maquina de estados** (`Room` com emissor falso e relogio
   controlado): rounds, empate, desconexao, reconexao, trapaca. Pegam erro de
   fluxo e de concorrencia.
3. **Teste de ponta a ponta em navegador real** (dois Chromium, servidor real):
   pegam o que os outros dois nao pegam — caminho de arquivo errado, API do
   navegador usada errado, arma deformada na tela, mensagem que some antes de
   ser lida.

A terceira camada encontrou **5 bugs** que compilavam, passavam nos testes e
mesmo assim quebravam o jogo. Estao registrados em `AUDITORIA.md`.

## 8. RISCOS PRINCIPAIS

1. **Aimbot e impossivel de impedir** com esta arquitetura (a mira vem do
   cliente por definicao). Aceito e documentado.
2. **Estado em memoria**: reiniciar o servidor derruba as partidas.
3. **Hospedagem serverless nao serve** — restringe as opcoes de deploy.
4. **Balanceamento do mapa foi verificado por construcao e analise**, nao por
   playtest com volume de jogadores.
5. **Compensacao de lag e sempre um compromisso**: quem se esconde pode levar
   tiro "atras da parede" na propria tela. O teto de 250ms limita o quanto.
