// launch-core.mjs — the one place an engine script starts a browser, and the one place that
// says whether the page stayed where that browser was started for (CONTRACT.md §Browser launch).
//
// WHY one place. The browser package starts Chromium with its sandbox OFF unless asked
// (measured on the pinned build: `--no-sandbox` on the browser and on every child process).
// That is how the engine has always rendered files it was handed, and it stays so for them:
//   A LOCAL target is a file:// URL on this machine, or http(s) on a loopback address (localhost,
//   *.localhost, 127.0.0.0/8, [::1]). It is launched the way the engine always launched: the
//   sandbox off. A FILE also gets `--allow-file-access-from-files` when the caller asks (without
//   it a file:// document cannot import an ES module); a loopback page never does, the argument
//   gives an http page nothing.
//   A REMOTE target is anything else, including an address that cannot be read. It is content
//   the lock's author does not control: it never gets the file-access argument, and it is
//   opened with the sandbox ON. If the browser does not start that way, launchBrowser throws
//   and the caller exits 5. The one way past is the caller's explicit --accept-no-sandbox,
//   which is recorded in the returned policy and so in the script's report. Nothing here
//   retries without the sandbox by itself.
//
// Arguments are an allow-list. Chromium reads a switch with one dash as well as with two, and
// more than one switch opens the same door, so a list of forbidden spellings is never complete:
// the helper passes on the arguments in KNOWN_ARGS and refuses every other.
//
// The class is read from the address as spelled, before anything is opened, and a page can go
// elsewhere: a loopback server that redirects, a script that sends the main frame away.
// watchLanding() holds the MAIN FRAME, and the main frame of any window the page opens, to the
// class its browser was started for, from the request for an address on. It does not judge
// frames, scripts or the parts a page takes from elsewhere (see the contract for what that
// leaves open).
//
// This module does not import the browser package: the caller hands it the browser type, so a
// machine without the package still gets the caller's own setup error (exit 2).

export const ACCEPT_NO_SANDBOX = '--accept-no-sandbox';

const FILE_ACCESS = '--allow-file-access-from-files';
// The rendering switches motion.mjs draws its frames with. Nothing that touches the sandbox, the
// origin rules, the process model or a debugging port belongs here.
const KNOWN_ARGS = ['--disable-gpu-rasterization', '--disable-partial-raster'];

const parsed = (target) => { try { return new URL(target); } catch { return null; } };

export function targetKind(target) {
  const url = parsed(target);
  if (!url) return 'remote';
  if (url.protocol === 'file:') return url.hostname === '' ? 'file' : 'remote';
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return 'remote';
  const host = url.hostname.toLowerCase();
  return host === 'localhost' || host.endsWith('.localhost') || host === '[::1]' || /^127(?:\.\d{1,3}){3}$/.test(host) ? 'loopback' : 'remote';
}

export const targetClass = (target) => (targetKind(target) === 'remote' ? 'remote' : 'local');

// Where an address is, in words that are safe to print and to store: the host, never a
// password, a path or a query, and nothing at all of an address that is not http(s) or a file
// (what cannot be read as one may be a secret from end to end).
function placeOf(target) {
  const url = parsed(target);
  if (!url) return 'an address that cannot be read';
  if (url.protocol === 'file:') return url.hostname === '' ? 'file' : url.host;
  return url.protocol === 'http:' || url.protocol === 'https:' ? url.host : 'an address that is not http, https or file';
}

