// server/open-browser.js
// Opens a web address in the user's default browser (used by the launcher).
import { spawn } from 'node:child_process';

/** The operating-system command that opens `url` in the default browser. Pure, so it can be tested. */
export function browserCommand(url, platform = process.platform) {
  if (platform === 'win32') {
    // `start` treats a quoted first argument as a window title, hence the empty "" before the address.
    // windowsVerbatimArguments stops Node re-quoting that empty pair.
    return { command: 'cmd', args: ['/c', 'start', '""', url], options: { windowsVerbatimArguments: true } };
  }
  if (platform === 'darwin') {
    return { command: 'open', args: [url], options: {} };
  }
  return { command: 'xdg-open', args: [url], options: {} };
}

/** The operating-system command that shows a folder in the file manager. Pure, so it can be tested. */
export function folderCommand(dir, platform = process.platform) {
  if (platform === 'win32') return { command: 'explorer.exe', args: [dir], options: {} };
  if (platform === 'darwin') return { command: 'open', args: [dir], options: {} };
  return { command: 'xdg-open', args: [dir], options: {} };
}

/** Show a folder in the file manager (Explorer / Finder). Never throws; returns false if it could not be started. */
export function openFolder(dir) {
  try {
    const { command, args, options } = folderCommand(dir);
    const child = spawn(command, args, { detached: true, stdio: 'ignore', ...options });
    child.on('error', () => {});
    child.unref();
    return true;
  } catch {
    return false;
  }
}

/** Open `url` in the default browser. Never throws; returns false if the command could not be started. */
export function openBrowser(url) {
  try {
    const { command, args, options } = browserCommand(url);
    const child = spawn(command, args, { detached: true, stdio: 'ignore', ...options });
    child.on('error', () => {}); // e.g. no browser configured — the address is printed anyway
    child.unref();
    return true;
  } catch {
    return false;
  }
}
