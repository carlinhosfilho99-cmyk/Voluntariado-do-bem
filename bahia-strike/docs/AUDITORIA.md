# AUDITORIA — BAHIA STRIKE

Registro do que foi testado, do que quebrou e do que continua em aberto.
Nada aqui e marcado como pronto por "o codigo foi escrito".

---

## 1. BUGS ENCONTRADOS E CORRIGIDOS

Todos foram encontrados **executando** o jogo ou os testes, nao lendo o codigo.

### BUG-01 — Codigo de sala do exemplo era rejeitado
- **Como apareceu:** teste de sanitizacao falhou com `BAH123`.
- **Causa:** o alfabeto sem caracteres ambiguos (sem `0/O`, `1/I`) era usado
  tambem na validacao de entrada.
- **Impacto:** quem digitasse o codigo do exemplo da especificacao levaria
  "codigo invalido".
- **Correcao:** rigoroso na geracao, tolerante na validacao.
- **Reteste:** `codigo de sala so aceita o formato BAHxxx` — PASSOU.

### BUG-02 — Compensacao de lag rebobinava alem do teleporte
- **Como apareceu:** 7 testes de combate falharam ao mesmo tempo.
- **Causa:** o historico de posicoes nao era limpo ao teleportar o jogador.
- **Impacto real:** logo apos o respawn, o jogador poderia levar tiro na
  posicao do **round anterior**.
- **Correcao:** `resetHistory()` obrigatorio em todo teleporte; `respawn()` o
  chama.
- **Reteste:** suite de combate inteira — PASSOU.

### BUG-03 — O jogo nao abria
- **Como apareceu:** `curl /` devolveu **404** com o servidor no ar.
- **Causa:** caminho relativo errado para `client/dist` (um nivel a mais).
- **Impacto:** o jogo simplesmente nao existia em producao. Nenhum teste de
  unidade pegaria isso.
- **Correcao:** procura em varios caminhos, respeita `CLIENT_DIST` e **avisa no
  log** quando nao encontra, em vez de devolver 404 silencioso.
- **Reteste:** `/` e `/join/BAH123` respondem 200 — PASSOU.

### BUG-04 — Travamento a cada quadro ao comecar a jogar
- **Como apareceu:** `PAGEERROR e.set is not a function`, repetido, no momento
  em que o mouse travava.
- **Causa:** `camera.getWorldDirection()` recebeu um objeto simples onde o
  Three.js espera um `Vector3`. O `as any` escondeu isso do compilador.
- **Impacto:** o loop de renderizacao lancava excecao todo quadro assim que o
  audio ligava — ou seja, **sempre que alguem comecasse a jogar**.
- **Correcao:** o modulo de audio deixou de depender do Three.js; recebe
  posicao e direcao ja calculadas.
- **Reteste:** partida completa sem nenhum erro de console — PASSOU.

### BUG-05 — Arma em primeira pessoa deformada
- **Como apareceu:** captura de tela da partida.
- **Causa:** a arma era filha da camera do mundo (FOV 78). A 40cm do olho, isso
  deforma e infla o modelo.
- **Impacto:** visual ruim e a arma atravessava parede em cantos apertados.
- **Correcao:** passe de renderizacao proprio, cena e camera separadas com
  FOV 50 e `clearDepth`.
- **Reteste:** captura de tela — resolvido.

### BUG-06 — Camera lenta em PC fraco
- **Como apareceu:** rodando em renderizacao por software, a 5 FPS.
- **Causa:** teto de 5 passos de input por quadro, desalinhado do teto de 250ms
  de delta de quadro.
- **Impacto:** abaixo de ~12 FPS o jogador simulava menos tempo do que o
  relogio real — andava em camera lenta sem entender por que.
- **Correcao:** teto de 15 passos, alinhado ao teto de delta.
- **Reteste:** jogador andou 7.6m em 2.5s a 5 FPS — PASSOU.

### BUG-07 — "ELIMINADO" sumia antes de ser lido
- **Como apareceu:** o teste de morte procurou a mensagem e achou
  "ROUND PERDIDO" no lugar.
- **Causa:** morte e fim de round chegam no mesmo tick; o segundo banner
  sobrescrevia o primeiro no mesmo quadro.
- **Impacto:** o jogador morria sem receber o feedback de que morreu.
- **Correcao:** o banner de fim de round espera 1.3s quando o jogador local
  morreu.
- **Reteste:** `B viu a mensagem ELIMINADO antes do fim do round` — PASSOU.

