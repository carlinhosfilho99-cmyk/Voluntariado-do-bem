import 'dotenv/config';
import express from 'express';
import cors from 'cors';

const app = express();
app.use(cors());
app.use(express.json({ limit: '2mb' }));

const LMNT_API_KEY = process.env.LMNT_API_KEY;
const LMNT_BASE_URL = 'https://api.lmnt.com/v1';

if (!LMNT_API_KEY) {
  console.warn('[audio-generator-server] LMNT_API_KEY não configurada. Defina em server/.env');
}

function lmntHeaders(extra = {}) {
  return {
    'X-API-Key': LMNT_API_KEY,
    ...extra,
  };
}

// Lista as vozes disponíveis na LMNT
app.get('/api/voices', async (req, res) => {
  try {
    const response = await fetch(`${LMNT_BASE_URL}/ai/voice/list`, {
      headers: lmntHeaders(),
    });

    if (!response.ok) {
      const detail = await response.text();
      return res.status(response.status).json({ error: 'Falha ao buscar vozes na LMNT', detail });
    }

    const voices = await response.json();
    res.json(voices);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Erro interno ao buscar vozes' });
  }
});

// Gera o áudio a partir do texto
app.post('/api/speech', async (req, res) => {
  const { text, voice, format = 'mp3', speed } = req.body ?? {};

  if (!text || typeof text !== 'string' || !text.trim()) {
    return res.status(400).json({ error: 'Campo "text" é obrigatório.' });
  }
  if (!voice) {
    return res.status(400).json({ error: 'Campo "voice" é obrigatório.' });
  }

  try {
    const response = await fetch(`${LMNT_BASE_URL}/ai/speech/bytes`, {
      method: 'POST',
      headers: lmntHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({
        text,
        voice,
        format,
        model: 'blizzard',
        ...(speed ? { speed } : {}),
      }),
    });

    if (!response.ok) {
      const detail = await response.text();
      return res.status(response.status).json({ error: 'Falha ao gerar áudio na LMNT', detail });
    }

    const contentType = response.headers.get('content-type') || 'audio/mpeg';
    const audioBuffer = Buffer.from(await response.arrayBuffer());

    res.setHeader('Content-Type', contentType);
    res.send(audioBuffer);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Erro interno ao gerar áudio' });
  }
});

app.get('/api/health', (req, res) => res.json({ ok: true }));

const PORT = process.env.PORT || 3001;
app.listen(PORT, () => {
  console.log(`[audio-generator-server] rodando em http://localhost:${PORT}`);
});
