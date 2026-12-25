import { access, constants, readdir, stat } from 'node:fs/promises';
import path from 'node:path';
import logger from './logging';

const driPath = '/dev/dri';

// Explains, in the worker log, the most likely reason HandBrake reports QSV as unavailable. Every
// common cause (GPU not passed into the container, missing group permission, driver/firmware
// issue) looks the same from HandBrake's point of view, so this inspects the container to tell
// them apart.
export async function LogQsvDiagnostics(handbrakeStderr: string) {
	const prefix = '[capabilities] [qsv]';

	// 1. Is a GPU passed into the container at all?
	let renderNodes: string[];
	try {
		renderNodes = (await readdir(driPath)).filter((name) => name.startsWith('renderD')).sort();
	} catch {
		logger.warn(
			`${prefix} '${driPath}' does not exist inside the worker container, so no GPU is available. ` +
				`Map your Intel GPU into the WORKER container: on TrueNAS, enable GPU passthrough in ` +
				`the app's setup page; with Docker Compose, add 'devices: ["/dev/dri:/dev/dri"]' to the worker.`
		);
		return;
	}

	if (renderNodes.length == 0) {
		logger.warn(
			`${prefix} '${driPath}' exists but contains no 'renderD*' device. Make sure the whole ` +
				`'/dev/dri' directory is mapped into the worker container, and that the host has ` +
				`loaded a driver for the GPU ('i915' or 'xe').`
		);
		return;
	}

	// 2. Can the user the container runs as open the render node(s)?
	const uid = process.getuid?.();
	const groups = process.getgroups?.() ?? [];
	let accessibleNodes = 0;

	for (const name of renderNodes) {
		const nodePath = path.join(driPath, name);
		try {
			await access(nodePath, constants.R_OK | constants.W_OK);
			accessibleNodes += 1;
			logger.info(`${prefix} '${nodePath}' is readable and writable by the worker.`);
		} catch {
			let ownerGroup = 'unknown';
			try {
				ownerGroup = (await stat(nodePath)).gid.toString();
			} catch {
				// keep 'unknown'
			}
			logger.warn(
				`${prefix} '${nodePath}' is not readable/writable by the worker (uid ${uid}, ` +
					`groups [${groups.join(
						', '
					)}]). The device belongs to group ${ownerGroup}: add it ` +
					`to the worker as a supplementary group (Docker Compose: 'group_add: ["${ownerGroup}"]'; ` +
					`TrueNAS adds the 'video' and 'render' groups itself when GPU passthrough is enabled).`
			);
		}
	}

	// 3. The device is usable, so HandBrake/the driver rejected the GPU itself.
	if (accessibleNodes > 0) {
		logger.warn(
			`${prefix} The GPU device is accessible, but HandBrake still reports QSV as ` +
				`unavailable. Possible causes: the GPU is not supported by the bundled Intel media ` +
				`driver, the host lacks GuC/HuC firmware, or the GPU is in use by a VM.`
		);
	}

	const relevantLines = handbrakeStderr
		.split('\n')
		.filter((line) => /qsv|libva|vpl|mfx|vaapi|dri/i.test(line))
		.map((line) => line.trim())
		.filter(Boolean);
	if (relevantLines.length > 0) {
		logger.warn(`${prefix} HandBrake output related to QSV:\n  ${relevantLines.join('\n  ')}`);
	}
}
