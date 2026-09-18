# BAHIA STRIKE

**FPS multiplayer 1v1 online, ambientado numa Salvador ficticia.**
Dois computadores, um link de convite, cinco rounds.

> Abriu o link -> criou a sala -> o amigo entrou -> os dois jogaram -> o round
> terminou -> o placar atualizou -> a partida acabou -> pode jogar de novo.

---

## 1. Visao geral

| | |
|---|---|
| Formato | 1v1 online, melhor de 9 (primeiro a **5 rounds**) |
| Mapa | **CENTRO ANTIGO** - casario colonial, praca, beco, ladeira e terraco |
| Armas | **MARE .9** (pistola), **LADEIRA** (rifle), **PELO 12** (escopeta) |
| Vida | 100 de vida + 50 de colete (150 de dano bruto para matar) |
| Autoridade | **Servidor**, sempre. O cliente so envia intencao de input. |
| Rede | WebSocket (Socket.IO), 60Hz de simulacao, 20Hz de snapshot |

Nao ha nada de Counter-Strike aqui: mapa, armas, personagens, sons, interface e
nomes sao proprios. A inspiracao e apenas a estrutura de um FPS competitivo.

---

## 2. Tecnologia

- **Frontend:** TypeScript + Three.js + Vite. Sem framework de UI (a HUD e DOM puro).
- **Backend:** Node.js + Express + Socket.IO, TypeScript compilado.
- **Compartilhado:** um pacote `@bahia/shared` com tipos, constantes, fisica,
  colisao, hitbox, dano e o mapa. **Cliente e servidor rodam o mesmo codigo de
  movimento** - e isso que faz a predicao do cliente bater com a autoridade do
  servidor.
- **Audio:** sintetizado em WebAudio. Nenhum arquivo de som de terceiros.
- **Testes:** `node:test` via `tsx` - unidade, maquina de estados e dois
  clientes Socket.IO reais.

---

## 3. Estrutura

```
bahia-strike/
├── shared/src/        # contratos e regras que os dois lados precisam concordar
│   ├── types.ts       # tudo que trafega na rede
│   ├── constants.ts   # tuning central (rounds, vida, velocidade, rede)
│   ├── movement.ts    # fisica de movimento (cliente E servidor chamam esta)
│   ├── collision.ts   # AABB, step-up de escada, raycast
│   ├── hitbox.ts      # cabeca / tronco / pernas
│   ├── damage.ts      # dano, colete, falloff
│   ├── weapons.ts     # definicao das armas (data-driven)
│   └── map.ts         # CENTRO ANTIGO (gerado por simetria de 180 graus)
├── server/src/
│   ├── index.ts       # HTTP + Socket.IO + CORS + /health
│   ├── RoomManager.ts # ciclo de vida das salas, codigos, rate limit
│   ├── Room.ts        # maquina de estados, combate, rounds, placar
│   ├── Player.ts      # estado autoritativo + historico p/ compensacao de lag
│   └── validation.ts  # sanitizacao de TODO input vindo da rede
├── server/test/       # 67 testes automatizados
└── client/src/
    ├── game/          # loop, input, predicao, interpolacao
    ├── render/        # mundo, arma, efeitos, boneco do adversario
    ├── audio/         # sintese de som
    ├── net/           # socket, ping, envio de input
    └── ui/            # HUD e telas
```

---

## 4. Rodando localmente

**Pre-requisito:** Node.js 20 ou 22.

```bash
cd bahia-strike
npm install
npm run dev
```

Isso sobe:
- **servidor de jogo** em `http://localhost:3001`
- **cliente (Vite)** em `http://localhost:5173`

Abra `http://localhost:5173`.

### Modo producao (um processo so)

```bash
npm run build     # compila shared, server e client
npm start         # servidor serve o jogo E a API em http://localhost:3001
```

### Outros comandos

```bash
npm test          # 67 testes automatizados
npm run typecheck # checagem de tipos de ponta a ponta
```

---

## 5. Como testar o multiplayer de verdade

### Cenario A - dois navegadores no mesmo computador
O mais rapido. Abra o jogo em uma janela normal e outra **anonima** (a janela
anonima tem `sessionStorage` proprio, entao as duas sessoes nao se confundem).
Crie a sala numa, copie o link, cole na outra.

