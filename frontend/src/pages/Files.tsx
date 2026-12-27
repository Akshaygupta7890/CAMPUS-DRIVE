import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, Download, Grid2X2, List, Share2, Trash2 } from 'lucide-react';
import { useDeferredValue, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import ShareModal from '../components/ShareModal';
import Upload from '../components/Upload';
import { Button, Card, cn, Empty, ErrorBox, FileIcon, Input, inputClass, Modal, Spinner, Title } from '../components/ui';
import { useWorkspace } from '../layouts/AppLayout';
import { api } from '../services/api';
import { bytes, download, typeLabel, when } from '../utils/format';

export function useRemove(wsId: string, after?: () => void) {
  const qc = useQueryClient();
  return useMutation({ mutationFn: (id: string) => api(`/api/files/${id}`, { method: 'DELETE' }), onSuccess: async () => { await qc.invalidateQueries({ predicate: (q) => q.queryKey[1] === wsId }); after?.(); } });
}
const useMe = () => useQuery({ queryKey: ['me'], queryFn: () => api('/api/auth/me') }).data;

export function ConfirmDelete({ file, onClose, mutation }: { file: any; onClose: () => void; mutation: ReturnType<typeof useRemove> }) {
  return <Modal open={!!file} onClose={onClose} title="Delete file?"><p className="text-sm text-slate-600"><b>{file?.original_name}</b> and all its versions will be permanently removed.</p>
    <div className="my-3"><ErrorBox error={mutation.error} /></div>
    <div className="flex justify-end gap-2"><Button variant="outline" onClick={onClose}>Cancel</Button><Button variant="danger" loading={mutation.isPending} onClick={() => mutation.mutate(file.id, { onSuccess: onClose })}>Delete</Button></div></Modal>;
}

export default function FilesPage() {
  const ws = useWorkspace(); const me = useMe();
  const [search, setSearch] = useState(''); const [type, setType] = useState(''); const [sort, setSort] = useState('date:desc');
  const [page, setPage] = useState(1); const [grid, setGrid] = useState(false);
  const [share, setShare] = useState<any>(null); const [doomed, setDoomed] = useState<any>(null);
  const term = useDeferredValue(search); const [by, order] = sort.split(':');
  const params = new URLSearchParams({ tenantId: ws.id, sort: by, order, page: String(page), limit: '20', ...(term && { search: term }), ...(type && { type }) });
  const q = useQuery({ queryKey: ['files', ws.id, params.toString()], queryFn: () => api(`/api/files?${params}`), placeholderData: (p: any) => p });
  const del = useRemove(ws.id);
  const open = useMutation({ mutationFn: (id: string) => download(() => api(`/api/files/${id}/download`)) });
  return <>
    <Title title="My Files" sub={ws.name} />
    <Upload />
    <div className="my-4 flex flex-wrap gap-2">
      <Input className="min-w-40 flex-1" aria-label="Search files" placeholder="Search files" value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); }} />
      <select aria-label="Type" className={cn(inputClass, 'w-auto')} value={type} onChange={(e) => { setType(e.target.value); setPage(1); }}><option value="">All types</option>{['pdf', 'png', 'jpg', 'docx'].map((t) => <option key={t} value={t}>{t.toUpperCase()}</option>)}</select>
      <select aria-label="Sort" className={cn(inputClass, 'w-auto')} value={sort} onChange={(e) => setSort(e.target.value)}><option value="date:desc">Newest</option><option value="date:asc">Oldest</option><option value="name:asc">Name A–Z</option><option value="name:desc">Name Z–A</option><option value="size:desc">Largest</option><option value="size:asc">Smallest</option></select>
      <Button variant="outline" size="icon" aria-label={grid ? 'List view' : 'Grid view'} onClick={() => setGrid(!grid)}>{grid ? <List className="h-4 w-4" /> : <Grid2X2 className="h-4 w-4" />}</Button>
    </div>
    <ErrorBox error={q.error ?? open.error} retry={q.error ? q.refetch : undefined} />
    {q.isLoading ? <Spinner /> : q.data && (q.data.items.length === 0 ? <Empty title={search || type ? 'No files match' : 'No files yet'}>{search || type ? 'Try a different search or filter.' : 'Upload your first document above.'}</Empty> :
      <ul className={grid ? 'grid gap-3 sm:grid-cols-2 lg:grid-cols-3' : 'space-y-2'}>{q.data.items.map((f: any) => <li key={f.id} className={cn('flex gap-3 rounded-2xl border bg-white p-3 shadow-soft', grid ? 'flex-col' : 'flex-wrap items-center')}>
        <Link to={`/app/files/${f.id}`} className="flex min-w-0 flex-1 items-center gap-3"><FileIcon mime={f.mime_type} /><span className="min-w-0"><span className="block truncate font-bold">{f.original_name}</span><span className="block text-xs text-slate-500">{typeLabel(f.mime_type)} · {bytes(f.file_size)} · v{f.current_version} · {f.uploader_name} · {when(f.created_at)}</span></span></Link>
        <div className="flex justify-end gap-1">
          <Button variant="ghost" size="icon" aria-label={`Download ${f.original_name}`} onClick={() => open.mutate(f.id)}><Download className="h-4 w-4" /></Button>
          <Button variant="ghost" size="icon" aria-label={`Share ${f.original_name}`} onClick={() => setShare(f)}><Share2 className="h-4 w-4" /></Button>
          {(ws.role === 'owner' || f.uploaded_by === me?.id) && <Button variant="ghost" size="icon" aria-label={`Delete ${f.original_name}`} onClick={() => setDoomed(f)}><Trash2 className="h-4 w-4 text-red-600" /></Button>}
        </div></li>)}</ul>)}
    {q.data && q.data.total > q.data.limit && <div className="mt-4 flex items-center justify-center gap-3 text-sm"><Button size="sm" variant="outline" disabled={page === 1} onClick={() => setPage(page - 1)}>Previous</Button>Page {page}<Button size="sm" variant="outline" disabled={page * q.data.limit >= q.data.total} onClick={() => setPage(page + 1)}>Next</Button></div>}
    <ShareModal file={share} onClose={() => setShare(null)} />
    <ConfirmDelete file={doomed} onClose={() => setDoomed(null)} mutation={del} />
  </>;
}

