import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

// The shareable file renders the same component as /shot-lab, with all its assets inline.
const root = new URL('../', import.meta.url);
const read = (name, encoding) => readFile(new URL(name, root), encoding);
const bundle = await build({
  absWorkingDir: fileURLToPath(root),
  stdin: {
    contents: `import {createRoot} from 'react-dom/client';
      import Lab from './src/app/shot-lab/lab';
      const preview=document.getElementById('kwc-pollen-preview');
      createRoot(preview || document.getElementById('lab')).render(<Lab standalone inline={!!preview}/>);`,
    resolveDir: fileURLToPath(root), loader: 'tsx',
  },
  bundle: true, write: false, minify: true, jsx: 'automatic', target: 'es2022',
  legalComments: 'inline', define: { 'process.env.NODE_ENV': '"production"' },
});
let script=bundle.outputFiles[0].text.replace(/<\/script/gi, '<\\/script').replace(/[ \t]+(?=\r?\n)/g,'');
for(const [asset,mime] of [['/hub/play/kc-mark.png','image/png'],['/hub/assets/shot-robot.webp','image/webp'],['/hub/assets/shot-hive.webp','image/webp']]){
  script=script.replaceAll(asset,'data:'+mime+';base64,'+(await read('public'+asset)).toString('base64'));
}
const models={};
for(const name of ['bot','addons','field']){
  models[name]=(await read('public/hub/play/model/'+name+'.glb.gz.bin')).toString('base64');
}
script='globalThis.kwcMobileModels='+JSON.stringify(models)+';\n'+script;
const sheets = ['src/app/auth.css', 'public/hub/shell.css', 'public/hub/tour.css', 'src/app/shot-lab/shot-lab.css'];
const css = (await Promise.all(sheets.map(file=>read(file,'utf8')))).join('\n');
const html = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Pollen Shot Lab · Kilowatt Chaos</title><style>${css}</style></head>
<body><div id="lab"></div><script src="./shot-lab-player.js"></script></body></html>`;
await writeFile(new URL('public/shot-lab-player.js', root),script);
await writeFile(new URL('public/pollen-shot-lab.html', root),html);
await writeFile(new URL('public/pollen-shot-lab-offline.html', root),html.replace('<script src="./shot-lab-player.js"></script>',()=>'<script>'+script+'</script>'));
