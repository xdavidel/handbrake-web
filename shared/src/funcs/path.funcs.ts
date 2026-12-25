// POSIX path helpers that work in the browser as well as in node.

// Collapses duplicate/trailing slashes and resolves '.' and '..' segments of an absolute path.
export function NormalizePath(path: string) {
	const segments: string[] = [];
	for (const segment of path.split('/')) {
		if (!segment || segment == '.') continue;
		if (segment == '..') segments.pop();
		else segments.push(segment);
	}
	return '/' + segments.join('/');
}

// True when 'path' is 'root' itself or somewhere below it ('/video2' is NOT inside '/video').
export function IsPathWithin(root: string, path: string) {
	const normalizedRoot = NormalizePath(root);
	const normalizedPath = NormalizePath(path);
	if (normalizedRoot == '/') return true;
	return normalizedPath == normalizedRoot || normalizedPath.startsWith(normalizedRoot + '/');
}
