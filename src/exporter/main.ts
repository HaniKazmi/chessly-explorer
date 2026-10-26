// Bookmarklet / console entry point. Runs on a chessly.com page so that API
// requests carry the user's session cookie.

import { isReleased, type ChesslyCourse } from '../shared/chesslyApi';
import { exportBook, fetchCourses } from './exportBook';

const HOST_ID = 'chessly-explorer-exporter';

const css = `
:host { all: initial; }
.backdrop { position: fixed; inset: 0; background: rgba(0,0,0,.55); z-index: 2147483647;
  display: flex; align-items: center; justify-content: center; font: 14px/1.4 system-ui, sans-serif; }
.panel { background: #fff; color: #1a1a1a; width: min(560px, calc(100vw - 32px)); max-height: calc(100vh - 32px);
  display: flex; flex-direction: column; border-radius: 10px; box-shadow: 0 10px 40px rgba(0,0,0,.4); }
header { padding: 16px 20px 8px; font-size: 18px; font-weight: 600; }
.body { padding: 0 20px; overflow: auto; flex: 1; }
.group { margin: 8px 0 12px; }
.group h3 { font-size: 13px; text-transform: uppercase; letter-spacing: .05em; color: #666; margin: 8px 0 4px; }
label { display: flex; gap: 8px; align-items: center; padding: 3px 0; cursor: pointer; }
.muted { color: #777; }
.row { display: flex; gap: 8px; margin: 8px 0; flex-wrap: wrap; }
footer { padding: 12px 20px 16px; display: flex; gap: 8px; justify-content: flex-end; border-top: 1px solid #eee; }
button { font: inherit; padding: 6px 14px; border-radius: 6px; border: 1px solid #bbb; background: #f6f6f6; cursor: pointer; }
button.primary { background: #2563eb; border-color: #2563eb; color: #fff; }
button:disabled { opacity: .5; cursor: default; }
progress { width: 100%; height: 14px; }
.status { margin: 8px 0; word-break: break-word; }
.error { color: #b91c1c; white-space: pre-wrap; }
ul { margin: 4px 0; padding-left: 18px; }
`;

// Props are loosely typed: Partial<HTMLElementTagNameMap[K]> makes TypeScript's
// union checking blow up at call sites with many children.
function h<K extends keyof HTMLElementTagNameMap>(tag: K, props: Record<string, unknown> = {}, ...children: (Node | string)[]): HTMLElementTagNameMap[K] {
  const el = Object.assign(document.createElement(tag), props) as HTMLElementTagNameMap[K];
  el.append(...children);
  return el;
}

function download(data: string, filename: string) {
  const url = URL.createObjectURL(new Blob([data], { type: 'application/json' }));
  const a = h('a', { href: url, download: filename });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

async function run() {
  document.getElementById(HOST_ID)?.remove();
  if (!/(^|\.)chessly\.com$/.test(location.hostname)) {
    alert('Chessly book exporter: open chessly.com (logged in) and run this there.');
    return;
  }

  const host = h('div', { id: HOST_ID });
  const root = host.attachShadow({ mode: 'open' });
  root.append(h('style', { textContent: css }));
  const body = h('div', { className: 'body' });
  const footer = h('footer');
  const panel = h('div', { className: 'panel' }, h('header', { textContent: 'Export Chessly courses' }), body, footer);
  root.append(h('div', { className: 'backdrop' }, panel));
  document.body.append(host);

  const abort = new AbortController();
  const close = () => {
    abort.abort();
    host.remove();
  };
  const closeBtn = h('button', { textContent: 'Close', onclick: close });

  body.append(h('p', { className: 'status', textContent: 'Loading your courses…' }));
  footer.append(closeBtn);

  let courses: ChesslyCourse[];
  try {
    courses = (await fetchCourses({ signal: abort.signal })).filter(isReleased);
  } catch (e) {
    body.replaceChildren(
      h('p', {
        className: 'error',
        textContent: `Couldn't load the course list (${e instanceof Error ? e.message : e}).\nMake sure you're logged in to chessly.com in this tab.`,
      }),
    );
    return;
  }

  const boxes = new Map<string, HTMLInputElement>();
  const group = (title: string, list: ChesslyCourse[]) =>
    h(
      'div',
      { className: 'group' },
      h('h3', { textContent: title }),
      ...list.map(c => {
        const box = h('input', { type: 'checkbox', checked: true });
        boxes.set(c.id, box);
        return h('label', {}, box, c.name);
      }),
    );
  const setAll = (v: boolean) => boxes.forEach(b => (b.checked = v));
  body.replaceChildren(
    h('p', {
      className: 'muted',
      textContent:
        'Choose the courses to include. Only course content is read (moves and comments); your progress is not touched. The file stays on your computer.',
    }),
    h('div', { className: 'row' }, h('button', { textContent: 'All', onclick: () => setAll(true) }), h('button', { textContent: 'None', onclick: () => setAll(false) })),
    group('White', courses.filter(c => c.color === 'W')),
    group('Black', courses.filter(c => c.color !== 'W')),
  );

  const exportBtn = h('button', { className: 'primary', textContent: 'Export' });
  footer.replaceChildren(closeBtn, exportBtn);
  exportBtn.onclick = async () => {
    let saveBtn: HTMLButtonElement | undefined;
    const selected = courses.filter(c => boxes.get(c.id)?.checked);
    if (!selected.length) return;
    exportBtn.disabled = true;
    const bar = h('progress', { max: 1, value: 0 });
    const status = h('p', { className: 'status' });
    body.replaceChildren(h('p', { textContent: `Exporting ${selected.length} course(s)…` }), bar, status);
    try {
      const { book, failures } = await exportBook(selected, {
        signal: abort.signal,
        onProgress: p => {
          bar.max = Math.max(1, p.total);
          bar.value = p.done;
          status.textContent = `${p.done}/${p.total} · ${p.label}`;
        },
      });
      const json = JSON.stringify(book);
      // The export runs for minutes, so by the time it finishes the browser no
      // longer counts the Export click as a user gesture. Chrome lets the first
      // download from a page through without one but silently blocks repeats,
      // so the Save button (a fresh click) is the path that always works.
      download(json, 'chessly-book.json');
      saveBtn = h('button', { className: 'primary', textContent: 'Save chessly-book.json', onclick: () => download(json, 'chessly-book.json') });
      const n = Object.keys(book.positions).length;
      body.replaceChildren(
        h('p', { textContent: `Done: ${book.courses.length} course(s), ${book.studies.length} studies, ${n} positions.` }),
        h('p', { textContent: 'Your browser should be saving chessly-book.json. If it isn’t in your downloads, click Save.' }),
        h('p', { className: 'muted', textContent: 'Import it in Chessly Explorer. Keep the file private: it contains paid course content.' }),
        ...(failures.length
          ? [h('p', { className: 'error', textContent: `${failures.length} study/studies could not be downloaded and are missing:` }), h('ul', {}, ...failures.map(f => h('li', { textContent: f })))]
          : []),
      );
    } catch (e) {
      if (abort.signal.aborted) return;
      body.replaceChildren(h('p', { className: 'error', textContent: `Export failed: ${e instanceof Error ? e.message : e}` }));
    }
    footer.replaceChildren(closeBtn, ...(saveBtn ? [saveBtn] : []));
  };
}

run();
