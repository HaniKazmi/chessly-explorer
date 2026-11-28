/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** Base URL of the sheets function that serves the book (Plot Device's functions/sheets). */
  readonly VITE_BOOK_URL?: string;
  /** OAuth client the Google sign-in popup runs under; the function accepts tokens for it only. */
  readonly VITE_GOOGLE_CLIENT_ID?: string;
}
