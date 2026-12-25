import { IsPathWithin } from '@handbrake-web/shared/funcs/path.funcs';
import { ConfigType } from '@handbrake-web/shared/types/config';
import { FileBrowserMode } from '@handbrake-web/shared/types/file-browser';
import WarningIcon from '@icons/exclamation-circle-fill.svg?react';
import InfoIcon from '@icons/info-circle.svg?react';
import { HTMLAttributes, useContext, useState } from 'react';
import PathInput from '~components/base/inputs/path';
import Section from '~components/root/section';
import { SettingsContext } from '~pages/settings/context';
import styles from './styles.module.scss';

const InvalidWarning = ({ name }: { name: string }) => {
	return (
		<div className={styles['path-invalid-warning']}>
			<WarningIcon />
			<span>Error: '{name}' needs to be inside your 'Root Media Path'.</span>
		</div>
	);
};

const Description = ({ children }: { children: React.ReactNode }) => (
	<p className={styles['description']}>{children}</p>
);

type Paths = ConfigType['paths'];

const getValidity = (paths: Paths) => ({
	'input-path': IsPathWithin(paths['media-path'], paths['input-path']),
	'output-path': !paths['output-path'] || IsPathWithin(paths['media-path'], paths['output-path']),
});

export default function SettingsPaths({}: HTMLAttributes<HTMLElement>) {
	const { currentConfig, setCurrentConfig, setPathsValid } = useContext(SettingsContext)!;

	const [validPaths, setValidPaths] = useState(getValidity(currentConfig.paths));
	const [adjustNote, setAdjustNote] = useState<string>();

	const updatePaths = (paths: Paths) => {
		const validity = getValidity(paths);
		setCurrentConfig({ ...currentConfig, paths });
		setValidPaths(validity);
		setPathsValid(Object.values(validity).every((value) => value));
	};

	// Picking a new root would otherwise leave the other paths invalid and block saving. Move them
	// into the new root instead, and say so.
	const handleMediaPathConfirm = (mediaPath: string) => {
		const paths = { ...currentConfig.paths, 'media-path': mediaPath };
		const adjusted: string[] = [];

		if (!IsPathWithin(mediaPath, paths['input-path'])) {
			paths['input-path'] = mediaPath;
			adjusted.push(`'Default Input Path' was reset to '${mediaPath}'`);
		}
		if (paths['output-path'] && !IsPathWithin(mediaPath, paths['output-path'])) {
			paths['output-path'] = '';
			adjusted.push(`'Default Output Path' was cleared`);
		}

		setAdjustNote(
			adjusted.length
				? `${adjusted.join(' and ')} because it was outside the new root.`
				: undefined
		);
		updatePaths(paths);
	};

	const handleChildPathConfirm = (key: 'input-path' | 'output-path', value: string) => {
		setAdjustNote(undefined);
		updatePaths({ ...currentConfig.paths, [key]: value });
	};

	return (
		<Section heading='Locations' className={styles['paths-section']}>
			<Description>
				These are paths <em>inside the containers</em>. The root media path should be the
				folder your media volume is mounted at (<code>/video</code> by default), and it must
				be the same path on the server and every worker. The file browsers in the app can't
				go above it.
			</Description>
			<PathInput
				id='media-path-selection'
				label='Root Media Path'
				startPath={currentConfig.paths['media-path'] || '/'}
				rootPath='/'
				mode={FileBrowserMode.Directory}
				allowCreate={false}
				value={currentConfig.paths['media-path']}
				onConfirm={(item) => handleMediaPathConfirm(item.path)}
			/>
			{adjustNote && (
				<div className={styles['path-adjusted-note']}>
					<InfoIcon />
					<span>{adjustNote}</span>
				</div>
			)}
			{!validPaths['input-path'] && <InvalidWarning name='Default Input Path' />}
			<PathInput
				id='input-path-selection'
				label='Default Input Path'
				startPath={currentConfig.paths['input-path'] || currentConfig.paths['media-path']}
				rootPath={currentConfig.paths['media-path']}
				mode={FileBrowserMode.Directory}
				allowCreate={true}
				value={currentConfig.paths['input-path']}
				onConfirm={(item) => handleChildPathConfirm('input-path', item.path)}
			/>
			<Description>
				Where the file browser opens when you pick input files or watch folders.
			</Description>
			{!validPaths['output-path'] && <InvalidWarning name='Default Output Path' />}
			<PathInput
				id='output-path-selection'
				label='Default Output Path (optional)'
				startPath={currentConfig.paths['output-path'] || currentConfig.paths['media-path']}
				rootPath={currentConfig.paths['media-path']}
				mode={FileBrowserMode.Directory}
				allowClear={true}
				allowCreate={true}
				value={currentConfig.paths['output-path']}
				setValue={(value) => handleChildPathConfirm('output-path', value)}
				onConfirm={(item) => handleChildPathConfirm('output-path', item.path)}
			/>
			<Description>
				Where new jobs write to by default. Leave it empty to write next to the input file.
			</Description>
		</Section>
	);
}
