/* eslint-disable react-hooks/exhaustive-deps */
import { IsPathWithin, NormalizePath } from '@handbrake-web/shared/funcs/path.funcs';
import {
	CreateDirectoryRequestType,
	DirectoryItemType,
	DirectoryRequestType,
	DirectoryResponseType,
	DirectoryType,
	IsDirectoryError,
} from '@handbrake-web/shared/types/directory';
import { FileBrowserMode } from '@handbrake-web/shared/types/file-browser';
import UpIcon from '@icons/arrow-90deg-up.svg?react';
import RefreshIcon from '@icons/arrow-clockwise.svg?react';
import AddFolderIcon from '@icons/folder-plus.svg?react';
import EditIcon from '@icons/pencil.svg?react';
import SearchIcon from '@icons/search.svg?react';
import mime from 'mime';
import { HTMLAttributes, useContext, useEffect, useRef, useState } from 'react';
import ButtonInput from '~components/base/inputs/button';
import { PrimaryContext } from '~layouts/primary/context';
import AddDirectory from './components/add-directory';
import FileBrowserBody from './components/browser-body';
import ItemDetails from './components/item-details';
import styles from './styles.module.scss';

interface Properties extends HTMLAttributes<HTMLDivElement> {
	startPath: string;
	rootPath: string;
	mode: FileBrowserMode;
	allowCreate: boolean;
	onConfirm: (item: DirectoryItemType) => void;
	onConfirmMany?: (items: DirectoryItemType[]) => void; // FileBrowserMode.MultipleFiles
}

// Splits 'path' into clickable breadcrumbs, the first one being 'rootPath' itself.
function GetBreadcrumbs(rootPath: string, path: string) {
	const root = NormalizePath(rootPath || '/');
	const current = NormalizePath(path);
	// A long root (e.g. a TrueNAS dataset path) would crowd out the rest; the full path is in the tooltip
	const rootLabel = root.length > 24 ? `…/${root.split('/').pop()}` : root;
	const crumbs = [{ label: rootLabel, path: root }];
	if (!IsPathWithin(root, current) || current == root) return crumbs;

	const rest = current.slice(root == '/' ? 1 : root.length + 1).split('/');
	let accumulated = root == '/' ? '' : root;
	for (const segment of rest) {
		accumulated += '/' + segment;
		crumbs.push({ label: segment, path: accumulated });
	}
	return crumbs;
}

