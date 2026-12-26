import { Kysely } from 'kysely';
import logger from 'logging';

const columns: [string, 'integer' | 'text'][] = [
	['result_input_size', 'integer'],
	['result_output_size', 'integer'],
	['result_output_video', 'text'],
	['result_worker_id', 'text'],
];

export async function up(db: Kysely<any>): Promise<void> {
	for (const [name, type] of columns) {
		logger.info(`[database] [migration-4] Adding column '${name}' to the table 'jobs_status'.`);
		await db.schema.alterTable('jobs_status').addColumn(name, type).execute();
	}
}

export async function down(db: Kysely<any>): Promise<void> {
	for (const [name] of columns) {
		logger.info(
			`[database] [migration-4] Removing column '${name}' from the table 'jobs_status'.`
		);
		await db.schema.alterTable('jobs_status').dropColumn(name).execute();
	}
}