### BUG-08 — Jogadores se atravessavam
- **Como apareceu:** inspecao das trajetorias no teste de dois navegadores.
- **Causa:** a colisao so considerava a geometria do mapa.
- **Impacto:** dois jogadores podiam ocupar o mesmo espaco.
- **Correcao:** separacao no servidor, com protecao para nao empurrar ninguem
  para dentro de parede. Nao e prevista no cliente, de proposito (ver
  `ANALISE.md`, secao 4).
- **Reteste:** 3 testes novos — PASSARAM.

### BUG-09 — Trocar de arma nao funcionava (condicao de corrida)
- **Como apareceu:** o teste de navegador passou uma vez e **falhou na
  reexecucao seguinte**. So apareceu porque a suite foi rodada de novo.
- **Causa:** o cliente aceitava a arma vinda de qualquer snapshot. Um snapshot
  gerado ANTES de o servidor processar o comando de troca reinstalava a arma
  antiga e ainda sobrescrevia a escolha do jogador no gerenciador de input.
- **Impacto:** com ping alto, apertar 1/2/3 simplesmente nao fazia nada, de
  forma intermitente — o tipo de bug que o jogador culpa o proprio teclado.
- **Correcao:** mesma reconciliacao ja usada na municao — a arma do servidor so
  e aceita depois que ele confirma o `seq` em que a troca foi pedida.
- **Reteste:** 3 execucoes seguidas do roteiro de navegador — PASSARAM todas.

### BUG-10 — Placar de abates creditava morte que ninguem causou
- **Como apareceu:** revisao do tratamento de `killerId` nulo.
- **Causa:** em 1v1 o codigo assumia "se a vitima nao sou eu, o abate e meu".
- **Impacto:** se o adversario morresse por queda, a tela anunciaria um abate
  que nao aconteceu.
- **Correcao:** a mensagem usa `killerId`; sem abatedor, mostra "fulano caiu".

---

## 2. MATRIZ DE TESTES

`U` = unidade · `E` = maquina de estados · `N` = navegador real (2 clientes)

### Movimentacao e camera

| Teste | Resultado esperado | Status | |
|---|---|---|---|
| W / S / A / D | anda na direcao certa | PASSOU | U |
| Movimento relativo ao yaw | girar 90 graus troca o eixo | PASSOU | U |
| Diagonal (W+D) | **nao** e mais rapida que reto | PASSOU | U |
| Sprint | converge para 7.6 m/s; nao vale de re | PASSOU | U |
| 60 FPS vs 20 FPS | mesma distancia percorrida | PASSOU | U |
| Andar contra parede | para, nao atravessa | PASSOU | U |
| Sair do mapa (4 bordas) | bloqueado nas quatro | PASSOU | U |
| Cair do mundo | impossivel; ha rede de seguranca | PASSOU | U+E |
| Pular | sobe e volta; sem pulo duplo | PASSOU | U |
| Segurar espaco | **nao** gera voo | PASSOU | U |
| Escadaria da ladeira | sobe ao terraco | PASSOU | U |
| Escalar predio de 7m | impossivel | PASSOU | U |
| Subir no telhado do coreto | impossivel | PASSOU | U |
| Andar durante o countdown | bloqueado | PASSOU | E |
| Andar depois de morto | bloqueado | PASSOU | E |
| Andar no fim da partida | bloqueado | PASSOU | E |
| Tecla presa sem foco | zerada ao perder foco/pointer lock | PASSOU | N |
| W move de verdade | andou 7.6m | PASSOU | N |

### Tiro, dano e morte

| Teste | Resultado esperado | Status | |
|---|---|---|---|
| Hitbox cabeca/tronco/pernas | regiao certa por altura | PASSOU | U |
| Acima da cabeca / abaixo dos pes | nao acerta | PASSOU | U |
| Cabeca mais estreita que o tronco | 0.35m fora do eixo erra | PASSOU | U |
| Tiro contra parede | bloqueado, sem wallbang | PASSOU | U+E |
| Colete | absorve metade; excedente machuca | PASSOU | U |
| Letalidade do rifle | 5 no tronco / 2 na cabeca | PASSOU | U |
| Falloff | cai com a distancia, nunca zera | PASSOU | U |
| Municao | cada tiro consome 1 | PASSOU | E+N |
| Pente vazio | nao sai tiro | PASSOU | E |
| Atirar durante a recarga | bloqueado | PASSOU | E |
| Recarga | dura o tempo da arma e debita reserva | PASSOU | E+N |
| Recarregar cheio / sem reserva | nao faz nada | PASSOU | E |
| Troca de arma | cancela recarga + tempo de saque | PASSOU | E+N |
| Troca de arma com ping alto | **nao** e desfeita por snapshot antigo | PASSOU | N |
| Pistola semiautomatica | 1 tiro por clique | PASSOU | E |
| Atirar durante o countdown | bloqueado, sem gastar municao | PASSOU | E |
| Atirar depois de morto | bloqueado | PASSOU | E |
| **Matar pela rede** | headshot, vida 100 -> 0 | PASSOU | N |

