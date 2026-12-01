import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { UsersController } from './users.controller';
import { UsersService } from './users.service';
import { User } from './user.entity';
import { EmailChange } from './email-change/email-change.entity';
import { EmailChangeService } from './email-change/email-change.service';
import { MailModule } from '../mail/mail.module';
import { SessionsModule } from '../sessions/sessions.module';
import { StorageModule } from '../storage/storage.module';
import { UserPictureService } from './picture/user-picture.service';

@Module({
  imports: [TypeOrmModule.forFeature([User, EmailChange]), MailModule, SessionsModule, StorageModule],
  controllers: [UsersController],
  providers: [UsersService, EmailChangeService, UserPictureService],
  exports: [UsersService, EmailChangeService]
})
export class UsersModule {}
