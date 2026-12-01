import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { UsersController } from './users.controller';
import { UsersService } from './users.service';
import { User } from './user.entity';
import { EmailChange } from './email-change/email-change.entity';
import { EmailChangeService } from './email-change/email-change.service';
import { MailModule } from '../mail/mail.module';
import { SessionsModule } from '../sessions/sessions.module';

@Module({
  imports: [TypeOrmModule.forFeature([User, EmailChange]), MailModule, SessionsModule],
  controllers: [UsersController],
  providers: [UsersService, EmailChangeService],
  exports: [UsersService, EmailChangeService]
})
export class UsersModule {}
