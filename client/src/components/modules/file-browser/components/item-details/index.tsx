/* eslint-disable react-hooks/exhaustive-deps */
import {
	FormatBitrate,
	FormatBytes,
	FormatDate,
	FormatDuration,
} from '@handbrake-web/shared/funcs/format.funcs';
import { LanguageCodeToName } from '@handbrake-web/shared/funcs/locale.funcs';
import { DirectoryItemType } from '@handbrake-web/shared/types/directory';
import {
	MediaAudioStreamType,
	MediaSubtitleStreamType,
	MediaSummaryResponseType,
	MediaSummaryType,
	MediaVideoStreamType,
} from '@handbrake-web/shared/types/media';
import { useContext, useEffect, useState } from 'react';
import { PrimaryContext } from '~layouts/primary/context';
import styles from './styles.module.scss';

interface Properties {
	item: DirectoryItemType;
}

// Media info is cached per path for the session; probing the same file repeatedly over SMB/NFS is slow.
const cache = new Map<string, MediaSummaryResponseType>();

const languageName = (code?: string) => {
	if (!code) return undefined;
	try {
		return LanguageCodeToName(code) ?? code;
	} catch {
		return code;
	}
};

const describeVideo = (stream: MediaVideoStreamType) =>
	[
		[stream.codec.toUpperCase(), stream.profile].filter(Boolean).join(' '),
		stream.width && stream.height ? `${stream.width}×${stream.height}` : undefined,
		stream.frameRate ? `${stream.frameRate} fps` : undefined,
		stream.hdr,
	]
		.filter(Boolean)
		.join(' · ');

const describeAudio = (stream: MediaAudioStreamType) =>
	[
		languageName(stream.language),
		stream.codec.toUpperCase(),
		stream.channelLayout || (stream.channels ? `${stream.channels} ch` : undefined),
		stream.title,
	]
		.filter(Boolean)
		.join(' · ');

const describeSubtitle = (stream: MediaSubtitleStreamType) =>
	[
		languageName(stream.language),
		stream.codec.toUpperCase(),
		stream.forced ? 'forced' : undefined,
		stream.title,
	]
		.filter(Boolean)
		.join(' · ');

export default function ItemDetails({ item }: Properties) {
	const { socket } = useContext(PrimaryContext)!;
	const [info, setInfo] = useState<MediaSummaryResponseType | undefined>(cache.get(item.path));

	useEffect(() => {
		let cancelled = false;
		const cached = cache.get(item.path);
		setInfo(cached);
		if (!cached) {
			socket
				.emitWithAck('get-media-info', item.path)
				.then((response: MediaSummaryResponseType) => {
					cache.set(item.path, response);
					if (!cancelled) setInfo(response);
				});
		}
		return () => {
			cancelled = true;
		};
	}, [item.path]);

	const media: MediaSummaryType | undefined = info && !('error' in info) ? info : undefined;
	const size = media?.size ?? item.size;

	return (
		<dl className={styles['item-details']}>
			{size != undefined && (
				<div>
					<dt>Size</dt>
					<dd>{FormatBytes(size)}</dd>
				</div>
			)}
			{item.modified != undefined && (
				<div>
					<dt>Modified</dt>
					<dd>{FormatDate(item.modified)}</dd>
				</div>
			)}
			{info == undefined && (
				<div>
					<dt>Media</dt>
					<dd className={styles['muted']}>Reading media info…</dd>
				</div>
			)}
			{info && 'error' in info && (
				<div>
					<dt>Media</dt>
					<dd className={styles['muted']}>{info.error}</dd>
				</div>
			)}
			{media && (
				<>
					{media.duration != undefined && (
						<div>
							<dt>Duration</dt>
							<dd>{FormatDuration(media.duration)}</dd>
						</div>
					)}
					{media.bitrate != undefined && (
						<div>
							<dt>Bitrate</dt>
							<dd>{FormatBitrate(media.bitrate)}</dd>
						</div>
					)}
					<div className={styles['wide']}>
						<dt>Video</dt>
						<dd>
							{media.video.length
								? media.video.map((stream, index) => (
										<span key={index}>{describeVideo(stream)}</span>
								  ))
								: 'None'}
						</dd>
					</div>
					<div className={styles['wide']}>
						<dt>Audio ({media.audio.length})</dt>
						<dd>
							{media.audio.length
								? media.audio.map((stream, index) => (
										<span key={index}>{describeAudio(stream)}</span>
								  ))
								: 'None'}
						</dd>
					</div>
					<div className={styles['wide']}>
						<dt>Subtitles ({media.subtitles.length})</dt>
						<dd>
							{media.subtitles.length
								? media.subtitles.map((stream, index) => (
										<span key={index}>{describeSubtitle(stream)}</span>
								  ))
								: 'None'}
						</dd>
					</div>
				</>
			)}
		</dl>
	);
}
