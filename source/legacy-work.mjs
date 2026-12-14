// Identity and display poses suffice to reattach an older work without shipping its geometry.
const sideways = [0, 0, Math.PI / 2];
const models = new Map([
 ['rodin-hand','fb4a7cde9dc34c622d982b3b2cfa94f44fa062bf42c2685cc84355f97010a299'],
 ['vase','e96211a9ac554989b43bcfbaad7dfeeb49e7683b6797376a958bf3182d462acc'],
 ['plate','7ddbe5990d79f309f3bf0ba5173258e410fedd4c67fef14aea4c1014599da06a'],
 ['apple','bfc97aaf43c988ebb288a378817bcfc21d41f67a66e70e2845a8fae608aebb14'],
 ['banana','8b44c4c4ba476dad44b77ef56abc8a7c3e2691342c109863eb5098acf707c993'],
 ['banana2','6dffc62e6ea1b942b639665ef8048185560854aeb89a3ff3d27e9cd6faee67d6'],
 ['dragonfruit','6fed686e2fa744be22befe8731ce8497e171a3f9482af3112e90e89303039c4f'],
 ['lychee','dde266c400fb332bfbbc05595f3fdf13624b8cb61bd4760235efd28176a07eeb'],
 ['mango','a7ac6136501177973e2f9113a65d9dc248d99d8138a48ab0a8e558c5e66a826c'],
 ['peach','9973fb1ef1bd05aae9c562cfd50d52154ddd901167e9c0c0918b3bbc6f6b333f'],
 ['pear','5f4b26fd55d95c9bb9362afaca2be66fa8f2236bb44d4bbffdd71826392f8a49'],
 ['persimmon','865421eaddf021cf979897392f3d21a641848c42e3f5307d3eaa794dded1f500'],
 ['strawberry','39badd06fba2ee8052793ce247604fdc3204fff24e6123abf8d7b76eb1bf41b6'],
 ['watermelon','dab09e18db31f957e0b97333085a944a6eb5d452f9bf9f69e4484d6bfebd6e8f']
]);
export function legacyDescriptor(id) {
 if (!models.has(id)) return;
 const pose = id === 'plate' ? [1.05,0,0] : id === 'mango' ? [0, Math.PI, Math.PI / 2] :
   ['banana2','lychee','peach','watermelon'].includes(id) ? sideways : undefined;
 return {id, projection:'uv', pose};
}
export async function recoverLegacyModel(id, file) {
 if (!file || !models.has(id)) throw Error('缺少旧版模型。');
 let bytes;
 if (/\.html?$/i.test(file.name)) {
   if (file.size > 240 * 1024 * 1024) throw Error('请选择包含该模型的旧版桌面离线 HTML 或原始 GLB。');
   const html = await file.text();
   const marker = '"./assets/' + id + '.glb":"data:';
   const start = html.indexOf(marker);
   if (start < 0) throw Error('文件中未找到此作品的模型，请选择旧版桌面离线 HTML 或原始 GLB。');
   const begin = html.indexOf(';base64,',start), end = html.indexOf('"',begin);
   if (begin < start || begin-start > 100 || end < begin || end-begin > 24*1024*1024) throw Error('旧版模型数据不完整。');
   const data = atob(html.slice(begin + 8, end));
   bytes = Uint8Array.from(data, value => value.charCodeAt(0)).buffer;
 } else {
   if (file.size > 20*1024*1024) throw Error('所选文件与旧版模型不匹配。');
   bytes = await file.arrayBuffer();
 }
 const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
 if (Array.from(hash, b => b.toString(16).padStart(2,'0')).join('') !== models.get(id)) throw Error('所选文件与旧版模型不匹配。');
 return new File([bytes], id+'.glb', {type:'model/gltf-binary'});
}
export function requestLegacyFile(work) {
 return new Promise(resolve => {
   const dialog = document.createElement('dialog');
   dialog.className = 'library-dialog';
   const title = document.createElement('h2'), text = document.createElement('p');
   title.textContent = '关联旧版模型';
   text.textContent = '「' + work.object.name + '」引用旧版内置模型。请选择含该模型的旧版桌面离线 HTML，或对应的 ' + work.object.id + '.glb。';
   const choose = document.createElement('button'), cancel = document.createElement('button'), input = document.createElement('input');
   choose.textContent = '选择旧版文件'; cancel.textContent = '取消'; input.type = 'file'; input.accept='.glb,.html,.htm';input.hidden=true;
   const finish = file => {dialog.close(); dialog.remove(); resolve(file);};
   input.onchange=()=>{if(input.files[0])finish(input.files[0]);};
   choose.onclick=()=>input.click(); cancel.onclick=()=>finish(null);
   dialog.oncancel=e=>{e.preventDefault();finish(null);};
   const actions=document.createElement('div');actions.className='dialog-actions';actions.append(cancel,choose);
   dialog.append(title,text,input,actions);document.body.append(dialog);dialog.showModal();choose.focus();
 });
}