### Cenario B - dois computadores na mesma rede
1. Descubra o IP local da maquina que roda o servidor (`ip addr` / `ipconfig`).
2. Suba com `npm run build && npm start`.
3. No outro computador, acesse `http://SEU_IP_LOCAL:3001`.
4. Libere a porta 3001 no firewall se necessario.

### Cenario C - dois computadores em redes diferentes
Exige o jogo publicado na internet (secao 7). Sem isso, o navegador do amigo
nao alcanca o seu servidor.

### Cenario D - um computador no 4G/5G
Igual ao cenario C. Serve para testar ping alto de verdade: acompanhe o valor
de **PING** na HUD e aperte **F3** para ver posicao, correcao de predicao e
comandos pendentes.

---

## 6. Variaveis de ambiente

### Servidor

| Variavel | Padrao | Para que serve |
|---|---|---|
| `PORT` | `3001` | Porta HTTP/WebSocket |
| `CORS_ORIGIN` | `*` | Origens permitidas, separadas por virgula. **Em producao, restrinja.** |
| `SERVE_CLIENT` | `true` | `false` deixa o servidor so como backend de jogo |
| `CLIENT_DIST` | (auto) | Caminho do `client/dist`, se o deploy mover a pasta |
| `LOG_LEVEL` | `info` | `debug`, `info` ou `silent` |

### Cliente (em tempo de build)

| Variavel | Padrao | Para que serve |
|---|---|---|
| `VITE_SERVER_URL` | mesma origem | URL do servidor quando front e back estao separados |

Se voce publicar tudo junto (o servidor servindo `client/dist`), **nao precisa
definir `VITE_SERVER_URL`** - o cliente conecta na propria origem. Essa e a
configuracao mais simples e com menos chance de erro de CORS.

---

## 7. Deploy

> Servicos de hospedagem mudam de plano e de procedimento com frequencia.
> O que esta aqui sao os **requisitos do jogo**; confirme os passos exatos na
> documentacao atual do provedor que voce escolher.

### O requisito que elimina metade das opcoes

Este jogo precisa de um **processo Node de vida longa com WebSocket**. Ele
mantem estado de partida em memoria e simula 60 vezes por segundo.

**Nao funciona em hospedagem serverless.** Vercel e Netlify rodam Node como
funcoes serverless e nao suportam WebSocket. Plataformas que rodam um servidor
de verdade (Render, Railway, Koyeb, Fly.io e similares) funcionam.

Atencao tambem a **"scale to zero"**: se o plano derruba o servico quando fica
ocioso, a sala em andamento morre junto. Para jogar com um amigo vale; para
deixar no ar, escolha um plano que nao durma.

### Receita mais simples (um servico so)

1. **Build:** `npm install && npm run build`
2. **Start:** `npm start`
3. **Porta:** use a variavel `PORT` que o provedor injeta (o codigo ja le ela).
4. **Health check:** aponte para `/health`.
5. Pronto: o mesmo servico entrega o jogo e o WebSocket, e o link de convite
   fica `https://seu-dominio/join/BAH123`.

### Se separar frontend e backend

- Publique `client/dist` como site estatico, com **fallback de SPA**: qualquer
  rota deve devolver `index.html`, senao `/join/BAH123` da 404.
- Build do cliente com `VITE_SERVER_URL=https://seu-backend`.
- No backend, defina `CORS_ORIGIN=https://seu-front` e `SERVE_CLIENT=false`.

### HTTPS e WebSocket

- Publique sempre em **HTTPS**. O cliente usa `wss://` automaticamente quando a
  pagina e servida por HTTPS.
- Nao deixe o WebSocket cair em redirecionamento de HTTP para HTTPS: muitos
  clientes falham no handshake quando recebem um 301. Aponte o cliente
  direto para a URL `https://`.
- O `pointer lock` (travar o mouse) so funciona em HTTPS ou `localhost`.
- A copia do link de convite usa a API de clipboard, que tambem exige HTTPS;
  sem ela o jogo mostra o link na tela para copiar a mao.

---

## 8. Solucao de problemas