export default function FileBrowser({
	startPath,
	rootPath,
	mode,
	allowCreate,
	onConfirm,
	onConfirmMany,
	className,
	...properties
}: Properties) {
	const { socket } = useContext(PrimaryContext)!;

	const root = NormalizePath(rootPath || '/');
	const initialPath =
		startPath && IsPathWithin(root, startPath) ? NormalizePath(startPath) : root;

	const [currentPath, setCurrentPath] = useState(initialPath);
	const [selectedItem, setSelectedItem] = useState<DirectoryItemType>();
	const [directory, setDirectory] = useState<DirectoryType | null>(null);
	const [isLoading, setIsLoading] = useState(true);
	const [error, setError] = useState<string>();
	const [createNewItem, setCreateNewItem] = useState(false);
	const [filter, setFilter] = useState('');
	// MultipleFiles: checked files by path, kept while browsing other folders (in pick order)
	const [checkedItems, setCheckedItems] = useState<Map<string, DirectoryItemType>>(new Map());
	const isMultiple = mode == FileBrowserMode.MultipleFiles;
	const [isEditingPath, setIsEditingPath] = useState(false);
	const [pathDraft, setPathDraft] = useState('');
	const pathInputRef = useRef<HTMLInputElement>(null);

	// Loads 'path' and makes it the current directory. On failure the previous directory stays.
	const navigate = async (path: string) => {
		const target = NormalizePath(path);
		if (!IsPathWithin(root, target)) {
			setError(`'${target}' is outside of '${root}'.`);
			return false;
		}

		setIsLoading(true);
		const request: DirectoryRequestType = { path: target, isRecursive: false };
		const response: DirectoryResponseType = await socket.emitWithAck('get-directory', request);
		setIsLoading(false);

		if (IsDirectoryError(response)) {
			setError(response.error);
			return false;
		}

		setError(undefined);
		setDirectory(response);
		setCurrentPath(response.current.path);
		setFilter('');
		if (mode == FileBrowserMode.Directory) {
			setSelectedItem(response.current);
		} else if (selectedItem && !response.items.some((item) => item.path == selectedItem.path)) {
			setSelectedItem(undefined);
		}
		return true;
	};

	useEffect(() => {
		navigate(initialPath).then((success) => {
			// The start path may have been deleted since it was saved, fall back to the root
			if (!success && initialPath != root) navigate(root);
		});
	}, []);

	useEffect(() => {
		if (isEditingPath) pathInputRef.current?.select();
	}, [isEditingPath]);

	const canGoUp = directory?.parent != undefined && currentPath != root;

	const handleEditPath = (event: React.MouseEvent<HTMLButtonElement>) => {
		event.preventDefault();
		setPathDraft(currentPath);
		setIsEditingPath(!isEditingPath);
	};

	const handlePathKeyDown = async (event: React.KeyboardEvent<HTMLInputElement>) => {
		if (event.key == 'Enter') {
			event.preventDefault();
			const draft = pathDraft.trim();
			// Relative input is resolved against the current directory
			const target = draft.startsWith('/') ? draft : `${currentPath}/${draft}`;
			if (await navigate(target)) setIsEditingPath(false);
		} else if (event.key == 'Escape') {
			event.preventDefault();
			setIsEditingPath(false);
			setError(undefined);
		}
	};

	const handleAddDirectorySubmit = async (directoryName: string) => {
		const request: CreateDirectoryRequestType = {
			path: currentPath,
			name: directoryName,
		};
		const result = await socket.emitWithAck('make-directory', request);
		setCreateNewItem(false);
		if (result) {
			await navigate(`${currentPath}/${directoryName.trim()}`);
		} else {
			setError(`Could not create the directory '${directoryName}'.`);
		}
	};

	const confirm = (item: DirectoryItemType | undefined) => {
		if (item) {
			onConfirm(item);
		} else {
			console.error('[client] [error] Cannot confirm, there is no selected path.');
		}
	};

	const toggleChecked = (item: DirectoryItemType) => {
		const next = new Map(checkedItems);
		if (next.has(item.path)) next.delete(item.path);
		else next.set(item.path, item);
		setCheckedItems(next);
	};

	const selectedFileLabel = isMultiple
		? 'Selected Files:'
		: mode == FileBrowserMode.SingleFile
		? 'Selected File:'
		: 'Selected Directory:';

	const visibleItems =
		directory?.items.filter((item) =>
			(item.name + (item.extension || '')).toLowerCase().includes(filter.toLowerCase())
		) ?? [];
	const folderCount = directory?.items.filter((item) => item.isDirectory).length ?? 0;
	const fileCount = (directory?.items.length ?? 0) - folderCount;
	const visibleVideos = visibleItems.filter(
		(item) => !item.isDirectory && /^video\//.test(mime.getType(item.path) ?? '')
	);
	const allVisibleChecked =
		visibleVideos.length > 0 && visibleVideos.every((item) => checkedItems.has(item.path));

	const toggleAllVisible = () => {
		const next = new Map(checkedItems);
		for (const item of visibleVideos) {
			if (allVisibleChecked) next.delete(item.path);
			else next.set(item.path, item);
		}
		setCheckedItems(next);
	};

	const checkedHere = [...checkedItems.keys()].filter((path) =>
		IsPathWithin(currentPath, path)
	).length;

	// Buttons in this component sit inside forms; keep them from submitting.
	const noSubmit = (handler: () => void) => (event: React.MouseEvent<HTMLButtonElement>) => {
		event.preventDefault();
		handler();
	};

	return (
		<div
			className={`file-browser ${styles['file-browser']} ${className || ''}`}
			{...properties}
		>
			<div className={styles['header']}>
				<button
					className={styles['icon-button']}
					title='Up one level'
					disabled={!canGoUp}
					onClick={noSubmit(() => directory?.parent && navigate(directory.parent.path))}
				>
					<UpIcon />
				</button>
				{isEditingPath ? (
					<input
						ref={pathInputRef}
						className={styles['path-edit']}
						type='text'
						value={pathDraft}
						spellCheck={false}
						placeholder='Type a path and press Enter'
						onChange={(event) => setPathDraft(event.target.value)}
						onKeyDown={handlePathKeyDown}
					/>
				) : (
					<nav
						className={styles['breadcrumbs']}
						aria-label='Current path'
						onDoubleClick={() => {
							setPathDraft(currentPath);
							setIsEditingPath(true);
						}}
					>
						{GetBreadcrumbs(root, currentPath).map((crumb, index, crumbs) => (
							<span key={crumb.path} className={styles['crumb-wrapper']}>
								{index > 0 && <span className={styles['separator']}>/</span>}
								<button
									className={styles['crumb']}
									title={crumb.path}
									disabled={index == crumbs.length - 1}
									onClick={noSubmit(() => navigate(crumb.path))}
								>
									{crumb.label}
								</button>
							</span>
						))}
						{isLoading && <span className={styles['loading']}>Loading…</span>}
					</nav>
				)}
				<button
					className={styles['icon-button']}
					title={isEditingPath ? 'Cancel editing' : 'Type or paste a path'}
					data-active={isEditingPath}
					onClick={handleEditPath}
				>
					<EditIcon />
				</button>
				<button
					className={styles['icon-button']}
					title='Refresh'
					onClick={noSubmit(() => navigate(currentPath))}
				>
					<RefreshIcon />
				</button>
				{mode == FileBrowserMode.Directory && allowCreate && (
					<button
						className={styles['icon-button']}
						title='Add New Directory'
						onClick={noSubmit(() => setCreateNewItem(true))}
					>
						<AddFolderIcon />
					</button>
				)}
			</div>
			<div className={styles['toolbar']}>
				<label className={styles['filter']}>
					<SearchIcon />
					<input
						type='search'
						placeholder='Filter this folder…'
						value={filter}
						onChange={(event) => setFilter(event.target.value)}
						onKeyDown={(event) => event.key == 'Enter' && event.preventDefault()}
					/>
				</label>
				<span className={styles['counts']}>
					{folderCount} folder{folderCount == 1 ? '' : 's'}
					{mode != FileBrowserMode.Directory &&
						`, ${fileCount} file${fileCount == 1 ? '' : 's'}`}
					{filter && ` (${visibleItems.length} shown)`}
				</span>
				{isMultiple && (
					<button
						className={styles['text-button']}
						disabled={visibleVideos.length == 0}
						onClick={noSubmit(toggleAllVisible)}
						title={filter ? 'Only the files matching the filter' : undefined}
					>
						{allVisibleChecked ? 'Unselect' : 'Select'} all {visibleVideos.length} video
						{visibleVideos.length == 1 ? '' : 's'}
					</button>
				)}
			</div>
			{error && <div className={styles['error']}>{error}</div>}
			<div className={styles['main']}>
				<FileBrowserBody
					mode={mode}
					canGoUp={canGoUp}
					directory={directory}
					items={visibleItems}
					navigate={navigate}
					selectedItem={selectedItem}
					setSelectedItem={setSelectedItem}
					confirm={confirm}
					checkedPaths={new Set(checkedItems.keys())}
					toggleChecked={toggleChecked}
				/>
				<div className={styles['footer']}>
					{mode != FileBrowserMode.Directory &&
						selectedItem &&
						!selectedItem.isDirectory && <ItemDetails item={selectedItem} />}
					{isMultiple ? (
						<div className={styles['selected-file']}>
							<span className={styles['selected-file-label']}>
								{selectedFileLabel}
							</span>
							<span className={styles['selected-file-path']}>
								{checkedItems.size == 0
									? 'None, click files to select them'
									: `${checkedItems.size} file${
											checkedItems.size == 1 ? '' : 's'
									  }` +
									  (checkedHere != checkedItems.size
											? ` (${
													checkedItems.size - checkedHere
											  } in other folders)`
											: '')}
							</span>
							{checkedItems.size > 0 && (
								<ButtonInput
									label='Clear'
									color='yellow'
									onClick={noSubmit(() => setCheckedItems(new Map()))}
								/>
							)}
							<ButtonInput
								label='Confirm'
								color='green'
								onClick={noSubmit(() =>
									onConfirmMany?.([...checkedItems.values()])
								)}
								disabled={checkedItems.size == 0}
							/>
						</div>
					) : (
						<div className={styles['selected-file']}>
							<span className={styles['selected-file-label']}>
								{selectedFileLabel}
							</span>
							<span className={styles['selected-file-path']}>
								{selectedItem ? selectedItem.path : 'N/A'}
							</span>
							<ButtonInput
								label='Confirm'
								color='green'
								onClick={(event) => {
									event.preventDefault();
									confirm(selectedItem);
								}}
								disabled={selectedItem == undefined}
							/>
						</div>
					)}
				</div>
				{directory && createNewItem && (
					<AddDirectory
						existingItems={directory.items}
						onCancel={() => setCreateNewItem(false)}
						onSubmit={handleAddDirectorySubmit}
					/>
				)}
			</div>
		</div>
	);
}
