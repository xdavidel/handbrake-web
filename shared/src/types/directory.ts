export type DirectoryItemType = {
	path: string;
	name: string;
	extension?: string;
	isDirectory: boolean;
	size?: number; // bytes, files only (not set for recursive listings)
	modified?: number; // last modified time in ms since epoch (not set for recursive listings)
};

export type DirectoryItemsType = DirectoryItemType[];

export type DirectoryType = {
	parent?: DirectoryItemType;
	current: DirectoryItemType;
	items: DirectoryItemType[];
};

export type DirectoryErrorType = {
	error: string;
};

export type DirectoryResponseType = DirectoryType | DirectoryErrorType;

export function IsDirectoryError(response: DirectoryResponseType): response is DirectoryErrorType {
	return 'error' in response;
}

export type DirectoryRequestType = {
	path: string;
	isRecursive: boolean;
};

export type CreateDirectoryRequestType = {
	path: string;
	name: string;
};
