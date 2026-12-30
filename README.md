# Raven Desktop

**A fast, native desktop app for [Raven](https://github.com/The-Commit-Company/raven), the open-source team chat for [Frappe](https://frappe.io) and [ERPNext](https://erpnext.com). A Slack-style chat client for Mac and Windows.**

![Version](https://img.shields.io/badge/version-0.8.0-blue)
![Platforms](https://img.shields.io/badge/platform-macOS%20%7C%20Windows-lightgrey)
![License: MIT](https://img.shields.io/badge/license-MIT-green)
![Electron](https://img.shields.io/badge/Electron-React%20%2B%20TypeScript-47848f)
[![GitHub stars](https://img.shields.io/github/stars/syedhaseeb16/raven-desktop?style=social)](https://github.com/syedhaseeb16/raven-desktop)

It connects to any Raven workspace: type your organisation's address on the sign-in screen (for example `erp.your-company.com`), then sign in with your Frappe account.

![Raven Desktop: a channel with messages, reactions and the sidebar](docs/screenshots/chat-light.png)

## Download

**[⬇️ Download for Mac and Windows](https://drive.google.com/drive/folders/1AtgzP8v85WcXPInLcA26tlN7Dq0J75HK?usp=drive_link)**

| Your computer | File to download |
|---|---|
| Mac with Apple chip (M1, M2, M3, M4) | `Raven-<version>-arm64.dmg` |
| Mac with Intel chip | `Raven-<version>.dmg` |
| Windows 10 / 11 | `Raven-Setup-<version>.exe` |

1. Download and install the file for your computer.
2. Open Raven and type your **workspace URL**, the address where your team opens Raven in the browser (for example `erp.your-company.com`).
3. Sign in with your usual username and password. That's it.

The installers aren't code-signed yet, so Mac and Windows ask for permission the first time. The [User Guide](docs/USER_GUIDE.md) shows how to allow it.

> Using the app, not building it? See the **[User Guide](docs/USER_GUIDE.md)**.

## Features

- Channels, direct messages and threads, with live updates, typing indicators and unread badges
- Rich text, @mentions, emoji (including your workspace's custom emoji), reactions, replies, forwarding and polls
- Files, images (zoom, copy, and copy text from an image) and voice notes
- ERP document cards: a Task or other Frappe document sent to a chat opens in your ERP
- Desktop notifications with sounds, muted chats, Do Not Disturb, and an optional repeat ring while a new message is unread
- Search, saved messages, reminders, scheduled messages and pinned messages
- Private notes on this computer, with headings, highlights and images
- Opens with your recent chats when there's no internet, and catches up once you're back online
- Themes, a privacy blur and keyboard shortcuts

## Screenshots

| Dark theme | 17 themes, plus your own colours |
|---|---|
| ![Dark theme](docs/screenshots/chat-dark.png) | ![Theme picker in Preferences](docs/screenshots/themes.png) |

| Notification settings |
|---|
| ![Notification sounds, muted chats and repeat ring](docs/screenshots/notifications.png) |

## Requirements

- A Frappe site with the **Raven** app installed, and a user account that can use Raven
- To build: [Node.js](https://nodejs.org) 22 or newer

## Getting started

```bash
git clone https://github.com/syedhaseeb16/raven-desktop.git
cd raven-desktop
npm install
npm run dev        # starts the app with hot reload
```

Optional build settings go in a `.env` file. Copy [`.env.example`](.env.example) and fill in what you need:

| Variable | What it does |
|---|---|
| `MAIN_VITE_DEFAULT_SERVER` | Workspace URL filled in on the sign-in screen |
| `MAIN_VITE_UPDATE_DOC` | Plain-text URL with the latest version number. If set, the app offers updates on launch |
| `MAIN_VITE_DOWNLOAD_URL` | Where users download new installers |

## Scripts

| Command | What it does |
|---|---|
| `npm run dev` | Run the app in development |
| `npm test` | Unit tests (`node --test`) |
| `npm run typecheck` | TypeScript check |
| `npm run build` | Build the app into `out/` |
| `npm run dist` | Build installers into `dist/`: Mac `.dmg` (Apple chip and Intel) and Windows `.exe` |
| `npm run icons` | Regenerate the app and tray icons from `scripts/make-icons.cjs` |

## Project structure

```
├── build/                  Icons used when packaging (electron-builder)
├── docs/                   User guide and screenshots
├── resources/              Files shipped with the app (tray icons)
├── scripts/                Developer scripts (icon generator)
└── src/
    ├── main/               Electron main process: all network calls, sign-in, live updates, notifications
    │   ├── index.ts        App start-up, windows, tray, IPC handlers
    │   ├── raven.ts        HTTP calls to the Frappe/Raven API
    │   ├── server.ts       Chosen workspace URL, site name and time zone
    │   ├── socket.ts       Live updates over socket.io
    │   └── …
    ├── preload/            The bridge between the main process and the UI (window.raven)
    └── renderer/           The UI (React)
        └── src/
            ├── components/ Screens and UI pieces (Workspace, MessagePane, Login, Prefs…)
            ├── lib/        Logic without UI: API client, formatting, settings, notifications…
            ├── styles/     Stylesheet
            └── assets/     Sounds
```

**How it fits together**

- **All networking happens in the main process.** The UI asks for data through `window.raven.call(method, args)`. The main process sends the request with the session cookie, so the cookie never reaches the page.
- **Only listed server methods can be called.** The main process allows a fixed list of Frappe/Raven methods, defined in `src/main/index.ts`.
- **Server files are served through `raven-file://`.** Images and other files are loaded through a protocol that adds the same session cookie.

## Organisation-specific features

A few features use server pieces that a standard Raven install may not have. Where those pieces are missing, the features hide themselves or fail quietly:

- **Daily standup form:** needs a `Daily Standup` doctype.
- **"On leave" status:** reads Frappe HR leave data.
- **Scheduled messages:** use the `Raven Scheduled Message` doctype.

## Contributing

Issues and pull requests are welcome. See [CONTRIBUTING.md](CONTRIBUTING.md), or [open an issue](https://github.com/syedhaseeb16/raven-desktop/issues).

If Raven Desktop is useful to your team, please ⭐ star the repo so others can find it.

## License

[MIT](LICENSE)

## Credits

Developed by **Syed Haseeb Ul Hussan** ([syedhaseeb16@gmail.com](mailto:syedhaseeb16@gmail.com)).
Powered by **Sarmaaya Digital**: [sarmaaya.pk](https://sarmaaya.pk)

With thanks to Syed Sheraz Hussain, Osama Ehsan Qureshi and the Sarmaaya Digital tech team.
Built for [Raven](https://github.com/The-Commit-Company/raven) by The Commit Company.

---

#raven #raven-chat #frappe #frappe-framework #erpnext #electron #react #typescript #desktop-app #team-chat #chat-app #messaging #slack-alternative #open-source #macos #windows