| Sintoma | Causa provavel | O que fazer |
|---|---|---|
| "Nao foi possivel conectar ao servidor" | backend fora do ar ou `VITE_SERVER_URL` errada | confira `/health` no backend |
| Tela do jogo abre mas `/join/BAH123` da 404 | falta o fallback de SPA | ver secao 7 |
| O mouse nao trava | pagina em HTTP | publique em HTTPS |
| Erro de CORS no console | `CORS_ORIGIN` nao inclui a origem do front | ajuste a variavel |
| "Essa sala nao existe" num link valido | servidor reiniciou (salas vivem em memoria) | crie a sala de novo |
| Jogo travando | GPU fraca | Configuracoes -> Qualidade **Baixa** |
| Personagem "puxando" para tras | ping alto ou perda de pacote | veja PING e `correcao` no F3 |
| Sem som | navegador bloqueia audio sem interacao | clique na tela uma vez |

---

## 9. Arquitetura de rede (resumo)

```
CLIENTE A                      SERVIDOR (autoridade)            CLIENTE B
---------                      ---------------------            ---------
amostra input 60Hz  --------->  valida e sanitiza
aplica localmente               simula 60Hz
(predicao)                      decide dano/morte/round
                                                     ---------> snapshot 20Hz
reconcilia com o snapshot <---  snapshot 20Hz                    interpola
reaplica input pendente                                          (110ms atras)
```

- **Predicao:** o cliente aplica o proprio input na hora e corrige quando o
  snapshot chega. Erro medido em jogo: `0.000 m`.
- **Interpolacao:** o adversario e desenhado 110ms no passado, para nao tremer.
- **Compensacao de lag:** o servidor rebobina o alvo em `ping/2 + 110ms`
  (teto de 250ms) na hora de conferir o tiro. E por isso que quem tem ping alto
  ainda acerta o que ve.

---

## 10. O que o servidor NAO aceita do cliente

O cliente envia **apenas** intencao de input (teclas, mira, arma). Ele nunca
informa posicao, vida, municao, acerto ou vitoria. Especificamente:

- vida, colete, municao e placar sao calculados **so** no servidor;
- comandos com `dt` inflado, NaN, pitch impossivel ou arma inexistente sao
  descartados na entrada;
- ha **orcamento de tempo simulado** (1.15x o tempo real): inflar comandos para
  andar mais rapido nao funciona;
- `seq` repetido e ignorado - reenviar um pacote nao gera tiro nem passo extra;
- o tiro e resolvido por raycast no servidor, contra a geometria do mapa: nao
  existe atirar atraves de parede;
- o adversario recebe confirmacao de acerto, mas **nao** a vida exata do alvo.

Detalhes e limitacoes em [`docs/AUDITORIA.md`](docs/AUDITORIA.md).

---

## 11. Limitacoes conhecidas

Lista honesta do que **nao** esta pronto:

1. **Sem anti-cheat de mira.** Num FPS a direcao da mira vem do cliente por
   definicao. Um cliente modificado pode remover recoil ou usar aimbot. A
   dispersao dos tiros e calculada no servidor, o que limita o ganho, mas
   aimbot nao e detectado.
2. **Salas vivem em memoria.** Reiniciar o servidor derruba as partidas em
   andamento. Escalar para varias instancias exigiria estado compartilhado.
3. **Reconexao volta no proximo round**, nao no meio do round abandonado (o
   round ja foi entregue ao adversario, de proposito).
4. **Colisao entre jogadores so no servidor.** Em encontros corpo a corpo pode
   aparecer uma correcao pequena de posicao.
5. **Sem suporte a toque.** O jogo exige teclado e mouse.
6. **Sem persistencia:** nada de login, ranking ou estatisticas.
7. O mapa foi balanceado por construcao (simetria de 180 graus) e por analise,
   **nao por playtest com muitos jogadores**.

---

## 12. Preparado para crescer

A arquitetura nao impede, mas tambem nao implementa:
2v2/3v3 (o servidor ja trata `players` como lista), novos mapas (o mapa e um
objeto de dados), novas armas (basta um objeto em `weapons.ts`), login, ranking
e skins.

---

## 13. Licenca e creditos

Codigo, mapa, armas, interface e sons sao originais deste projeto.
Salvador aqui e uma versao ficticia e estilizada: nenhum local real foi
reproduzido.