### Rounds, placar e partida

| Teste | Resultado esperado | Status | |
|---|---|---|---|
| Dois conectados | countdown -> PLAYING | PASSOU | E+N |
| Sozinho na sala | partida **nao** comeca | PASSOU | E+N |
| Morte encerra o round | vencedor pontua | PASSOU | E |
| Morte simultanea | empate, ninguem pontua | PASSOU | E |
| Round encerrando duas vezes | impossivel (guarda de fase) | PASSOU | E |
| Novo round | vida, colete, municao e posicao restauradas | PASSOU | E |
| Spawns | alternam a cada round | PASSOU | E |
| 5 rounds | partida termina com vencedor | PASSOU | E |
| Revanche | exige os **dois** | PASSOU | E |
| **Placar nos dois clientes** | mesmo valor nas duas telas | PASSOU | N |
| Banner ELIMINADO -> ROUND PERDIDO | um depois do outro | PASSOU | N |

### Sala, rede e desconexao

| Teste | Resultado esperado | Status | |
|---|---|---|---|
| Criar sala | codigo `BAHxxx` + link de convite | PASSOU | E+N |
| Entrar pelo link | codigo ja preenchido | PASSOU | N |
| Codigo inexistente | "essa sala nao existe" | PASSOU | E+N |
| Codigo invalido | "codigo invalido" | PASSOU | E+N |
| Nome vazio | mensagem clara | PASSOU | N |
| Terceiro jogador | "a sala ja esta cheia" | PASSOU | N |
| Fechar a aba | adversario avisado; round entregue | PASSOU | E+N |
| Reconexao por token | volta com placar e round corretos | PASSOU | E+N |
| Tempo de reconexao esgotado | W.O., sem slot fantasma | PASSOU | E |
| Mesma sessao em outra aba | a aba antiga perde o controle | PASSOU | E |
| Sala vazia | destruida depois do TTL | PASSOU | E |
| Mensagens malformadas | servidor ignora e nao cai | PASSOU | E+N |
| `/health` | responde 200 | PASSOU | E |
| Movimento visto pelo outro | chega pelo snapshot | PASSOU | E+N |

### Seguranca

| Tentativa de trapaca | Resultado | Status | |
|---|---|---|---|
| Reenviar pacote (replay) | ignorado; sem tiro ou passo extra | PASSOU | E |
| Inflar comandos (speed hack) | limitado pelo orcamento de tempo | PASSOU | E |
| Flood de pacotes | barrado | PASSOU | E |
| `dt` gigante / NaN / infinito | descartado na entrada | PASSOU | U |
| Pitch impossivel | travado no limite | PASSOU | U |
| Arma inexistente | cai para o slot 0 | PASSOU | U |
| Pacote com 5000 comandos | truncado em 30 | PASSOU | U |
| Declarar vida/placar/vitoria | **nao existe** mensagem para isso | POR DESENHO | — |
| Ler a vida do adversario | so o alvo recebe o valor exato | PASSOU | E |
| Rebobinagem excessiva | teto de 250ms | PASSOU | E |

### Compensacao de lag

| Teste | Resultado esperado | Status | |
|---|---|---|---|
| Ping 200ms | acerta onde viu o alvo | PASSOU | E |
| Alem do teto de rebobinagem | **nao** acerta fantasma antigo | PASSOU | E |
| Erro de predicao em jogo | `0.000 m` medido no F3 | PASSOU | N |

**Total: 67 testes automatizados + 3 roteiros de navegador. Todos passando.**

> Observacao de metodo: o BUG-09 so apareceu na **reexecucao** de um teste que
> ja tinha passado. Condicao de corrida nao se prova com uma execucao boa —
> os roteiros de navegador foram rodados repetidamente de proposito.

---

## 3. AUDITORIA DE LEVEL DESIGN — CENTRO ANTIGO

