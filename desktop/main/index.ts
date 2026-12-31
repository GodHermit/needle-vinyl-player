import { BrowserWindow, app, autoUpdater, ipcMain, nativeTheme, powerSaveBlocker, protocol, session, shell } from 'electron'
import { join } from 'node:path'
import type { MediaKeys } from '../engine/addon'
import { connectEngine, startEngine, stopEngine } from './engine-host'
import { mediaKeys } from './media-keys'
import { setMenu } from './menu'
import { askForMicrophone, microphone } from './microphone'
import { PAGE, SCHEME, servePage } from './page'
import { downloadUpdate, findUpdate, installUpdate } from './updates'

/** The backgrounds of the page (src/index.css), for the moment before it is painted. */
const BACKGROUND = { light: '#ffffff', dark: '#141517' }

/** A page that ended sooner than this would probably end again at once. */
const STABLE_MS = 5000

let window: BrowserWindow | null = null
let quitting = false

let keys: MediaKeys | null = null
let blocker: number | null = null

function setPlaying(playing: boolean): void {
  if (playing === (blocker !== null)) return
  if (blocker !== null) powerSaveBlocker.stop(blocker)
  // The display may go dark; only the Mac itself must not fall asleep.
  blocker = playing ? powerSaveBlocker.start('prevent-app-suspension') : null
  keys?.setNowPlaying(playing)
}

function createWindow(native: boolean): BrowserWindow {
  const created = new BrowserWindow({
    width: 1100,
    height: 900,
    minWidth: 380,
    minHeight: 480,
    show: false,
    // The page draws the bar, in its own colour.
    titleBarStyle: 'hidden',
    backgroundColor: nativeTheme.shouldUseDarkColors ? BACKGROUND.dark : BACKGROUND.light,
    webPreferences: {
      preload: join(__dirname, 'preload.cjs'),
      additionalArguments: native ? ['--needle-native'] : [],
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
      // Starting again after an interruption is not a click.
      autoplayPolicy: 'no-user-gesture-required',
      spellcheck: false,
    },
  })
  created.once('ready-to-show', () => (process.env.NEEDLE_TEST ? created.showInactive() : created.show()))
  // The music plays on without the window; the icon in the Dock brings it back.
  created.on('close', (event) => {
    if (quitting) return
    event.preventDefault()
    if (!created.isFullScreen()) return created.hide()
    // Hidden at once, it would leave a black screen behind.
    created.once('leave-full-screen', () => created.hide())
    created.setFullScreen(false)
  })
  // The music ends with the page, and nobody could load it again by hand.
  let loadedAt = 0
  created.webContents.on('did-finish-load', () => (loadedAt = Date.now()))
  created.webContents.on('render-process-gone', () => {
    setPlaying(false)
    if (Date.now() - loadedAt > STABLE_MS) created.webContents.reload()
    else setTimeout(() => created.isDestroyed() || created.webContents.reload(), STABLE_MS)
  })
  // Links belong in the browser, and nothing may replace the page.
  created.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('https://')) void shell.openExternal(url)
    return { action: 'deny' }
  })
  created.webContents.on('will-navigate', (event) => event.preventDefault())
  void created.loadURL(PAGE)
  return created
}

function showWindow(): void {
  if (!window) return
  if (window.isMinimized()) window.restore()
  window.show()
}

/** The page may use audio inputs once macOS allows them, and nothing else. */
function limitPermissions(): void {
  session.defaultSession.setPermissionCheckHandler(
    (_contents, permission, _origin, details) =>
      permission === 'media' && details.mediaType !== 'video' && microphone() === 'granted',
  )
  session.defaultSession.setPermissionRequestHandler((_contents, permission, answer, details) => {
    const types = 'mediaTypes' in details ? details.mediaTypes : undefined
    answer(permission === 'media' && !types?.includes('video') && microphone() === 'granted')
  })
}

function answerPage(native: boolean): void {
  ipcMain.handle('microphone', microphone)
  ipcMain.handle('ask-for-microphone', askForMicrophone)
  ipcMain.handle('find-update', findUpdate)
  ipcMain.handle('download-update', downloadUpdate)
  ipcMain.on('install-update', installUpdate)
  ipcMain.on('theme', (_event, theme: unknown) => {
    if (theme === 'system' || theme === 'light' || theme === 'dark') nativeTheme.themeSource = theme
  })
  ipcMain.handle('connect-engine', async ({ sender }) => {
    sender.postMessage('engine', null, [await connectEngine()])
  })
  // A test must not take over the keys of this Mac.
  keys = native && !process.env.NEEDLE_TEST ? mediaKeys() : null
  keys?.onMediaKey((key) => window?.webContents.send('media-key', key))
  ipcMain.on('playing', (_event, playing: unknown) => setPlaying(playing === true))
}

protocol.registerSchemesAsPrivileged([SCHEME])
// Behind a hidden window the page may work slowly, but once a minute is too slow to find a turntable again.
const disabled = app.commandLine.getSwitchValue('disable-features')
app.commandLine.appendSwitch('disable-features', [disabled, 'IntensiveWakeUpThrottling'].filter(Boolean).join())

if (app.requestSingleInstanceLock()) {
  app.on('second-instance', showWindow)
  app.on('activate', showWindow)
  app.on('before-quit', () => (quitting = true))
  // An update closes the windows first.
  autoUpdater.on('before-quit-for-update', () => (quitting = true))
  let stopped = false
  app.on('will-quit', (event) => {
    if (stopped) return
    event.preventDefault()
    stopped = true
    // Later, because Electron ignores it while this event is still being cancelled.
    void stopEngine().finally(() => setImmediate(() => app.quit()))
  })
  void app.whenReady().then(async () => {
    setMenu()
    servePage()
    limitPermissions()
    const native = await startEngine()
    answerPage(native)
    window = createWindow(native)
  })
} else {
  app.quit()
}
