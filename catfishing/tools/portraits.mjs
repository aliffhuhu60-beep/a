// Renders the cat selection portraits from the game's own cats. Needs `npm run dev` and Playwright.
// usage: node tools/portraits.mjs <output folder for PNGs>
import { createRequire } from 'module';
const { chromium } = createRequire(import.meta.url)('playwright');
const out = process.argv[2];
const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
await Promise.all(['oyen', 'hitam', 'puteh'].map(async (id) => {
  const p = await b.newPage({ viewport: { width: 640, height: 640 } });
  await p.addInitScript(() => { localStorage['catfishing-settings'] = JSON.stringify({ state: { quality: 'medium', labels: false, muted: true }, version: 1 }); });
  await p.goto('http://localhost:5180/?test=film');
  await p.waitForSelector('.menu', { timeout: 40000 });
  await p.evaluate(async (id) => {
    __game.getState().setCat(id); __game.getState().go('cats');
    for (let i = 0; i < 30; i++) { await new Promise((r) => setTimeout(r, 100)); __film.run(0.03); if (__world.catReady) break; }
    const w = __world, V = w.camera.position.constructor, r = w.rig.update.bind(w.rig);
    __film.run(3);
    w.rig.update = (dt, v, aspect) => {
      const c = v.head, a = v.yaw + 0.42;
      w.camera.clearViewOffset(); w.camera.aspect = 1; w.camera.fov = 24;
      w.camera.position.set(c.x + Math.sin(a) * 0.62, c.y + 0.05, c.z + Math.cos(a) * 0.62); w.camera.lookAt(new V(c.x, c.y - 0.035, c.z)); w.camera.updateProjectionMatrix();
    };
    for (let i = 0; i < 3; i++) __film.run(0.6);
  }, id);
  await p.addStyleTag({ content: '.screen,.fish-tags,.shade{display:none!important}' });
  await p.screenshot({ path: `${out}/portrait-${id}.png` });
}));
await b.close();
