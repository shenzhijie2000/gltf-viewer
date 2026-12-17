import {build} from 'esbuild';
import {readFile, writeFile} from 'node:fs/promises';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {join} from 'node:path';

process.chdir(fileURLToPath(new URL('.', import.meta.url)));
// Resolve shared source imports against the desktop lockfile even if the upstream app is installed.
const {outputFiles} = await build({entryPoints:['viewer.js'], alias:{three:'./node_modules/three',hammerjs:'./node_modules/hammerjs'}, bundle:true, minify:true, format:'iife', target:'es2020', loader:{'.glb':'dataurl'}, write:false, legalComments:'inline'});
const html = await readFile('template.html','utf8');
await writeFile('GLB查看器.html', html.replace('<!--APP-->', () => '<script>'+outputFiles[0].text.replace(/<\/script/gi,'<\\/script')+'</script>'));
if (process.argv.includes('--exe')) {
  if (process.platform !== 'win32') throw new Error('EXE 构建需要 Windows。');
  const csc = join(process.env.SystemRoot, 'Microsoft.NET', 'Framework', 'v4.0.30319', 'csc.exe');
  execFileSync(csc, ['/nologo','/codepage:65001','/target:winexe','/platform:anycpu','/optimize+',
    '/reference:System.Windows.Forms.dll','/resource:GLB查看器.html,viewer.html','/out:GLB查看器.exe','ViewerLauncher.cs'], {stdio:'inherit'});
}
