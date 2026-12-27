/* shadcn/ui-style primitives (cva + tailwind-merge + Radix), kept in one file. */
import * as D from '@radix-ui/react-dialog';
import { cva, VariantProps } from 'class-variance-authority';
import { clsx, ClassValue } from 'clsx';
import { Loader2, X, FileText, Image as ImageIcon, FileType2 } from 'lucide-react';
import { ButtonHTMLAttributes, forwardRef, InputHTMLAttributes, ReactNode } from 'react';
import { twMerge } from 'tailwind-merge';

export const cn = (...c: ClassValue[]) => twMerge(clsx(c));
export const button = cva('inline-flex items-center justify-center gap-2 rounded-lg text-sm font-semibold transition disabled:opacity-50 disabled:pointer-events-none active:scale-[.98]', {
  variants: { variant: { primary: 'bg-brand-600 text-white hover:bg-brand-700', outline: 'border border-slate-200 bg-white hover:bg-slate-50', ghost: 'hover:bg-slate-100', danger: 'border border-red-200 bg-white text-red-600 hover:bg-red-50' }, size: { md: 'h-10 px-4', sm: 'h-8 px-3', icon: 'h-9 w-9' } },
  defaultVariants: { variant: 'primary', size: 'md' },
});
export function Button({ variant, size, className, loading, children, ...p }: ButtonHTMLAttributes<HTMLButtonElement> & VariantProps<typeof button> & { loading?: boolean }) {
  return <button type="button" {...p} disabled={p.disabled || loading} className={cn(button({ variant, size }), className)}>{loading && <Loader2 className="h-4 w-4 animate-spin" />}{children}</button>;
}
export const inputClass = 'h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm';
export const Input = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement>>((p, ref) => <input ref={ref} {...p} className={cn(inputClass, p.className)} />);
export function Field({ label, error, children }: { label: string; error?: string; children: ReactNode }) {
  return <label className="block space-y-1.5 text-sm font-semibold"><span>{label}</span>{children}{error && <span role="alert" className="block text-xs font-medium text-red-600">{error}</span>}</label>;
}
export const Card = ({ className, children }: { className?: string; children: ReactNode }) => <div className={cn('rounded-2xl border border-slate-200/80 bg-white p-5 shadow-soft', className)}>{children}</div>;
export const Spinner = () => <div role="status" className="flex justify-center p-10"><Loader2 className="h-6 w-6 animate-spin text-brand-600" /><span className="sr-only">Loading</span></div>;
export const ErrorBox = ({ error, retry }: { error: unknown; retry?: () => void }) => error ? <div role="alert" className="flex items-center justify-between gap-3 rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-700"><span>{(error as Error).message}</span>{retry && <Button size="sm" variant="outline" onClick={retry}>Retry</Button>}</div> : null;
export const Notice = ({ children }: { children: ReactNode }) => <div role="status" className="rounded-xl border border-brand-100 bg-brand-50 p-3 text-sm text-brand-700">{children}</div>;
export const Empty = ({ title, children }: { title: string; children?: ReactNode }) => <div className="rounded-2xl border border-dashed border-slate-300 p-10 text-center"><p className="font-bold">{title}</p><div className="mt-1 text-sm text-slate-500">{children}</div></div>;
export const Title = ({ title, sub, children }: { title: string; sub?: string; children?: ReactNode }) => <div className="mb-5 flex flex-wrap items-end justify-between gap-3"><div><h1 className="text-2xl font-extrabold tracking-tight">{title}</h1>{sub && <p className="text-sm text-slate-500">{sub}</p>}</div>{children}</div>;
export function Modal({ open, onClose, title, children }: { open: boolean; onClose: () => void; title: string; children: ReactNode }) {
  return <D.Root open={open} onOpenChange={(o) => !o && onClose()}><D.Portal><D.Overlay className="fixed inset-0 z-40 bg-ink/40" />
    <D.Content aria-describedby={undefined} className="fixed left-1/2 top-1/2 z-50 w-[92vw] max-w-md -translate-x-1/2 -translate-y-1/2 rounded-2xl bg-white p-5 shadow-xl">
      <div className="mb-4 flex items-center justify-between"><D.Title className="font-bold">{title}</D.Title><D.Close aria-label="Close"><X className="h-4 w-4" /></D.Close></div>{children}
    </D.Content></D.Portal></D.Root>;
}
export function FileIcon({ mime, className }: { mime: string; className?: string }) {
  const [I, c] = mime.startsWith('image/') ? [ImageIcon, 'text-violet-600 bg-violet-50'] : mime.includes('pdf') ? [FileText, 'text-rose-600 bg-rose-50'] : [FileType2, 'text-blue-600 bg-blue-50'];
  return <span className={cn('inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl', c, className)}><I className="h-5 w-5" /></span>;
}
export function UsageBar({ percent }: { percent: number }) {
  return <div role="progressbar" aria-label="Storage used" aria-valuenow={percent} aria-valuemin={0} aria-valuemax={100} className="h-2.5 overflow-hidden rounded-full bg-slate-100">
    <div className={cn('h-full rounded-full transition-all', percent >= 90 ? 'bg-red-500' : percent >= 70 ? 'bg-amber-500' : 'bg-brand-500')} style={{ width: `${Math.min(100, percent)}%` }} /></div>;
}
export const Logo = () => <span className="flex items-center gap-2 text-lg font-extrabold"><span className="flex h-8 w-8 items-center justify-center rounded-lg bg-brand-600 text-sm text-white">CD</span>CampusDrive</span>;
