import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { TypeOrmModule } from '@nestjs/typeorm';
import { allEntities, databaseOptions } from './database.options';

@Module({
  imports: [
    TypeOrmModule.forRootAsync({
      // Read here, not at import time: .env has to be loaded first.
      imports: [ConfigModule],
      useFactory: databaseOptions,
    }),
    TypeOrmModule.forFeature(allEntities),
  ],
  exports: [TypeOrmModule],
})
export class DatabaseModule {}
