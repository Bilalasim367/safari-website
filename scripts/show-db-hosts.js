const fs = require('fs');
for (const f of ['.env', '.env.local', '.env.production']) {
  try {
    const s = fs.readFileSync(f, 'utf8');
    const m = s.match(/^DATABASE_URL=(.*)$/m);
    if (!m) { console.log(f + ': no DATABASE_URL'); continue; }
    let u = m[1].trim().replace(/^['"]|['"]$/g, '');
    const url = new URL(u);
    console.log(f + ': ' + url.protocol + '//' + url.hostname + ':' + url.port + '/' + url.pathname.replace(/^\//, ''));
  } catch (e) {
    console.log(f + ': missing/unparsable');
  }
}
