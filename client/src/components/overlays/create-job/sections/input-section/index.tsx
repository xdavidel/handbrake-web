import { FileBrowserMode } from '@handbrake-web/shared/types/file-browser';
import { Fragment, useContext } from 'react';
import CheckboxInput from '~components/base/inputs/checkbox';
import PathInput from '~components/base/inputs/path';
import { PrimaryContext } from '~layouts/primary/context';
import { JobFrom } from '../..';
import { CreateJobContext } from '../../context';
import styles from '../../styles.module.scss';

export default function InputSection() {
	const { config } = useContext(PrimaryContext)!;
	const {
		jobFrom,
		inputPath,
		handleInputConfirm,
		handleFilesInputConfirm,
		isRecursive,
		handleRecursiveChange,
		preset,
	} = useContext(CreateJobContext)!;

	return (
		<fieldset className={styles['input-section']}>
			<legend>Input</legend>
			{preset ? (
				<Fragment>
					<PathInput
						id='input-path'
						label={jobFrom == JobFrom.FromFile ? 'Files: ' : 'Directory: '}
						startPath={config.paths['input-path']}
						rootPath={config.paths['media-path']}
						mode={
							jobFrom == JobFrom.FromFile
								? FileBrowserMode.MultipleFiles
								: FileBrowserMode.Directory
						}
						value={inputPath}
						onConfirm={handleInputConfirm}
						onConfirmMany={handleFilesInputConfirm}
						key={jobFrom == JobFrom.FromFile ? 'input-file' : 'input-directory'}
					/>
					{jobFrom == JobFrom.FromDirectory && (
						<CheckboxInput
							id='recursive-input'
							label='Recursive:'
							value={isRecursive}
							onChange={handleRecursiveChange}
						/>
					)}
					{jobFrom == JobFrom.FromFile && (
						<p className={styles['input-hint']}>
							Click files to select them; you can pick from several folders. Every
							file gets its own job with the same preset and output folder.
						</p>
					)}
				</Fragment>
			) : (
				<div className={styles['section-placeholder']}>Select a preset...</div>
			)}
		</fieldset>
	);
}
