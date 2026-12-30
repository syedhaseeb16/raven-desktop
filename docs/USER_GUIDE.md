# Raven Desktop – User Guide

Raven Desktop is a desktop app for Mac and Windows for [Raven](https://github.com/The-Commit-Company/raven), the open-source team chat for Frappe and ERPNext. It works with any Raven workspace: you just need your organisation's workspace URL.

**Current version: 0.7.0**

> **What's new in 0.7.0**
> - **Any Raven workspace:** set your organisation's workspace URL on the sign-in screen, or switch later from your profile menu.
> - **Voice notes:** hold 🎤 in the message box to record, let go to send. Move away from the button before letting go to cancel.
> - **Zoom photos:** in the full-size view, scroll or pinch to zoom, double-click to zoom in, and drag to move around. Or use the **− / + buttons**.
> - **Muted chats stay quiet:** muted chats no longer ring, not even for @mentions (you still see the pop-up). You can turn this off in Preferences.
> - **Ring again for unread messages:** Raven rings again every 30 seconds until you read a new message. Change the timing or turn it off in Preferences.
> - **Works without internet at start-up:** if your laptop starts with no internet, Raven opens your last chats and recent messages instead of the login screen. It updates by itself when you're back online.
>
> **0.6.0:** ERP ticket cards in chat · Copy image · Copy text from an image

> **Why does my computer warn me?**
> Raven isn't in the Mac App Store or Microsoft Store yet, and it isn't signed with a paid certificate.
> Your Mac or Windows PC will warn you the first time you open it. This is expected. The steps below show how to allow it. You only do this once.

---

## 1. Download

Get the latest installer from the shared Drive folder:

**https://drive.google.com/drive/folders/1AtgzP8v85WcXPInLcA26tlN7Dq0J75HK**

Pick the right file for your computer. The `x.y.z` in each name is the version number:

| Your computer | File to download |
|---|---|
| Mac with Apple chip (M1, M2, M3, M4) | `Raven-x.y.z-arm64.dmg` |
| Mac with Intel chip | `Raven-x.y.z.dmg` |
| Windows 10 / 11 | `Raven-Setup-x.y.z.exe` |

**Not sure which Mac you have?** Click the Apple menu  → **About This Mac**.
- If it says **Chip: Apple M1/M2/M3/M4**, take the `arm64` file.
- If it says **Processor: Intel**, take the other `.dmg`.

---

## 2. Install on Mac

1. Open the downloaded `.dmg` file.
2. Drag **Raven** into the **Applications** folder.
3. Eject the Raven disk: right-click it on the desktop → **Eject**.

### First time you open Raven

Your Mac will say something like *"Raven can't be opened because Apple cannot check it for malicious software"*.

**On macOS 15 (Sequoia) or newer:**
1. Open Raven from Applications. When the warning appears, click **Done**. Do **not** click "Move to Trash".
2. Open **System Settings** → **Privacy & Security**.
3. Scroll down to **Security**. You'll see *"Raven was blocked to protect your Mac"*. Click **Open Anyway**.
4. Enter your Mac password, then click **Open Anyway** again.

**On macOS 14 (Sonoma) or older:**
1. In **Applications**, **right-click** (or Control-click) **Raven** → **Open**.
2. Click **Open** in the warning box.

From then on, Raven opens normally like any other app.

### If it says "Raven is damaged and can't be opened"

The app isn't damaged; macOS says this about some downloaded apps that aren't signed.
1. Open **Terminal**: press ⌘ Space, type *Terminal*, press Enter.
2. Paste this line and press Enter:
   ```
   xattr -cr /Applications/Raven.app
   ```
3. Open Raven again.

Next, turn on notifications. See **section 5**.

---

## 3. Install on Windows

1. **Your browser may warn about the download.** Chrome or Edge may say *"Raven-Setup.exe isn't commonly downloaded"*.
   - Chrome: click **⋮** or the arrow → **Keep**.
   - Edge: click **…** → **Keep** → **Show more** → **Keep anyway**.
2. **Double-click** `Raven-Setup-x.y.z.exe`.
3. **Windows SmartScreen** shows *"Windows protected your PC"*:
   - Click **More info**.
   - Click **Run anyway**.
4. Follow the installer: choose where to install, or keep the default, then click **Install** → **Finish**.
5. Raven appears in the **Start menu** and as a desktop shortcut.

If your antivirus asks about Raven, choose **Allow**.

Next, turn on notifications. See **section 5**.

---

## 4. Sign in

Open Raven, enter your **workspace URL**, and sign in with the same username and password you use for Raven in the browser, plus your OTP if you use one.

**Workspace URL:** the address where your team opens Raven in the browser, e.g. `erp.your-company.com`. If it's already filled in and you need a different one, click **Change** and type its address. Raven checks the address before you sign in.
To switch later: click your photo (bottom-left) → **Change workspace URL…**. This signs you out of the current workspace.

---

## 5. Turn on notifications

You get a notification for direct messages, @mentions and thread replies. In channels, you get one when Raven is in the background.

### On Mac
1. Open **System Settings** → **Notifications**.
2. Find **Raven** in the list and click it.
3. Turn on **Allow notifications**.
4. Set the alert style to **Banners** (they disappear by themselves) or **Alerts** (they stay until you close them).
5. Turn on **Play sound for notifications**, **Show in Notification Centre** and **Badge application icon**. The badge is the red number of unread messages on Raven's Dock icon.
6. Check **Focus** / **Do Not Disturb** in Control Centre is **off**, or Raven's notifications will be silenced.

> If macOS blocks Raven's notifications (this can happen because the app isn't signed yet), Raven shows its **own pop-up** in the top-right corner instead, with sound, so you won't miss messages.

