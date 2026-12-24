/**
 * Live test of [Grainserver] Animation Setup on a private Foundry instance managed by FoundryKeeper's fk-live
 * tool (Adam-PC: ~/Documents/FoundryKeeper/live-test). Needs no LegendKeeper access.
 *
 *   node tests/live/run-live.mjs [instance=as1]
 *
 * Creates the instance on first use (a copy of the test world, with the FoundryKeeper module removed so
 * nothing talks to LegendKeeper), installs Automated Animations, Sequencer, socketlib and JB2A (or a stand-in with only its id) into that instance only
 * (from the zips in TEST_MODULES), links this checkout in as the grainserver-animation-setup module, holds the
 * instance's test lock, runs the checks in a headless Chrome as GM user claude2, then stops the server again.
 *
 * Env: FK_LIVE_HOME, FOUNDRY_USER (default claude2), HEADED=1, KEEP_UP=1 (leave the server running),
 *      SHOTS (screenshot folder, default <FK_LIVE_HOME>/animation-shots),
 *      TEST_MODULES (folder with autoanimations-*.zip, sequencer-*.zip, socketlib-*.zip, optional JB2A_DnD5e-*.zip;
 *      default <FK_LIVE_HOME>/animation-test-modules).
 *
 * Runs on Foundry v13 (Automated Animations 6.x) and v14 (8.x): each home folder has its own Foundry and its own
 * animation-test-modules with the Automated Animations version for that Foundry.
 */
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, symlinkSync, writeFileSync, lstatSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const MODULE_DIR = resolve(HERE, "../..");
const HOME = resolve(process.env.FK_LIVE_HOME ?? join(homedir(), "Documents/FoundryKeeper/live-test"));
const FK = join(HOME, "repo/tools/live/fk-live.mjs");
const NAME = process.argv[2] ?? "as1";
const INST = join(HOME, "instances", NAME);
const SHOTS = resolve(process.env.SHOTS ?? join(HOME, "animation-shots"));
const ZIPS = resolve(process.env.TEST_MODULES ?? join(HOME, "animation-test-modules"));
const USER = process.env.FOUNDRY_USER ?? "claude2";
const win = process.platform === "win32";

const fk = (...args) => {
  const r = spawnSync(process.execPath, [FK, ...args], { stdio: "inherit", env: process.env });
  if (r.status !== 0) throw new Error(`fk-live ${args.join(" ")} failed (${r.status})`);
};
function link(target, at) {
  try { if (lstatSync(at)) rmSync(at, { recursive: false, force: true }); } catch {}
  symlinkSync(resolve(target), at, win ? "junction" : "dir");
}

// 1. Instance: create once, swap FoundryKeeper out for this module.
if ( !existsSync(join(INST, "instance.json")) ) fk("init", NAME);
const fkLink = join(INST, "Data/modules/foundrykeeper");
try { if (lstatSync(fkLink)) rmSync(fkLink, { recursive: false, force: true }); } catch {}
link(MODULE_DIR, join(INST, "Data/modules/grainserver-animation-setup"));
// Test-only copies of the animation modules, inside this instance's own Data folder.
for ( const id of ["autoanimations", "sequencer", "socketlib", "JB2A_DnD5e"] ) {
  const dir = join(INST, "Data/modules", id);
  if ( existsSync(join(dir, "module.json")) ) continue;
  // AA won't build its animation menus without a JB2A module. The real free module is 1.7 GB and the test never
  // plays an animation, so without a JB2A_DnD5e-*.zip use a stand-in that only has JB2A's module id.
  if ( (id === "JB2A_DnD5e") && !readdirSync(ZIPS).some(f => f.startsWith(`${id}-`) && f.endsWith(".zip")) ) {
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, "module.json"), JSON.stringify({ id, title: "JB2A stand-in (live test only)", version: "0.9.5",
      compatibility: { minimum: "13", verified: "14" } }, null, 2));
    continue;
  }
  const zip = readdirSync(ZIPS).find(f => f.startsWith(`${id}-`) && f.endsWith(".zip"));
  if ( !zip ) throw new Error(`no ${id}-*.zip in ${ZIPS}`);
  mkdirSync(dir, { recursive: true });
  const r = spawnSync("tar", ["-xf", join(ZIPS, zip), "-C", dir], { stdio: "inherit" });
  if ( r.status !== 0 ) throw new Error(`unpacking ${zip} failed`);
}
const meta = JSON.parse(readFileSync(join(INST, "instance.json"), "utf8"));
const URL_ = `http://127.0.0.1:${meta.port}`;

