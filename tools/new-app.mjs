import { copyFile, mkdir } from 'node:fs/promises';
import { constants } from 'node:fs';

const name = process.argv[2];
if (process.argv.length !== 3 || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(name ?? '')) {
  throw new Error('Usage: npm run new:app -- my-app');
}

const destination = new URL(`../apps/${name}/`, import.meta.url);
await mkdir(destination); // An existing app must never be overwritten.
await copyFile(new URL('../templates/starter/index.html', import.meta.url),
  new URL('index.html', destination), constants.COPYFILE_EXCL);
console.log(`Created apps/${name}/index.html`);
