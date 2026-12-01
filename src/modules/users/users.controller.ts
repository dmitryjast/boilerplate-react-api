import { Body, Controller, Delete, HttpCode, Patch, Post, Request, Res, UseGuards } from '@nestjs/common';
import { Response } from 'express';
import { Throttle, minutes } from '@nestjs/throttler';
import { JwtGuard } from '../auth/guards/jwt.guard';
import { UsersService } from './users.service';
import { EmailChangeService } from './email-change/email-change.service';
import { UpdateUserDto } from './dto/update-user.dto';
import { ChangeEmailDto } from './dto/change-email.dto';
import { DeleteAccountDto } from './dto/delete-account.dto';

@Controller('users')
export class UsersController {

    constructor(
        private usersService: UsersService,
        private emailChangeService: EmailChangeService,
    ) {}

    @Patch('me')
    @UseGuards(JwtGuard)
    async updateMe(@Request() req, @Body() dto: UpdateUserDto) {
        const user = await this.usersService.updateProfile(req.user.userId, dto)
        return await this.emailChangeService.withPendingEmail(user)
    }

    // Delete own account: checks the password, so limited like login
    @Delete('me')
    @Throttle({ default: { limit: 10, ttl: minutes(15) } })
    @UseGuards(JwtGuard)
    async deleteMe(@Request() req, @Body() dto: DeleteAccountDto, @Res({ passthrough: true }) res: Response) {
        await this.usersService.deleteAccount(req.user.userId, dto.currentPassword)
        res.clearCookie('refreshToken')
        return { message: 'Account deleted.' }
    }

    // Request an email change: checks the password, so limited like login
    @Post('me/email')
    @Throttle({ default: { limit: 10, ttl: minutes(15) } })
    @HttpCode(200)
    @UseGuards(JwtGuard)
    async requestEmailChange(@Request() req, @Body() dto: ChangeEmailDto) {
        return await this.emailChangeService.request(req.user.userId, dto.newEmail, dto.currentPassword)
    }

    @Delete('me/email')
    @UseGuards(JwtGuard)
    async cancelEmailChange(@Request() req) {
        return await this.emailChangeService.cancel(req.user.userId)
    }

}
