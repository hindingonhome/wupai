import {libraryLimit} from './model-formats.mjs';
import {validateState} from './collection-store.mjs';
const magic = 'WUPAI001';
const maxHeader = 32*1024*1024;
const maxFile = 12 + maxHeader + libraryLimit + 2000*256*1024;

export function encodeBackup(state, preferences) {
  const {models, collections} = validateState(state);
  const parts = [];
  const entries = models.map(({blob, thumbnail, companion, ...metadata}) => {
    parts.push(blob);
    const entry = {...metadata, bytes:blob.size};
    if (thumbnail) {
      parts.push(thumbnail);
      entry.thumbnailBytes = thumbnail.size;
      entry.thumbnailType = thumbnail.type;
    }
    if(companion){
      entry.companionName=companion.filename;
      entry.companionBytes=companion.blob.size;
      parts.push(companion.blob);
    }
    return entry;
  });
  const manifest = {format:'wupai-library', version:models.some(m=>m.companion)?3:2, preferences, collections, models:entries};
  const json = new TextEncoder().encode(JSON.stringify(manifest));
  if (json.length > maxHeader) throw Error('备份头过大');
  const header = new Uint8Array(12);
  header.set(new TextEncoder().encode(magic));
  new DataView(header.buffer).setUint32(8,json.length,true);
  return new Blob([header,json,...parts],{type:'application/octet-stream'});
}

export async function decodeBackup(file) {
  if (file.size < 12 || file.size > maxFile) throw Error('备份大小无效');
  const header = await file.slice(0,12).arrayBuffer();
  if (new TextDecoder().decode(header.slice(0,8)) !== magic) throw Error('不是物派派库备份');
  const length = new DataView(header).getUint32(8,true);
  if (length > maxHeader || length+12 > file.size) throw Error('备份头无效');
  const data = JSON.parse(await file.slice(12,12+length).text());
  if (data.format !== 'wupai-library' || ![1,2,3].includes(data.version) || !Array.isArray(data.models) || data.models.length > 2000) throw Error('备份版本不支持');
  let offset = 12+length;
  function readPart(bytes, type) {
    if (!Number.isSafeInteger(bytes) || bytes < 0 || offset+bytes > file.size) throw Error('模型数据不完整');
    const blob = file.slice(offset,offset+bytes,type);
    offset += bytes;
    return blob;
  }
  const models = data.models.map(({bytes, thumbnailBytes, thumbnailType, companionName, companionBytes, ...metadata}) => {
    const model = {...metadata, blob:readPart(bytes)};
    if (data.version >= 2 && thumbnailBytes !== undefined) model.thumbnail = readPart(thumbnailBytes,thumbnailType);
    if(data.version===3 && companionBytes!==undefined)model.companion={filename:companionName,blob:readPart(companionBytes)};
    return model;
  });
  if (offset !== file.size) throw Error('备份尾部无效');
  return {state:validateState({version:1,collections:data.collections,models}), preferences:validatePreferences(data.preferences)};
}

export function validatePreferences(p={}){if(!p||typeof p!=='object')throw Error('首选项格式无效');const result={language:['zh-CN','zh-TW','en'].includes(p.language)?p.language:'zh-CN',theme:p.theme==='dark'?'dark':'light',collapsed:{}};if(p.lighting){const bounds={brightness:[.65,1.6],fill:[.35,2],direction:[-180,180],height:[-35,45]};result.lighting={};for(const [key,[min,max]]of Object.entries(bounds)){const v=p.lighting[key];if(typeof v!=='number'||!Number.isFinite(v)||v<min||v>max)throw Error('灯光参数无效');result.lighting[key]=v;}}if(p.collapsed&&typeof p.collapsed==='object')for(const [key,value]of Object.entries(p.collapsed).slice(0,150))if(typeof value==='boolean'&&/^[\w:-]{1,100}$/.test(key))result.collapsed[key]=value;return result;}
export function configurationState(current,config){if(!Array.isArray(config.collections))throw Error('栏目配置无效');const merged=new Map(current.collections.map(c=>[c.id,c]));for(const c of config.collections)merged.set(c.id,c);return validateState({...current,collections:[...merged.values()]});}
