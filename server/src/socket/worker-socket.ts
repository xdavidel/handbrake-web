import type { JobStatusType, JobType } from '@handbrake-web/shared/types/database';
import { type HandbrakePresetType } from '@handbrake-web/shared/types/preset';
import { QueueStatus } from '@handbrake-web/shared/types/queue';
import { TranscodeStage } from '@handbrake-web/shared/types/transcode';
import type { WorkerProperties } from '@handbrake-web/shared/types/worker';
import logger, { logPath, WriteWorkerLogToFile } from 'logging';
import { AddWorker, GetWorkerWithID, RemoveWorker } from 'scripts/connections';
import {
	DatabaseGetJobStatusByID,
	DatabaseGetSimpleJobByID,
	DatabaseUpdateJobOrderIndex,
	DatabaseUpdateJobStatus,
} from 'scripts/database/database-queue';
import { GetJobResult } from 'scripts/media';
import { GetDefaultPresetByName, GetPresetByName } from 'scripts/presets';
import { AddWorkerProperties } from 'scripts/properties';
import {
	GetBusyWorkers,
	GetQueue,
	SetQueueStatus,
	StopJob,
	UpdateQueue,
	WorkerForAvailableJobs,
} from 'scripts/queue';
import { Server } from 'socket.io';

export default function WorkerSocket(io: Server) {
	io.of('/worker').on('connection', async (socket) => {
		const workerID = socket.handshake.query['workerID'] as string;

		logger.info(`[socket] Worker '${workerID}' has connected with ID '${socket.id}'.`);

		// Jobs and properties are tracked by worker ID, so only one connection per ID gets jobs: the
		// newest. Usually it's the same worker reconnecting before the server noticed its old
		// connection was gone. If it's a second worker with the same WORKER_ID, the older one keeps
		// its current job but gets no new ones (it isn't disconnected: it would exit, be restarted
		// and take over again, in a loop).
		const previousConnection = GetWorkerWithID(workerID);
		if (previousConnection) {
			logger.warn(
				`[socket] Worker '${workerID}' was already connected as '${previousConnection.id}', new jobs go to the new connection '${socket.id}'. If two workers share this ID, give each one a unique WORKER_ID.`
			);
			RemoveWorker(previousConnection);
			previousConnection.emit('duplicate-worker-id', workerID);
		}

		AddWorker(socket);

		logger.info(`[socket] Getting worker '${workerID}' properties...`);
		const properties: WorkerProperties = await socket.emitWithAck('get-properties');
		AddWorkerProperties(workerID, properties);
		logger.info(`[socket] Worker properties = ${JSON.stringify(properties, null, 2)}`);

		logger.info(`[socket] Checking worker '${workerID}' for an existing job in progress...`);
		const existingJobID = await socket.emitWithAck('check-for-existing-job');
		if (existingJobID) {
			logger.info(`[socket] Worker '${workerID}' is busy with job '${existingJobID}'.`);

			const workerJob = await DatabaseGetJobStatusByID(existingJobID);
			if (
				workerJob.worker_id != workerID ||
				(workerJob.transcode_stage != TranscodeStage.Scanning &&
					workerJob.transcode_stage != TranscodeStage.Transcoding)
			) {
				logger.warn(
					`[socket] [warn] The server's information about job '${workerJob.job_id}' is out of date. Setting the job's worker and to the state 'Unknown' until we hear back from the worker again.`
				);
				await DatabaseUpdateJobStatus(existingJobID, {
					worker_id: workerID,
					transcode_stage: TranscodeStage.Unknown,
				});
			}
		} else {
			logger.info(`[socket] Worker '${workerID}' is not busy with an existing job.`);
			WorkerForAvailableJobs(workerID);
		}

		socket.on('disconnect', async (reason, details) => {
			logger.info(
				`[socket] Worker '${workerID}' with ID '${socket.id}' has disconnected with reason '${reason}'.`
			);
			RemoveWorker(socket);
			if (GetWorkerWithID(workerID)) {
				// Replaced by a newer connection with the same ID, which now owns its job
				return;
			}
			const queue = await GetQueue();
			const workersJob = queue.find((job) => job.worker_id == workerID);
			if (workersJob) {
				// StopJob(workersJob.job_id);
				// logger.info(
				// 	`[socket] Disconnected worker '${workerID}' was working on job '${workersJob.job_id}' when disconnected - setting job to stopped.`
				// );
				logger.info(
					`[socket] Disconnected worker '${workerID}' was working on job '${workersJob.job_id}' when disconnected - setting job to 'unknown'.`
				);
				DatabaseUpdateJobStatus(workersJob.job_id, {
					transcode_stage: TranscodeStage.Unknown,
				});
			}
		});

		socket.on(
			'get-job-data',
			async (jobID: number, callback: (jobData: JobType | undefined) => void) => {
				const jobData = await DatabaseGetSimpleJobByID(jobID);
				callback(jobData);
			}
		);

		socket.on(
			'get-preset-data',
			(
				presetCategory: string,
				presetID: string,
				callback: (presetData: HandbrakePresetType | undefined) => void
			) => {
				const isDefaultPreset = presetCategory.match(/^Default:\s/);
				const jobData = isDefaultPreset
					? GetDefaultPresetByName(presetCategory.replace(/Default:\s/, ''), presetID)
					: GetPresetByName(presetCategory, presetID);
				callback(jobData);
			}
		);

		socket.on('transcode-stopped', async (job_id: number, callback: () => void) => {
			logger.info(
				`[socket] Worker '${workerID}' with ID '${socket.id}' has stopped transcoding.`
			);

			// await StopJob(job_id);
			await DatabaseUpdateJobOrderIndex(job_id, 0);
			await DatabaseUpdateJobStatus(job_id, {
				worker_id: null,
				transcode_stage: TranscodeStage.Stopped,
				transcode_percentage: 0,
				transcode_eta: 0,
				transcode_fps_current: 0,
				transcode_fps_average: 0,
				transcode_encoder: null,
				result_input_size: null,
				result_output_size: null,
				result_output_video: null,
				result_worker_id: null,
				time_started: 0,
				time_finished: 0,
			});
			await UpdateQueue();
			if ((await GetBusyWorkers()).length == 0) {
				SetQueueStatus(QueueStatus.Idle);
				logger.info("[queue] There are no active workers, setting queue to 'Idle'.");
			}

			callback();
		});

		socket.on('transcode-update', async (job_id: number, status: JobStatusType) => {
			await DatabaseUpdateJobStatus(job_id, status);
			await UpdateQueue();
		});

		socket.on('transcode-error', async (job_id: number) => {
			logger.error(
				`[socket] An error has occurred with job '${job_id}'. The job will be stopped and it's state set to 'Error'.`
			);

			await StopJob(job_id, true);
		});

		socket.on('transcode-finished', async (job_id: number, status: JobStatusType) => {
			await DatabaseUpdateJobStatus(job_id, status);
			try {
				const job = await DatabaseGetSimpleJobByID(job_id);
				await DatabaseUpdateJobStatus(job_id, {
					...(await GetJobResult(job.input_path, job.output_path)),
					result_worker_id: workerID,
				});
			} catch (err) {
				logger.warn(`[socket] Could not record the result of job '${job_id}': ${err}`);
			}
			await DatabaseUpdateJobOrderIndex(job_id, 0);
			await UpdateQueue();
			await WorkerForAvailableJobs(workerID);
		});

		socket.on('send-log', async (logName: string, logContents: string) => {
			logger.info(
				`[socket] Worker '${workerID}' has sent the log '${logName}' to be saved to '${logPath}'.`
			);
			await WriteWorkerLogToFile(workerID, logName, logContents);
		});
	});
}
