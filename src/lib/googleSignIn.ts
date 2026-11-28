// Google Identity Services' token popup, asking only for `openid email`: the
// function checks the token with Google and answers its own session, so the
// popup is needed once a month per device rather than once an hour.

interface TokenResponse {
  access_token?: string;
  error?: string;
  error_description?: string;
}

interface TokenClient {
  requestAccessToken(): void;
}

declare global {
  interface Window {
    google?: {
      accounts: {
        oauth2: {
          initTokenClient(config: {
            client_id: string;
            scope: string;
            callback: (response: TokenResponse) => void;
            error_callback?: (error: { type: string; message?: string }) => void;
          }): TokenClient;
        };
      };
    };
  }
}

const GIS_SRC = 'https://accounts.google.com/gsi/client';

let client: TokenClient | undefined;
let loading: Promise<void> | undefined;
let pending: { resolve: (token: string) => void; reject: (e: Error) => void } | undefined;

const settle = (fn: (p: NonNullable<typeof pending>) => void) => {
  const p = pending;
  pending = undefined;
  if (p) fn(p);
};

/**
 * Loads the GIS script and creates the token client ahead of the click. A
 * browser only allows the popup straight after a click, so neither can wait
 * for the press.
 */
export function prepareSignIn(clientId: string): Promise<void> {
  loading ??= new Promise<void>((resolve, reject) => {
    const script = document.createElement('script');
    script.src = GIS_SRC;
    script.async = true;
    script.onload = () => resolve();
    script.onerror = () => {
      loading = undefined;
      script.remove();
      reject(new Error('Couldn’t load Google sign-in (offline, or blocked by an extension?).'));
    };
    document.head.append(script);
  }).then(() => {
    client = window.google!.accounts.oauth2.initTokenClient({
      client_id: clientId,
      scope: 'openid email',
      // A dismissed consent screen arrives here too, with `error` and no token.
      callback: r =>
        settle(p => (r.access_token ? p.resolve(r.access_token) : p.reject(new Error(r.error_description || 'Sign-in was cancelled.')))),
      error_callback: e => settle(p => p.reject(new Error(e.type === 'popup_closed' ? 'Sign-in was cancelled.' : e.message || 'Sign-in failed.'))),
    });
  });
  return loading;
}

/** Opens the popup; must be called synchronously from a click handler. */
export function requestAccessToken(): Promise<string> {
  if (!client) return Promise.reject(new Error('Google sign-in is still loading. Try again in a moment.'));
  settle(p => p.reject(new Error('Sign-in was restarted.')));
  const result = new Promise<string>((resolve, reject) => (pending = { resolve, reject }));
  client.requestAccessToken();
  return result;
}
