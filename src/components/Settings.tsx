import { useState, type FormEvent } from 'react';
import { Cloud, HardDrive } from 'lucide-react';
import { ErpNextAdapter } from '../storage/ErpNextAdapter';
import { loadErpNextConnection, normalizeConnection, type ErpNextConnection } from '../storage/erpnext/connection';
import { errorText, useWorkspace } from '../app/workspace';
import { Button, ErrorNote, Field, Modal } from './ui';

export function Settings({ close }: { close: () => void }) {
  const { adapter, activateDemo, activateLive, notify } = useWorkspace();
  const [stored] = useState(loadErpNextConnection);
  const [mode, setMode] = useState(adapter.mode);
  const [auth, setAuth] = useState<ErpNextConnection['auth']>(stored?.auth ?? 'session');
  const [url, setUrl] = useState(stored?.baseUrl ?? '');
  const [token, setToken] = useState(stored?.auth === 'token' ? stored.token : '');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [otp, setOtp] = useState('');
  const [challenge, setChallenge] = useState<{ id: string; backend: ErpNextAdapter; config: ErpNextConnection }>();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      if (mode === 'demo') {
        activateDemo();
        notify('Demo mode active. Site records stay in this browser.');
        close();
        return;
      }
      const config = challenge?.config ?? normalizeConnection(auth === 'token' ? { baseUrl: url, auth, token } : { baseUrl: url, auth });
      const backend = challenge?.backend ?? new ErpNextAdapter(config);
      let user: string;
      if (auth === 'session' && (challenge || username || password)) {
        const result = challenge ? await backend.verifyOtp(challenge.id, otp.trim()) : await backend.login(username.trim(), password);
        setPassword('');
        if (result.status === 'needs-otp') {
          setChallenge({ id: result.challengeId, backend, config });
          return;
        }
        user = result.user;
      } else {
        user = await backend.currentUser();
      }
      await backend.list('projects');
      activateLive(config, backend, user);
      notify('Connected to ERPNext as ' + user + '.');
      close();
    } catch (failure) {
      setError(errorText(failure));
    } finally {
      setBusy(false);
    }
  }

  async function signOut() {
    if (!(adapter instanceof ErpNextAdapter)) return;
    setBusy(true);
    setError('');
    try {
      if (stored?.auth === 'session') await adapter.logout();
      activateDemo();
      notify('ERPNext disconnected.');
      close();
    } catch (failure) {
      setError(errorText(failure));
    } finally {
      setBusy(false);
    }
  }

  return <Modal title="Workspace settings" close={close}>
    <form className="stack" onSubmit={(event) => { void submit(event); }}>
      <div className="mode-options">
        <Button aria-pressed={mode === 'demo'} disabled={busy} onClick={() => { setMode('demo'); setChallenge(undefined); setError(''); }}><HardDrive size={16} />Local demo</Button>
        <Button aria-pressed={mode === 'erpnext'} disabled={busy} onClick={() => { setMode('erpnext'); setError(''); }}><Cloud size={16} />Live ERPNext</Button>
      </div>
      {mode === 'demo' ? <p className="muted">Use three seeded fit-outs and store all changes and uploads in this browser's IndexedDB.</p> :
        <fieldset className="stack" disabled={busy}>
          {challenge ? <>
            <p className="muted">Enter the verification code from the method configured in ERPNext.</p>
            <Field label="Verification code"><input value={otp} inputMode="numeric" autoComplete="one-time-code" onChange={(event) => setOtp(event.target.value)} required /></Field>
            <Button onClick={() => { setChallenge(undefined); setOtp(''); }}>Restart sign-in</Button>
          </> : <>
            <Field label="ERPNext or proxy base URL"><input required value={url} placeholder="https://erp.example.com or /erpnext" onChange={(event) => setUrl(event.target.value)} /></Field>
            <Field label="Authentication"><select value={auth} onChange={(event) => setAuth(event.target.value as typeof auth)}><option value="session">User session</option><option value="token">Personal prototype token</option></select></Field>
            {auth === 'session' ? <>
              <div className="form-grid">
                <Field label="ERPNext username"><input autoComplete="username" value={username} onChange={(event) => setUsername(event.target.value)} required={Boolean(password)} /></Field>
                <Field label="ERPNext password"><input type="password" autoComplete="current-password" value={password} onChange={(event) => setPassword(event.target.value)} required={Boolean(username)} /></Field>
              </div>
              <p className="muted text-sm">Leave credentials empty to reuse a compatible active session.</p>
            </> : <Field label="Personal API key:secret"><input type="password" autoComplete="off" spellCheck={false} value={token} onChange={(event) => setToken(event.target.value)} required /></Field>}
          </>}
        </fieldset>}
      <ErrorNote message={error} />
      <div className="modal-actions">
        {adapter.mode === 'erpnext' && <Button disabled={busy} onClick={() => { void signOut(); }}>Disconnect</Button>}
        <Button type="submit" variant="primary" disabled={busy}>{busy ? 'Connecting…' : mode === 'demo' ? 'Use local demo' : challenge ? 'Verify and connect' : 'Connect to ERPNext'}</Button>
      </div>
    </form>
  </Modal>;
}
