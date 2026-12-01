import { Module } from '@nestjs/common';
import { FileStorage } from './file-storage';
import { LocalFileStorage } from './local-file-storage';

@Module({
  providers: [{ provide: FileStorage, useClass: LocalFileStorage }], // swap the class here to move to S3
  exports: [FileStorage],
})
export class StorageModule {}