export async function launchBrowser(browserType, { target, channel, fileAccess = false, args = [], acceptNoSandbox = false } = {}) {
  const unknown = args.filter((a) => !KNOWN_ARGS.includes(a));
  if (unknown.length) throw new Error(`launch-core: ${unknown.map((a) => JSON.stringify(a)).join(', ')} is not an argument the launch helper passes on (it knows ${KNOWN_ARGS.join(' and ')})`);
  const base = { headless: true, ...(channel ? { channel } : {}) };

  if (targetClass(target) === 'local') {
    const files = fileAccess && targetKind(target) === 'file';
    const browser = await browserType.launch({ ...base, chromiumSandbox: false, args: [...(files ? [FILE_ACCESS] : []), ...args] });
    return { browser, policy: { target: 'local', sandbox: 'off', fileAccess: files, accepted: null } };
  }

  const remote = { target: 'remote', fileAccess: false };
  try {
    const browser = await browserType.launch({ ...base, chromiumSandbox: true, args: [...args] });
    return { browser, policy: { ...remote, sandbox: 'on', accepted: null } };
  } catch (err) {
    // Not "the sandbox failed": whatever stopped the start is the launcher's own line, quoted.
    const said = `the browser did not start when asked for its sandbox (${String(err?.message ?? err).split('\n')[0]})`;
    if (!acceptNoSandbox) {
      throw new Error(`${said}, and a page that is neither a local file nor on a loopback address (${placeOf(target)}) is not opened without one. If the sandbox is what cannot start on this machine, make it start, or pass ${ACCEPT_NO_SANDBOX} to open the page unsandboxed (the report then says so)`);
    }
    const browser = await browserType.launch({ ...base, chromiumSandbox: false, args: [...args] });
    return { browser, policy: { ...remote, sandbox: 'off', accepted: `${ACCEPT_NO_SANDBOX}: ${said}` } };
  }
}

// Holds a page's main frame, and the main frame of every window the page opens, to the class
// its browser was started for. Call it before goto.
//   onLeft(reason)  called once, in the same step the departure is seen. A script ends its run
//                   there (exit 5) and does NOT close the browser first: closing a browser whose
//                   page is in the middle of going somewhere may never finish.
//   watch.left()    null, or that reason. It reads the page's address once more, so a caller
//                   that asks before it writes its report has looked as late as it can.
//   watch.landed()  where the main frame is now, for the report: 'file' or a host.
//   watch.done()    the caller has its verdict: nothing later is judged.
// A redirect is seen as the request for its next address, before that page arrives; a page that
// arrived anyway is seen when it commits. The page that left (or the window) is closed at once.
// `about:` pages are nobody's.
export function watchLanding(page, policy, { onLeft = () => {} } = {}) {
  let left = null;
  let over = false;
  const see = (url, on = page) => {
    if (over || left !== null || /^(?:about|chrome-error):/i.test(url) || targetClass(url) === policy.target) return;
    const where = targetClass(url) === 'remote' ? 'neither a local file nor on a loopback address' : 'on this machine';
    const what = on === page ? 'the page went to' : 'the page opened a window on';
    left = `${what} ${placeOf(url)}, which is ${where}, in a browser started for a ${policy.target} page (sandbox ${policy.sandbox}). The run stops and writes nothing more; to open that address by its own rule, name it as the screen's url`;
    try { Promise.resolve(on.close()).catch(() => {}); } catch { /* already gone, or not there yet */ }
    onLeft(left);
  };
  // Nothing in a listener may throw.
  const watch = (p) => {
    p.on('framenavigated', (frame) => { try { if (frame === p.mainFrame()) see(frame.url(), p); } catch { /* not the page */ } });
  };
  watch(page);
  const context = page.context?.();
  // Requests are heard on the context, which tells of every page's: a navigation request of a
  // main frame is where that page or window is about to go. The browser tells of a window only
  // once its address has answered, so the request for it comes first, and with no frame to give
  // (asking for one throws): that is the mark of a window not yet there, and its address is
  // judged as a window's. A request that is not a navigation (a picture, a script, a font, a
  // worker's) and one by a frame inside a page are not judged.
  context?.on('request', (request) => {
    try {
      if (!request.isNavigationRequest()) return;
      let frame = null;
      try { frame = request.frame(); } catch { /* a window the browser has not told of yet */ }
      if (frame === null) see(request.url(), null);
      else if (frame.parentFrame() === null) see(request.url(), frame.page());
    } catch { /* not a page's */ }
  });
  // A window the page opens is a page of its own in the same browser: same rule, for as long as the watch lasts.
  context?.on('page', (other) => { if (other === page) return; watch(other); try { see(other.url(), other); } catch { /* no address yet */ } });
  return {
    left() { try { see(page.url()); } catch { /* the address is what it was */ } return left; },
    landed: () => placeOf(page.url()),
    done() { over = true; },
  };
}

// Waits for something that should settle, and no longer than `ms`: a browser asked to close
// usually does, and a script that has its verdict does not wait on one that does not.
export function within(ms, promise) {
  let timer;
  return Promise.race([Promise.resolve(promise).catch(() => {}), new Promise((ok) => { timer = setTimeout(ok, ms); })]).finally(() => clearTimeout(timer));
}
