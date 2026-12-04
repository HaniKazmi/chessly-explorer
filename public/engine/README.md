# Stockfish (WebAssembly)

The **lite, single-threaded** build of [Stockfish.js](https://github.com/nmrugg/stockfish.js)
19.0.1 (npm package `stockfish@19.0.1`, files `bin/stockfish-19-lite-single.{js,wasm}`),
a WebAssembly port of [Stockfish](https://github.com/official-stockfish/Stockfish).
GPL-3.0: see `Copying.txt`. Source: https://github.com/nmrugg/stockfish.js/tree/v19.0.1

It is copied here rather than installed because the npm package also holds the
full engine and is a 160 MB download. The lite build uses a smaller network
(weaker than full Stockfish, still far stronger than any human) and runs on one
thread, so it needs no cross-origin isolation and any static host serves it.
The app loads it in a Web Worker the first time the engine is switched on.

SHA-256, as shipped in the npm package:

```
ccb130d7ff29408531c47d859a49f91d59d4f482d05a53eb1a3231a4f624c91a  stockfish-19-lite-single.js
ee4f115bdb2d32cadf96cada104a05b5ec257d7ad6f57582190b49bc71f096de  stockfish-19-lite-single.wasm
```

To update: `npm pack stockfish@<version>`, copy the two `lite-single` files and
`Copying.txt` from the tarball, and change the file name in `src/lib/engine.ts`
(and the version here and in `EnginePanel.tsx`).
