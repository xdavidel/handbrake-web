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

export async function CheckFilenameCollision(existingDir: string, newItems: DirectoryItemsType) {
	const directory = await GetDirectoryItems(existingDir);
	const existingItems = directory ? directory.items : [];
	const fileCollisions: { [index: string]: number[] } = {};

	newItems.forEach((newItem, newItemIndex) => {
		// Init fileCollisions object with an empty array
		fileCollisions[newItem.name] = [];

		// Check for collisions against existing files
		existingItems.forEach((existingItem) => {
			if (newItem.name + newItem.extension == existingItem.name + existingItem.extension) {
				fileCollisions[newItem.name].push(newItemIndex);
				logger.info(
					`[server] [files] '${
						newItem.name + newItem.extension
					}' collides with existing file '${
						existingItem.name + existingItem.extension
					}' at the output path.`
				);
				return;
			}
		});

		// Check for collisions against other output files that may now have the same name
		newItems
			.filter((_, index) => index != newItemIndex)
			.forEach((otherNewItem) => {
				if (
					newItem.name == otherNewItem.name &&
					!fileCollisions[newItem.name].includes(newItemIndex)
				) {
					fileCollisions[newItem.name].push(newItemIndex);
					logger.info(
						`[server] [files] '${
							newItem.name + newItem.extension
						}' collides with another output '${
							otherNewItem.name + otherNewItem.extension
						}'`
					);
					return;
				}
			});

		// Check for collisions against waiting jobs in the queue (files don't exist yet)
		Object.values(GetQueue())
			.filter((job) => job.status.transcode_stage == TranscodeStage.Waiting)
			.map((job) => job.data.output_path)
			.forEach((waitingItem) => {
				if (
					waitingItem == newItem.path &&
					!fileCollisions[newItem.name].includes(newItemIndex)
				) {
					fileCollisions[newItem.name].push(newItemIndex);
					logger.info(
						`[server] [files] '${
							newItem.name + newItem.extension
						}' collides with a pending job '${path.basename(waitingItem)}'`
					);
					return;
				}
			});
	});

	const renamedItems: DirectoryItemsType = JSON.parse(JSON.stringify(newItems));
	Object.values(fileCollisions).forEach((collisionArray) => {
		let fileIndex = 1;
		collisionArray.forEach((value) => {
			const renamedItem = renamedItems[value];
			// Increment the file index while a filename with the appended index exists either in the existing or renamed files
			while (
				existingItems
					.map((existingItem) => existingItem.name + existingItem.extension)
					.includes(renamedItem.name + `_${fileIndex}` + renamedItem.extension) ||
				Object.values(GetQueue())
					.filter((job) => job.status.transcode_stage == TranscodeStage.Waiting)
					.map((job) => path.basename(job.data.output_path))
					.includes(renamedItem.name + `_${fileIndex}` + renamedItem.extension) ||
				renamedItems.map((item) => item.name).includes(renamedItem.name + `_${fileIndex}`)
			) {
				fileIndex += 1;
			}

			const newName = renamedItem.name + `_${fileIndex}`;
			const newPath =
				path.join(path.dirname(renamedItem.path), newName) + renamedItem.extension;
			renamedItems[value].name = newName;
			renamedItems[value].path = newPath;
		});
	});

	return renamedItems;
}
