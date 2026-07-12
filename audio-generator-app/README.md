# Gerador de Áudio com IA (LMNT)

App para converter texto em fala com vozes humanas realistas, usando a API da [LMNT](https://app.lmnt.com/).

Estrutura:
- `server/`: API Node/Express que guarda a chave da LMNT em segredo e faz o proxy das chamadas (o front-end nunca vê a API key).
- `client/`: front-end React (Vite) com campo de texto, seleção de voz e player de áudio.

## Como rodar

### 1. Configurar a chave da LMNT

```bash
cd server
cp .env.example .env
# edite .env e coloque sua LMNT_API_KEY
```

### 2. Rodar o servidor

```bash
cd server
npm install
npm run dev
```

Servidor sobe em `http://localhost:3001`.

### 3. Rodar o front-end

Em outro terminal:

```bash
cd client
npm install
npm run dev
```

Acesse `http://localhost:5173`.

## Como funciona

1. O front-end busca as vozes disponíveis em `GET /api/voices`.
2. Ao clicar em "Gerar áudio", envia `POST /api/speech` com `{ text, voice, format }`.
3. O servidor chama a API da LMNT (`https://api.lmnt.com/v1/ai/speech/bytes`) usando o modelo `blizzard` (o modelo mais natural/humano da LMNT) e devolve o áudio (MP3) para o navegador.
4. Você pode ouvir direto na página ou baixar o MP3.

## Segurança

A API key da LMNT fica **apenas no servidor** (`server/.env`, que está no `.gitignore`). Nunca é exposta no front-end nem commitada no git.
