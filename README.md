# Needle

Needle plays a USB turntable on your headphones or speakers, wired or Bluetooth, with a live equalizer. It runs in the browser and works without internet after the first visit.

**[Open Needle](https://projects.olehproidakov.com/needle-vinyl-player/)** in the browser, or get the [Mac app](#the-mac-app) with Spatial Audio for AirPods and more control over the output.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/screenshots/player-dark.png">
  <img src="docs/screenshots/player.png" alt="Needle playing a record: the turntable and sound menus, the live equalizer with the sound drawn as a line, the Stop button, the volume, and the outputs to play through, with AirPods chosen">
</picture>

Needle only listens. It does not record, has no accounts, and sends nothing over the internet.

## Before the first record

You need a turntable with a USB output and, for the cleanest sound, Chrome on a computer.

1. Connect the turntable by USB. If it has a PHONO/LINE switch, set it to **LINE**.
2. Open Needle and press **Allow audio input**. The browser calls every audio input a microphone, so that is the word in its question.
3. Choose the turntable and an output, put a record on and press **Play**.

Two settings on a Mac are worth checking once:

- **Same sample rate.** Open **Audio MIDI Setup** and give the turntable and the output the same format, for example 48,000 Hz. The sound then does not need to be converted on its way. Some Bluetooth devices only offer 44,100 Hz; that works too.
- **Microphone mode.** While Needle plays, open the microphone menu in the menu bar and choose **Standard**. *Voice Isolation* treats music as noise and removes parts of it.

## Using it

| Control | What it does |
| --- | --- |
| **Play / Stop** | Also on the space bar, the play/pause key and the buttons of headphones. |
| **Play through** | Switches the output, even while a record plays. The pencil gives an output its own name and icon. |
| **Sound** | Presets, or your own sound: **Adjust** draws it as a line with ten points over the live bars. **Reset** goes back to Flat. |
| **Volume** | Volume of Needle only. |
| **Show details** | Levels, sample rates, the buffer and a count of everything that could be heard as a click. |
| **Settings** (the gear) | A light or dark theme, or the one of the system. The instructions below the title can be hidden. |

With the **Flat** sound at 100% volume, Needle does not change a single sample. Presets that raise something make everything quieter by the same amount, so that loud music does not distort.

### Install it

In Chrome, use the install button in the address bar. In Safari on a Mac, use **File → Add to Dock**. After one visit, Needle opens without internet. When there is a new version, it says **Update ready** and waits for your click. It never reloads while a record plays.

### The Mac app

The version in the browser is enough to play records. The Mac app has an audio engine of its own, which can do more with an output:

| | Browser | Mac app |
| --- | --- | --- |
| Play through any output, change the sound, see the levels | Yes | Yes |
| **Spatial Audio** on AirPods, fixed or following your head | No | Yes, with left and right from the front or from your sides |
| **Exclusive**: no other app can play on the output | No | Yes |
| Same **sample rate** for the turntable and the output | By hand, in Audio MIDI Setup | By itself, where the output allows it |
| The slider moves the **volume of the output**, and the music stays unchanged | No | Yes, if you switch it on |
| Works without installing anything, and on other computers | Yes | No, only on a Mac with Apple silicon and macOS 13 or newer |

**[Download the Mac app](https://github.com/GodHermit/needle-vinyl-player/releases/latest/download/Needle-mac.dmg)**, open the file and drag Needle into Applications.

Needle is not registered with Apple, so macOS stops it the first time. Open it once, close the warning, then go to **System Settings → Privacy & Security** and press **Open Anyway**. The app does not look for updates; a new version is on the [page with all releases](https://github.com/GodHermit/needle-vinyl-player/releases). After installing one, macOS may ask for the microphone again.

### If something is wrong

| What you notice | What to try |
| --- | --- |
| Very quiet, thin sound | Set the switch on the turntable to **LINE**. |
| Dull or pumping sound | Set the macOS microphone mode to **Standard**. |
| Clicks, and **underruns** in the details | Choose the **Long** buffer in the details. |
| Clicks, and **output dropouts** in the details | The output itself loses sound. Move a Bluetooth speaker closer, or use a cable. The buffer cannot help here. |
| No turntable in the list | Unplug it, plug it in again and check that the browser may use the microphone. |

### Browsers

| Browser | What works |
| --- | --- |
| Chrome on a computer | Everything. This is what Needle is made for. |
| Safari, Firefox | **Basic mode**: the browser manages the buffer itself. Small gaps are possible and cannot be counted. |

## How it works

```text
turntable → MediaStreamTrackProcessor → worker → AudioWorklet with a ring buffer → sound → volume → output
```

- The turntable and the output each run on their own clock, so one is always slightly faster. The **ring buffer** (300, 600 or 1500 ms; 100 ms is for trying out) takes up the difference. It is moved back to its middle only in quiet moments, such as the pause between two songs. It can also be switched off; then the browser takes up the difference by itself.
- The sound is read in a **worker**, so a busy page does not lose any of it.
- **Flat** goes around the filters, so nothing is calculated that could change it.
- Browsers give the play/pause key only to pages that play a media file. A short silent file loops next to the music for that.
- The **Mac app** shows the same page, but the sound never enters it. Its engine is written in C++ for Core Audio and runs in a process of its own, so a crash there does not close the window. It passes the same tests of the buffer as the one for the browser.
- [Workbox](https://developer.chrome.com/docs/workbox) stores the app in the browser ([`src/sw.ts`](src/sw.ts)).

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

## Development

```sh
yarn install
yarn dev          # http://localhost:5173/needle-vinyl-player/
yarn test         # unit and component tests
yarn test:e2e     # builds the app and tests it in Chrome, which must be installed
yarn lint
yarn typecheck
yarn build        # into dist/
yarn preview      # serves dist/, including use without internet
```

The Mac app needs a Mac with Apple silicon and the Command Line Tools of Xcode:

```sh
cd desktop
yarn install
yarn start        # builds and opens it
yarn test         # the audio engine, without any sound
yarn test:e2e     # the whole app with simulated devices
yarn app          # into out/mac-arm64/Needle.app
yarn dmg          # the same as a file to install from
```

### A new release

Publish it on GitHub; the rest runs by itself. [`mac-app.yml`](.github/workflows/mac-app.yml) adds `Needle-mac.dmg` a few minutes later, and until then the download link leads nowhere. This needs **release immutability** to be off in the settings of the repository. Version tags must not have leading zeros: `v27.1.1`, not `v27.01.1`.

The web version is published to GitHub Pages by [`deploy.yml`](.github/workflows/deploy.yml) with every release, or by hand from the Actions tab. The path `/needle-vinyl-player/` is the `base` in [`vite.config.ts`](vite.config.ts). The full address is also in [`index.html`](index.html) and [`public/sitemap.xml`](public/sitemap.xml).