### On Windows
1. Open **Settings** → **System** → **Notifications**.
2. Make sure **Notifications** is **On**.
3. Scroll to **Raven** in the list of apps and turn it **On**.
4. Click **Raven** to choose banners, sound and whether it shows in Notification Centre.
5. Check **Do not disturb** / **Focus assist** is **off**.

### In Raven
Open **Preferences** (⌘, on Mac, Ctrl+, on Windows) → **Notifications**:
- **Play a sound for new notifications.** Pick a sound; **🔔 Raven default** is the standard one.
- **Show message text in notifications.** Turn this off for privacy, and notifications then just say "New message".
- **🔕 Muted chats never ring.** On by default: muted chats stay silent even when someone @mentions you, but you still see the pop-up. Turn it off to hear @mentions in muted chats.
- **🔁 Ring again while a new message is unread.** Every 30 seconds by default. Choose 15 seconds, 1, 2 or 5 minutes, or **Off**. It stops as soon as you open the chat.
- **Send a test notification**, to check everything works.

Also good to know:
- **Do not disturb:** click your photo (bottom-left) → set **Do not disturb** to pause all notifications.
- **Mute a busy channel:** click 🔔 in the channel's header. Muted channels only notify you when someone @mentions you, and then silently unless you change the setting above.

---

## 6. What you can do in Raven

### Chats & channels
- **Channels and direct messages**, just like Slack. Create channels with ＋ next to *Channels*.
- **Newest first:** channels and direct messages with the latest message move to the top.
- **Pin your favourites** to the top: hover a chat and click 📌, or right-click → *Pin to top*. Up to **5 direct messages** and **3 channels**.
- **Channel groups:** organise channels into your own folders (e.g. *Projects*, *Teams*). Click 📁 next to *Channels*, or right-click a channel → *Move to group*. Right-click a group to rename, sort or delete it. Groups are saved to your profile, so Raven web shows them too.
- **Resize the sidebar:** drag its edge, or drag the line between *Channels* and *Direct messages*.
- **Hide the sidebar:** click the 📌 in the top corner (or ⌘⇧D / Ctrl+Shift+D). Move the mouse to the left edge to slide it out.
- **Online / offline:** the pill at the top right shows your connection. Messages you send while offline are kept (grey, "Waiting for connection") and **sent automatically** when you're back online.
- **🌴 On leave** (needs Frappe HR): colleagues on approved leave show a 🌴 badge on their photo. Your own approved leave sets your status automatically.

### Messages
- **Formatting:** **bold**, *italic*, ~~strike~~, `code`, links, quotes, lists and code blocks. Use the toolbar, the shortcuts below, or type markdown (`*bold*`, `> quote`, `- list`).
- **Emoji:** type `:` for popular emoji, or `:fire` to search, then press Enter. Or click 😊.
- **Reactions:** hover a message for quick reactions, or *Add reaction* for every emoji plus your team's **custom emoji**. You can add custom emoji there too.
- **Hover a message** to: reply, reply in a thread, forward it to another chat, *Remind me about this*, or *Save for later*.
- **Replies:** click a reply's quote to jump back to the original message, even if it's far up the chat.
- **Threads:** you can reply in any thread in your channels. Raven joins you to the thread automatically.
- **Who reacted:** hover a reaction to see who reacted. Your own reactions show the moment you click.
- **Right-click** (or two-finger click) for **Copy**, **Cut** and **Paste**. On an image, right-click → **Copy image**.
- **ERP tickets:** Tasks and other ERP documents sent to you show as a card with the number and title. Click to open in the ERP, or copy the link.
- **Copy text from an image:** click a photo or screenshot to open it, click **Copy text**, then drag a box over the text you want (or just click for all of it). The text is copied and ready to paste. The first time, Raven needs the internet for a few seconds to set this up. It reads English text.
- **More (⋯) on a message:** copy text, add to notes, pin to channel, mark unread from here, *Seen by…*, and edit or delete your own.
- **Edit your last message:** press ↑ in an empty message box.
- **Files, photos & videos:** attach with ＋, drag and drop, or paste. Photos show as previews (click to enlarge), videos play right in the chat.
- **Voice notes:** press and hold 🎤 next to Send, speak, and let go to send. While recording you see a red timer. Move away from the button before letting go to cancel. Up to 5 minutes. The first time, allow Raven to use the microphone.
- **Zoom a photo:** click a photo to open it, then scroll or pinch to zoom, double-click to zoom in, and drag to move around. Use **− / 100% / +** at the bottom, or the keys **+**, **−** and **0**.
- **Polls:** click 📊 in the message box (channels only).
- **Schedule a message:** click 🕒 next to Send to send it later.
- **Daily standup** (if your workspace has a Daily Standup form): fill in the daily standup form right inside Raven. Question 1 starts with what you planned last time, so you only need to adjust it. Click **🕘 History** to see your earlier standups beside the form.

