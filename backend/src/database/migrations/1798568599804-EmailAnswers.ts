import { MigrationInterface, QueryRunner } from "typeorm";

export class EmailAnswers1798568599804 implements MigrationInterface {
    name = 'EmailAnswers1798568599804'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "messages" ADD "emailId" character varying`);
        await queryRunner.query(`CREATE UNIQUE INDEX "IDX_b4d45ee12a2eaac963790f3237" ON "messages" ("tenantId", "emailId") `);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DROP INDEX "public"."IDX_b4d45ee12a2eaac963790f3237"`);
        await queryRunner.query(`ALTER TABLE "messages" DROP COLUMN "emailId"`);
    }

}
