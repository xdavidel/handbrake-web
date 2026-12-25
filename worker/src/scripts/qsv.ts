import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import logger from './logging';

const execFilePromise = promisify(execFile);

type QsvAdapter = {
	index: number; // HandBrake's '--qsv-adapter' index
	type: string; // 'integrated' / 'discrete'
	renderNode: string; // e.g. '/dev/dri/renderD128'
};

// HandBrake discovers Intel GPUs itself, but only prints which adapter index belongs to which
// render node while scanning. Scanning a path that doesn't exist does that and exits right away.
async function GetQsvAdapters(): Promise<QsvAdapter[]> {
	let output: string;
	try {
		const result = await execFilePromise(
			'HandBrakeCLI',
			['--scan', '-i', '/nonexistent/handbrake-web-qsv-probe'],
			{ timeout: 30000 }
		);
		output = result.stderr + result.stdout;
	} catch (err) {
		// A failed scan is expected; the adapter list is printed before it fails.
		const error = err as { stderr?: string; stdout?: string };
		output = (error.stderr ?? '') + (error.stdout ?? '');
	}

	const adapterRegex = /Quick Sync Video (\w+) adapter with index (\d+) and renderD(\d+)/g;
	return [...output.matchAll(adapterRegex)].map((match) => ({
		type: match[1]!,
		index: parseInt(match[2]!),
		renderNode: `/dev/dri/renderD${match[3]}`,
	}));
}

// Logs the Intel GPUs HandBrake discovered, so the startup log shows which device QSV runs on.
//
// There is deliberately no setting to pick a GPU: HandBrake 1.10's '--qsv-adapter' passes the bare
// index to FFmpeg as the VAAPI device on Linux (hwaccel.c), so device creation fails and every QSV
// encode aborts. Without it, FFmpeg opens the first Intel render node by itself. To use another
// GPU, map only that render node into the container.
export async function LogQsvAdapters() {
	const adapters = await GetQsvAdapters();
	adapters.forEach((adapter) => {
		logger.info(
			`[capabilities] [qsv] Found ${adapter.type} Intel GPU at '${adapter.renderNode}' (HandBrake adapter ${adapter.index}).`
		);
	});

	if (adapters.length > 1) {
		logger.info(
			`[capabilities] [qsv] Several Intel GPUs found; QSV uses the first one. To use another, ` +
				`pass only its render node into the worker container.`
		);
	}
}
