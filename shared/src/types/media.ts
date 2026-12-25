export type MediaVideoStreamType = {
	codec: string;
	profile?: string;
	width?: number;
	height?: number;
	frameRate?: number;
	hdr?: string; // e.g. 'HDR10/PQ', 'HLG'
};

export type MediaAudioStreamType = {
	codec: string;
	channels?: number;
	channelLayout?: string;
	language?: string;
	title?: string;
};

export type MediaSubtitleStreamType = {
	codec: string;
	language?: string;
	title?: string;
	forced?: boolean;
};

export type MediaSummaryType = {
	container?: string;
	duration?: number; // seconds
	size?: number; // bytes
	bitrate?: number; // bits per second
	video: MediaVideoStreamType[];
	audio: MediaAudioStreamType[];
	subtitles: MediaSubtitleStreamType[];
};

export type MediaSummaryResponseType = MediaSummaryType | { error: string };