### Message effects (`!!`)
Type **`!!`** in the message box to see the list, or type one of these codes in your message. When it's sent, **everyone in the chat** sees a short animation, and the code shows as its emoji.
Turn effects off in **Preferences → General** if you don't want them.

| Code | Shows as | What happens |
|---|---|---|
| `!!birthday` | 🎂 | Birthday card with balloons floating up (add a name: !!birthday Ali) |
| `!!bravo` | 👏 | A giant clap, clap, clap |
| `!!congrats` | 🏆 | Trophy rises with fireworks |
| `!!party` | 🎉 | Confetti poppers burst |
| `!!anniversary` | 🥂 | Two glasses clink: cheers! |
| `!!promotion` | 📈 | The chart shoots up to the top |
| `!!newyear` | 🎆 | Fireworks across the sky |
| `!!welcome` | 👋 | A big friendly wave with confetti |
| `!!farewell` | 🥲 | Waves goodbye and flies away |
| `!!thanks` | 🙏 | Folded hands with hearts rising |
| `!!hug` | 🤗 | A warm hug that grows, hearts around |
| `!!highfive` | 🙌 | Two hands slap together: 💥 |
| `!!teamwork` | 🤝 | Hands come together from both sides |
| `!!idea` | 💡 | A lightbulb switches on and glows |
| `!!meeting` | 📅 | Alarm clock rings for the meeting |
| `!!gm` | ☀️ | The sun rises: good morning |
| `!!gn` | 🌙 | The moon rises and stars twinkle |
| `!!lunch` | 🍽️ | Food drops onto the table |
| `!!chai` | ☕ | A cup of chai steams |
| `!!coffee` | ☕ | Hot coffee steams |
| `!!biryani` | 🍛 | A plate of biryani lands, steaming |
| `!!pizza` | 🍕 | Pizza slices pile up |
| `!!icecream` | 🍦 | Ice cream cones pile up |
| `!!sleepy` | 😴 | Sleepy face with Zzz floating |
| `!!monday` | 😩 | Monday mood: the face droops |
| `!!friday` | 🕺 | Friday dance party |
| `!!weekend` | 🏖️ | Sunglasses drop on: weekend! |
| `!!holiday` | 🌴 | A plane flies off on holiday |
| `!!salary` | 💰 | Money rains down |
| `!!deploy` | 🚀 | Deployment: the package flies from Dev to Live, lands, Done ✅ |
| `!!shipit` | ✈️ | Ship it: same deployment flight, Dev → Live, Done ✅ |
| `!!bug` | 🐛 | Bugs crawl across the screen |
| `!!fixed` | ✅ | Hammer taps, then a big ✅ |
| `!!love` | ❤️ | Hearts float up |
| `!!lol` | 😂 | Laughing faces roll across |
| `!!wow` | 🤯 | Mind blown: it explodes |
| `!!fire` | 🔥 | Flames rise along the bottom |
| `!!star` | ⭐ | Stars twinkle all over |
| `!!cool` | 😎 | Sunglasses drop in: deal with it |
| `!!facepalm` | 🤦 | Facepalm |
| `!!oops` | 🙈 | Oops, hide the eyes |
| `!!gg` | 🎮 | Good game: the controller spins |
| `!!luck` | 🍀 | Lucky clover spins with sparkles |
| `!!getwell` | 💐 | Flowers float up |
| `!!eid` | 🌙 | Crescent moon rises, lanterns and stars |
| `!!ramadan` | 🕌 | Moon over the mosque, stars twinkle |
| `!!pakistan` | 🇵🇰 | The flag waves, green and white rise |
| `!!cricket` | 🏏 | Bat swings, ball flies out: SIX! |
| `!!bowled` | 🦆 | Clean bowled on zero: stumps fly, 0️⃣, a duck waddles off |
| `!!snow` | ❄️ | Gentle snowfall |
| `!!rainbow` | 🌈 | A rainbow arcs across the sky |
| `!!rain` | 🌧️ | Rain of any emoji (add one: !!rain 🍕) |
| `!!catmouse` | 🐱 | Cat chases mouse, then they dance together 🎶 |
| `!!snap` | 🫰 | Thanos snap: half the app turns to dust, then comes back |

