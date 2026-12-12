const { contextBridge, ipcRenderer, webUtils } = require('electron');
contextBridge.exposeInMainWorld('wupaiDesktop', Object.freeze({
  readMaxTexture:(file,name)=>ipcRenderer.invoke('wupai:max-texture',webUtils.getPathForFile(file),name),
  checkMaxReader:()=>ipcRenderer.invoke('wupai:blend-reader-check'),
  convertMax:(bytes,file,requireMatch=false)=>ipcRenderer.invoke('wupai:max-reader-convert',bytes,file?webUtils.getPathForFile(file):'',requireMatch===true),
  checkBlendReader:()=>ipcRenderer.invoke('wupai:blend-reader-check'),
  convertBlend:(bytes,file,requireMatch=false)=>ipcRenderer.invoke('wupai:blend-reader-convert',bytes,file?webUtils.getPathForFile(file):'',requireMatch===true),
  checkMayaReader:()=>ipcRenderer.invoke('wupai:maya-check'),
  convertMaya:(ext,bytes)=>ipcRenderer.invoke('wupai:maya-convert',ext,bytes),
  checkZBrush:()=>ipcRenderer.invoke('wupai:zbrush-check'),
  convertZBrush:(extension,bytes)=>ipcRenderer.invoke('wupai:zbrush-convert',extension,bytes),
  checkBlender:()=>ipcRenderer.invoke('wupai:blender-check'),
  sendToBlender:(format,bytes,label,target)=>ipcRenderer.invoke('wupai:blender-send',format,bytes,label,target),
  getExportPreferences:()=>ipcRenderer.invoke('wupai:export-preferences'),
  chooseExportDirectory:()=>ipcRenderer.invoke('wupai:export-choose'),
  setExportAsk:value=>ipcRenderer.invoke('wupai:export-ask',value),
  resetExportDirectory:()=>ipcRenderer.invoke('wupai:export-reset'),
  download: (url, name) => ipcRenderer.invoke('wupai:download', url, name),
}));
