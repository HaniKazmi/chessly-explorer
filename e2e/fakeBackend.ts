import type { Page, Request } from '@playwright/test';

// The build under test points at https://book.test (see playwright.config.ts).
// These stand in for Google's sign-in script and Plot Device's sheets
// function, so no test reaches Google.

export const BOOK_URL = 'https://book.test';

export interface FakeBackend {
  /** What GET /book answers next; null for a 401 (session over). */
  book: { body: object; etag: string } | null;
  /** Whether POST /session admits the account. */
  allowed: boolean;
  bookRequests: Request[];
}

export async function fakeBackend(page: Page, initial: Partial<FakeBackend> = {}): Promise<FakeBackend> {
  const state: FakeBackend = { book: null, allowed: true, bookRequests: [], ...initial };

  // GIS's token popup, answering at once with an access token.
  await page.route('https://accounts.google.com/gsi/client', route =>
    route.fulfill({
      contentType: 'text/javascript',
      body: `window.google = { accounts: { oauth2: { initTokenClient: cfg => ({
        requestAccessToken: () => setTimeout(() => cfg.callback({ access_token: 'ya29.fake' }), 0),
      }) } } };`,
    }),
  );

  await page.route(`${BOOK_URL}/**`, async route => {
    const req = route.request();
    const cors = {
      'access-control-allow-origin': (await req.headerValue('origin')) ?? '*',
      'access-control-allow-headers': 'x-plot-session, content-type, if-none-match',
      'access-control-allow-methods': 'GET, POST',
      'access-control-expose-headers': 'ETag',
    };
    const json = (status: number, body: unknown, headers: Record<string, string> = {}) =>
      route.fulfill({ status, headers: { ...cors, 'content-type': 'application/json', ...headers }, body: JSON.stringify(body) });
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
    const path = new URL(req.url()).pathname;
    if (path === '/session') {
      if (JSON.parse(req.postData() ?? '{}').accessToken !== 'ya29.fake') return json(401, { error: 'Session refused' });
      if (!state.allowed) return json(403, { error: 'This account cannot read these sheets.' });
      const payload = Buffer.from(JSON.stringify({ email: 'me@example.com', exp: 0 })).toString('base64url');
      return json(200, { token: `v1.${payload}.sig`, expiresAt: Date.now() + 30 * 86_400_000 });
    }
    if (path === '/book') {
      state.bookRequests.push(req);
      if (!(await req.headerValue('x-plot-session'))?.startsWith('v1.') || !state.book) return json(401, { error: 'Session refused' });
      if ((await req.headerValue('if-none-match')) === state.book.etag) return route.fulfill({ status: 304, headers: { ...cors, etag: state.book.etag } });
      return json(200, state.book.body, { etag: state.book.etag });
    }
    return json(404, { error: 'Not found' });
  });
  return state;
}
