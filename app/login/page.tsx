'use client';

import { Suspense, useState, type FormEvent } from 'react';
import { useSearchParams } from 'next/navigation';
import { Mail, Loader2, CheckCircle2, AlertTriangle } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';

export default function LoginPage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-screen items-center justify-center bg-base-950">
          <Loader2 className="h-6 w-6 animate-spin text-clinical" />
        </div>
      }
    >
      <LoginForm />
    </Suspense>
  );
}

function LoginForm() {
  const supabase = createClient();
  const searchParams = useSearchParams();
  const next = searchParams.get('next') ?? '/workout';

  const [email, setEmail] = useState('');
  const [status, setStatus] = useState<'idle' | 'sending' | 'sent' | 'error'>('idle');
  const [errorMsg, setErrorMsg] = useState('');

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!email) return;

    setStatus('sending');
    setErrorMsg('');

    const { error } = await supabase.auth.signInWithOtp({
      email,
      options: {
        // Callback route exchanges the emailed code for a session, then
        // forwards the user to wherever they originally tried to go.
        emailRedirectTo: `${window.location.origin}/auth/callback?next=${encodeURIComponent(next)}`,
      },
    });

    if (error) {
      setStatus('error');
      setErrorMsg(error.message);
      return;
    }
    setStatus('sent');
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-base-950 px-6">
      <div className="w-full max-w-sm rounded-card border border-base-700 bg-base-900 p-6">
        <div className="mb-6 text-center">
          <div className="mx-auto mb-3 flex h-10 w-10 items-center justify-center rounded-full bg-clinical/10">
            <Mail className="h-5 w-5 text-clinical" />
          </div>
          <h1 className="font-display text-lg font-semibold text-white">Masuk ke FitDoc</h1>
          <p className="mt-1 text-sm text-slate-400">
            Tanpa password — kami kirim link login sekali-pakai ke email Anda.
          </p>
        </div>

        {status === 'sent' ? (
          <div className="flex items-start gap-2 rounded-lg bg-clinical/10 px-3 py-3 text-sm text-clinical">
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
            <span>
              Link login sudah dikirim ke <strong>{email}</strong>. Buka email tersebut untuk
              masuk.
            </span>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-3">
            <input
              type="email"
              required
              autoFocus
              placeholder="dokter@rumahsakit.com"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="w-full rounded-lg border border-base-700 bg-base-800 px-3 py-2.5 text-sm text-white placeholder:text-slate-600 focus:border-clinical focus:outline-none"
            />

            {status === 'error' && (
              <div className="flex items-start gap-2 rounded-lg bg-vital/10 px-3 py-2 text-xs text-vital">
                <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                <span>{errorMsg}</span>
              </div>
            )}

            <button
              type="submit"
              disabled={status === 'sending' || !email}
              className="flex w-full items-center justify-center gap-2 rounded-lg bg-vital px-4 py-2.5 text-sm font-medium text-white disabled:opacity-40"
            >
              {status === 'sending' ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                'Kirim Magic Link'
              )}
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
