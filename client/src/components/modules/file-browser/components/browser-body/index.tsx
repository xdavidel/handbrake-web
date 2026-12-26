import { FormatBytes, FormatDate } from '@handbrake-web/shared/funcs/format.funcs';
import { DirectoryItemType, DirectoryType } from '@handbrake-web/shared/types/directory';
import { FileBrowserMode } from '@handbrake-web/shared/types/file-browser';
import UpIcon from '@icons/arrow-90deg-up.svg?react';
import FileIcon from '@icons/file-earmark-fill.svg?react';
import VideoFileIcon from '@icons/file-earmark-play-fill.svg?react';
import FolderIcon from '@icons/folder-fill.svg?react';
import mime from 'mime';
import styles from './styles.module.scss';

interface Properties {
	mode: FileBrowserMode;
	canGoUp: boolean;
	directory: DirectoryType | null;
	items: DirectoryItemType[];
	navigate: (path: string) => void;
	selectedItem: DirectoryItemType | undefined;
	setSelectedItem: React.Dispatch<React.SetStateAction<DirectoryItemType | undefined>>;
	confirm: (item: DirectoryItemType) => void;
	checkedPaths?: Set<string>;
	toggleChecked?: (item: DirectoryItemType) => void;
}

const isVideo = (item: DirectoryItemType) => {
	const mimeType = mime.getType(item.path);
	return !!mimeType?.match(/^video\//) || !!mimeType?.match(/application\/octet-stream/);
};

// Interaction model:
// - folders: double-click opens; in file mode a single click opens too (folders can't be picked),
//   in directory mode a single click selects the folder
// - files: click selects, double-click selects and confirms
// - multiple files: click checks/unchecks a file (and shows its details)
export default function FileBrowserBody({
	mode,
	canGoUp,
	directory,
	items,
	navigate,
	selectedItem,
	setSelectedItem,
	confirm,
	checkedPaths,
	toggleChecked,
}: Properties) {
	const isMultiple = mode == FileBrowserMode.MultipleFiles;

	if (directory == null) {
		return <div className={styles['browser-body']} />;
	}

	return (
		<div className={styles['browser-body']} role='listbox'>
			<div className={styles['column-headers']} aria-hidden>
				<span />
				<span>Name</span>
				<span className={styles['size']}>Size</span>
				<span className={styles['modified']}>Modified</span>
			</div>
			{canGoUp && directory.parent && (
				<button
					className={styles['directory-item']}
					title={`Up to ${directory.parent.path}`}
					onClick={(event) => {
						event.preventDefault();
						navigate(directory.parent!.path);
					}}
				>
					<UpIcon className={styles['icon']} />
					<span className={styles['label']}>..</span>
					<span />
					<span />
				</button>
			)}
			{items.length == 0 && (
				<div className={styles['empty']}>
					{directory.items.length == 0
						? 'This folder is empty.'
						: 'No items match the filter.'}
				</div>
			)}
			{items.map((child) => {
				const isChecked = !!checkedPaths?.has(child.path);
				const isSelected = isMultiple ? isChecked : selectedItem?.path == child.path;
				const video = !child.isDirectory && isVideo(child);
				const disabled =
					!child.isDirectory && (mode == FileBrowserMode.Directory || !video);
				const fullName = child.name + (child.extension || '');

				const onClick = (event: React.MouseEvent<HTMLButtonElement>) => {
					event.preventDefault();
					if (child.isDirectory) {
						if (mode == FileBrowserMode.Directory) setSelectedItem(child);
						else navigate(child.path);
					} else if (mode == FileBrowserMode.SingleFile) {
						setSelectedItem(child);
					} else if (isMultiple) {
						setSelectedItem(child);
						toggleChecked?.(child);
					}
				};

				const onDoubleClick = (event: React.MouseEvent<HTMLButtonElement>) => {
					event.preventDefault();
					if (child.isDirectory) {
						if (mode == FileBrowserMode.Directory) navigate(child.path);
					} else if (mode == FileBrowserMode.SingleFile) {
						setSelectedItem(child);
						confirm(child);
					}
				};

				return (
					<button
						className={styles['directory-item']}
						key={child.path}
						onClick={onClick}
						onDoubleClick={onDoubleClick}
						disabled={disabled}
						data-selected={isSelected}
						role='option'
						aria-selected={isSelected}
						title={
							disabled && mode != FileBrowserMode.Directory
								? `${fullName} (not a video file)`
								: fullName
						}
					>
						{isMultiple && !child.isDirectory ? (
							<input
								type='checkbox'
								className={styles['icon']}
								checked={isChecked}
								disabled={disabled}
								readOnly
								tabIndex={-1}
							/>
						) : child.isDirectory ? (
							<FolderIcon className={styles['icon']} />
						) : video ? (
							<VideoFileIcon className={styles['icon']} />
						) : (
							<FileIcon className={styles['icon']} />
						)}
						<span className={styles['label']}>{fullName}</span>
						<span className={styles['size']}>
							{child.size != undefined ? FormatBytes(child.size) : ''}
						</span>
						<span className={styles['modified']}>
							{child.modified != undefined ? FormatDate(child.modified) : ''}
						</span>
					</button>
				);
			})}
		</div>
	);
}
