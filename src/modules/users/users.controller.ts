import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post, Query, Request, Res, UploadedFile, UseGuards, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { memoryStorage } from 'multer';
import { Response } from 'express';
import { Throttle, minutes } from '@nestjs/throttler';
import { JwtGuard } from '../auth/guards/jwt.guard';
import { RequirePermissions } from '../auth/permissions/require-permissions.decorator';
import { UsersService } from './users.service';
import { EmailChangeService } from './email-change/email-change.service';
import { UpdateUserDto } from './dto/update-user.dto';
import { ChangeEmailDto } from './dto/change-email.dto';
import { DeleteAccountDto } from './dto/delete-account.dto';
import { ListUsersQueryDto } from './dto/list-users-query.dto';
import { ChangeRoleDto } from './dto/change-role.dto';
import { ParseIdPipe } from '../../common/pipes/parse-id.pipe';
import { PICTURE_MAX_BYTES, UserPictureService } from './picture/user-picture.service';

@Controller('users')
export class UsersController {

    constructor(
        private usersService: UsersService,
        private emailChangeService: EmailChangeService,
        private userPictureService: UserPictureService,
    ) {}

    @Patch('me')
    @UseGuards(JwtGuard)
    async updateMe(@Request() req, @Body() dto: UpdateUserDto) {
        const user = await this.usersService.updateProfile(req.user.userId, dto)
        return await this.emailChangeService.withPendingEmail(user)
    }

    // Upload a user picture. Files over the limit are cut off by multer → 413
    @Post('me/picture')
    @Throttle({ default: { limit: 10, ttl: minutes(15) } })
    @HttpCode(200)
    @UseGuards(JwtGuard)
    @UseInterceptors(FileInterceptor('picture', {
        storage: memoryStorage(), // never write the raw upload to disk
        limits: { fileSize: PICTURE_MAX_BYTES, files: 1, fields: 0 },
    }))
    async uploadPicture(@Request() req, @UploadedFile() file: Express.Multer.File | undefined) {
        const user = await this.userPictureService.upload(req.user.userId, file)
        return await this.emailChangeService.withPendingEmail(user)
    }

    @Delete('me/picture')
    @UseGuards(JwtGuard)
    async removePicture(@Request() req) {
        const user = await this.userPictureService.remove(req.user.userId)
        return await this.emailChangeService.withPendingEmail(user)
    }

    // Delete own account: checks the password, so limited like login
    @Delete('me')
    @Throttle({ default: { limit: 10, ttl: minutes(15) } })
    @UseGuards(JwtGuard)
    async deleteMe(@Request() req, @Body() dto: DeleteAccountDto, @Res({ passthrough: true }) res: Response) {
        const pictureKey = await this.usersService.deleteAccount(req.user.userId, dto.currentPassword)
        await this.userPictureService.deleteFile(pictureKey)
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

    // ---- Admin: other users ----
    // Keep these after the `me` routes: Express matches in declaration order, so `/users/:id` declared first
    // would catch `/users/me` (→ 400 Invalid id)

    @Get()
    @RequirePermissions('users.read')
    async list(@Query() query: ListUsersQueryDto) {
        return await this.usersService.list(query)
    }

    @Get(':id')
    @RequirePermissions('users.read')
    async getUser(@Param('id', ParseIdPipe) id: number) {
        return await this.usersService.getForAdmin(id)
    }

    @Patch(':id')
    @RequirePermissions('users.update')
    async updateUser(@Param('id', ParseIdPipe) id: number, @Body() dto: UpdateUserDto) {
        await this.usersService.updateProfile(id, dto)
        return await this.usersService.getForAdmin(id)
    }

    @Patch(':id/role')
    @RequirePermissions('users.role')
    async changeRole(@Request() req, @Param('id', ParseIdPipe) id: number, @Body() dto: ChangeRoleDto) {
        await this.usersService.changeRole(req.user.userId, id, dto.role)
        return await this.usersService.getForAdmin(id)
    }

    @Delete(':id')
    @RequirePermissions('users.delete')
    async deleteUser(@Request() req, @Param('id', ParseIdPipe) id: number) {
        const pictureKey = await this.usersService.deleteByAdmin(req.user.userId, id)
        await this.userPictureService.deleteFile(pictureKey)
        return { message: 'User deleted.' }
    }

    @Post(':id/verify')
    @HttpCode(200)
    @RequirePermissions('users.support')
    async verifyUser(@Request() req, @Param('id', ParseIdPipe) id: number) {
        await this.usersService.verifyByAdmin(req.user.userId, id)
        return await this.usersService.getForAdmin(id)
    }

    @Delete(':id/verify')
    @RequirePermissions('users.support')
    async unverifyUser(@Request() req, @Param('id', ParseIdPipe) id: number) {
        await this.usersService.unverifyByAdmin(req.user.userId, id)
        return await this.usersService.getForAdmin(id)
    }

}
