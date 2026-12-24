import {test} from 'node:test';
import assert from 'node:assert/strict';
import {startInstallOffer, DISMISSED_UNTIL, REMIND_AFTER} from '../app/Components/installOffer.ts';
import {detectInstallDevice, installGuide} from '../app/Components/pwaInstall.ts';

const iphone = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Version/18.0 Mobile/15E148 Safari/604.1';
function setup(t, options = {}) {
  t.mock.timers.enable({apis: ['Date', 'setTimeout'], now: 1_800_000_000_000});
  const values = new Map(Object.entries(options.storage || {}));
  const session = new Map(Object.entries(options.session || {}));
  const storage = map => ({getItem: key => map.get(key) ?? null,
    setItem: (key, value) => map.set(key, value), removeItem: key => map.delete(key)});
  const media = Object.assign(new EventTarget(), {matches: options.standalone || false});
  const document = Object.assign(new EventTarget(), {visibilityState: options.hidden ? 'hidden' : 'visible'});
  const win = Object.assign(new EventTarget(), {document,
    navigator: {userAgent: options.ua || iphone, platform: 'iPhone', maxTouchPoints: 5, standalone: options.iosStandalone || false},
    matchMedia: query => {assert.ok(!query.includes('fullscreen')); return media;},
    localStorage: storage(values), sessionStorage: storage(session),
    setTimeout: (...args) => setTimeout(...args), clearTimeout: id => clearTimeout(id)});
  if (options.storageBlocked) {
    for (const key of ['localStorage', 'sessionStorage']) Object.defineProperty(win, key, {get() {throw Error('Storage disabled');}});
  }
  let state, prompt;
  const start = () => {
    const controller = startInstallOffer(win, next => {state = next;}, next => {prompt = next;});
    t.after(() => controller.destroy());
    return controller;
  };
  const controller = start();
  const tick = ms => t.mock.timers.tick(ms);
  return {win, media, document, values, session, controller, start, tick, get state() {return state;}, get prompt() {return prompt;}};
}

test('iPhone gets the installation guide immediately after mount, without a native event', t => {
  const env = setup(t);
  env.tick(0);
  assert.deepEqual(env.state, {open: true, available: true, device: 'ios', guide: true});
});

test('unanswered display does not suppress the next load in the same tab', t => {
  const env = setup(t);
  env.tick(0);
  assert.equal(env.state.open, true);
  env.controller.destroy();
  env.start();
  env.tick(0);
  assert.equal(env.state.open, true);
});

test('legacy installed and shown flags do not permanently hide an iPhone offer', t => {
  const env = setup(t, {storage: {'mlkino:pwa-installed': '1'}, session: {'mlkino:pwa-offer-shown': '1'}});
  env.tick(0);
  assert.equal(env.state.open, true);
  assert.equal(env.values.has('mlkino:pwa-installed'), false);
  assert.equal(env.session.has('mlkino:pwa-offer-shown'), false);
});

test('an explicit dismissal persists seven days and still permits manual reopening', t => {
  const env = setup(t);
  env.tick(0);
  env.controller.dismiss();
  assert.equal(Number(env.values.get(DISMISSED_UNTIL)), Date.now() + REMIND_AFTER);
  env.controller.destroy();
  const controller = env.start();
  env.tick(1500);
  assert.equal(env.state.open, false);
  assert.equal(env.state.available, true);
  controller.show();
  assert.equal(env.state.open, true);
  assert.equal(env.state.guide, true);
});

test('the offer returns when a cooldown expires while the page remains open', t => {
  const env = setup(t, {storage: {[DISMISSED_UNTIL]: '1800000001000'}});
  env.tick(999);
  assert.equal(env.state.open, false);
  env.tick(1);
  assert.equal(env.state.open, true);
});

test('a dismissal made during this mount also expires without reloading', t => {
  const env = setup(t);
  env.tick(0);
  env.controller.dismiss();
  env.tick(REMIND_AFTER - 1);
  assert.equal(env.state.open, false);
  env.tick(1);
  assert.equal(env.state.open, true);
});

test('cooldown expiry in a background tab waits for visibility', t => {
  const env = setup(t, {hidden: true, storage: {[DISMISSED_UNTIL]: '1800000001000'}});
  env.tick(2000);
  assert.equal(env.state.open, false);
  env.document.visibilityState = 'visible';
  env.document.dispatchEvent(new Event('visibilitychange'));
  env.tick(0);
  assert.equal(env.state.open, true);
});

