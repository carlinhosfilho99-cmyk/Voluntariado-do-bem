import { useEffect, useMemo, useState } from 'react';

interface Voice {
  id: string;
  name: string;
  gender?: string;
  language?: string;
  description?: string;
}

export default function App() {
  const [voices, setVoices] = useState<Voice[]>([]);
  const [voicesError, setVoicesError] = useState<string | null>(null);
  const [selectedVoice, setSelectedVoice] = useState<string>('');
  const [text, setText] = useState('');
  const [audioUrl, setAudioUrl] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetch('/api/voices')
      .then(async (res) => {
        if (!res.ok) throw new Error(await res.text());
        return res.json();
      })
      .then((data) => {
        const list: Voice[] = Array.isArray(data) ? data : data.voices ?? [];
        setVoices(list);
        if (list.length > 0) setSelectedVoice(list[0].id);
      })
      .catch((err) => setVoicesError(String(err.message ?? err)));
  }, []);

  const charCount = text.length;
  const canGenerate = useMemo(
    () => text.trim().length > 0 && selectedVoice && !loading,
    [text, selectedVoice, loading]
  );

  async function handleGenerate() {
    setLoading(true);
    setError(null);
    setAudioUrl(null);
    try {
      const res = await fetch('/api/speech', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text, voice: selectedVoice, format: 'mp3' }),
      });

      if (!res.ok) {
        const detail = await res.json().catch(() => ({}));
        throw new Error(detail.error || detail.detail || 'Falha ao gerar áudio');
      }

      const blob = await res.blob();
      setAudioUrl(URL.createObjectURL(blob));
    } catch (err: any) {
      setError(err.message ?? 'Erro inesperado');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="page">
      <div className="card">
        <h1>🎙️ Gerador de Áudio com IA</h1>
        <p className="subtitle">
          Converta texto em fala com vozes humanas realistas, usando a LMNT.
        </p>

        {voicesError && (
          <div className="banner error">
            Não foi possível carregar as vozes: {voicesError}
          </div>
        )}

        <label className="field-label">Texto</label>
        <textarea
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder="Digite ou cole o texto que você quer transformar em áudio..."
          rows={8}
          maxLength={5000}
        />
        <div className="char-count">{charCount}/5000</div>

        <label className="field-label">Voz</label>
        <select value={selectedVoice} onChange={(e) => setSelectedVoice(e.target.value)}>
          {voices.length === 0 && <option value="">Carregando vozes...</option>}
          {voices.map((v) => (
            <option key={v.id} value={v.id}>
              {v.name} {v.gender ? `(${v.gender})` : ''}
            </option>
          ))}
        </select>

        <button className="generate-btn" disabled={!canGenerate} onClick={handleGenerate}>
          {loading ? 'Gerando áudio...' : 'Gerar áudio'}
        </button>

        {error && <div className="banner error">{error}</div>}

        {audioUrl && (
          <div className="result">
            <audio controls src={audioUrl} />
            <a className="download-link" href={audioUrl} download="audio-gerado.mp3">
              Baixar MP3
            </a>
          </div>
        )}
      </div>
    </div>
  );
}
