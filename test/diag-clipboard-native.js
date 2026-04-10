/**
 * Use native pbpaste / osascript to inspect clipboard types after Finder copy.
 * Run, then quickly Cmd+C a GIF in Finder.
 */
const { execSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

function log(msg) { console.log(`[CLIP] ${msg}`); }

log('Inspect clipboard in 5 seconds... Copy a GIF file in Finder now!');

setTimeout(() => {
  // Use AppleScript to read pasteboard types
  const script = `
use framework "AppKit"
set pb to current application's NSPasteboard's generalPasteboard()
set theTypes to pb's types() as list
return theTypes as text
`;
  const tmp = path.join(os.tmpdir(), 'gc-read-types.scpt');
  fs.writeFileSync(tmp, script);
  try {
    const result = execSync(`osascript "${tmp}"`).toString().trim();
    log(`\nPasteboard types:\n${result}`);
  } catch(e) {
    log(`Error: ${e.message}`);
  }
  fs.unlinkSync(tmp);

  // Also try reading NSFilenamesPboardType
  const script2 = `
use framework "AppKit"
set pb to current application's NSPasteboard's generalPasteboard()
try
  set fileNames to pb's propertyListForType:"NSFilenamesPboardType"
  return (fileNames as list) as text
on error
  return "no NSFilenamesPboardType"
end try
`;
  const tmp2 = path.join(os.tmpdir(), 'gc-read-files.scpt');
  fs.writeFileSync(tmp2, script2);
  try {
    const result2 = execSync(`osascript "${tmp2}"`).toString().trim();
    log(`\nFiles on pasteboard: ${result2}`);
  } catch(e) {
    log(`Error: ${e.message}`);
  }
  fs.unlinkSync(tmp2);
}, 5000);
