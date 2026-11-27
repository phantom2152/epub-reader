# Epub Reader

A personal EPUB reader: [open the web app](https://phantom2152.github.io/epub-reader/).

## Data

The web app stores data in browser storage (IndexedDB). The desktop app stores it in the Tauri app data directory. They do not sync.

## Web

Prerequisite: [Bun](https://bun.sh/).

```sh
bun install
bun run dev
```

## Native app

Uses Tauri. Prerequisites: Bun, Rust, and [Tauri system prerequisites](https://v2.tauri.app/start/prerequisites/).

```sh
bun install
bun run tauri dev
bun run tauri build
```

Packaged apps are written to `src-tauri/target/release/bundle/`.

## License

[MIT](LICENSE)
