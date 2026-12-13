import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

const DIR = 'uploads';
const TYPES: Record<string, string> = {
	'image/png': 'png',
	'image/jpeg': 'jpg',
	'image/webp': 'webp'
};
export const CONTENT_TYPES: Record<string, string> = {
	png: 'image/png',
	jpg: 'image/jpeg',
	webp: 'image/webp'
};

/** Store the uploaded map image locally (never committed); returns its file name. */
export async function saveMapImage(file: File): Promise<string> {
	const ext = TYPES[file.type];
	if (!ext) throw new Error('Use a PNG, JPEG or WebP image');
	await mkdir(DIR, { recursive: true });
	const name = `map-${Date.now()}.${ext}`;
	await writeFile(join(DIR, name), Buffer.from(await file.arrayBuffer()));
	return name;
}

export async function readMapImage(name: string) {
	if (!/^map-\d+\.(png|jpg|webp)$/.test(name)) return null;
	try {
		return { body: await readFile(join(DIR, name)), type: CONTENT_TYPES[name.split('.').pop()!] };
	} catch {
		return null;
	}
}

export async function deleteMapImage(name: string | null) {
	if (name && /^map-\d+\.(png|jpg|webp)$/.test(name)) await rm(join(DIR, name), { force: true });
}
