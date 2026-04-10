import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { clipboard, nativeImage, Notification } from 'electron';
import { execSync } from 'child_process';

export function copyImageToClipboard(pngBuffer: Buffer): void {
  const image = nativeImage.createFromBuffer(pngBuffer);
  clipboard.writeImage(image);
}

export function copyGifToClipboard(gifPath: string): void {
  const absPath = path.resolve(gifPath);

  if (process.platform === 'darwin') {
    // macOS: select file in Finder, then Cmd+C via System Events
    // This produces the exact same clipboard as a manual Finder copy
    const script = [
      `tell application "Finder"`,
      `  activate`,
      `  select (POSIX file "${absPath}" as alias)`,
      `  delay 0.3`,
      `end tell`,
      `tell application "System Events"`,
      `  keystroke "c" using command down`,
      `end tell`,
      `delay 0.3`,
    ].join('\n');
    const tmpScript = path.join(os.tmpdir(), 'gifcapture-clipboard.scpt');
    try {
      fs.writeFileSync(tmpScript, script);
      execSync(`osascript "${tmpScript}"`, { timeout: 8000 });
      fs.unlinkSync(tmpScript);
    } catch {
      try { fs.unlinkSync(tmpScript); } catch {}
      clipboard.writeText(absPath);
    }
  } else {
    // Windows: copy file to clipboard via PowerShell
    try {
      const escaped = absPath.replace(/'/g, "''");
      const ps = `Add-Type -AssemblyName System.Windows.Forms; $c = New-Object System.Collections.Specialized.StringCollection; $c.Add('${escaped}'); [System.Windows.Forms.Clipboard]::SetFileDropList($c)`;
      execSync(`powershell -command "${ps}"`);
    } catch {
      clipboard.writeText(absPath);
    }
  }
}

export function copyFilePathToClipboard(filePath: string): void {
  clipboard.writeText(filePath);
}

export function showNotification(title: string, body: string): void {
  new Notification({ title, body }).show();
}
