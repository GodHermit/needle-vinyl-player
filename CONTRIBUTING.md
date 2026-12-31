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

Publish it on GitHub; the rest runs by itself. [`mac-app.yml`](.github/workflows/mac-app.yml) adds the Mac app a few minutes later, and until then the download link leads nowhere. This needs **release immutability** to be off in the settings of the repository.

| File | What it is for |
| --- | --- |
| `Needle-mac.dmg` | The download for people |
| `Needle-mac.zip` | The same app, for a Needle that updates itself |
| `Needle-mac.json` | Where that file is, and the certificate it is signed with |

Installed apps look for these names, so they must stay the same.

### The certificate of the Mac app

The Mac app is signed with a certificate of our own, not one from Apple. macOS lets Needle replace itself only with an app that has the same certificate. Before it downloads anything, Needle compares its own certificate with the one in `Needle-mac.json`. If they differ, it asks people to download the new version by hand.

The certificate is public in every copy of the app, and contains only the name “Needle”. Its key is secret. Both are in the environment `production` of the repository, which only version tags can use. This makes the environment:

```sh
gh api -X PUT 'repos/{owner}/{repo}/environments/production' \
  -F 'deployment_branch_policy[protected_branches]=false' -F 'deployment_branch_policy[custom_branch_policies]=true'
gh api 'repos/{owner}/{repo}/environments/production/deployment-branch-policies' -f name='v*.*.*' -f type=tag
```

Make it before the workflow runs for the first time: otherwise GitHub makes one that every branch can use. Then make the certificate, once:

```sh
cd desktop
yarn certificate
```

This uses `openssl` and saves the certificate directly in that environment. The key is never written to your Mac, and GitHub does not show it again, so **there is no other copy**. If the secrets are deleted, or somebody else gets the key, make a new certificate with `yarn certificate --replace`. Everyone then has to download Needle once again.

To try the workflow without a release, push a version tag and run the workflow by hand with that tag, not with a branch. The signed app is then with that run.

Without the certificate, `yarn app` and `yarn dmg` still work. Such an app does not update itself.

### Version numbers

A version says when it was released: `v26.53.8` is the 8th release in week 53 of 2026.

| Part | Meaning |
| --- | --- |
| `26` | The last two digits of the year |
| `53` | The week of the year, by the ISO calendar: weeks start on Monday, and week 1 is the one with the first Thursday of January |
| `8` | The number of the release in that week, starting at 1 |

The year is the one the week belongs to. January 1, 2027 is still in week 53 of 2026, so a release on that day starts with `v26.53`. The first one from Monday, January 4 is `v27.1.1`.

On a Mac, this prints the tag for the first release of the current week:

```sh
date +v%g.%-V.1
```

Do not add leading zeros: `v27.1.1`, not `v27.01.1`. The Mac app compares these numbers to find out whether a release is newer, so tags must always have this form.

### The web version

The web version is published to GitHub Pages by [`deploy.yml`](.github/workflows/deploy.yml) with every release, or by hand from the Actions tab. The path `/needle-vinyl-player/` is the `base` in [`vite.config.ts`](vite.config.ts). The full address is also in [`index.html`](index.html) and [`public/sitemap.xml`](public/sitemap.xml).
