import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Activity, Files, HardDrive, LayoutDashboard, LogOut, Menu, Settings, Share2, User, Users } from 'lucide-react';
import { createContext, useContext, useState } from 'react';
import { NavLink, Outlet, useSearchParams } from 'react-router-dom';
import { useAuth } from '../context/auth';
import { api } from '../services/api';
import { Button, Card, cn, ErrorBox, Field, Input, inputClass, Logo, Spinner } from '../components/ui';

export interface Workspace { id: string; name: string; role: 'owner' | 'member' }
const Ctx = createContext<Workspace>(null!);
export const useWorkspace = () => useContext(Ctx);
export const WorkspaceProvider = Ctx.Provider;

function Onboard({ invite, onDone }: { invite: string; onDone: (id: string) => void }) {
  const qc = useQueryClient();
  const [name, setName] = useState(''); const [code, setCode] = useState(invite);
  const m = useMutation({ mutationFn: (v: { path: string; body: object }) => api(v.path, { method: 'POST', body: v.body }), onSuccess: async (t) => { await qc.invalidateQueries({ queryKey: ['tenants'] }); onDone(t.id); } });
  return <div className="grid gap-4 md:grid-cols-2">
    <Card><form className="space-y-3" onSubmit={(e) => { e.preventDefault(); m.mutate({ path: '/api/tenants', body: { name } }); }}>
      <h2 className="font-bold">Create a workspace</h2><Field label="Organization name"><Input required minLength={2} maxLength={80} value={name} onChange={(e) => setName(e.target.value)} placeholder="Coding Club" /></Field>
      <Button type="submit" loading={m.isPending}>Create</Button></form></Card>
    <Card><form className="space-y-3" onSubmit={(e) => { e.preventDefault(); m.mutate({ path: '/api/tenants/join', body: { code } }); }}>
      <h2 className="font-bold">Join with an invite</h2><Field label="Invite code"><Input required minLength={6} value={code} onChange={(e) => setCode(e.target.value)} /></Field>
      <Button type="submit" variant="outline" loading={m.isPending}>Join</Button></form></Card>
    <div className="md:col-span-2"><ErrorBox error={m.error} /></div>
  </div>;
}

const nav = [['', 'Overview', LayoutDashboard], ['files', 'My Files', Files], ['shared', 'Shared Files', Share2], ['activity', 'Recent Activity', Activity], ['storage', 'Storage', HardDrive], ['members', 'Members', Users], ['settings', 'Settings', Settings], ['profile', 'Profile', User]] as const;

export default function AppLayout() {
  const { logout } = useAuth();
  const [params, setParams] = useSearchParams();
  const invite = params.get('invite') ?? '';
  const [open, setOpen] = useState(false); const [adding, setAdding] = useState(false);
  const [picked, setPicked] = useState(() => localStorage.getItem('campusdrive.workspace'));
  const q = useQuery<Workspace[]>({ queryKey: ['tenants'], queryFn: () => api('/api/tenants') });
  const current = q.data?.find((w) => w.id === picked) ?? q.data?.[0];
  const pick = (id: string) => { localStorage.setItem('campusdrive.workspace', id); setPicked(id); setAdding(false); if (invite) setParams({}); };
  const onboarding = adding || !!invite || (q.data && !current);
  return <div className="min-h-screen md:flex">
    <div className="flex items-center justify-between border-b bg-white p-3 md:hidden"><Logo /><Button variant="ghost" size="icon" aria-label="Menu" onClick={() => setOpen(!open)}><Menu className="h-5 w-5" /></Button></div>
    <aside className={cn('w-full shrink-0 flex-col gap-4 border-r bg-white p-4 md:sticky md:top-0 md:flex md:h-screen md:w-60', open ? 'flex' : 'hidden')}>
      <div className="hidden md:block"><Logo /></div>
      {current && <select aria-label="Workspace" className={inputClass} value={current.id} onChange={(e) => pick(e.target.value)}>{q.data!.map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}</select>}
      <nav className="flex flex-1 flex-col gap-1">{nav.map(([to, label, I]) => <NavLink key={to} end={!to} to={`/app/${to}`} onClick={() => { setOpen(false); setAdding(false); }} className={({ isActive }) => cn('flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-semibold text-slate-600 hover:bg-slate-100', isActive && 'bg-brand-50 text-brand-700')}><I className="h-4 w-4" />{label}</NavLink>)}</nav>
      <Button variant="outline" size="sm" onClick={() => { setAdding(true); setOpen(false); }}>Add workspace</Button>
      <Button variant="ghost" size="sm" onClick={logout}><LogOut className="h-4 w-4" />Log out</Button>
    </aside>
    <main className="min-w-0 flex-1 p-4 md:p-8"><div className="mx-auto max-w-5xl">
      {q.isLoading ? <Spinner /> : q.error ? <ErrorBox error={q.error} retry={q.refetch} /> : onboarding ? <Onboard invite={invite} onDone={pick} /> : current && <Ctx.Provider value={current}><Outlet key={current.id} /></Ctx.Provider>}
    </div></main>
  </div>;
}
