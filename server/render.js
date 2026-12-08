import {bundle} from '@remotion/bundler';
import {renderMedia,selectComposition} from '@remotion/renderer';
import {existsSync} from 'node:fs';
let bundlePromise;
export async function render(p,origin,outputLocation,onProgress){
  bundlePromise??=bundle({entryPoint:process.cwd()+'/video/index.jsx',publicDir:null,webpackOverride:config=>({...config,module:{...config.module,rules:[...config.module.rules,{resourceQuery:/raw$/,type:'asset/source'}]}})}).catch(e=>{bundlePromise=null;throw e});
  const serveUrl=await bundlePromise;
  const chrome='/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
  const options={serveUrl,inputProps:{p:{...p,audio:origin+p.audio,cover:origin+p.cover}},browserExecutable:existsSync(chrome)?chrome:undefined};
  const composition=await selectComposition({...options,id:'MusicVideo'});
  await renderMedia({...options,composition,outputLocation,codec:'h264',concurrency:2,onProgress:({progress})=>onProgress(Math.round(progress*100))});
}
