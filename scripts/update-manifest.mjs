import {createHash, createPublicKey, verify} from 'node:crypto';
import {readFile, writeFile} from 'node:fs/promises';
import {basename, dirname, join} from 'node:path';

const [installer, notesFile] = process.argv.slice(2);
if (!installer || !notesFile || !installer.endsWith('_x64-setup.exe')) {
  throw new Error('Usage: node scripts/update-manifest.mjs <x64-setup.exe> <release-notes.md>');
}
const config = JSON.parse(await readFile(new URL('../src-tauri/tauri.conf.json', import.meta.url), 'utf8'));
const keyText = Buffer.from(config.plugins.updater.pubkey, 'base64').toString('utf8');
const keyPacket = Buffer.from(keyText.trim().split(/\r?\n/)[1], 'base64');
const signature = (await readFile(installer + '.sig', 'utf8')).trim();
const [, packetText, comment, globalText] = Buffer.from(signature, 'base64').toString('utf8').trimEnd().split(/\r?\n/);
const packet = Buffer.from(packetText, 'base64');
const globalSignature = Buffer.from(globalText, 'base64');
const prefix = 'trusted comment: ';
if (keyPacket.length !== 42 || keyPacket.subarray(0, 2).toString() !== 'Ed' ||
    packet.length !== 74 || packet.subarray(0, 2).toString() !== 'ED' ||
    globalSignature.length !== 64 || !comment?.startsWith(prefix) ||
    !keyPacket.subarray(2, 10).equals(packet.subarray(2, 10))) {
  throw new Error('Expected a Tauri Minisign signature matching the pinned updater key');
}
const trustedComment = comment.slice(prefix.length);
const key = createPublicKey({
  key: {kty:'OKP', crv:'Ed25519', x:keyPacket.subarray(10).toString('base64url')},
  format:'jwk',
});
const artifactSignature = packet.subarray(10);
const digest = createHash('blake2b512').update(await readFile(installer)).digest();
if (!verify(null, digest, key, artifactSignature) ||
    !verify(null, Buffer.concat([artifactSignature, Buffer.from(trustedComment)]), key, globalSignature)) {
  throw new Error('Installer bytes or signed metadata do not match the Tauri signature');
}
const fields = trustedComment.split('\t');
const version = fields.find(field => field.startsWith('version:'))?.slice(8);
const name = basename(installer);
if (version !== config.version || name !== `${config.productName}_${version}_x64-setup.exe` || !fields.includes('file:' + name)) {
  throw new Error('Use the original installer and its matching version-bound Tauri signature');
}
const url = `https://github.com/angelofthebloodydreams/BLINDFOLD/releases/download/v${encodeURIComponent(version)}/${encodeURIComponent(name)}`;
const manifest = {
  version, notes: (await readFile(notesFile, 'utf8')).trim(), pub_date: new Date().toISOString(),
  platforms: {'windows-x86_64': {signature, url}}
};
await writeFile(join(dirname(installer), 'latest.json'), JSON.stringify(manifest, null, 2) + '\n');
