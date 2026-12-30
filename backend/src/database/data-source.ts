import { DataSource } from 'typeorm';
import { databaseOptions } from './database.options';

/** For the TypeORM command line only: `npm run migration:generate -- src/database/migrations/Name`. */
export default new DataSource({ ...databaseOptions(), synchronize: false, migrationsRun: false });
