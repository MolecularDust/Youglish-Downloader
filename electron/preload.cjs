const { contextBridge, ipcRenderer } = require("electron");
contextBridge.exposeInMainWorld("youglishDesktop", {
  invoke: (command, args = {}) =>
    ipcRenderer.invoke("desktop:invoke", command, args),
  onJob: (callback) => {
    const listener = (_event, payload) => callback(payload);
    ipcRenderer.on("desktop:job", listener);
    return () => ipcRenderer.removeListener("desktop:job", listener);
  },
});
