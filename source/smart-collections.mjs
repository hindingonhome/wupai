import {orderedShelfModels,UNCATEGORIZED} from './collection-store.mjs';
import {modelExtension, subjectCategories} from './model-formats.mjs';

const printTypes = new Set(['stl','3mf','step','stp','iges','igs','brep']);
const nativeTypes = new Set(['blend','max','ma','mb','3dm','c4d','skp','ztl','zpr','hip','hipnc']);

// Each album is a view over the original IDs, so a work can belong to more than one album.
const stems = new Set(['architec','photogram','sculpt','botanic']);
function titleMatches(text,tokens,keyword){
  if(/[^a-z]/.test(keyword))return text.includes(keyword);
  if(stems.has(keyword))return tokens.some(token=>token.startsWith(keyword));
  return tokens.includes(keyword)||tokens.includes(keyword+'s')||tokens.includes(keyword+'es')||
    (keyword==='scan' && tokens.includes('scanned'));
}
export function smartCollections(models) {
  if (!models.length) return [];
  const groups = new Map(), shapes = new Map();
  function include(id,label,reason,model,evidence){
    if(!groups.has(id)) groups.set(id,{id,label,reason,models:[],evidence:new Map()});
    const group=groups.get(id);
    group.models.push(model);
    if(evidence)group.evidence.set(model.id,evidence);
  }
  const shelves=[...new Set(models.map(m=>m.collectionId))];
  for(const model of shelves.flatMap(id=>orderedShelfModels(models,id))){
    const fields=[['模型名称',model.name],['文件名',model.filename.replace(/\.[^.]+$/,'')],['模型说明',model.description],
      ...(model.catalog?.names||[]).map(value=>['模型内部名称',value])].filter(([,value])=>value)
      .map(([label,value])=>{
        const text=value.normalize('NFKC').replace(/([a-z])([A-Z])/g,'$1 $2').toLowerCase();
        return {label,value,text,tokens:text.match(/[a-z]+/g)||[]};
      });
    for(const [label,words] of subjectCategories){
      const match=fields.find(field=>words.some(word=>titleMatches(field.text,field.tokens,word)));
      if(match)include('subject-'+label,label,'匹配模型名称、文件名、说明或模型内部名称',model,{label:match.label,value:match.value});
    }
    const ext=modelExtension(model.filename);
    if(printTypes.has(ext))include('print','打印与 CAD','按打印网格和 CAD 文件格式归集',model,{label:'文件格式',value:ext.toUpperCase()});
    if(nativeTypes.has(ext))include('project','建模工程','按原生工程格式归集',model,{label:'文件格式',value:ext.toUpperCase()});
    if(model.catalog?.textured===true)include('textures','带贴图','模型中含有可读取的颜色贴图',model);
    const shape=model.catalog?.shape;
    if(shape){if(!shapes.has(shape))shapes.set(shape,[]);shapes.get(shape).push(model);}
  }
  const shapeAlbums=[...shapes].filter(([,members])=>members.length>1)
    .sort((a,b)=>b[1].length-a[1].length).slice(0,8)
    .map(([signature,members])=>({id:'shape-'+signature,label:'相近外形',example:members[0].name,
      reason:'按预览轮廓和三轴比例归集',models:members}));
  const pending=orderedShelfModels(models,UNCATEGORIZED);
  const inbox=pending.length?[{id:'unsorted',label:'待整理',reason:'位于未分类，移入自建派后会从此处移除。',models:pending}]:[];
  return [...inbox,...groups.values(),...shapeAlbums,{id:'recent',label:'最近导入',reason:'按导入时间排列，最多显示 12 件',models:models.slice(-12).reverse()}];
}

export function catalogModel(object,boundsSize){
  const names=new Set();
  let textured=false;
  function collect(name){if(typeof name==='string' && names.size<32 && name.trim())names.add(name.trim().slice(0,96));}
  object.traverse(node=>{
    if(!node.isMesh)return;
    collect(node.name);
    for(const material of [].concat(node.material||[])){
      collect(material?.name);
      if(material?.map)textured=true;
    }
  });
  const axes=[boundsSize.x,boundsSize.y,boundsSize.z],longest=Math.max(...axes);
  return {names:[...names],textured,unresolved:Number(object.userData?.unresolvedMeshCount)||0,ratio:axes.map(value=>Math.round(value/longest*12)).join('-')};
}

// Quantize the alpha silhouette of the automatically framed cover; surface color is deliberately excluded.
export function silhouetteKey(pixels,size,left,top,width,height,ratio){
  const cells=8,samples=3,edge=Math.max(width,height),mask=[];
  for(let row=0;row<cells;row++){
    let bits=0;
    for(let col=0;col<cells;col++){
      let inside=0;
      for(let y=0;y<samples;y++)for(let x=0;x<samples;x++){
        const ix=Math.floor(left+(width-edge)/2+(col+(x+.5)/samples)*edge/cells);
        const iy=Math.floor(top+(height-edge)/2+(row+(y+.5)/samples)*edge/cells);
        if(ix>=0 && ix<size && iy>=0 && iy<size && pixels[(iy*size+ix)*4+3]>127)inside++;
      }
      bits=(bits<<1) | Number(inside>=5);
    }
    mask.push(bits.toString(16).padStart(2,'0'));
  }
  return ratio+'-'+mask.join('');
}