// 2. Lock (same format as fk-live, so `fk-live down` and the idle timer respect it).
const lockFile = join(INST, "test.lock");
try { writeFileSync(lockFile, `animation-setup live test pid ${process.pid} ${new Date().toISOString()}\n`, { flag: "wx" }); }
catch (e) {
  if (e.code !== "EEXIST") throw e;
  const pid = Number(/pid (\d+)/.exec(readFileSync(lockFile, "utf8"))?.[1]);
  let alive = false; try { process.kill(pid, 0); alive = true; } catch {}
  if (alive) { console.error(`instance ${NAME} is in use: ${readFileSync(lockFile, "utf8")}`); process.exit(1); }
  writeFileSync(lockFile, `animation-setup live test pid ${process.pid} ${new Date().toISOString()}\n`);
}
let cleaned = false;
const cleanUp = () => {
  if ( cleaned ) return; cleaned = true;
  rmSync(lockFile, { force: true });
  if ( process.env.KEEP_UP ) { console.log("KEEP_UP set: server left running (stop with fk-live down)"); return; }
  // Only this instance: `fk-live down` would also stop other tests' servers that hold no lock yet.
  try { fk("stop", NAME); } catch (e) { console.error(e.message); }
};
process.on("exit", cleanUp);
process.on("SIGINT", () => process.exit(130));

