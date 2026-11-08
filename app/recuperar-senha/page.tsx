"use client";
import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { api, jsonBody, endSession } from '@/lib/api';
export default function PasswordRecovery() {
  const [token, setToken] = useState(''), [message, setMessage] = useState(''), [error, setError] = useState(''), [busy, setBusy] = useState(false), [done, setDone] = useState(false);
  const pendingToken = useRef<string | null>(null);
  useEffect(() => {
    let live = true;
    const capture = () => {
    const raw = new URLSearchParams(location.hash.slice(1)).get('token');
    if (raw !== null) pendingToken.current = raw;
    history.replaceState(null, '', location.pathname);
    const value = pendingToken.current;
    queueMicrotask(() => { if (live && value) { setMessage(''); setDone(false); if (/^[A-Za-z0-9_-]{43}$/.test(value)) { setToken(value); setError(''); } else setError('Link inválido. Solicite uma nova recuperação.'); } });
    };
    capture(); window.addEventListener('hashchange', capture);
    return () => { live = false; window.removeEventListener('hashchange', capture); };
  }, []);
  async function submit(form: HTMLFormElement) {
    const data = new FormData(form); setBusy(true); setError(''); setMessage('');
    try {
      if (token) {
        if (data.get('password') !== data.get('confirm')) throw Error('As senhas não coincidem.');
        await api('/auth/password/reset', { method: 'POST', ...jsonBody({ token, password: data.get('password') }) });
        endSession(); pendingToken.current = null; setDone(true); setToken(''); setMessage('Senha atualizada. Entre novamente em seus dispositivos.');
      } else {
        const response = await api<{ message: string }>('/auth/password/request', { method: 'POST', ...jsonBody({ email: data.get('email') }) });
        setMessage(response.message); form.reset();
      }
    } catch (e) { setError(e instanceof Error ? e.message : 'Não foi possível concluir. Solicite um novo link se ele expirou.'); }
    finally { setBusy(false); }
  }
  return <main className="auth-state"><h1>{token ? 'Definir nova senha' : 'Recuperar acesso'}</h1>
    {message && <p role="status">{message}</p>}{error && <p role="alert">{error}</p>}
    {!done && <form className="k-ops-form" onSubmit={e => { e.preventDefault(); void submit(e.currentTarget); }}>
      {token ? <><p>Use pelo menos 12 caracteres, com maiúscula, minúscula, número e símbolo (até 72 bytes).</p><label>Nova senha<input type="password" name="password" minLength={12} maxLength={72} autoComplete="new-password" required /></label><label>Confirmar nova senha<input type="password" name="confirm" minLength={12} maxLength={72} autoComplete="new-password" required /></label></> : <label>E-mail cadastrado<input type="email" name="email" autoComplete="email" required maxLength={254} /></label>}
      <button className="k-button-primary" disabled={busy}>{busy ? 'Aguarde…' : token ? 'Salvar nova senha' : 'Solicitar recuperação'}</button>
    </form>}<Link href="/">Voltar ao login</Link></main>;
}
