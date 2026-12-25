export function FormatBytes(bytes: number) {
	const units = ['B', 'KB', 'MB', 'GB', 'TB'];
	let value = bytes;
	let unit = 0;
	while (value >= 1024 && unit < units.length - 1) {
		value /= 1024;
		unit += 1;
	}
	return `${value.toFixed(unit == 0 || value >= 100 ? 0 : 1)} ${units[unit]}`;
}

export function FormatDuration(seconds: number) {
	const total = Math.round(seconds);
	const h = Math.floor(total / 3600);
	const m = Math.floor((total % 3600) / 60);
	const s = total % 60;
	const pad = (n: number) => n.toString().padStart(2, '0');
	return h > 0 ? `${h}:${pad(m)}:${pad(s)}` : `${m}:${pad(s)}`;
}

export function FormatBitrate(bitsPerSecond: number) {
	return bitsPerSecond >= 1e6
		? `${(bitsPerSecond / 1e6).toFixed(1)} Mb/s`
		: `${Math.round(bitsPerSecond / 1e3)} kb/s`;
}

export function FormatDate(ms: number) {
	return new Date(ms).toLocaleString(undefined, {
		year: 'numeric',
		month: 'short',
		day: 'numeric',
		hour: '2-digit',
		minute: '2-digit',
	});
}