test('standalone display mode hides automatic and manual install UI', t => {
  const env = setup(t, {standalone: true});
  env.tick(2000);
  env.controller.show();
  assert.equal(env.state.open, false);
  assert.equal(env.state.available, false);
});

test('navigator.standalone also hides install UI on iOS', t => {
  const env = setup(t, {iosStandalone: true});
  env.tick(0);
  assert.equal(env.state.available, false);
});

test('display mode changes close the dialog and restore availability on leaving app mode', t => {
  const env = setup(t);
  env.tick(0);
  env.media.matches = true;
  env.media.dispatchEvent(new Event('change'));
  assert.equal(env.state.open, false);
  assert.equal(env.state.available, false);
  env.media.matches = false;
  env.media.dispatchEvent(new Event('change'));
  env.tick(0);
  assert.equal(env.state.open, true);
});

test('native install is deferred until the user action; no automatic prompt is invoked', t => {
  const env = setup(t, {ua: 'Mozilla/5.0 (Linux; Android 15) Chrome/133.0'});
  let calls = 0;
  const event = Object.assign(new Event('beforeinstallprompt', {cancelable: true}), {prompt() {calls++;}});
  env.win.dispatchEvent(event);
  env.tick(0);
  assert.equal(event.defaultPrevented, true);
  assert.equal(env.prompt, event);
  assert.equal(calls, 0);
  assert.equal(env.state.guide, false);
});

test('appinstalled closes the offer and hides the install entry without a permanent flag', t => {
  const env = setup(t);
  env.tick(0);
  env.win.dispatchEvent(new Event('appinstalled'));
  env.controller.show();
  assert.equal(env.state.open, false);
  assert.equal(env.state.available, false);
  assert.equal(env.values.has('mlkino:pwa-installed'), false);
  assert.equal(Number(env.values.get(DISMISSED_UNTIL)), Date.now() + REMIND_AFTER);
  assert.equal(env.prompt, null);
});

test('dismissal in another tab closes the dialog and clearing it schedules a new offer', t => {
  const env = setup(t);
  env.tick(0);
  env.values.set(DISMISSED_UNTIL, String(Date.now() + 1000));
  env.win.dispatchEvent(Object.assign(new Event('storage'), {key: DISMISSED_UNTIL}));
  assert.equal(env.state.open, false);
  env.values.delete(DISMISSED_UNTIL);
  env.win.dispatchEvent(Object.assign(new Event('storage'), {key: null}));
  env.tick(0);
  assert.equal(env.state.open, true);
});

test('blocked storage does not prevent display or lose an in-memory dismissal', t => {
  const env = setup(t, {storageBlocked: true});
  env.tick(0);
  assert.equal(env.state.open, true);
  env.controller.dismiss();
  env.win.dispatchEvent(new Event('focus'));
  env.tick(1500);
  assert.equal(env.state.open, false);
  env.controller.show();
  assert.equal(env.state.open, true);
});

test('invalid saved expiry does not hide the offer or cause a timer loop', t => {
  const env = setup(t, {storage: {[DISMISSED_UNTIL]: 'Infinity'}});
  env.tick(0);
  assert.equal(env.state.open, true);
});

test('cleanup cancels pending offers and removes event listeners', t => {
  const env = setup(t);
  const before = env.state;
  env.controller.destroy();
  env.tick(2000);
  env.win.dispatchEvent(new Event('focus'));
  env.win.dispatchEvent(new Event('appinstalled'));
  env.document.dispatchEvent(new Event('visibilitychange'));
  assert.equal(env.state, before);
  assert.equal(env.values.size, 0);
});

test('iPad desktop mode is detected as iOS, with a Share and Home Screen guide', () => {
  assert.equal(detectInstallDevice('Mozilla/5.0 Macintosh Safari/605.1.15', 'MacIntel', 5), 'ios');
  const guide = installGuide('ios');
  assert.ok(guide.steps.some(step => step.description.includes('Share')));
  assert.ok(guide.steps.some(step => step.description.includes('Add to Home Screen')));
  assert.ok(guide.steps.some(step => step.description.includes('Open as Web App')));
});
