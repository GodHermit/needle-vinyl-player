# Needle

Needle plays a USB turntable on your headphones or speakers, wired or Bluetooth, with a live equalizer. It runs in the browser or as a Mac app.

**[Open Needle in the browser](https://projects.olehproidakov.com/needle-vinyl-player/)** or **[download the Mac app](https://github.com/GodHermit/needle-vinyl-player/releases/latest/download/Needle-mac.dmg)**

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/screenshots/player-dark.png">
  <img src="docs/screenshots/player.png" alt="Needle playing a record: the turntable and sound menus, the live equalizer with the sound drawn as a line, the Stop button, the volume, and the outputs to play through, with AirPods chosen">
</picture>

Needle only listens. It does not record, has no accounts, and does not send the music over the internet. The Mac app gets new versions from GitHub; you can switch that off.

## Browser or Mac app

Both play records and look the same. The browser needs no installation. The Mac app has an audio engine of its own, which gives the cleanest sound and can do more with an output.

| | Browser | Mac app |
| --- | --- | --- |
| Runs on | Any computer, best in [Chrome](#browsers) | Macs with Apple silicon and macOS 13 or newer |
| Play through any output, change the sound, see the levels | Yes | Yes |
| **Spatial Audio** on AirPods | No | Yes, fixed or following your head |
| **Exclusive**: no other app can play on the output | No | Yes |
| Same **sample rate** for the turntable and the output | By hand | By itself, where the output allows it |
| The slider moves the **volume of the output**, and the music stays unchanged | No | Yes, if you switch it on |
| Works without internet | After the first visit | Yes |
| New versions | Needle says **Update ready** and waits for your click | Needle downloads them and installs them when you quit |

## Installing

### In the browser

[Open Needle](https://projects.olehproidakov.com/needle-vinyl-player/) and use it right away. To give it a window and an icon of its own, use the install button in the address bar of Chrome. In Safari on a Mac, use **File → Add to Dock**.

An update never reloads the page while a record plays.

### The Mac app

1. **[Download it](https://github.com/GodHermit/needle-vinyl-player/releases/latest/download/Needle-mac.dmg)**, open the file and drag Needle into Applications.
2. Open Needle once. macOS stops it, because Needle is not registered with Apple. Close that message.
3. Go to **System Settings → Privacy & Security**, scroll down and press **Open Anyway**.

After that, Needle updates itself. It downloads a new version in the background and says when it is ready, but not while a record plays. Press **Restart**, or go on; the new version is installed when you quit.

Every version is signed with the certificate of Needle. If a new one has another certificate, Needle does not install it, but asks you to download it once again. It also asks if your account may not change the app. macOS may then ask for the microphone again. All versions are on the [page with all releases](https://github.com/GodHermit/needle-vinyl-player/releases).

Needle asks GitHub for new versions when it opens, and once a day while it stays open. To switch that off, or to check right away, open the settings (the gear).

## Before the first record

1. Connect the turntable by USB. If it has a PHONO/LINE switch, set it to **LINE**.
2. Open Needle and press **Allow audio input**. Browsers and macOS call every audio input a microphone, so that is the word in their question.
3. Choose the turntable and an output, put a record on and press **Play**.

On a Mac, two settings are worth checking once:

- **Microphone mode**, for the browser and the Mac app. While Needle plays, open the microphone menu in the menu bar and choose **Standard**. *Voice Isolation* treats music as noise and removes parts of it.
- **Same sample rate**, only for the browser. Open **Audio MIDI Setup** and give the turntable and the output the same format, for example 48,000 Hz. The sound then does not need to be converted on its way. Some Bluetooth devices only offer 44,100 Hz; that works too.

## Using it

| Control | What it does |
| --- | --- |
| **Play / Stop** | Also on the space bar, the play/pause key and the buttons of headphones. |
| **Play through** | Switches the output, even while a record plays. The pencil gives an output its own name and icon. |
| **Sound** | Presets, or your own sound: **Adjust** draws it as a line with ten points over the live bars. **Reset** goes back to Flat. |
| **Volume** | Volume of Needle only. The Mac app can move the volume of the output instead. |
| **Show details** | Levels, sample rates, the buffer and a count of everything that could be heard as a click. |
| **Settings** (the gear) | A light or dark theme, or the one of the system. The instructions below the title can be hidden. The Mac app also has its updates here. |

With the **Flat** sound at 100% volume, Needle does not change a single sample. Presets that raise something make everything quieter by the same amount, so that loud music does not distort.

### Only in the Mac app

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/screenshots/mac-app-dark.png">
  <img src="docs/screenshots/mac-app.png" alt="The outputs in the Mac app, with AirPods chosen. Below them, “Play it as” offers Direct, Spatial Audio and Exclusive, and a switch lets left and right come from the sides">
</picture>

| Control | What it does |
| --- | --- |
| **Direct** | The music as it is. Other apps can play at the same time. |
| **Spatial Audio** | macOS places the music around you, on AirPods and some other headphones. Left and right come from your sides, or from in front of you. Choose **Fixed** or **Head Tracked** in the sound menu of your Mac. |
| **Exclusive** | Other apps are silent on the output until you press Stop. Choose an output first; it does not work with “System default”. |
| **Match the sample rate** | Gives the output the sample rate of the turntable while a record plays. On from the start, under **Show details**. |
| **Use the volume of the output** | The slider turns the headphones or speakers themselves up and down. Off at first, under **Show details**. |

### If something is wrong

| What you notice | What to try |
| --- | --- |
| Very quiet, thin sound | Set the switch on the turntable to **LINE**. |
| Dull or pumping sound | Set the macOS microphone mode to **Standard**. |
| Clicks, and **underruns** in the details | Choose the **Long** buffer in the details. |
| Clicks, and **output dropouts** in the details | The output itself loses sound. Move a Bluetooth speaker closer, or use a cable. The buffer cannot help here. |
| No turntable in the list | Unplug it and plug it in again. Check that the browser, or the Mac app, may use the microphone. On a Mac, that is in **System Settings → Privacy & Security → Microphone**. |

### Browsers

| Browser | What works |
| --- | --- |
| Chrome on a computer | Everything the browser version can do. |
| Safari, Firefox | **Basic mode**: the browser manages the buffer itself. Small gaps are possible and cannot be counted. |

## How it works

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/diagrams/sound-path-dark.svg">
  <img src="docs/diagrams/sound-path.svg" alt="The path of the sound. In the browser and in the Mac app, it goes from the turntable through reading, the ring buffer, the sound and the volume to the headphones or speakers. Flat goes around the sound filters. The Mac app can play directly, with Spatial Audio or exclusively">
</picture>

In both:

- **Flat** goes around the filters, so nothing is calculated that could change it.
- The turntable and the output each run on their own clock, so one is always slightly faster. The **ring buffer** (300, 600 or 1500 ms; 100 ms is for trying out) takes up the difference, and also covers sound that comes a little late. It goes back to its starting point only in quiet moments, such as the pause between two songs.

In the browser:

- The sound is read in a **worker** and buffered in an **AudioWorklet**, so a busy page does not lose any of it.
- The buffer can also be switched off; then the browser takes up the difference by itself.
- Browsers give the play/pause key only to pages that play a media file. A short silent file loops next to the music for that.
- [Workbox](https://developer.chrome.com/docs/workbox) stores the app in the browser ([`src/sw.ts`](src/sw.ts)).

In the Mac app:

- It shows the same page, but the sound never enters it. The engine is written in C++ for Core Audio and runs in a process of its own, so a crash there does not close the window.
- The engine passes the same tests of the buffer as the one for the browser.
- If the engine does not start, the one for the browser plays the music, and Needle says so.

```text
src/
  lib/audio/      capture, buffer, sound and devices; no React in here
  state/          what the interface shows, what is saved, the theme, updates
  components/     the interface; ui/ has the shared controls
  sw.ts           service worker for use without internet
e2e/              tests in a real Chrome with a simulated turntable
desktop/          the Mac app
  native/         the audio engine; core/ does not need a Mac, mac/ talks to Core Audio
  engine/         starts, stops and watches it, in a process of its own
  main/           window, menu, media keys and permissions
```

Made with React 19, TypeScript, Vite, Tailwind CSS, Radix UI, zustand and Workbox. The Mac app adds Electron and C++.

## Contributing

[`CONTRIBUTING.md`](CONTRIBUTING.md) explains how to run, test and release Needle.
