// For hosts that serve only text and common media types: replace each .task model with base64 text.
const fs = require('fs');
const path = require('path');
const dir = path.join(process.argv[2], 'models');
for (const f of fs.readdirSync(dir).filter((x) => x.endsWith('.task'))) {
  const src = path.join(dir, f);
  fs.writeFileSync(src.replace(/\.task$/, '.b64.txt'), fs.readFileSync(src).toString('base64'));
  fs.unlinkSync(src);
}
