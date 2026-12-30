# Contributing to Needle

Changes reach `main` through pull requests. [How it works](README.md#how-it-works) in the README explains the path of the sound and what is in each folder.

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

## A new release

Publish it on GitHub; the rest runs by itself. [`mac-app.yml`](.github/workflows/mac-app.yml) adds `Needle-mac.dmg` a few minutes later, and until then the download link leads nowhere. This needs **release immutability** to be off in the settings of the repository. Version tags must not have leading zeros: `v27.1.1`, not `v27.01.1`.

The web version is published to GitHub Pages by [`deploy.yml`](.github/workflows/deploy.yml) with every release, or by hand from the Actions tab. The path `/needle-vinyl-player/` is the `base` in [`vite.config.ts`](vite.config.ts). The full address is also in [`index.html`](index.html) and [`public/sitemap.xml`](public/sitemap.xml).
