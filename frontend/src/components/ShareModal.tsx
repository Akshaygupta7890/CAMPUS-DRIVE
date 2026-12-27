import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { api } from '../services/api';
import { when } from '../utils/format';
import { Button, ErrorBox, Input, Modal } from './ui';

export default function ShareModal({ file, onClose }: { file: { id: string; original_name: string } | null; onClose: () => void }) {
  const qc = useQueryClient(); const [copied, setCopied] = useState('');
  const m = useMutation({ mutationFn: (id: string) => api(`/api/files/${id}/share`, { method: 'POST' }), onSuccess: () => qc.invalidateQueries({ queryKey: ['shares'] }) });
  const close = () => { m.reset(); setCopied(''); onClose(); };
  const row = (label: string, url: string) => <div><p className="mb-1 text-xs font-bold">{label}</p><div className="flex gap-2"><Input readOnly value={url} aria-label={label} onFocus={(e) => e.target.select()} /><Button variant="outline" onClick={() => navigator.clipboard.writeText(url).then(() => setCopied(label))}>{copied === label ? 'Copied' : 'Copy'}</Button></div></div>;
  return <Modal open={!!file} onClose={close} title="Share file">
    <div className="space-y-3"><p className="text-sm text-slate-500">Anyone with the link can download <b>{file?.original_name}</b> for 10 minutes.</p>
      {m.data ? <>{row('Share page', m.data.pageUrl)}{row('Direct download', m.data.url)}<p className="text-xs text-slate-500">Expires {when(m.data.expiresAt)}. The link is shown only once.</p></> : <Button className="w-full" loading={m.isPending} onClick={() => m.mutate(file!.id)}>Generate share link</Button>}
      <ErrorBox error={m.error} /></div>
  </Modal>;
}
