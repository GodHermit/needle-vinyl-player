import { contextBridge, ipcRenderer } from 'electron'
import type { DesktopBridge } from '../../src/lib/desktop-bridge'

const bridge: DesktopBridge = {
  microphone: () => ipcRenderer.invoke('microphone'),
  askForMicrophone: () => ipcRenderer.invoke('ask-for-microphone'),
  setTheme: (theme) => ipcRenderer.send('theme', theme),
  setPlaying: (playing) => ipcRenderer.send('playing', playing),
}

contextBridge.exposeInMainWorld('needle', bridge)
