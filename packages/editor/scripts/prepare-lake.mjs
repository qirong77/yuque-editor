#!/usr/bin/env node
import { createHash } from 'node:crypto';
import { access, mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { dirname, extname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gunzipSync } from 'node:zlib';

// The published React adapter and the browser extension both load this UMD runtime.
// Prepare it once so a running editor only ever needs the local origin.
const root = fileURLToPath(new URL('../', import.meta.url));
const require = createRequire(import.meta.url);
// `--out <dir>` lets the app (or any host) choose where the runtime lands.
const args = process.argv.slice(2);
const outFlag = args.indexOf('--out');
const out = outFlag >= 0 && args[outFlag + 1] ? resolve(process.cwd(), args[outFlag + 1]) : join(root, 'public/lake');
const cache = join(root, 'node_modules/.cache/yuque-lake');
const cdn = 'https://gw.alipayobjects.com/render/p/yuyan_npm/@alipay_lakex-doc/1.71.0/umd';
const sources = [
  ['doc.js', `${cdn}/doc.umd.js`, '2d6012249aa56e0c506bdd333198ac2937c1be838b79bd01b694a1039ef66a9c'],
  ['doc.css', `${cdn}/doc.css`, '8073ea27b7303e8cbc81f875a56b48bfafe7abe7f42b6b5a79f0f60e46a16e77'],
  ['icons.js', 'https://mdn.alipayobjects.com/design_kitchencore/afts/file/V5A9T5utGK8AAAAAAAAAAAAADhulAQBr', '167fd16ed1bb460f77adb031ce107128bb241ce8ce23b2de446c489c06e774a6'],
  ['codemirror.js', 'https://gw.alipayobjects.com/render/p/yuyan_v/180020010000005484/7.1.27/CodeMirror.js', '4b0b961b975c9182b8d99896a7ab7453c83d738ee8a516e51f59f4aa600dabc1'],
  ['ant.css', 'https://gw.alipayobjects.com/os/lib/antd/4.24.13/dist/antd.min.css', 'ec5800f623eb5e8943a156c2adfc32935f8a132000875d1d794cd3aea476b0b3'],
];
const hash = data => createHash('sha256').update(data).digest('hex');

async function exists(path) {
  return access(path).then(() => true, () => false);
}

async function download(url, digest) {
  const path = join(cache, hash(url));
  if (await exists(path)) {
    const data = await readFile(path);
    if (!digest || hash(data) === digest) return data;
  }
  for (let attempt = 0; ; attempt++) {
    try {
      const response = await fetch(url, { signal: AbortSignal.timeout(25000) });
      if (!response.ok) throw new Error(`HTTP ${response.status} ${url}`);
      let data = Buffer.from(await response.arrayBuffer());
      if (data[0] === 0x1f && data[1] === 0x8b) data = gunzipSync(data);
      if (digest && hash(data) !== digest) throw new Error(`文件校验失败 ${url}`);
      await writeFile(path, data);
      return data;
    } catch (error) {
      if (attempt === 2) throw error;
    }
  }
}

// Installed on Lake's existing code-block grip. Touch and keyboard use the same
// preview, minimum height and single history commit as the desktop drag handler.
function enableCodeGrip(resizer) {
  const grip = resizer._resizerTriggerNode, target = resizer._getTargetNode();
  grip.tabIndex = 0;
  grip.dataset.tooltip = '上下拖动调整代码块高度';
  grip.setAttribute('role', 'separator');
  grip.setAttribute('aria-label', '调整代码块高度');
  grip.setAttribute('aria-orientation', 'horizontal');
  grip.setAttribute('aria-valuemin', String(resizer._min));
  const announce = () => grip.setAttribute('aria-valuenow', String(Math.round(target.getBoundingClientRect().height)));
  announce();
  grip.addEventListener('focus', announce);
  resizer.on('resize', announce);
  grip.addEventListener('keydown', event => {
    if (event.key !== 'ArrowUp' && event.key !== 'ArrowDown') return;
    event.preventDefault(); event.stopPropagation();
    const step = event.key === 'ArrowDown' ? 10 : -10;
    resizer._completed(target.getBoundingClientRect().height + step);
  });
  grip.addEventListener('pointerdown', start => {
    if (start.pointerType === 'mouse' || !start.isPrimary || start.button !== 0) return;
    start.preventDefault();
    const height = target.getBoundingClientRect().height, previous = target.style.height, max = target.style.maxHeight;
    const listeners = new AbortController(), { signal } = listeners;
    grip.setPointerCapture(start.pointerId);
    resizer.emit('start');
    const resizeTo = event => height + event.clientY - start.clientY;
    grip.addEventListener('pointermove', event => {
      if (event.pointerId === start.pointerId) resizer._handleResize(resizeTo(event));
    }, { signal });
    const finish = event => {
      if (event.pointerId !== start.pointerId) return;
      listeners.abort();
      target.style.height = previous; target.style.maxHeight = max;
      if (event.type === 'pointerup' && Math.abs(event.clientY - start.clientY) >= 1) resizer._completed(resizeTo(event));
      resizer.emit('complete');
    };
    grip.addEventListener('pointerup', finish, { signal });
    grip.addEventListener('pointercancel', finish, { signal });
    grip.addEventListener('lostpointercapture', finish, { signal });
  });
}

async function prepare() {
  await Promise.all([mkdir(join(out, 'assets'), { recursive: true }), mkdir(cache, { recursive: true })]);
  // The adapter resolves its icon sprite as `assetUrl('yuque-icons.svg')`, so the
  // sprite belongs at the asset base root, next to the generated `lake/` folder.
  // Copied before the manifest check below so a warm cache keeps it in place.
  await writeFile(join(dirname(out), 'yuque-icons.svg'), await readFile(join(root, 'assets/yuque-icons.svg')));
  const marker = join(out, 'manifest.json');
  const version = hash(await readFile(fileURLToPath(import.meta.url)));
  if (await exists(marker)) {
    const manifest = JSON.parse(await readFile(marker, 'utf8'));
    if (manifest.version === version && (await Promise.all(manifest.files.map(f => exists(join(out, f))))).every(Boolean)) return;
  }

  const files = await Promise.all(sources.map(async ([name, url, digest]) => [name, (await download(url, digest)).toString('utf8')]));
  const content = Object.fromEntries(files);
  const cssImages = [...content['doc.css'].matchAll(/url\(['"]?(https:\/\/gw\.alipayobjects\.com\/[^)'"\s]+)['"]?\)/g)].map(m => m[1]);
  const jsImages = content['doc.js'].match(/https:\/\/gw\.alipayobjects\.com\/(?:zos|mdn)\/[^"'\s)]+?(?:\.svg|ARQnAQ|AARQnAQ)(?=["'])/g) ?? [];
  const urls = [...new Set([...cssImages, ...jsImages])];
  const paths = new Map(urls.map(url => [url, `assets/${hash(url).slice(0, 16)}${extname(new URL(url).pathname) || '.png'}`]));
  const queue = urls.values();
  await Promise.all(Array.from({ length: 10 }, async () => {
    for (const url of queue) await writeFile(join(out, paths.get(url)), await download(url));
  }));

  for (const [url, path] of paths) {
    content['doc.css'] = content['doc.css'].replaceAll(url, `./${path}`);
    content['doc.js'] = content['doc.js'].replaceAll(url, `./lake/${path}`);
  }
  // The pinned bundle schedules this standalone Yuyan usage beacon on load.
  content['doc.js'] = content['doc.js'].replace('g3e({code:1888},"180020010101311899")', 'void 0');
  // Lake replays mouseup on the next frame. If keydown already consumed the click
  // and selected a slash card, replaying it would blur the new inline menu.
  content['doc.js'] = content['doc.js'].replace(
    'requestAnimationFrame((function(){i=!1,e._emitChange(!1,l)}))',
    `requestAnimationFrame((function(){
      if (!i && e.renderer?.kernel.document?.selection?.firstRange?.start.node.nodeName === "slash") return;
      i=!1,e._emitChange(!1,l)
    }))`,
  );
  // Use the scroll pane's lower edge for the slash menu so its last row clears the footer.
  content['doc.js'] = content['doc.js'].replace(
    'Math.min(iRe,window.innerHeight-(o.bottom+5+lRe))',
    'Math.min(iRe,n.bottom-(o.bottom+5+lRe))',
  );
  // Use the workspace's manual-copy dialog if Lake cannot write to the clipboard.
  content['doc.js'] = content['doc.js'].replace('window.prompt(i,e)',
    'window.dispatchEvent(new CustomEvent("lake-manual-copy",{detail:e}))');
  const resizerInit = 'n.appendChild(i._maskNode),i._initEvent()';
  content['doc.js'] = content['doc.js'].replace(resizerInit,
    `${resizerInit},n.closest('ne-card[data-card-name="codeblock"]') && (${enableCodeGrip.toString()})(i)`);
  // Undoing the first code-block resize restores auto height in Lake's model.
  // Its resizer only applies numeric heights, so also clear the old inline style.
  const codeResizeConfig = '{key:"getResizerConfig",value:function(){return this._codeMirrorScrollNode?';
  content['doc.js'] = content['doc.js'].replace(codeResizeConfig, `{
    key:"heightChanged",value:function(height){
      const scroller = this._codeMirrorScrollNode;
      if (!scroller) return;
      if (height == null) scroller.style.removeProperty("height");
      scroller.closest(".ne-codeblock")?.classList.toggle("ne-codeblock-height-limit", height == null);
    }
  },${codeResizeConfig}`);
  // Restoring a card selection can blur CodeMirror. An identical blur snapshot
  // must not create a new edit and discard the pending redo of a resize or move.
  content['doc.js'] = content['doc.js'].replace(
    'onBlur:function(t){e._focusAuto=!1,e.cardData.update(t),e.cardData.sync(!1)}',
    `onBlur:function(snapshot){
      e._focusAuto = false;
      const current = e.cardData;
      if (snapshot.code === current.code &&
          JSON.stringify(snapshot.foldLines) === JSON.stringify(current.foldLines) &&
          JSON.stringify(snapshot.lightLines) === JSON.stringify(current.lightLines)) return;
      current.update(snapshot);
      current.sync(false);
    }`,
  );
  for (const [name, text] of Object.entries(content)) await writeFile(join(out, name), text);
  const katexDist = join(dirname(require.resolve('katex/package.json')), 'dist');
  const mathFiles = await Promise.all(['katex.min.js', 'contrib/mhchem.min.js'].map(name => readFile(join(katexDist, name), 'utf8')));
  // Lake requests additional math scripts concurrently; mhchem needs KaTeX first.
  await writeFile(join(out, 'math.js'), mathFiles.join('\n;\n'));
  await writeFile(`${marker}.tmp`, JSON.stringify({ version, files: [...Object.keys(content), 'math.js', ...paths.values()] }));
  await rename(`${marker}.tmp`, marker);
  console.log(`Lake 1.71.0 的编辑器、图标和字体已准备到 ${out}`);
}

await prepare();
