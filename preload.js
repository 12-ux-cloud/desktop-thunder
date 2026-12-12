const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('desktopAPI', {
  getDesktopData: () => ipcRenderer.invoke('desktop:get-data'),
  setDesktopIconsVisible: (visible) => ipcRenderer.invoke('desktop:set-icons-visible', visible),
  setGameActive: (active) => ipcRenderer.invoke('game:set-active', active),
  focusWindow: () => ipcRenderer.invoke('app:focus'),
  quit: () => ipcRenderer.invoke('app:quit'),
  onKeyboardInput: (callback) => {
    const listener = (_event, payload) => callback(payload);
    ipcRenderer.on('keyboard:input', listener);
    return () => ipcRenderer.removeListener('keyboard:input', listener);
  },
  onWindowBlur: (callback) => {
    const listener = () => callback();
    ipcRenderer.on('window:blur', listener);
    return () => ipcRenderer.removeListener('window:blur', listener);
  }
});
