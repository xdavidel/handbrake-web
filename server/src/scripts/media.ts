import type { MediaSummaryType } from '@handbrake-web/shared/types/media';
import ffprobe from 'ffprobe';
import ffprobeStatic from 'ffprobe-static';
import { execFile } from 'node:child_process';
import { stat } from 'node:fs/promises';
import { promisify } from 'node:util';

const execFilePromise = promisify(execFile);

export async function GetMediaInfo(mediaPath: string) {
	const mediaInfo = await ffprobe(mediaPath, { path: ffprobeStatic.path });
	return mediaInfo;
}

export function ConvertBitsToKilobits(bytes: number) {
	return bytes / Math.pow(10, 3);
}

export function ConvertBytesToMegabytes(bytes: number) {
	return bytes / Math.pow(10, 6);
}

type ProbeStream = {
	codec_type?: string;
	codec_name?: string;
	profile?: string;
	width?: number;
	height?: number;
	avg_frame_rate?: string;
	r_frame_rate?: string;
	color_transfer?: string;
	channels?: number;
	channel_layout?: string;
	disposition?: { forced?: number; attached_pic?: number };
	tags?: Record<string, string>;
};

type ProbeOutput = {
	streams?: ProbeStream[];
	format?: {
		format_name?: string;
		duration?: string;
		size?: string;
		bit_rate?: string;
	};
};

const toNumber = (value: string | undefined) => {
	if (value == undefined) return undefined;
	const number = parseFloat(value);
	return isFinite(number) ? number : undefined;
};

const parseFrameRate = (rate: string | undefined) => {
	if (!rate) return undefined;
	const [numerator, denominator] = rate.split('/').map(Number);
	if (!numerator || !denominator) return undefined;
	return Math.round((numerator / denominator) * 1000) / 1000;
};

const getTag = (stream: ProbeStream, name: string) => {
	const tags = stream.tags ?? {};
	const key = Object.keys(tags).find((key) => key.toLowerCase() == name);
	const value = key ? tags[key] : undefined;
	return value && value != 'und' ? value : undefined;
};

// A compact, client-friendly description of a media file (container + every stream), used by the
// file browser. Runs ffprobe directly because the 'ffprobe' package only asks for streams, and
// the duration/bitrate live in the format section.
export async function GetMediaSummary(mediaPath: string): Promise<MediaSummaryType> {
	const { stdout } = await execFilePromise(
		ffprobeStatic.path,
		['-v', 'error', '-print_format', 'json', '-show_format', '-show_streams', mediaPath],
		{ timeout: 15000, maxBuffer: 16 * 1024 * 1024 }
	);
	const probe = JSON.parse(stdout) as ProbeOutput;
	const streams = probe.streams ?? [];

	return {
		container: probe.format?.format_name,
		duration: toNumber(probe.format?.duration),
		size: toNumber(probe.format?.size),
		bitrate: toNumber(probe.format?.bit_rate),
		video: streams
			.filter((stream) => stream.codec_type == 'video' && !stream.disposition?.attached_pic)
			.map((stream) => ({
				codec: stream.codec_name ?? 'unknown',
				profile: stream.profile,
				width: stream.width,
				height: stream.height,
				frameRate:
					parseFrameRate(stream.avg_frame_rate) ?? parseFrameRate(stream.r_frame_rate),
				hdr:
					stream.color_transfer == 'smpte2084'
						? 'HDR10/PQ'
						: stream.color_transfer == 'arib-std-b67'
						? 'HLG'
						: undefined,
			})),
		audio: streams
			.filter((stream) => stream.codec_type == 'audio')
			.map((stream) => ({
				codec: stream.codec_name ?? 'unknown',
				channels: stream.channels,
				channelLayout: stream.channel_layout,
				language: getTag(stream, 'language'),
				title: getTag(stream, 'title'),
			})),
		subtitles: streams
			.filter((stream) => stream.codec_type == 'subtitle')
			.map((stream) => ({
				codec: stream.codec_name ?? 'unknown',
				language: getTag(stream, 'language'),
				title: getTag(stream, 'title'),
				forced: stream.disposition?.forced == 1,
			})),
	};
}

const codecNames: Record<string, string> = {
	h264: 'H.264',
	hevc: 'HEVC',
	av1: 'AV1',
	vp9: 'VP9',
	vp8: 'VP8',
	mpeg2video: 'MPEG-2',
	mpeg4: 'MPEG-4',
};

const getFileSize = async (filePath: string) => {
	try {
		return (await stat(filePath)).size;
	} catch {
		return null;
	}
};

// Sizes and the output's video stream, recorded when a job finishes for the queue's summary.
export async function GetJobResult(inputPath: string, outputPath: string) {
	let outputVideo: string | null = null;
	try {
		const video = (await GetMediaSummary(outputPath)).video[0];
		if (video) {
			outputVideo = [
				codecNames[video.codec] ?? video.codec.toUpperCase(),
				video.width && video.height ? `${video.width}×${video.height}` : undefined,
				video.frameRate ? `${video.frameRate} fps` : undefined,
				video.hdr,
			]
				.filter(Boolean)
				.join(' · ');
		}
	} catch {
		// unreadable output, keep the sizes only
	}

	return {
		result_input_size: await getFileSize(inputPath),
		result_output_size: await getFileSize(outputPath),
		result_output_video: outputVideo,
	};
}
