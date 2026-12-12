const viewable = {
  glb:'glTF Binary', gltf:'glTF', stl:'STL', obj:'Wavefront OBJ', ply:'PLY', fbx:'Autodesk FBX',
  zpr:'ZBrush Project', ztl:'ZBrush Tool', max:'3ds Max', '3ds':'3D Studio', '3dm':'Rhino', ma:'Maya ASCII', mb:'Maya Binary', goz:'ZBrush GoZ', zip:'模型资源包',
  '3mf':'3MF', dae:'COLLADA', usd:'USD', usda:'USD ASCII', usdc:'USD Crate', usdz:'USDZ',
  step:'STEP', stp:'STEP', iges:'IGES', igs:'IGES', brep:'Open CASCADE BREP'
};
const native = { blend:'Blender', c4d:'Cinema 4D', skp:'SketchUp', hip:'Houdini', hipnc:'Houdini'};
export const previewLimit = 100 * 1024 ** 2;
export const originalMeshRevision = 1;
export const hasBuiltinProjectReader = name => /\.(ztl|zpr|max)$/i.test(name);
export const sourceLimit = 1024 ** 3;
// Projects are read in slices; the selected tool and decoded geometry have separate limits.
export const sourcePreviewLimit = name => /\.zpr$/i.test(name) ? sourceLimit : previewLimit;
export const libraryLimit = 2 * 1024 ** 3;
export const zbrushPreviewType = 'application/vnd.wupai.zbrush-preview+zip';
export function modelPreviewFile(model) {
  const source = model.companion || model;
  const fromZBrush = model.generatedPreview && model.companion && /\.(ztl|zpr)$/i.test(model.filename);
  return new File([source.blob],source.filename,{type:fromZBrush ? zbrushPreviewType : source.blob.type});
}
export const modelExtension = name => /\.([^.\/\\]+)$/.exec(String(name))?.[1]?.toLowerCase() || '';
// Exports use a portable basename. The title and original source retain their exact text.
export function exportBasename(title) {
  const plain=String(title).trim().replace(/[<>:"/\\|?*\u0000-\u001f]/g,'-');
  let name='',size=0;
  const encoder=new TextEncoder();
  for(const char of plain){
    size+=encoder.encode(char).length;
    if(size>228)break;
    name+=char;
  }
  name=name.replace(/[ .]+$/,'') || '模型';
  return /^(con|prn|aux|nul|com[1-9¹²³]|lpt[1-9¹²³])(?:\.|$)/i.test(name)?'_'+name:name;
}
export function originalExportName(model) {
  if(!model.renamed)return model.filename;
  const extension=model.filename.slice(model.filename.lastIndexOf('.'));
  return namedExport(model.name,extension);
}
export function namedExport(title,extension) {
  const name=String(title).trim();
  const stem=name.toLowerCase().endsWith(extension.toLowerCase())?name.slice(0,-extension.length):name;
  return exportBasename(stem)+extension;
}
export function modelFormat(name) {
  const ext = modelExtension(name);
  if (Object.hasOwn(viewable,ext)) return {ext, label:viewable[ext], preview:true};
  if (Object.hasOwn(native,ext)) return {ext, label:native[ext], preview:false};
}
export const previewAccept = Object.keys(viewable).map(ext=>'.'+ext).join(',');
export const modelAccept = previewAccept + ',' + Object.keys(native).map(ext=>'.'+ext).join(',');
export const isArchive = model => model.archivedOnly === true || !modelFormat(model.filename)?.preview;

export const subjectCategories = [
  ['雕塑与扫描',['雕塑','雕像','胸像','陶俑','石像','罗丹','sculpt','statue','bust','rodin','photogram','scan']],
  ['建筑与空间',['建筑','室内','墙','立面','pavilion','interior','architec','building','facade','house']],
  ['家具与器物',['家具','桌','椅','灯具','陶器','chair','desk','table','sofa','furniture','vessel','ceramic','葫芦','茶壶','花瓶','茶杯','花盆','teapot','vase','gourd']],
  ['自然标本',['化石','标本','岩石','植物','fossil','mineral','specimen','rock','botanic','leaf','动物','生物','恐龙','鲸鱼','花卉','dinosaur','fossil','whale','animal']],
  ['人物与角色',['角色','人物','头像','手办','character','human','avatar','portrait']],
  ['工业与构件',['零件','机械','工业','齿轮','gear','bearing','engine','mechanical','bracket']]
];
export function suggestShelfNames(models, existing, search='') {
  const taken=new Set(existing.map(c=>c.name.trim().toLocaleLowerCase()));
  const names=models.map(m=>m.filename.toLocaleLowerCase());
  const ranked=subjectCategories.map(([label,keys])=>[label,names.filter(name=>keys.some(k=>name.includes(k))).length])
    .filter(([,count])=>count>0).sort((a,b)=>b[1]-a[1]).map(([label])=>label);
  const counts=new Map();
  for(const m of models){const label=modelFormat(m.filename)?.label;if(label)counts.set(label,(counts.get(label)||0)+1);}
  const byFormat=[...counts].sort((a,b)=>b[1]-a[1]).map(([label])=>label+' 素材');
  return [...new Set([search.trim().slice(0,80),...ranked,...byFormat,'艺术参考','扫描收藏','待整理模型'])]
    .filter(name=>name&&!taken.has(name.toLocaleLowerCase())).slice(0,3);
}
