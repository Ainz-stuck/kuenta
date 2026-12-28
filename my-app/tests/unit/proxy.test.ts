import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mockCreateServerClient = vi.fn();

vi.mock('@supabase/ssr', () => ({
  createServerClient: (...args: unknown[]) => mockCreateServerClient(...args),
}));

import { proxy } from '@/src/proxy';

const previousEnv: Record<string, string | undefined> = {};

function stubSupabaseAuth(opts: {
  authenticated: boolean;
  refreshedCookie?: { name: string; value: string };
}) {
  mockCreateServerClient.mockImplementationOnce(
    (_url: string, _key: string, config: { cookies: { setAll: (c: Array<{ name: string; value: string; options?: Record<string, unknown> }>) => void } }) => ({
      auth: {
        getClaims: vi.fn(async () => {
          if (opts.refreshedCookie) {
            config.cookies.setAll([
              {
                name: opts.refreshedCookie.name,
                value: opts.refreshedCookie.value,
                options: { path: '/' },
              },
            ]);
          }
          if (opts.authenticated) {
            return {
              data: { claims: { sub: '00000000-0000-4000-8000-000000000001' } },
              error: null,
            };
          }
          return { data: null, error: null };
        }),
      },
    })
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  previousEnv.NEXT_PUBLIC_SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL;
  previousEnv.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY =
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://kuenta.supabase.co';
  process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_test';
});

afterEach(() => {
  for (const [key, val] of Object.entries(previousEnv)) {
    if (val === undefined) {
      delete process.env[key];
    } else {
      process.env[key] = val;
    }
  }
});

describe('src/proxy.ts auth & redirect protection', () => {
  it('redirects unauthenticated requests on all protected prefixes and preserves ?next=', async () => {
    const protectedPaths = [
      '/dashboard',
      '/transactions',
      '/budgets?month=2026-12',
      '/settings',
      '/settings/profile',
    ];

    for (const pathWithQuery of protectedPaths) {
      stubSupabaseAuth({
        authenticated: false,
        refreshedCookie: { name: 'sb-refresh', value: 'cleared' },
      });

      const res = await proxy(
        new NextRequest(`http://localhost:3000${pathWithQuery}`)
      );

      expect(res.status).toBe(307);
      const location = res.headers.get('location');
      expect(location).toBeTruthy();
      const target = new URL(location!);
      expect(target.pathname).toBe('/login');
      expect(target.searchParams.get('next')).toBe(pathWithQuery);
      expect(res.cookies.get('sb-refresh')?.value).toBe('cleared');
    }
  });

  it('bounces authenticated users away from /login and /signup to /dashboard while preserving cookies', async () => {
    for (const authRoute of ['/login', '/signup']) {
      stubSupabaseAuth({
        authenticated: true,
        refreshedCookie: { name: 'sb-access', value: 'fresh-token' },
      });

      const res = await proxy(
        new NextRequest(`http://localhost:3000${authRoute}`)
      );

      expect(res.status).toBe(307);
      const target = new URL(res.headers.get('location')!);
      expect(target.pathname).toBe('/dashboard');
      expect(res.cookies.get('sb-access')?.value).toBe('fresh-token');
    }
  });

  it('allows authenticated users through protected routes and preserves refreshed cookies', async () => {
    stubSupabaseAuth({
      authenticated: true,
      refreshedCookie: { name: 'sb-access', value: 'fresh-token' },
    });

    const res = await proxy(new NextRequest('http://localhost:3000/settings'));

    expect(res.status).toBe(200);
    expect(res.headers.get('location')).toBeNull();
    expect(res.cookies.get('sb-access')?.value).toBe('fresh-token');
  });

  it('allows /reset-password and / for both unauthenticated and authenticated users', async () => {
    for (const authenticated of [false, true]) {
      for (const path of ['/', '/reset-password']) {
        stubSupabaseAuth({ authenticated });

        const res = await proxy(new NextRequest(`http://localhost:3000${path}`));

        expect(res.status).toBe(200);
        expect(res.headers.get('location')).toBeNull();
      }
    }
  });
});
