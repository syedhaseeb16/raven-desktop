# Contributing

Thanks for helping improve Raven Desktop.

## Set up

1. Install [Node.js](https://nodejs.org) 22 or newer.
2. Run `npm install`.
3. Optionally, copy `.env.example` to `.env` and set `MAIN_VITE_DEFAULT_SERVER` to your test site.
4. Run `npm run dev`.

You need access to a Frappe site with Raven installed. A local [bench](https://github.com/frappe/bench) at `http://localhost:8000` works too: type that address on the sign-in screen.

## Before you open a pull request

```bash
npm run typecheck
npm test
```

Both must pass. Add a test next to the code (`something.test.ts`) when you add logic that can be tested without Electron, such as parsing, formatting or settings.

## Where things go

- **`src/main/`:** anything that talks to the server or the operating system (network, files, notifications, tray).
- **`src/preload/`:** the small, typed bridge the UI uses (`window.raven`). Keep it minimal.
- **`src/renderer/src/components/`:** React components.
- **`src/renderer/src/lib/`:** logic with no UI. It must not import from `components/`.

A new server method has to be added to the allowlist in `src/main/index.ts` before the UI can call it. Keep that list as narrow as possible.

## Style

- TypeScript, with 2-space indentation (see `.editorconfig`).
- Small, focused changes are easiest to review.
- Comments explain *why*, not what the code does.
- Messages shown to users should be short and friendly. Never show raw error codes.

## Reporting bugs

Open an issue at [github.com/syedhaseeb16/raven-desktop/issues](https://github.com/syedhaseeb16/raven-desktop/issues), or email [syedhaseeb16@gmail.com](mailto:syedhaseeb16@gmail.com). Please include:

- your OS and the app version (tray icon → About Raven)
- the Raven version on your server
- the steps to reproduce the problem

## License

By contributing, you agree that your contributions are licensed under the [MIT License](LICENSE).
