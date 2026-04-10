import * as fs from 'fs';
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
    // macOS: use osascript to set the clipboard to the GIF file
    // This preserves the GIF format so pasting into apps keeps animation
    const script = `set the clipboard to (read (POSIX file "${absPath}") as GIF picture)`;
    try {
      execSync(`osascript -e '${script}'`);
    } catch {
      // Fallback: copy as file reference
      copyFileToClipboardMac(absPath);
    }
  } else {
    // Windows: copy file to clipboard via PowerShell
    try {
      const ps = `Add-Type -AssemblyName System.Windows.Forms; [System.Windows.Forms.Clipboard]::SetFileDropList([System.Collections.Specialized.StringCollection]@("${absPath.replace(/\\/g, '\\\\')}"))`;
      execSync(`powershell -command "${ps}"`);
    } catch {
      clipboard.writeText(absPath);
    }
  }
}

function copyFileToClipboardMac(absPath: string): void {
  const script = `
    use framework "AppKit"
    set pb to current application's NSPasteboard's generalPasteboard()
    pb's clearContents()
    set fileURL to current application's |NSURL|'s fileURLWithPath:"${absPath}"
    pb's writeObjects:{fileURL}
  `;
  try {
    execSync(`osascript -e '${script}'`);
  } catch {
    clipboard.writeText(absPath);
  }
}

export function copyFilePathToClipboard(filePath: string): void {
  clipboard.writeText(filePath);
}

export function showNotification(title: string, body: string): void {
  new Notification({ title, body }).show();
}