| Pergunta | Resposta |
|---|---|
| Algum spawn tem vantagem? | Nao. A geometria solida e simetrica por rotacao de 180 graus, **verificado por teste automatico**, e os spawns alternam a cada round. |
| Os spawns se enxergam? | Nao. Testado com raycast: ha casario no caminho. |
| Linha de visao longa demais? | A rua perimetral tinha 52m retos. Quebrada com barraca de feira e caixote deslocado (espelhados). |
| Alguem fica escondido para sempre? | O round tem tempo maximo (100s); estourando, ninguem pontua. |
| Da para ficar preso? | Postes e palmeiras **nao** colidem, justamente para nao prender ninguem. Ha `unstick()` como rede de seguranca. |
| Alguma area inalcancavel indevidamente? | Testado: telhado do coreto e predios de 7m sao inacessiveis (pulo alcanca 1.11m). |
| Rota inutil? | Tres rotas do spawn ao centro: rua perimetral, beco entre casaroes e corredor central. |
| O terraco e forte demais? | Da altura mas expoe a silhueta e tem uma entrada so (a escadaria). Existe um por lado. |
| Favorece uma arma? | Praca aberta favorece o rifle; beco e escadaria favorecem a escopeta. |
| Espaco demais / de menos? | ~64x52m. Encontro acontece em ~12s correndo desde o spawn. |

---

## 4. AUDITORIA DE UX ("jogador que nao programa")

| Pergunta | Situacao |
|---|---|
| E obvio onde clicar? | Um botao grande **CRIAR PARTIDA** e um campo para entrar com codigo. |
| E facil copiar o link? | Botao **COPIAR LINK DE CONVITE**; se o navegador bloquear, o link aparece na tela para copiar a mao. |
| Da para ver quando o amigo entrou? | Os dois slots do lobby preenchem e mudam de cor. |
| Da para saber quando a partida comecou? | Countdown 3-2-1 com som, depois "VAI!". |
| Da para saber quem ganhou? | Banner por round, tela de VITORIA/DERROTA no fim. |
| Da para aprender a jogar? | Tela **COMO JOGAR** com controles, armas e dicas do mapa. |
| Erro vira tela branca? | Nao. Todo erro vira mensagem em portugues. |
| Preciso saber o que e WebSocket? | Nao. O link basta. |

---

## 5. AUDITORIA DE PERFORMANCE

- **Mapa:** 1 draw call para toda a geometria estatica (malha unica com cor por
  vertice). Enfeites em uma segunda malha, desligavel na qualidade Baixa.
- **Efeitos:** pool fixo de rastros e particulas — nada e alocado durante o
  tiroteio.
- **Colisao:** grade espacial 2D; ~6 caixas testadas por passo em vez de ~90.
- **Rede:** ~20 snapshots/s com 2 jogadores; input a 30 pacotes/s com 4
  comandos de redundancia.
- **Bundle:** 590 KB (157 KB comprimido), quase tudo Three.js.
- **Qualidade:** Baixa (sem sombra/enfeite), Media (sombra 1024), Alta (2048).
- **Medido:** ~5 FPS em renderizacao por software (SwiftShader, sem GPU). Nao e
  medida de PC real, mas provou que o jogo continua **jogavel e correto** em
  condicao extrema — inclusive revelou o BUG-06.

---

## 6. RISCOS QUE PERMANECEM

| Risco | Gravidade | Situacao |
|---|---|---|
| Aimbot / remocao de recoil | Alta | **Aceito.** Inerente a FPS: a mira vem do cliente. Dispersao no servidor limita o ganho. |
| Salas em memoria | Media | Reiniciar derruba partidas. Documentado. |
| Uma instancia so | Media | Escalar exigiria estado compartilhado. |
| Balanceamento sem playtest | Media | Simetria garante justica entre os lados; **ritmo e diversao** so playtest revela. |
| Compensacao de lag incomoda quem se esconde | Baixa | Inerente. Teto de 250ms. |
| Erro de predicao em queda longa | Baixa | Nao observado (correcao medida: 0.000m). |

---

## 7. CRITERIO DE CONCLUSAO (secao 63 da especificacao)

Verificado com **dois navegadores independentes**, servidor real, sem atalho:

| Exigencia | Verificado |
|---|---|
| Criar sala | SIM — `BAHRRT`, `BAHBGJ`, `BAH8KE` em execucoes distintas |
| Entrar na sala pelo link | SIM — `/join/CODIGO` preenche o codigo |
| Aparecer no mesmo jogo | SIM — os dois saem do lobby juntos |
| Movimentar | SIM — 7.6m em 2.5s, visto pelo outro cliente |
| Atirar | SIM — municao 30 -> 26 |
| Receber dano | SIM — vida 100 -> 0 |
| Morrer | SIM — "Carlos eliminou Amigo (na cabeca)" |
| Finalizar round | SIM — banner ROUND PERDIDO / ROUND VENCIDO |
| Atualizar placar | SIM — `1` nas **duas** telas |
| Jogar novamente | SIM — revanche exige os dois (testado) |

**Status geral: OK.**
Nenhum item BLOQUEADO. Os itens em aberto estao na secao 6 e na secao 11 do
README, declarados como limitacoes, nao como pendencias escondidas.