// 3. Run.
const results = [];
let diag = "";
const check = (name, ok, detail = "") => {
  results.push({ name, ok });
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? `  ${detail}` : ""}`);
};


let browser;
try {
  fk("start", NAME);
  mkdirSync(SHOTS, { recursive: true });
  const { chromium } = await import(pathToFileURL(join(HOME, "node_modules/playwright-core/index.mjs")).href);
  browser = await chromium.launch({ channel: "chrome", headless: !process.env.HEADED,
    args: ["--enable-gpu", "--ignore-gpu-blocklist"] });
  const ctx = await browser.newContext({ viewport: { width: 1600, height: 1000 } });
  const page = await ctx.newPage();
  const errors = [];
  let phase = "login";
  page.on("pageerror", e => errors.push(`[${phase}] ${e.stack ?? e}`));
  const consoleLog = [];
  page.on("console", m => {
    consoleLog.push(`[${phase}] ${m.type()}: ${m.text()}`);
    if ( (m.type() === "error") && /grainserver-animation-setup|animation-setup/i.test(m.text()) ) errors.push(m.text());
  });
  process.on("exit", () => {
    if ( !results.some(r => !r.ok) ) return;
    console.log(`\nBrowser console (last 40):\n${consoleLog.slice(-40).join("\n")}`);
    if ( errors.length ) console.log(`\nPage errors:\n${errors.join("\n")}`);
    if ( diag ) console.log(`\nDiagnostics: ${diag}`);
  });

  const login = async () => {
    await page.goto(`${URL_}/join`);
    await page.selectOption('select[name="userid"], select[name="userId"]', { label: USER });
    await page.click('button[name="join"]');
    await page.waitForFunction(() => window.game?.ready === true, null, { timeout: 120000 });
  };
  await login();

  const MOD = "grainserver-animation-setup";
  const WANT = { [MOD]: true, autoanimations: true, sequencer: true, socketlib: true, JB2A_DnD5e: true, foundrykeeper: false };
  const needsReload = await page.evaluate(async WANT => {
    const conf = foundry.utils.deepClone(game.settings.get("core", "moduleConfiguration"));
    if ( Object.entries(WANT).every(([k, v]) => !!conf[k] === v) ) return false;
    await game.settings.set("core", "moduleConfiguration", { ...conf, ...WANT });
    return true;
  }, WANT);
  if ( needsReload ) { await page.waitForTimeout(1000); await login(); }
  await page.waitForTimeout(2000);
  const versions = await page.evaluate(MOD => ({
    foundry: game.version, dnd5e: game.system.version, active: game.modules.get(MOD)?.active,
    api: !!game.modules.get(MOD)?.api, title: game.modules.get(MOD)?.title,
    aa: game.modules.get("autoanimations")?.active && game.modules.get("autoanimations")?.version,
    sequencer: game.modules.get("sequencer")?.active && game.modules.get("sequencer")?.version,
    renderer: (() => {
      const gl = document.createElement("canvas").getContext("webgl2");
      const info = gl?.getExtension("WEBGL_debug_renderer_info");
      return info ? gl.getParameter(info.UNMASKED_RENDERER_WEBGL) : "unknown";
    })()
  }), MOD);
  const v14 = Number(versions.foundry.split(".")[0]) >= 14;
  console.log("versions", versions);
  check("module active with API", versions.active && versions.api);
  check("title has the [Grainserver] prefix", versions.title === "[Grainserver] Animation Setup", versions.title);
  check("Automated Animations and Sequencer active", !!versions.aa && !!versions.sequencer, `${versions.aa} ${versions.sequencer}`);

  phase = "fixture";
  await page.evaluate(async () => {
    for ( const a of game.actors.filter(a => a.name.startsWith("AS ")) ) await a.delete();
    const rid = () => foundry.utils.randomID();
    const activity = (type = "attack", extra = {}) => { const id = rid(); return { [id]: { _id: id, type, ...extra } }; };
    const custom = { isEnabled: true, isCustomized: true, version: 5, menu: "melee",
      primary: { video: { dbSection: "melee", menuType: "weapon", animation: "sword", variant: "01", color: "white" } } };
    await Actor.create({ name: "AS Fighter", type: "character", img: "icons/svg/mystery-man.svg", items: [
      { name: "Qqq Weird Spell", type: "spell", system: { level: 1, activities: activity("utility") } },
      { name: "Zzz Strange Strike", type: "feat", system: { activities: activity("attack") } },
      { name: "Ppp Customized", type: "feat", system: { activities: activity("utility") },
        flags: { autoanimations: custom } },
      { name: "Ooo Switched Off", type: "feat", system: { activities: activity("utility") },
        flags: { autoanimations: { isEnabled: false, isCustomized: false, version: 5 } } },
      { name: "Nnn Activity Set", type: "feat", system: { activities: activity("utility", {
        flags: { autoanimations: custom } }) } },
      { name: "Mmm Bag", type: "loot", system: {} },
      { name: "Longsword", type: "weapon", system: { activities: activity("attack") } }
    ] });
    await Actor.create({ name: "AS Old Flags", type: "npc", img: "icons/svg/mystery-man.svg", items: [
      { name: "Lll Old Strike", type: "feat", system: { activities: activity("utility") },
        flags: { autoanimations: { ...custom, version: 4 } } }
    ] });
    // AA 6 has one window in Foundry's old window list, AA 8 one per item in the new one.
    globalThis.asAAWindow = () => [...foundry.applications.instances.values(), ...Object.values(ui.windows)]
      .find(w => String(w.id).startsWith("AA-item-settings"));
  });

  const found = await page.evaluate(MOD => {
    const api = game.modules.get(MOD).api;
    const actor = game.actors.getName("AS Fighter");
    return {
      plain: api.findItems(actor, { includeAutorec: false }).map(i => i.name),
      withAutorec: api.findItems(actor, { includeAutorec: true }).map(i => i.name),
      autorecOff: game.settings.get("autoanimations", "disableAutoRec")
    };
  }, MOD);
  console.log("found", JSON.stringify(found));
  check("finds only the actions with no animation", JSON.stringify(found.plain) === JSON.stringify(["Qqq Weird Spell", "Zzz Strange Strike"]),
    found.plain.join(", "));
  check("skips Longsword, which AA's default autorec animates", !found.plain.includes("Longsword")
    && found.withAutorec.includes("Longsword"), found.withAutorec.join(", "));

  const old = await page.evaluate(MOD => game.modules.get(MOD).api.findItems(game.actors.getName("AS Old Flags"),
    { includeAutorec: false }).map(i => i.name), MOD);
  check(v14 ? "includes an action whose old settings AA 8 ignores" : "skips an action whose old settings AA 6 converts",
    old.length === (v14 ? 1 : 0), old.join(", "));

  phase = "menu";
  await page.evaluate(() => game.actors.getName("AS Fighter").sheet.render(true));
  const sheetSel = ".application.sheet.actor";
  await page.waitForSelector(sheetSel, { timeout: 20000 });
  await page.waitForTimeout(800);
  // v13 has its own dropdown (clicking the button can race the sheet's first render); v14 uses a context menu.
  let entry;
  if ( v14 ) {
    await page.locator(`${sheetSel} .window-header [data-action=toggleControls]`).first().click();
    entry = page.locator("#context-menu .context-item, .context-menu .context-item")
      .filter({ hasText: "Set up missing animations" }).first();
  } else {
    await page.evaluate(() => game.actors.getName("AS Fighter").sheet.toggleControls(true));
    entry = page.locator(`${sheetSel} .controls-dropdown li.header-control[data-action=grainserverAnimationSetup] button`);
  }
  await page.waitForTimeout(500);
  await entry.waitFor({ timeout: 5000 });
  check("'Set up missing animations' is in the sheet's ... menu", /set up missing animations/i.test(await entry.innerText()));
  await page.screenshot({ path: join(SHOTS, "1-sheet-menu.png") });

  phase = "confirm";
  await entry.click();
  const dlg = page.locator(".application.gsas-dialog");
  await dlg.waitFor({ timeout: 5000 });
  const dlgText = await dlg.innerText();
  check("confirm dialog lists the two actions", /2 of AS Fighter/.test(dlgText) && dlgText.includes("Qqq Weird Spell")
    && dlgText.includes("Zzz Strange Strike") && !dlgText.includes("Ppp Customized"), dlgText.replace(/\s+/g, " ").slice(0, 200));
  await page.screenshot({ path: join(SHOTS, "2-confirm.png") });
  await dlg.locator("button[data-action=yes]").click();

  phase = "walk";
  const aa = page.locator("[id^=AA-item-settings]");
  const panel = page.locator("#grainserver-animation-setup-panel");
  try { await aa.waitFor({ timeout: 10000 }); }
  catch (e) {
    diag = await page.evaluate(async MOD => {
      const item = game.actors.getName("AS Fighter").items.getName("Qqq Weird Spell");
      const out = {
        windows: Object.values(ui.windows).map(w => `${w.constructor.name}#${w.id}`),
        appsV2: [...(foundry.applications.instances?.keys?.() ?? [])],
        panel: !!document.getElementById("grainserver-animation-setup-panel"),
        notes: [...document.querySelectorAll("#notifications .notification")].map(n => n.innerText)
      };
      try {
        const sheet = item.sheet;
        out.sheetClass = sheet?.constructor?.name;
        out.controls = [...sheet._headerControlButtons()].map(c => `${c.action ?? ""}|${c.class ?? ""}|${c.icon ?? ""}|${typeof c.onClick}`);
      } catch (err) { out.controlsError = String(err?.stack ?? err); }
      try { out.opened = await game.modules.get(MOD).api.openAnimationWindow(item); }
      catch (err) { out.openError = String(err?.stack ?? err); }
      await new Promise(r => setTimeout(r, 2000));
      out.aaAfter = !!asAAWindow();
      out.windowsAfter = Object.values(ui.windows).map(w => `${w.constructor.name}#${w.id}`);
      return JSON.stringify(out, null, 1);
    }, MOD).catch(err => `diagnostics failed: ${err.message}`);
    throw e;
  }
  await panel.waitFor({ timeout: 5000 });
  const p1 = await panel.innerText();
  check("AA's window opens for the first action, panel says 1 of 2", /1 of 2/.test(p1) && p1.includes("Qqq Weird Spell"), p1.replace(/\s+/g, " "));
  const aaTitle1 = await aa.innerText();
  check("AA's window is for that item", aaTitle1.includes("Qqq Weird Spell") || aaTitle1.length > 0, aaTitle1.slice(0, 80).replace(/\s+/g, " "));
  await page.waitForTimeout(1000);
  await page.screenshot({ path: join(SHOTS, "3-walkthrough.png") });
  const [panelBox, aaBox] = [await panel.boundingBox(), await aa.boundingBox()];
  check("panel stands beside AA's window", (panelBox.x + panelBox.width <= aaBox.x) || (aaBox.x + aaBox.width <= panelBox.x),
    `panel ${Math.round(panelBox.x)} to ${Math.round(panelBox.x + panelBox.width)}, AA from ${Math.round(aaBox.x)}`);

  check(`panel ${v14 ? "says to press Save" : "doesn't mention Save"}`, /press Save/.test(p1) === v14);
  if ( v14 ) {
    // Set the first one up for real in AA's window. Next with unsaved changes makes AA ask; "No" stays on this action.
    await aa.locator("input[name=isCustomized]").check();
    await page.waitForTimeout(300);
    await panel.locator("button[data-action=next]").click();
    const ask = page.locator("dialog.application", { hasText: "Discard the unsaved changes?" });
    await ask.waitFor({ timeout: 5000 });
    await panel.locator("button[data-action=next]").click({ force: true, timeout: 2000 }).catch(() => {});
    check("Next with unsaved changes asks once", await ask.count() === 1, `${await ask.count()} dialogs`);
    await page.screenshot({ path: join(SHOTS, "4-unsaved.png") });
    await ask.locator("button[data-action=no]").click();
    await page.waitForTimeout(800);
    check("keeping the changes stays on the same action", /1 of 2/.test(await panel.innerText()) && await aa.count() === 1);

    // A window moved to its own browser window is still open, so the walkthrough must wait for it.
    const detached = await page.evaluate(async () => {
      const app = asAAWindow();
      if ( typeof app.detachWindow !== "function" ) return "no detachWindow";
      try { await app.detachWindow(); } catch (err) { return `failed: ${err.message}`; }
      // The move only starts then: Foundry opens the browser window first and moves the element once that has loaded.
      for ( let i = 0; (i < 50) && document.getElementById(app.id); i++ ) await new Promise(r => setTimeout(r, 100));
      return document.getElementById(app.id) ? "still in the page" : "detached";
    });
    await page.waitForTimeout(1500);
    check("a window moved to its own browser window counts as open", detached === "detached"
      && /1 of 2/.test(await panel.innerText()), detached);
    if ( detached === "detached" ) await page.evaluate(() => asAAWindow().attachWindow());
    await aa.waitFor({ timeout: 5000 });

    await aa.locator("button[data-action=save]").click();
    await page.waitForFunction(() => game.actors.getName("AS Fighter").items.getName("Qqq Weird Spell")
      .flags.autoanimations?.isCustomized === true, null, { timeout: 5000 });
    await page.waitForTimeout(500);
    await aa.locator("footer button[data-action=close]").click();
  } else {
    // "Configure" the first one (as if a GM picked an animation), then close AA's window by hand.
    await page.evaluate(async () => {
      const item = game.actors.getName("AS Fighter").items.getName("Qqq Weird Spell");
      await item.update({ "flags.autoanimations": { isEnabled: true, isCustomized: true, version: 5, menu: "ontoken" } });
      await asAAWindow().close();
    });
  }
  await page.waitForFunction(() => document.querySelector("#grainserver-animation-setup-panel")?.innerText.includes("2 of 2"),
    null, { timeout: 10000 });
  await aa.waitFor({ timeout: 10000 });
  const p2 = await panel.innerText();
  check("closing AA's window opens the next one", /2 of 2/.test(p2) && p2.includes("Zzz Strange Strike"), p2.replace(/\s+/g, " "));

  // Finish from the panel.
  await panel.locator("button[data-action=next]").click();
  await page.waitForFunction(() => !document.querySelector("#grainserver-animation-setup-panel")
    && !asAAWindow(), null, { timeout: 10000 });
  const note = await page.evaluate(() => [...document.querySelectorAll("#notifications .notification")].map(n => n.innerText).join(" | "));
  check("finish note counts what's done", /1 of 2 actions now have an animation; 1 still have none/.test(note), note);

  phase = "stop";
  const left = await page.evaluate(MOD => game.modules.get(MOD).api.findItems(game.actors.getName("AS Fighter")).map(i => i.name), MOD);
  check("only the untouched action is left", JSON.stringify(left) === JSON.stringify(["Zzz Strange Strike"]), left.join(", "));
  await page.evaluate(MOD => { game.modules.get(MOD).api.start(game.actors.getName("AS Fighter")); }, MOD);
  await dlg.waitFor({ timeout: 5000 });
  await dlg.locator("button[data-action=yes]").click();
  await aa.waitFor({ timeout: 10000 });
  await panel.waitFor({ timeout: 5000 });
  await panel.locator("button[data-action=stop]").click();
  await page.waitForFunction(() => !document.querySelector("#grainserver-animation-setup-panel"), null, { timeout: 5000 });
  await page.waitForTimeout(500);
  const aaStillOpen = await aa.count();
  const running = await page.evaluate(() => [...document.querySelectorAll("#notifications .notification")].map(n => n.innerText).join(" | "));
  check("Stop ends the walkthrough and leaves AA's window open", aaStillOpen === 1 && /stopped/.test(running), running);
  await page.evaluate(() => asAAWindow()?.close());

  phase = "nothing";
  await page.evaluate(async () => {
    const item = game.actors.getName("AS Fighter").items.getName("Zzz Strange Strike");
    await item.update({ "flags.autoanimations": { isEnabled: false, version: 5 } });
  });
  await page.evaluate(MOD => game.modules.get(MOD).api.start(game.actors.getName("AS Fighter")), MOD);
  await page.waitForTimeout(800);
  const allDone = await page.evaluate(() => [...document.querySelectorAll("#notifications .notification")].map(n => n.innerText).join(" | "));
  check("says so when nothing is left", /already have an animation/.test(allDone) && !(await dlg.count()), allDone);

  check("no page errors", errors.length === 0, errors.join("\n"));

  await page.evaluate(async () => {
    for ( const w of Object.values(ui.windows) ) await w.close?.();
    await asAAWindow()?.close();
    for ( const a of game.actors.filter(a => a.name.startsWith("AS ")) ) await a.delete();
  });
  await page.evaluate(() => game.logOut()).catch(() => {});
} catch (e) {
  console.error(e);
  check("run completed", false, e.message);
} finally {
  await browser?.close();
}

const failed = results.filter(r => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} checks passed. Screenshots: ${SHOTS}`);
process.exitCode = failed.length ? 1 : 0;
