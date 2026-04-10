/**
 * Inspect macOS native pasteboard types.
 * Wait 15s for user to Cmd+C a GIF in Finder.
 */
const { execSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

function log(msg) { console.log(`[CLIP] ${msg}`); }

log('>>> Please Cmd+C a GIF file in Finder within 15 seconds <<<');

setTimeout(() => {
  const script = `
use framework "AppKit"
set pb to current application's NSPasteboard's generalPasteboard()
set theTypes to pb's types()
set output to ""
repeat with t in theTypes
  set output to output & (t as text) & linefeed
end repeat
return output
`;
  const tmp = path.join(os.tmpdir(), 'gc-types.scpt');
  fs.writeFileSync(tmp, script);
  try {
    const result = execSync(`osascript "${tmp}"`).toString().trim();
    log(`\n=== Pasteboard types (Finder copy) ===`);
    result.split('\n').forEach(t => log(`  ${t}`));
  } catch(e) { log(`Error: ${e.message}`); }
  fs.unlinkSync(tmp);

  // Now compare: set clipboard using our method
  const gifPath = path.join(os.homedir(), 'Desktop', 'gifcapture-clipboard-test.gif');
  if (!fs.existsSync(gifPath)) {
    log('\nNo test gif on desktop, skipping comparison');
    return;
  }

  const script2 = [
    'use framework "AppKit"',
    "set pb to current application's NSPasteboard's generalPasteboard()",
    "pb's clearContents()",
    `set fileURL to current application's |NSURL|'s fileURLWithPath:"${gifPath}"`,
    "pb's writeObjects:{fileURL}",
  ].join('\n');
  const tmp2 = path.join(os.tmpdir(), 'gc-types2.scpt');
  fs.writeFileSync(tmp2, script2);
  try {
    execSync(`osascript "${tmp2}"`);
  } catch(e) { log(`Set error: ${e.message}`); }
  fs.unlinkSync(tmp2);

  // Read types again
  const tmp3 = path.join(os.tmpdir(), 'gc-types3.scpt');
  fs.writeFileSync(tmp3, `
use framework "AppKit"
set pb to current application's NSPasteboard's generalPasteboard()
set theTypes to pb's types()
set output to ""
repeat with t in theTypes
  set output to output & (t as text) & linefeed
end repeat
return output
`);
  try {
    const result3 = execSync(`osascript "${tmp3}"`).toString().trim();
    log(`\n=== Pasteboard types (our writeObjects NSURL) ===`);
    result3.split('\n').forEach(t => log(`  ${t}`));
  } catch(e) { log(`Error: ${e.message}`); }
  fs.unlinkSync(tmp3);

}, 15000);
