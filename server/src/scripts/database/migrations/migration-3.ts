import { Kysely } from 'kysely';
import logger from 'logging';

export async function up(db: Kysely<any>): Promise<void> {
	logger.info(
		`[database] [migration-3] Adding column 'transcode_encoder' to the table 'jobs_status'.`
	);

	await db.schema.alterTable('jobs_status').addColumn('transcode_encoder', 'text').execute();
}

export async function down(db: Kysely<any>): Promise<void> {
	logger.info(
		`[database] [migration-3] Removing the column 'transcode_encoder' from the table 'jobs_status'.`
	);

	await db.schema.alterTable('jobs_status').dropColumn('transcode_encoder').execute();
}