Tip: `!!birthday Ali` puts the name on the card, and `!!rain 🍕` makes it rain any emoji you choose.

### Notes, reminders & saved
- **Notes** (⌘⇧N): your private notepad with **headings** (H1, H2, H3, or type `# `, `## `, `### `), formatting, highlighter colours, note colours, pin to top and reminders. You can **paste, drop or insert images and screenshots**, resize them (drag the corner, or right-click → size) and copy them out again. *Notes are saved on this computer only.*
- **Reminders:** *Remind me about this* on any message, or on a note. Raven tells you when it's time.
- **Later** (⌘⇧S): messages you saved for later.
- **Threads** (⌘⇧T) and **Activity** (⌘⇧M): replies, @mentions and reactions in one place. More load as you scroll.

### Look & feel (Preferences → Appearance)
- **Message style:** *Simple* (all messages on the left) or *Bubbles* (yours on the right in light blue, like WhatsApp).
- **Themes:** Aubergine, Sarmaaya, Hoth (light), Ocean, Forest, Sunset, Solarized Light, Midnight, GitHub Dark, Dracula, Nord, One Dark, Monokai, Solarized Dark, Catppuccin Mocha, Gruvbox, Graphite. Or pick your own colours.
- **Dark message area**, for a full dark mode.
- **Privacy blur 🙈:** blur messages until you hover over them, in one chat (🙈 in the chat header) or every chat (Preferences → General). Handy when sharing your screen.
- **Profile:** change your photo and name, and set a status (e.g. *📅 In a meeting*) and availability (Available, Away, Do not disturb).

### Reading a chat
- When you scroll up, a soft shadow and a **↓ button** show there are newer messages below; click it to jump to the newest.
- **⌘K** (Ctrl+K): search messages and files, or jump straight to any channel or person.

### Keyboard shortcuts
Press **⌘/** (Ctrl+/ on Windows) in Raven to see them all. On Windows, use **Ctrl** for ⌘, **Alt** for ⌥ and **Shift** for ⇧.

| Shortcut | Does |
|---|---|
| ⌘K | Search / jump to a conversation |
| ⌘N | Find or start a direct message |
| ⌥↑ / ⌥↓ | Previous / next conversation |
| ⌥⇧↑ / ⌥⇧↓ | Previous / next **unread** conversation |
| ⌘⇧T / ⌘⇧M / ⌘⇧S / ⌘⇧N | Threads / Activity / Later / Notes |
| ⌘⇧D | Hide or show the sidebar |
| ⌘, | Preferences |
| Enter / ⇧Enter | Send / new line |
| ⌘B / ⌘I / ⌘⇧X / ⌘E | Bold / italic / strike / code |

---

## 7. Good to know

- **Closing the window doesn't quit Raven.** It keeps running in the menu bar (Mac) or system tray (Windows), so you keep getting messages.
  To quit completely, click the Raven icon in the menu bar or tray → **Quit Raven**, or press **⌘Q** on Mac.
- **Start Raven when your computer starts:** Raven → Preferences → General.
- **Notes are saved on your computer only.** They don't move to a new computer.
- **Opening your laptop:** Raven reconnects by itself and loads the messages you missed. No refresh needed.

---

## 8. Updating

When a new version is out, Raven shows **"Raven x.y.z is available"** when you open it.

1. Click **Download update**. The Drive folder opens.
2. Download the new file for your computer, as in step 1.
3. **Quit Raven fully:** menu bar or tray icon → **Quit Raven**.
4. Install the new file the same way as before. It replaces the old version. Your login and settings are kept.

You may see the Mac or Windows warning again for the new version. Allow it the same way.

---

## 9. Uninstall

- **Mac:** quit Raven, then drag **Raven** from Applications to the Trash.
- **Windows:** **Settings** → **Apps** → **Raven** → **Uninstall**.

---

**Problems?** Contact the IT / tech team.

---

## Credits

Developed by **Syed Haseeb** · Powered by **Sarmaaya Digital** ([sarmaaya.pk](https://sarmaaya.pk))

Special thanks to:
- **Syed Sheraz Hussain**, for valuable contributions and suggestions
- **Osama Ehsan Qureshi**, for valuable contributions and suggestions
- **The whole Tech Team**, for their support and motivation
