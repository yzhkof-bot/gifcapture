const { spawn } = require('child_process');
const { app } = require('electron');

app.whenReady().then(() => {
  app.dock && app.dock.hide();

  const ffmpeg = spawn('ffmpeg', [
    '-f', 'avfoundation', '-capture_cursor', '1', '-i', '4:none',
    '-vf', 'crop=200:150:0:0,fps=10',
    '-f', 'rawvideo', '-pix_fmt', 'rgba', '-an', 'pipe:1'
  ]);

  let total = 0;
  let frames = 0;
  const bpf = 200 * 150 * 4;
  let acc = Buffer.alloc(0);

  ffmpeg.stdout.on('data', (c) => {
    total += c.length;
    acc = Buffer.concat([acc, c]);
    while (acc.length >= bpf) { frames++; acc = acc.subarray(bpf); }
  });

  let stderrBuf = '';
  ffmpeg.stderr.on('data', (d) => { stderrBuf += d.toString(); });

  setTimeout(() => {
    console.log(`After 3s: bytes=${total}, frames=${frames}`);
    ffmpeg.stdin.write('q');
    ffmpeg.on('close', (code) => {
      console.log(`Final: bytes=${total}, frames=${frames}, exit=${code}`);
      app.quit();
    });
    setTimeout(() => { ffmpeg.kill('SIGKILL'); app.quit(); }, 3000);
  }, 3000);
});

app.on('window-all-closed', () => {});
