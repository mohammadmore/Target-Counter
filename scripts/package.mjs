// Builds release/target-counter.zip: extract it on the host, then open install.php.
import { execFileSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, renameSync, rmSync } from 'node:fs';

const stage = 'release/site';
const zip = 'release/target-counter.zip';

if (!existsSync('dist/api.php')) throw new Error('Run the build first.');
rmSync('release', { recursive: true, force: true });
mkdirSync(stage, { recursive: true });
cpSync('dist', stage, { recursive: true });
rmSync(`${stage}/assets/aistudio`, { recursive: true, force: true });
// Extracting must not overwrite the host's own .htaccess (it can hold the PHP
// version); install.php merges this file into it instead.
renameSync(`${stage}/.htaccess`, `${stage}/htaccess.txt`);
execFileSync('zip', ['-qr', '../target-counter.zip', '.'], { cwd: stage });
console.log(`Created ${zip}`);
