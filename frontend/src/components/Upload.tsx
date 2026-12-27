import { useQueryClient } from '@tanstack/react-query';
import { UploadCloud } from 'lucide-react';
import { useRef, useState } from 'react';
import { useWorkspace } from '../layouts/AppLayout';
import { uploadFile } from '../services/api';
import { cn } from './ui';

interface Item { id: number; name: string; pct: number; error?: string; note?: string }
let seq = 0;
export default function Upload() {
  const ws = useWorkspace(); const qc = useQueryClient();
  const [items, setItems] = useState<Item[]>([]); const [over, setOver] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const patch = (id: number, p: Partial<Item>) => setItems((all) => all.map((i) => (i.id === id ? { ...i, ...p } : i)));
  async function send(list: FileList | null) {
    for (const f of Array.from(list ?? [])) {
      const id = ++seq;
      setItems((a) => [...a, { id, name: f.name, pct: 0 }]);
      if (!/\.(pdf|png|jpe?g|docx)$/i.test(f.name)) { patch(id, { error: 'Only PDF, PNG, JPG and DOCX files are allowed.' }); continue; }
      try {
        const r = await uploadFile(ws.id, f, (pct) => patch(id, { pct }));
        const v = r.file.current_version;
        patch(id, { pct: 100, note: `${v > 1 ? `Saved as version ${v}` : 'Uploaded'}${r.duplicateOf?.length ? `. Same content already in: ${r.duplicateOf.join(', ')}` : ''}` });
      } catch (e) { patch(id, { error: (e as Error).message }); }
      await qc.invalidateQueries({ predicate: (q) => q.queryKey[1] === ws.id || q.queryKey[0] === 'file' });
    }
  }
  return <div className="space-y-2">
    <div onDragOver={(e) => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)} onDrop={(e) => { e.preventDefault(); setOver(false); void send(e.dataTransfer.files); }}
      className={cn('rounded-2xl border-2 border-dashed bg-white p-6 text-center', over ? 'border-brand-500 bg-brand-50' : 'border-slate-200')}>
      <UploadCloud className="mx-auto h-7 w-7 text-brand-600" />
      <p className="mt-2 text-sm">Drag files here or <button type="button" className="font-bold text-brand-700 underline" onClick={() => input.current?.click()}>browse</button></p>
      <p className="text-xs text-slate-500">PDF, PNG, JPG, DOCX. Same name creates a new version.</p>
      <input ref={input} aria-label="Choose files" type="file" multiple hidden accept=".pdf,.png,.jpg,.jpeg,.docx" onChange={(e) => { void send(e.target.files); e.target.value = ''; }} />
    </div>
    {items.map((i) => <div key={i.id} className="rounded-xl border bg-white p-3 text-sm">
      <div className="flex justify-between gap-2"><span className="truncate font-semibold">{i.name}</span><span className={i.error ? 'text-red-600' : 'text-slate-500'}>{i.error ? 'Failed' : `${i.pct}%`}</span></div>
      {i.error ? <p role="alert" className="text-xs text-red-600">{i.error}</p> : i.note ? <p className="text-xs text-brand-700">{i.note}</p> : <progress className="h-1.5 w-full" value={i.pct} max={100} />}
    </div>)}
  </div>;
}
