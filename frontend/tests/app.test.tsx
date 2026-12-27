import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import App from '../src/App';
import { AuthProvider } from '../src/context/auth';

const json = (data: unknown, status = 200) => new Response(JSON.stringify(status < 300 ? { success: true, data } : { success: false, error: data }), { status });
function backend(routes: Record<string, () => Response>) {
  const fn = vi.fn(async (url: string) => {
    const hit = Object.keys(routes).find((k) => url.includes(k));
    return hit ? routes[hit]() : json({ items: [], total: 0, limit: 20 });
  });
  vi.stubGlobal('fetch', fn);
  return fn;
}
const show = (path: string) => render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><MemoryRouter initialEntries={[path]}><AuthProvider><App /></AuthProvider></MemoryRouter></QueryClientProvider>);
const signedIn = () => localStorage.setItem('campusdrive.session', JSON.stringify({ accessToken: 't', refreshToken: 'r', expiresAt: 0 }));
const workspace = { '/api/tenants/w1/usage': () => json({ quota: 15728640, used: 14680064, remaining: 1048576, percent: 93.33, files: 2, versions: 3, byType: [] }), '/api/auth/me': () => json({ id: 'u1', full_name: 'Asha', email: 'a@b.in' }) };
const tenants = { '/api/tenants': () => json([{ id: 'w1', name: 'Coding Club', role: 'owner' }]) };

describe('authentication and routing', () => {
  it('redirects a protected route to login', async () => {
    backend({}); show('/app/files');
    expect(await screen.findByRole('heading', { name: 'Welcome back' })).toBeTruthy();
  });
  it('shows validation and server errors', async () => {
    backend({ '/api/auth/login': () => json({ code: 'AUTH_FAILED', message: 'Incorrect email or password.' }, 401) });
    show('/login'); const u = userEvent.setup();
    await u.click(await screen.findByRole('button', { name: 'Log in' }));
    expect(await screen.findByText('Enter a valid email')).toBeTruthy();
    await u.type(screen.getByLabelText(/email/i), 'a@b.in'); await u.type(screen.getByLabelText(/^password/i), 'wrongpass');
    await u.click(screen.getByRole('button', { name: 'Log in' }));
    expect(await screen.findByText('Incorrect email or password.')).toBeTruthy();
  });
});

describe('workspace screens', () => {
  it('lists files and rejects an unsupported upload', async () => {
    signedIn();
    backend({ ...workspace, '/api/files?': () => json({ items: [{ id: 'f1', original_name: 'Minutes.pdf', mime_type: 'application/pdf', file_size: 2048, current_version: 2, uploader_name: 'Asha', uploaded_by: 'u1', created_at: new Date().toISOString() }], total: 1, limit: 20 }), ...tenants });
    show('/app/files');
    expect(await screen.findByText('Minutes.pdf')).toBeTruthy();
    await userEvent.setup({ applyAccept: false }).upload(screen.getByLabelText('Choose files'), new File(['x'], 'virus.exe'));
    expect(await screen.findByText('Only PDF, PNG, JPG and DOCX files are allowed.')).toBeTruthy();
  });
  it('warns when storage is almost full', async () => {
    signedIn(); backend({ ...workspace, ...tenants }); show('/app/storage');
    expect(await screen.findByText(/almost full/)).toBeTruthy();
    expect(screen.getByRole('progressbar').getAttribute('aria-valuenow')).toBe('93.33');
  });
  it('shows an expired public link clearly', async () => {
    backend({ '/s/abc': () => json({ code: 'LINK_EXPIRED', message: 'This share link has expired.' }, 410) }); show('/share/abc');
    await waitFor(() => expect(screen.getByText('This share link has expired.')).toBeTruthy());
  });
});
