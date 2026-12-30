import { MigrationInterface, QueryRunner } from "typeorm";

export class OutgoingEmails1798573621251 implements MigrationInterface {
    name = 'OutgoingEmails1798573621251'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`CREATE TABLE "outgoing_emails" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "tenantId" character varying, "to" character varying NOT NULL, "topic" character varying, "content" text NOT NULL, "teammate" character varying, "quiet" boolean NOT NULL DEFAULT false, "attempts" integer NOT NULL DEFAULT '0', "nextTryAt" TIMESTAMP WITH TIME ZONE NOT NULL, "keepUntil" TIMESTAMP WITH TIME ZONE NOT NULL, "lost" boolean NOT NULL DEFAULT false, "error" text, "createdAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "PK_1ed08b7e58bb489239f09b55820" PRIMARY KEY ("id"))`);
        await queryRunner.query(`CREATE INDEX "IDX_e162ace6bcf38079007bc501d8" ON "outgoing_emails" ("lost", "nextTryAt") `);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DROP INDEX "public"."IDX_e162ace6bcf38079007bc501d8"`);
        await queryRunner.query(`DROP TABLE "outgoing_emails"`);
    }

}
