import { IsPathWithin } from '@handbrake-web/shared/funcs/path.funcs';
import { ConfigType } from '@handbrake-web/shared/types/config';
import { FileBrowserMode } from '@handbrake-web/shared/types/file-browser';
import WarningIcon from '@icons/exclamation-circle-fill.svg?react';
import { HTMLAttributes, useContext, useState } from 'react';
import PathInput from '~components/base/inputs/path';
import Section from '~components/root/section';
import { SettingsContext } from '~pages/settings/context';
import styles from './styles.module.scss';

const InvalidWarning = ({ name }: { name: string }) => {
	return (
		<div className={styles['path-invalid-warning']}>
			<WarningIcon />
			<span>Error: '{name}' needs to be inside the media folder.</span>
		</div>
	);
};

const Description = ({ children }: { children: React.ReactNode }) => (
	<p className={styles['description']}>{children}</p>
);

type Paths = ConfigType['paths'];

const getValidity = (paths: Paths) => ({
	'input-path': !paths['input-path'] || IsPathWithin(paths['media-path'], paths['input-path']),
	'output-path': !paths['output-path'] || IsPathWithin(paths['media-path'], paths['output-path']),
});

export default function SettingsPaths({}: HTMLAttributes<HTMLElement>) {
	const { currentConfig, setCurrentConfig, setPathsValid } = useContext(SettingsContext)!;

	const [validPaths, setValidPaths] = useState(getValidity(currentConfig.paths));

	// The media folder is set by the server (the folder mounted into the containers), only the
	// start and output folders inside of it are settings.
	const mediaPath = currentConfig.paths['media-path'];

	const updatePath = (key: 'input-path' | 'output-path', value: string) => {
		const paths = { ...currentConfig.paths, [key]: value };
		const validity = getValidity(paths);
		setCurrentConfig({ ...currentConfig, paths });
		setValidPaths(validity);
		setPathsValid(Object.values(validity).every((value) => value));
	};

	return (
		<Section heading='Locations' className={styles['paths-section']}>
			<div className={styles['media-folder']}>
				<span className={styles['media-folder-label']}>Media Folder:</span>
				<code className={styles['media-folder-path']}>{mediaPath}</code>
			</div>
			<Description>
				The folder your media is mounted at in the containers. It's the same on the server
				and every worker, and the file browsers can't go above it. To use more storage,
				mount it inside this folder.
			</Description>
			{!validPaths['input-path'] && <InvalidWarning name='Start Folder' />}
			<PathInput
				id='input-path-selection'
				label='Start Folder (optional)'
				startPath={currentConfig.paths['input-path'] || mediaPath}
				rootPath={mediaPath}
				mode={FileBrowserMode.Directory}
				allowClear={true}
				allowCreate={true}
				value={currentConfig.paths['input-path']}
				setValue={(value) => updatePath('input-path', value)}
				onConfirm={(item) => updatePath('input-path', item.path)}
			/>
			<Description>
				Where the file browser opens when you pick input files or watch folders. Empty: the
				media folder.
			</Description>
			{!validPaths['output-path'] && <InvalidWarning name='Default Output Folder' />}
			<PathInput
				id='output-path-selection'
				label='Default Output Folder (optional)'
				startPath={currentConfig.paths['output-path'] || mediaPath}
				rootPath={mediaPath}
				mode={FileBrowserMode.Directory}
				allowClear={true}
				allowCreate={true}
				value={currentConfig.paths['output-path']}
				setValue={(value) => updatePath('output-path', value)}
				onConfirm={(item) => updatePath('output-path', item.path)}
			/>
			<Description>
				Where new jobs write to by default. Empty: next to the input file.
			</Description>
		</Section>
	);
}
