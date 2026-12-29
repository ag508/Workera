import { MigrationInterface, QueryRunner } from "typeorm";

export class JobBoards1798566492014 implements MigrationInterface {
    name = 'JobBoards1798566492014'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`CREATE TABLE "job_postings" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "jobId" uuid NOT NULL, "board" character varying NOT NULL, "status" character varying NOT NULL, "externalId" character varying, "url" character varying, "hash" character varying, "error" text, "attempts" integer NOT NULL DEFAULT '0', "retryAt" TIMESTAMP WITH TIME ZONE, "createdAt" TIMESTAMP NOT NULL DEFAULT now(), "updatedAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "UQ_14a6fb3d9df195cde6ecf7b7589" UNIQUE ("jobId", "board"), CONSTRAINT "PK_dda635ece382c8ad2d90a179182" PRIMARY KEY ("id"))`);
        await queryRunner.query(`CREATE TABLE "inbound_applications" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "tenantId" character varying NOT NULL, "board" character varying NOT NULL, "externalId" character varying NOT NULL, "status" character varying NOT NULL, "reason" text, "subject" text, "person" jsonb, "coverLetter" text, "jobId" uuid, "fileId" uuid, "applicationId" uuid, "createdAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "UQ_5c17a5ad0f3f88274d612774017" UNIQUE ("tenantId", "externalId"), CONSTRAINT "PK_7777728cbca7aa74ac2378d0361" PRIMARY KEY ("id"))`);
        await queryRunner.query(`CREATE INDEX "IDX_c8706693e12ecb86e242c2636b" ON "inbound_applications" ("tenantId") `);
        await queryRunner.query(`ALTER TABLE "job_postings" ADD CONSTRAINT "FK_a728e39567e377355f705c59adb" FOREIGN KEY ("jobId") REFERENCES "jobs"("id") ON DELETE CASCADE ON UPDATE NO ACTION`);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "job_postings" DROP CONSTRAINT "FK_a728e39567e377355f705c59adb"`);
        await queryRunner.query(`DROP INDEX "public"."IDX_c8706693e12ecb86e242c2636b"`);
        await queryRunner.query(`DROP TABLE "inbound_applications"`);
        await queryRunner.query(`DROP TABLE "job_postings"`);
    }

}
