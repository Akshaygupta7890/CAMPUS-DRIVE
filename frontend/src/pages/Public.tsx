import { zodResolver } from '@hookform/resolvers/zod';
import { useQuery } from '@tanstack/react-query';
import { Clock, History, Link2, ShieldCheck } from 'lucide-react';
import { ReactNode, useState } from 'react';
import { useForm } from 'react-hook-form';
import { Link, Navigate, useLocation, useNavigate, useParams } from 'react-router-dom';
import { z } from 'zod';
import { useAuth } from '../context/auth';
import { api, API, setSession } from '../services/api';
import { Button, button, Card, ErrorBox, Field, FileIcon, Input, Logo, Notice, Spinner } from '../components/ui';
import { bytes, when } from '../utils/format';

export function Landing() {
  const features = [[ShieldCheck, 'Private workspaces', 'Every club and department gets its own space. Members only see their own.'], [History, 'Version history', 'The last three versions are kept, and any of them can be restored.'], [Link2, 'Links that expire', 'Share a file with a link that stops working after 10 minutes.'], [Clock, 'Activity trail', 'See who uploaded, downloaded, shared or deleted, and when.']] as const;
  return <div className="min-h-screen bg-gradient-to-b from-brand-50 to-slate-50">
    <header className="mx-auto flex max-w-5xl items-center justify-between p-5"><Logo /><nav className="flex gap-2"><Link className={button({ variant: 'ghost' })} to="/login">Log in</Link><Link className={button()} to="/signup">Sign up</Link></nav></header>
    <main className="mx-auto max-w-5xl px-5 pb-16">
      <section className="py-16"><h1 className="max-w-2xl text-4xl font-extrabold leading-tight tracking-tight sm:text-6xl">Your Campus. Your Workspace. Your Files.</h1>
        <p className="mt-5 max-w-xl text-lg text-slate-600">Stop hunting through WhatsApp chats and personal drives. Keep your organization's documents in one secure place.</p>
        <Link to="/signup" className={button({ className: 'mt-8 h-12 px-6' })}>Create your workspace</Link></section>
      <section className="grid gap-4 sm:grid-cols-2">{features.map(([I, t, d]) => <Card key={t}><I className="h-6 w-6 text-brand-600" /><h2 className="mt-3 font-bold">{t}</h2><p className="text-sm text-slate-500">{d}</p></Card>)}</section>
    </main></div>;
}

const Shell = ({ title, children }: { title: string; children: ReactNode }) => <div className="flex min-h-screen flex-col items-center justify-center gap-5 bg-gradient-to-b from-brand-50 to-slate-50 p-4"><Link to="/"><Logo /></Link><Card className="w-full max-w-sm space-y-4"><h1 className="text-xl font-extrabold">{title}</h1>{children}</Card></div>;
const email = z.string().email('Enter a valid email');
const newPassword = z.string().min(8, 'At least 8 characters').max(72);
const schemas = {
  login: z.object({ email, password: z.string().min(1, 'Enter your password') }),
  signup: z.object({ fullName: z.string().trim().min(2, 'Enter your name'), email, password: newPassword }),
  forgot: z.object({ email }),
  reset: z.object({ password: newPassword }),
};

export function AuthPage({ mode }: { mode: keyof typeof schemas }) {
  const { session } = useAuth();
  const loc = useLocation(); const nav = useNavigate();
  const [error, setError] = useState<unknown>(); const [done, setDone] = useState('');
  const [recovery] = useState(() => new URLSearchParams(window.location.hash.slice(1)).get('access_token'));
  const { register, handleSubmit, formState: { errors, isSubmitting } } = useForm<any>({ resolver: zodResolver(schemas[mode]) });
  const from = (loc.state as any)?.from ?? '/app';
  if (session && (mode === 'login' || mode === 'signup')) return <Navigate to={from} replace />;
  const submit = handleSubmit(async (v) => {
    setError(undefined);
    try {
      if (mode === 'forgot') setDone((await api('/api/auth/forgot-password', { method: 'POST', body: v })).message);
      else if (mode === 'reset') { await api('/api/auth/reset-password', { method: 'POST', body: { ...v, accessToken: recovery } }); window.history.replaceState(null, '', '/reset-password'); setDone('Password updated. You can log in now.'); }
      else {
        const r = await api(`/api/auth/${mode}`, { method: 'POST', body: v });
        if (r.session) { setSession(r.session); nav(from, { replace: true }); } else setDone('Check your email to confirm your account, then log in.');
      }
    } catch (e) { setError(e); }
  });
  const title = { login: 'Welcome back', signup: 'Create your account', forgot: 'Reset your password', reset: 'Choose a new password' }[mode];
  const F = (name: string, label: string, type = 'text', auto?: string) => <Field label={label} error={errors[name]?.message as string}><Input type={type} autoComplete={auto} {...register(name)} /></Field>;
  return <Shell title={title}>
    {done ? <Notice>{done}</Notice> : <form onSubmit={submit} noValidate className="space-y-3">
      {mode === 'signup' && F('fullName', 'Full name', 'text', 'name')}
      {mode !== 'reset' && F('email', 'Email', 'email', 'email')}
      {mode !== 'forgot' && F('password', mode === 'reset' ? 'New password' : 'Password', 'password', mode === 'login' ? 'current-password' : 'new-password')}
      <ErrorBox error={error} />
      {mode === 'reset' && !recovery && <ErrorBox error={new Error('Open this page from the link in your reset email.')} />}
      <Button type="submit" className="w-full" loading={isSubmitting}>{{ login: 'Log in', signup: 'Sign up', forgot: 'Send reset link', reset: 'Update password' }[mode]}</Button>
    </form>}
    <div className="flex justify-between text-sm font-semibold text-brand-700">
      {mode === 'login' ? <><Link to="/forgot-password">Forgot password?</Link><Link to="/signup" state={loc.state}>Create account</Link></> : <Link to="/login" state={loc.state}>Back to log in</Link>}
    </div>
  </Shell>;
}

export function SharePage() {
  const { token } = useParams();
  const q = useQuery({ queryKey: ['public-share', token], queryFn: () => api(`/s/${encodeURIComponent(token!)}?info=1`), retry: false });
  return <Shell title="Shared file">
    {q.isLoading ? <Spinner /> : q.error ? <ErrorBox error={q.error} /> : <>
      <div className="flex items-center gap-3"><FileIcon mime={q.data.mimeType} /><div className="min-w-0"><p className="truncate font-bold">{q.data.name}</p><p className="text-xs text-slate-500">{bytes(q.data.size)} · expires {when(q.data.expiresAt)}</p></div></div>
      <a className={button({ className: 'w-full' })} href={`${API}/s/${encodeURIComponent(token!)}`}>Download</a></>}
  </Shell>;
}
export const NotFound = () => <Shell title="Page not found"><p className="text-sm text-slate-500">That page does not exist.</p><Link className={button()} to="/">Go home</Link></Shell>;
