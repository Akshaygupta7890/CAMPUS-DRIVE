import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import Upload from '../components/Upload';
import { Button, Card, Empty, ErrorBox, Field, FileIcon, Input, inputClass, cn, Notice, Spinner, Title, UsageBar } from '../components/ui';
import { useWorkspace } from '../layouts/AppLayout';
import { api } from '../services/api';
import { actionLabel, bytes, typeLabel, when } from '../utils/format';

const useUsage = () => { const ws = useWorkspace(); return useQuery({ queryKey: ['usage', ws.id], queryFn: () => api(`/api/tenants/${ws.id}/usage`) }); };
const ActivityList = ({ items }: { items: any[] }) => <ul className="divide-y">{items.map((a) => <li key={a.id} className="flex justify-between gap-3 py-2.5 text-sm"><span><b>{a.user_name}</b> · {actionLabel[a.action] ?? a.action}{a.metadata?.name && <span className="text-slate-500"> · {a.metadata.name}</span>}</span><time className="shrink-0 text-xs text-slate-400">{when(a.created_at)}</time></li>)}</ul>;

export function StorageOverview({ u }: { u: any }) {
  return <Card><div className="mb-3 flex items-end justify-between"><div><p className="text-sm text-slate-500">Storage used</p><p className="text-2xl font-extrabold">{bytes(u.used)} <span className="text-sm font-medium text-slate-400">of {bytes(u.quota)}</span></p></div><p className="font-bold">{u.percent}%</p></div>
    <UsageBar percent={u.percent} /><p className="mt-2 text-xs text-slate-500">{bytes(u.remaining)} remaining · {u.files} files · {u.versions} stored versions</p>
    {u.percent >= 90 ? <p className="mt-2 text-sm font-semibold text-red-600">Storage is almost full. Delete files to free space.</p> : u.percent >= 70 && <p className="mt-2 text-sm font-semibold text-amber-600">Storage is getting full.</p>}</Card>;
}
const Distribution = ({ u }: { u: any }) => <Card><h2 className="mb-3 font-bold">File types</h2>{u.byType.length === 0 ? <p className="text-sm text-slate-500">Nothing stored yet.</p> : u.byType.map((t: any) => <div key={t.mime_type} className="mb-3"><div className="flex justify-between text-sm"><b>{typeLabel(t.mime_type)}</b><span className="text-slate-500">{t.files} files · {bytes(t.bytes)}</span></div><div className="mt-1 h-2 rounded-full bg-slate-100"><div className="h-full rounded-full bg-brand-500" style={{ width: `${(t.bytes / u.used) * 100}%` }} /></div></div>)}</Card>;

