import {
	type DirectoryItemType,
	type DirectoryItemsType,
	type DirectoryType,
} from '@handbrake-web/shared/types/directory';
import { TranscodeStage } from '@handbrake-web/shared/types/transcode';
import fs from 'fs/promises';
import logger from 'logging';
import path from 'path';
import { GetQueue } from './queue';

const nameCollator = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });

export async function GetDirectoryItems(absolutePath: string, recursive: boolean = false) {
	try {
		absolutePath = path.resolve(absolutePath);

		// Get directory
		const dir = await fs.readdir(absolutePath, {
			encoding: 'utf-8',
			withFileTypes: true,
			recursive: recursive,
		});

		// Make parent item
		const parentPath = path.resolve(absolutePath, '..');
		const parentItem: DirectoryItemType | undefined =
			parentPath == absolutePath
				? undefined
				: {
						path: parentPath,
						name: path.basename(parentPath) || parentPath,
						isDirectory: true,
				  };

		// Make current item
		const currentItem: DirectoryItemType = {
			path: absolutePath,
			name: path.basename(absolutePath) || absolutePath,
			isDirectory: true,
		};

		// Make directory items. Size/date are only looked up for a single directory level, a
		// recursive listing can cover a whole media library.
		const items: DirectoryItemsType = await Promise.all(
			dir.map(async (item) => {
				const itemPath = path.join(item.parentPath, item.name);
				const parsedName = path.parse(item.name);
				const result: DirectoryItemType = {
					path: itemPath,
					name: parsedName.name,
					extension: parsedName.ext,
					isDirectory: item.isDirectory(),
				};

				if (!recursive) {
					try {
						// stat (not lstat) so symlinks report their target
						const stats = await fs.stat(itemPath);
						result.isDirectory = stats.isDirectory();
						if (!result.isDirectory) result.size = stats.size;
						result.modified = stats.mtimeMs;
					} catch {
						// broken symlink or no permission, list it without details
					}
				}

				return result;
			})
		);

		// Folders first, then natural name order ("Episode 2" before "Episode 10")
		items.sort((a, b) => {
			if (a.isDirectory != b.isDirectory) return a.isDirectory ? -1 : 1;
			return nameCollator.compare(
				a.path.slice(absolutePath.length),
				b.path.slice(absolutePath.length)
			);
		});

		// Build directory object
		const result: DirectoryType = {
			parent: parentItem,
			current: currentItem,
			items: items,
		};
		return result;
	} catch (err) {
		logger.error(`[files] Cannot get directory '${absolutePath}'.`);
		throw err;
	}
}

export async function MakeDirectory(directoryPath: string, directoryName: string) {
	try {
		const trimmedName = directoryName.trim();
		if (
			!trimmedName ||
			trimmedName == '.' ||
			trimmedName == '..' ||
			/[\\/\0]/.test(trimmedName)
		) {
			logger.error(
				`[files] Refusing to create a directory with the invalid name '${directoryName}'.`
			);
			return false;
		}

		// Check if the program has write permissions in the parent dir
		await fs.access(directoryPath, fs.constants.W_OK);

		// Get parent directory permissions to copy to new directory
		const parentMode = (await fs.stat(directoryPath)).mode;

		// Make new directory
		const fullPath = path.join(directoryPath, trimmedName);
		await fs.mkdir(fullPath, { mode: parentMode, recursive: false });
		return true;
	} catch (err) {
		logger.error(err);
		return false;
	}
}

// Gives every new output a name that's free in 'existingDir': not an existing file, not the output
// of a job that hasn't run yet, and not an earlier item of this list (e.g. 'Episode 01.mkv' picked
// from two season folders). Taken names get '_1', '_2', ... appended.
export async function CheckFilenameCollision(existingDir: string, newItems: DirectoryItemsType) {
	const directory = await GetDirectoryItems(existingDir);
	const taken = new Set(
		(directory ? directory.items : []).map((item) => item.name + (item.extension ?? ''))
	);

	const dir = path.resolve(existingDir);
	for (const job of await GetQueue()) {
		if (
			job.transcode_stage == TranscodeStage.Waiting &&
			path.dirname(path.resolve(job.output_path)) == dir
		) {
			taken.add(path.basename(job.output_path));
		}
	}

	return newItems.map((item) => {
		const extension = item.extension ?? '';
		let name = item.name;
		for (let index = 1; taken.has(name + extension); index++) {
			name = `${item.name}_${index}`;
		}
		taken.add(name + extension);

		if (name == item.name) return item;
		logger.info(
			`[server] [files] '${item.name + extension}' is taken in '${dir}', using '${
				name + extension
			}' instead.`
		);
		return { ...item, name, path: path.join(path.dirname(item.path), name) + extension };
	});
}
