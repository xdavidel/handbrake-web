import {
	QueueStartupBehavior,
	type ConfigType,
	type UnknownConfigType,
} from '@handbrake-web/shared/types/config';
import fs from 'fs';
import { readFile, writeFile } from 'fs/promises';
import logger from 'logging';
import path from 'path';
import { IsPathWithin } from '@handbrake-web/shared/funcs/path.funcs';
import { getDataPath, getVideoPath } from 'scripts/data';
import { parse, stringify } from 'yaml';
import { EmitToAllClients } from '../connections';
import { RunMigrations } from './utilities/migrator';

// Defines the latest config schema and default values
const defaultConfig: ConfigType = {
	config: {
		version: 2,
	},
	paths: {
		'media-path': '/video', // always replaced by the media folder (VIDEO_PATH), see ApplyMediaRoot
		'input-path': '', // empty: browsing starts at the media folder
		'output-path': '',
	},
	presets: {
		'show-default-presets': true,
		'allow-preset-creator': false,
	},
	application: {
		'queue-startup-behavior': QueueStartupBehavior.Previous,
		'update-check-interval': 12,
	},
};

export const configFilePath = path.join(getDataPath(), 'config.yaml');

// Initialize configuration with defaults
let config = JSON.parse(JSON.stringify(defaultConfig)) as ConfigType;

async function InitializeConfig() {
	const configData = stringify(defaultConfig);

	try {
		await writeFile(configFilePath, configData, { encoding: 'utf-8' });
		logger.info(
			`[server] [config] Created the config file at '${configFilePath}' with recommended defaults.`
		);
	} catch (err) {
		logger.error(`[config] Could not create the config file at '${configFilePath}'.`);
		throw err;
	}
}

export async function ReadConfigFile() {
	return parse(await readFile(configFilePath, { encoding: 'utf-8' })) as UnknownConfigType;
}

export async function WriteConfigFile(config: UnknownConfigType) {
	await writeFile(configFilePath, stringify(config), { encoding: 'utf-8' });
}

export async function LoadConfig() {
	try {
		if (!fs.existsSync(configFilePath)) {
			await InitializeConfig();
		} else {
			await RunMigrations(defaultConfig.config.version);
		}

		const configFile = (await ReadConfigFile()) as ConfigType;
		config = ApplyMediaRoot(configFile);

		EmitToAllClients('config-update', config);
		logger.info(`[server] [config] The config file at '${configFilePath}' has been loaded.`);
	} catch (error) {
		logger.error(
			`[server] [config] [error] Could not load the config file from '${configFilePath}'. The application will now shut down.`
		);
		logger.error(error);
		// process.exit();
	}
}

// The media root is the folder mounted into the containers (VIDEO_PATH), not a setting: it must
// be the same path on the server and every worker anyway. Start/output folders outside of it
// can't be browsed to, so they are cleared (empty start folder = the media folder).
function ApplyMediaRoot(newConfig: ConfigType): ConfigType {
	const root = getVideoPath();
	const paths = { ...newConfig.paths, 'media-path': root };

	for (const key of ['input-path', 'output-path'] as const) {
		if (paths[key] && !IsPathWithin(root, paths[key])) {
			logger.warn(
				`[config] '${key}' ('${paths[key]}') is outside of the media folder '${root}', clearing it.`
			);
			paths[key] = '';
		}
	}

	return { ...newConfig, paths };
}

export async function WriteConfig(newConfig: ConfigType) {
	newConfig = ApplyMediaRoot(newConfig);
	try {
		const fileData = stringify(newConfig);
		await writeFile(configFilePath, fileData);

		config = newConfig;

		EmitToAllClients('config-update', newConfig);
		logger.info(`[server] [config] The config file at '${configFilePath}' has been written.`);
	} catch (error) {
		logger.error(`[server] [config] [error] Could not write new config to file.`);
		logger.error(error);
	}
}

export function GetConfig() {
	return config;
}
