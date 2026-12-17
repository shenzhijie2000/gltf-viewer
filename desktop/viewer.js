import {GLTFViewer} from '../resources/gltf-viewer';
import * as THREE from 'three';
import {RGBELoader} from 'three/examples/jsm/loaders/RGBELoader.js';
import TWEEN from '@tweenjs/tween.js';
import demo from '../resources/data/Astronaut.glb';

const $=id=>document.getElementById(id);
const status=(text,error=false)=>{ $('status').textContent=text; $('status').classList.toggle('error',error); };
function start(){
  const point=new THREE.PointLight(0xffffff,1), sun=new THREE.DirectionalLight(0xffffff,.1), ambient=new THREE.AmbientLight(0xffffff,1);
  const viewer=new GLTFViewer({pointLight:point,directionalLight:sun,ambientLight:ambient,antialias:true,pixelRatio:Math.min(devicePixelRatio,2)});
  window.$glTFViewer=viewer; viewer.appendTo($('stage')); new ResizeObserver(()=>viewer.refresh()).observe($('stage'));
  let renderer,scene,env,busy=false,tween;
  const controls={};
  function slider(parent,name,min,max,step,value,apply){
    const label=document.createElement('label'), output=document.createElement('output'), input=document.createElement('input');
    Object.assign(input,{type:'range',min,max,step,value}); label.append(name,output,input); $(parent).append(label);
    const sync=v=>{input.value=v;output.value=Number(v).toFixed(step<1?2:0)};sync(value); input.oninput=()=>{sync(+input.value);apply(+input.value)};return sync;
  }
  for(const [key,name,min,max,value] of [['longitude','经度（弧度）',-6.29,6.29,0],['latitude','纬度（弧度）',-1.57,1.57,0],['fov','视野（度）',1,120,35]])controls[key]=slider('camera',name,min,max,.01,value,v=>{tween?.stop();viewer.state={[key]:v}});
  viewer.on('stateChange',s=>{for(const k in controls)controls[k](s[k])});
  for(const [name,light] of [['点光',point],['平行光',sun],['环境光',ambient]])slider('lights',name,0,4,.05,light.intensity,v=>{light.intensity=v;viewer.refresh()});
  let exposure=1;const lighting=()=>{if(renderer){renderer.toneMapping=+$('tone').value;renderer.toneMappingExposure=exposure;viewer.refresh()}};
  slider('exposure','曝光',0,4,.05,1,v=>{exposure=v;lighting()});$('tone').onchange=lighting;
  viewer.on('loaded',(_,s,r)=>{scene=s;renderer=r;lighting();$('hint').hidden=true});
  viewer.on('progressing',p=>status(`读取模型 ${Math.round(p)}%`));
  $('fit').onclick=()=>{tween?.stop();viewer.state={longitude:0,latitude:0,fov:0}};
  $('tween').onclick=()=>{if(!scene)return;tween?.stop();tween=new TWEEN.Tween({...viewer.state}).to({fov:28,latitude:-.11136,longitude:3.078425},2000).easing(TWEEN.Easing.Quadratic.Out).onUpdate(v=>viewer.state=v).start();const current=tween;function tick(t){if(current===tween && current.update(t))requestAnimationFrame(tick)}requestAnimationFrame(tick)};
  $('settings').onclick=()=>{$('panel').hidden=!$('panel').hidden;$('settings').setAttribute('aria-expanded',String(!$('panel').hidden))};
  $('env').onclick=()=>scene?$('hdr').click():status('请先打开模型，再载入 HDR 环境。');
  $('hdr').onchange=async()=>{const file=$('hdr').files[0];$('hdr').value='';if(!file)return;const url=URL.createObjectURL(file);let gen,tex;try{tex=await new RGBELoader().loadAsync(url);gen=new THREE.PMREMGenerator(renderer);const target=gen.fromEquirectangular(tex);env?.dispose();env=target;scene.environment=env.texture;scene.background=env.texture;viewer.refresh();status('HDR 环境：'+file.name)}catch(e){status('HDR 加载失败：'+e.message,true)}finally{tex?.dispose();gen?.dispose();URL.revokeObjectURL(url)}};

  async function open(files){
    if(busy||!files.length)return;busy=true;tween?.stop();const urls=new Map();
    try{
      const roots=files.filter(f=>/\.(glb|gltf)$/i.test(f.name));if(roots.length!==1)throw Error('请一次选择一个 .glb 或 .gltf，可同时选择它的贴图和 .bin。');
      const root=roots[0], manager=new THREE.LoadingManager(), base='https://model.invalid/';
      const path=f=>(f.webkitRelativePath||f.name).split('/').map(encodeURIComponent).join('/');
      const paths=new Map(files.map(f=>[path(f),f]));let missing;
      manager.setURLModifier(uri=>{
        if(/^(blob:|data:)/i.test(uri))return uri;
        const u=new URL(uri,base);const key=u.pathname.slice(1);let f=u.origin===new URL(base).origin?paths.get(key):null;
        if(!f && !root.webkitRelativePath && u.href.startsWith(base)){const same=files.filter(x=>x.name===decodeURIComponent(key.split('/').pop()));if(same.length===1)f=same[0]}
        if(!f){missing=decodeURI(key)||uri;throw Error('缺少本地资源：'+missing)}
        if(!urls.has(f))urls.set(f,URL.createObjectURL(f));return urls.get(f);
      });
      status('正在读取 '+root.name);await viewer.load(base+path(root),manager);
      document.title=root.name+' · GLB 本地查看器';status(missing?'已打开，但缺少资源：'+missing:'已打开：'+root.name,!!missing);
    }catch(e){status('打开失败：'+(e.message||e),true)}finally{for(const url of urls.values())URL.revokeObjectURL(url);busy=false}
  }
  for(const [btn,input] of [['open','files'],['folder','dir']]){$(btn).onclick=()=>$(input).click();$(input).onchange=()=>{open([...$(input).files]);$(input).value=''}}
  $('demo').onclick=async()=>open([new File([await (await fetch(demo)).blob()],'Astronaut.glb')]);
  window.addEventListener('keydown',e=>{if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='o'){e.preventDefault();$('files').click()}});
  window.addEventListener('dragover',e=>{e.preventDefault();document.body.classList.add('over')});
  window.addEventListener('dragleave',e=>{if(!e.relatedTarget)document.body.classList.remove('over')});
  window.addEventListener('drop',e=>{e.preventDefault();document.body.classList.remove('over');if([...e.dataTransfer.items].some(i=>i.webkitGetAsEntry?.()?.isDirectory)){status('目录请通过「打开文件夹」载入。');return}open([...e.dataTransfer.files])});
  if(location.hostname==='127.0.0.1' && location.hash.startsWith('#open=')){
    (async()=>{
      status('正在读取拖入的文件…');
      const files=[];
      for(const [i,name] of location.hash.slice(6).split('&').entries()){
        const res=await fetch(String(i));if(!res.ok)throw Error('无法读取 '+decodeURIComponent(name));
        files.push(new File([await res.blob()],decodeURIComponent(name)));
      }
      await open(files);
    })().catch(e=>status('启动时打开失败：'+e.message,true));
  }
}
try{start()}catch(e){status('查看器初始化失败，请用支持 WebGL 的 Edge 或 Chrome 打开：'+e.message,true)}