export function Overview() {
  const ws = useWorkspace(); const usage = useUsage();
  const me = useQuery({ queryKey: ['me'], queryFn: () => api('/api/auth/me') });
  const recent = useQuery({ queryKey: ['files', ws.id, 'recent'], queryFn: () => api(`/api/files?tenantId=${ws.id}&sort=updated&limit=5`) });
  const act = useQuery({ queryKey: ['activity', ws.id, 'recent'], queryFn: () => api(`/api/tenants/${ws.id}/activity?limit=6`) });
  return <><Title title={`Welcome${me.data ? `, ${me.data.full_name.split(' ')[0]}` : ''}`} sub={ws.name} />
    <div className="space-y-4"><ErrorBox error={usage.error} retry={usage.refetch} />
      <Upload />
      {usage.data ? <div className="grid gap-4 md:grid-cols-2"><StorageOverview u={usage.data} /><Distribution u={usage.data} /></div> : usage.isLoading && <Spinner />}
      <div className="grid gap-4 md:grid-cols-2">
        <Card><h2 className="mb-3 font-bold">Recent uploads</h2>{recent.data?.items.length ? recent.data.items.map((f: any) => <Link key={f.id} to={`/app/files/${f.id}`} className="flex items-center gap-3 py-2"><FileIcon mime={f.mime_type} /><span className="min-w-0"><span className="block truncate text-sm font-bold">{f.original_name}</span><span className="text-xs text-slate-500">{bytes(f.file_size)} · {when(f.updated_at)}</span></span></Link>) : <p className="text-sm text-slate-500">No uploads yet.</p>}</Card>
        <Card><h2 className="mb-3 font-bold">Recent activity</h2><ErrorBox error={act.error} /><ActivityList items={act.data?.items ?? []} /></Card>
      </div></div></>;
}
export function StoragePage() {
  const q = useUsage();
  return <><Title title="Storage" sub="Includes every retained version." />{q.isLoading ? <Spinner /> : q.error ? <ErrorBox error={q.error} retry={q.refetch} /> : <div className="space-y-4"><StorageOverview u={q.data} /><Distribution u={q.data} /></div>}</>;
}
export function ActivityPage() {
  const ws = useWorkspace(); const [action, setAction] = useState(''); const [search, setSearch] = useState(''); const [page, setPage] = useState(1);
  const params = new URLSearchParams({ page: String(page), ...(action && { action }), ...(search && { search }) });
  const q = useQuery({ queryKey: ['activity', ws.id, params.toString()], queryFn: () => api(`/api/tenants/${ws.id}/activity?${params}`), placeholderData: (p: any) => p });
  return <><Title title="Recent Activity" />
    <div className="mb-4 flex gap-2"><Input aria-label="Search activity" placeholder="Search person or file" value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); }} /><select aria-label="Action" className={cn(inputClass, 'w-auto')} value={action} onChange={(e) => { setAction(e.target.value); setPage(1); }}><option value="">All actions</option>{Object.entries(actionLabel).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></div>
    <ErrorBox error={q.error} retry={q.refetch} />
    {q.isLoading ? <Spinner /> : q.data?.items.length ? <Card><ActivityList items={q.data.items} /></Card> : q.data && <Empty title="No activity found" />}
    {q.data && q.data.total > q.data.limit && <div className="mt-4 flex justify-center gap-3"><Button size="sm" variant="outline" disabled={page === 1} onClick={() => setPage(page - 1)}>Previous</Button><Button size="sm" variant="outline" disabled={page * q.data.limit >= q.data.total} onClick={() => setPage(page + 1)}>Next</Button></div>}</>;
}
export function SharedPage() {
  const ws = useWorkspace(); const qc = useQueryClient(); const [page, setPage] = useState(1);
  const q = useQuery({ queryKey: ['shares', ws.id, page], queryFn: () => api(`/api/share-links?tenantId=${ws.id}&page=${page}`) });
  const me = useQuery({ queryKey: ['me'], queryFn: () => api('/api/auth/me') });
  const revoke = useMutation({ mutationFn: (id: string) => api(`/api/share-links/${id}`, { method: 'DELETE' }), onSuccess: () => qc.invalidateQueries({ queryKey: ['shares', ws.id] }) });
  return <><Title title="Shared Files" sub="Links expire after 10 minutes. Create one from any file." />
    <ErrorBox error={q.error ?? revoke.error} />
    {q.isLoading ? <Spinner /> : q.data?.items.length === 0 ? <Empty title="No share links yet"><Link className="font-bold text-brand-700" to="/app/files">Go to My Files</Link></Empty> :
      <ul className="space-y-2">{q.data?.items.map((s: any) => { const state = s.revoked_at ? 'Revoked' : new Date(s.expires_at) < new Date() ? 'Expired' : 'Active'; return <li key={s.id} className="flex items-center justify-between gap-3 rounded-2xl border bg-white p-3"><span className="min-w-0"><b className="block truncate">{s.original_name}</b><span className="text-xs text-slate-500">{s.created_by_name} · expires {when(s.expires_at)}</span></span><span className="flex items-center gap-2"><span className={cn('rounded-full px-2 py-1 text-xs font-bold', state === 'Active' ? 'bg-brand-50 text-brand-700' : 'bg-slate-100 text-slate-500')}>{state}</span>{state === 'Active' && (ws.role === 'owner' || s.created_by === me.data?.id) && <Button size="sm" variant="danger" onClick={() => revoke.mutate(s.id)}>Revoke</Button>}</span></li>; })}</ul>}
    <div className="mt-4 flex justify-center gap-3">{page > 1 && <Button size="sm" variant="outline" onClick={() => setPage(page - 1)}>Previous</Button>}{q.data?.items.length === 20 && <Button size="sm" variant="outline" onClick={() => setPage(page + 1)}>Next</Button>}</div></>;
}
export function MembersPage() {
  const ws = useWorkspace(); const qc = useQueryClient();
  const q = useQuery({ queryKey: ['members', ws.id], queryFn: () => api(`/api/tenants/${ws.id}/members`) });
  const invite = useMutation({ mutationFn: () => api(`/api/tenants/${ws.id}/invitations`, { method: 'POST' }) });
  const remove = useMutation({ mutationFn: (id: string) => api(`/api/tenants/${ws.id}/members/${id}`, { method: 'DELETE' }), onSuccess: () => qc.invalidateQueries({ queryKey: ['members', ws.id] }) });
  return <><Title title="Members">{ws.role === 'owner' && <Button loading={invite.isPending} onClick={() => invite.mutate()}>Create invite link</Button>}</Title>
    <div className="space-y-3"><ErrorBox error={q.error ?? invite.error ?? remove.error} />
      {invite.data && <Notice><p>Single-use link, valid for 7 days:</p><Input readOnly aria-label="Invite link" value={invite.data.url} onFocus={(e) => e.target.select()} /></Notice>}
      {q.isLoading ? <Spinner /> : <Card><ul className="divide-y">{q.data?.map((m: any) => <li key={m.user_id} className="flex items-center justify-between gap-3 py-3"><span className="min-w-0"><b className="block">{m.full_name}</b><span className="block truncate text-xs text-slate-500">{m.email}</span></span><span className="flex items-center gap-2 text-xs font-bold capitalize">{m.role}{ws.role === 'owner' && m.role === 'member' && <Button size="sm" variant="danger" onClick={() => window.confirm(`Remove ${m.full_name}?`) && remove.mutate(m.user_id)}>Remove</Button>}</span></li>)}</ul></Card>}</div></>;
}
export function SettingsPage() {
  const ws = useWorkspace(); const qc = useQueryClient(); const [name, setName] = useState(ws.name);
  const q = useQuery({ queryKey: ['tenant', ws.id], queryFn: () => api(`/api/tenants/${ws.id}`) });
  const save = useMutation({ mutationFn: (body: object) => api(`/api/tenants/${ws.id}`, { method: 'PATCH', body }), onSuccess: async () => { await qc.invalidateQueries({ queryKey: ['tenants'] }); await qc.invalidateQueries({ queryKey: ['tenant', ws.id] }); } });
  if (ws.role !== 'owner') return <><Title title="Organization Settings" /><Empty title="Owner access only">Ask the workspace owner to change settings.</Empty></>;
  return <><Title title="Organization Settings" /><div className="space-y-4"><ErrorBox error={q.error ?? save.error} />{save.isSuccess && <Notice>Saved.</Notice>}
    <Card><form className="space-y-3" onSubmit={(e) => { e.preventDefault(); save.mutate({ name }); }}><Field label="Organization name"><Input required minLength={2} maxLength={80} value={name} onChange={(e) => setName(e.target.value)} /></Field><Button type="submit" loading={save.isPending}>Save</Button></form></Card>
    <Card className="space-y-3"><Field label="Reusable invite code"><Input readOnly value={q.data?.invite_code ?? ''} onFocus={(e) => e.target.select()} /></Field><Button variant="outline" onClick={() => save.mutate({ rotateInviteCode: true })}>Generate new code</Button></Card></div></>;
}
export function ProfilePage() {
  const qc = useQueryClient(); const [name, setName] = useState<string>();
  const q = useQuery({ queryKey: ['me'], queryFn: () => api('/api/auth/me') });
  const save = useMutation({ mutationFn: () => api('/api/auth/me', { method: 'PATCH', body: { fullName: name ?? q.data.full_name } }), onSuccess: () => qc.invalidateQueries({ queryKey: ['me'] }) });
  if (q.isLoading) return <Spinner />;
  return <><Title title="Profile" /><ErrorBox error={q.error ?? save.error} />{q.data && <Card><form className="max-w-sm space-y-3" onSubmit={(e) => { e.preventDefault(); save.mutate(); }}>
    <Field label="Full name"><Input required minLength={2} value={name ?? q.data.full_name} onChange={(e) => setName(e.target.value)} /></Field><Field label="Email"><Input readOnly value={q.data.email} /></Field>
    <Button type="submit" loading={save.isPending}>Save</Button>{save.isSuccess && <Notice>Profile updated.</Notice>}</form></Card>}</>;
}