export function FileDetail() {
  const { id } = useParams(); const ws = useWorkspace(); const me = useMe(); const nav = useNavigate(); const qc = useQueryClient();
  const [share, setShare] = useState<any>(null); const [doomed, setDoomed] = useState<any>(null);
  const file = useQuery({ queryKey: ['file', id], queryFn: () => api(`/api/files/${id}`), retry: false });
  const versions = useQuery({ queryKey: ['file', id, 'versions'], queryFn: () => api(`/api/files/${id}/versions`), retry: false });
  const f = file.data;
  const canPreview = f && (f.mime_type === 'application/pdf' || f.mime_type.startsWith('image/'));
  const preview = useQuery({ queryKey: ['file', id, 'preview', f?.current_version], queryFn: () => api(`/api/files/${id}/download?preview=1`), enabled: !!canPreview, staleTime: 45_000, refetchOnWindowFocus: false });
  const open = useMutation({ mutationFn: () => download(() => api(`/api/files/${id}/download`)) });
  const restore = useMutation({ mutationFn: (version: number) => api(`/api/files/${id}/restore`, { method: 'POST', body: { version } }), onSuccess: () => qc.invalidateQueries({ predicate: (q) => q.queryKey[1] === ws.id || q.queryKey[1] === id }) });
  const del = useRemove(ws.id, () => nav('/app/files'));
  if (file.isLoading) return <Spinner />;
  if (file.error) return <ErrorBox error={file.error} />;
  const manage = ws.role === 'owner' || f.uploaded_by === me?.id;
  return <>
    <Link to="/app/files" className="mb-3 inline-flex items-center gap-1 text-sm font-semibold text-brand-700"><ArrowLeft className="h-4 w-4" />My Files</Link>
    <Title title={f.original_name} sub={`${typeLabel(f.mime_type)} · ${bytes(f.file_size)} · version ${f.current_version} · ${f.uploader_name} · ${when(f.created_at)}`}>
      <div className="flex gap-2"><Button onClick={() => open.mutate()} loading={open.isPending}><Download className="h-4 w-4" />Download</Button><Button variant="outline" onClick={() => setShare(f)}>Share</Button>{manage && <Button variant="danger" onClick={() => setDoomed(f)}>Delete</Button>}</div></Title>
    <ErrorBox error={open.error ?? restore.error ?? preview.error} />
    <div className="grid gap-4 lg:grid-cols-[1fr_18rem]">
      <Card className="min-h-80">{!canPreview ? <Empty title="No browser preview for DOCX">Download the file to open it.</Empty> : !preview.data ? <Spinner /> : f.mime_type.startsWith('image/') ? <img src={preview.data.url} alt={f.original_name} className="mx-auto max-h-[70vh]" /> : <><iframe title="PDF preview" src={preview.data.url} className="h-[70vh] w-full rounded-lg" /><a className="text-sm font-semibold text-brand-700 underline" href={preview.data.url} target="_blank" rel="noreferrer">Open preview in a new tab</a></>}</Card>
      <Card><h2 className="mb-3 font-bold">Version history</h2><ErrorBox error={versions.error} /><ul className="space-y-3">{versions.data?.items.map((v: any) => <li key={v.version_number} className="flex items-center justify-between gap-2 text-sm">
        <span><b>Version {v.version_number}</b><span className="block text-xs text-slate-500">{bytes(v.file_size)} · {v.uploader_name} · {when(v.created_at)}</span></span>
        {v.version_number === versions.data.current ? <span className="rounded-full bg-brand-50 px-2 py-1 text-xs font-bold text-brand-700">Current</span> : manage && <Button size="sm" variant="outline" loading={restore.isPending && restore.variables === v.version_number} onClick={() => restore.mutate(v.version_number)}>Restore</Button>}
      </li>)}</ul><p className="mt-3 text-xs text-slate-500">The latest 3 versions are kept.</p></Card>
    </div>
    <ShareModal file={share} onClose={() => setShare(null)} />
    <ConfirmDelete file={doomed} onClose={() => setDoomed(null)} mutation={del} />
  </>;
}
