import { contextBridge, ipcRenderer } from 'electron'
import type { DesktopBridge } from '../../src/lib/desktop-bridge'

// A port can only go to the page as a message.
ipcRenderer.on('engine', ({ ports }) => window.postMessage('needle-engine', '/', ports))

const bridge: DesktopBridge = {
  native: process.argv.includes('--needle-native'),
  connectEngine: () => ipcRenderer.invoke('connect-engine'),
  onMediaKey: (listener) => void ipcRenderer.on('media-key', (_event, key) => listener(key)),
  microphone: () => ipcRenderer.invoke('microphone'),
  askForMicrophone: () => ipcRenderer.invoke('ask-for-microphone'),
  findUpdate: () => ipcRenderer.invoke('find-update'),
  downloadUpdate: () => ipcRenderer.invoke('download-update'),
  installUpdate: () => ipcRenderer.send('install-update'),
  setTheme: (theme) => ipcRenderer.send('theme', theme),
  setPlaying: (playing) => ipcRenderer.send('playing', playing),
}

contextBridge.exposeInMainWorld('needle', bridge)
