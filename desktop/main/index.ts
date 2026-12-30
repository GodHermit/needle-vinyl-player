import { BrowserWindow, app, ipcMain, nativeTheme, powerSaveBlocker, protocol, session, shell } from 'electron'
import { join } from 'node:path'
import { askForMicrophone, microphone } from './microphone'
import { PAGE, SCHEME, servePage } from './page'

/** The backgrounds of the page (src/index.css), for the moment before it is painted. */
const BACKGROUND = { light: '#ffffff', dark: '#141517' }

let window: BrowserWindow | null = null
let quitting = false

function createWindow(): BrowserWindow {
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
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
      // Starting again after an interruption is not a click.
      autoplayPolicy: 'no-user-gesture-required',
      // Hidden or covered, it still has to look after the music.
      backgroundThrottling: false,
      spellcheck: false,
    },
  })
  created.once('ready-to-show', () => (process.env.NEEDLE_TEST ? created.showInactive() : created.show()))
  // The music plays on without the window; the icon in the Dock brings it back.
  created.on('close', (event) => {
    if (quitting) return
    event.preventDefault()
    created.hide()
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

function answerPage(): void {
  ipcMain.handle('microphone', microphone)
  ipcMain.handle('ask-for-microphone', askForMicrophone)
  ipcMain.on('theme', (_event, theme: unknown) => {
    if (theme === 'system' || theme === 'light' || theme === 'dark') nativeTheme.themeSource = theme
  })
  let blocker: number | null = null
  ipcMain.on('playing', (_event, playing: unknown) => {
    if (blocker !== null) powerSaveBlocker.stop(blocker)
    // The display may go dark; only the Mac itself must not fall asleep.
    blocker = playing === true ? powerSaveBlocker.start('prevent-app-suspension') : null
  })
}

protocol.registerSchemesAsPrivileged([SCHEME])

if (app.requestSingleInstanceLock()) {
  app.on('second-instance', showWindow)
  app.on('activate', showWindow)
  app.on('before-quit', () => (quitting = true))
  void app.whenReady().then(() => {
    servePage()
    limitPermissions()
    answerPage()
    window = createWindow()
  })
} else {
  app.quit()
}
