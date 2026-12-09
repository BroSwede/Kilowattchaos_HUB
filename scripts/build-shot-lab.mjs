import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

// The shareable file renders the same component as /shot-lab, with all its assets inline.
const root = new URL('../', import.meta.url);
const read = (name, encoding) => readFile(new URL(name, root), encoding);
const previewTemplate=process.argv[2], previewOutput=process.argv[3];
const inline=Boolean(previewTemplate && previewOutput);
const bundle = await build({
  absWorkingDir: fileURLToPath(root),
  stdin: {
    contents: `import {createRoot} from 'react-dom/client';
      import Lab from './src/app/shot-lab/lab';
      createRoot(document.getElementById('${inline?'kwc-pollen-preview':'lab'}')).render(<Lab standalone inline={${inline}}/>);`,
    resolveDir: fileURLToPath(root), loader: 'tsx',
  },
  bundle: true, write: false, minify: true, jsx: 'automatic', target: 'es2022',
  legalComments: 'inline', define: { 'process.env.NODE_ENV': '"production"' },
});
const logo = (await read('public/hub/play/kc-mark.png')).toString('base64');
const script = bundle.outputFiles[0].text
  .replaceAll('/hub/play/kc-mark.png', 'data:image/png;base64,' + logo)
  .replace(/<\/script/gi, '<\\/script');
const css = (await read('src/app/auth.css', 'utf8')) + '\n' + (await read('src/app/shot-lab/shot-lab.css', 'utf8'));
const html = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Pollen Shot Lab · Kilowatt Chaos</title><style>${css}</style></head>
<body><div id="lab"></div><script>${script}</script></body></html>`;
if(inline){
  const template=await readFile(previewTemplate,'utf8');
  const fragment=template.replace('/* lab-styles */',()=>css).replace('/* lab-runtime */',()=>script);
  if(Buffer.byteLength(fragment)>=1_000_000)throw new Error('Phone preview exceeds the one MB limit.');
  await writeFile(previewOutput,fragment);
}else{
  await writeFile(new URL('public/pollen-shot-lab.html', root), html);
}
