// A stand-in for the browser package on a machine where the sandbox cannot start (a container, a
// runner that forbids user namespaces): a launch that asks for the sandbox fails the way Chromium
// does there, and any other launch is the real one. The launch tests route `import 'playwright'`
// here with a module-resolve hook. Every launch's options are appended to the file LAUNCH_LOG
// names, one JSON line each, so a test can read what a script asked the browser for.
// With SANDBOX_STAND_IN=dies the sandboxed launch succeeds and the browser is gone a moment later
// (a sandbox that lets the browser start and then kills what it starts): the caller holds a
// browser it can open nothing in.
import { appendFileSync } from 'node:fs';
import { createRequire } from 'node:module';

const real = createRequire(import.meta.url)('playwright');
const refusing = (type) => new Proxy(type, {
  get(target, key) {
    if (key !== 'launch') {
      const value = Reflect.get(target, key);
      return typeof value === 'function' ? value.bind(target) : value;
    }
    return async (options = {}) => {
      if (process.env.LAUNCH_LOG) appendFileSync(process.env.LAUNCH_LOG, `${JSON.stringify(options)}\n`);
      if (options.chromiumSandbox === true && process.env.SANDBOX_STAND_IN === 'dies') {
        const browser = await target.launch({ ...options, chromiumSandbox: false });
        await browser.close();
        return browser;
      }
      if (options.chromiumSandbox === true) throw new Error('browserType.launch: No usable sandbox! (stand-in)\nCall log:\n  - not a real launch');
      return target.launch(options);
    };
  },
});
export const chromium = refusing(real.chromium);
export default { chromium };
