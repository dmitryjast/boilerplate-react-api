import { Body, Controller, Get, HttpCode, Patch, Post, Query, Request, UseGuards } from '@nestjs/common';
import { SkipThrottle } from '@nestjs/throttler';
import { JwtGuard } from '../auth/guards/jwt.guard';
import { NotificationsService } from './notifications.service';
import { UpdateNotificationsDto } from './dto/update-notifications.dto';
import { UnsubscribeDto } from './dto/unsubscribe.dto';

@Controller()
export class NotificationsController {

    constructor(private notificationsService: NotificationsService) {}

    @Get('users/me/notifications')
    @UseGuards(JwtGuard)
    async getPrefs(@Request() req) {
        return await this.notificationsService.getPrefs(req.user.userId)
    }

    @Patch('users/me/notifications')
    @UseGuards(JwtGuard)
    async updatePrefs(@Request() req, @Body() dto: UpdateNotificationsDto) {
        return await this.notificationsService.updatePrefs(req.user.userId, dto)
    }

    // Public: the /unsubscribe page shows what will be unsubscribed
    @Get('notifications/unsubscribe/info')
    async unsubscribeInfo(@Query('token') token: string = '') {
        return await this.notificationsService.unsubscribeInfo(String(token))
    }

    // Public: button on the /unsubscribe page
    @Post('notifications/unsubscribe')
    @HttpCode(200)
    async unsubscribe(@Body() dto: UnsubscribeDto) {
        return await this.notificationsService.unsubscribe(dto.token)
    }

    // Public: RFC 8058 one-click, POSTed by the mail client (Gmail, Yahoo…) straight to the API.
    // No rate limit: one mail provider IP sends these for many users; the HMAC token can't be guessed
    @Post('notifications/unsubscribe/one-click')
    @SkipThrottle()
    @HttpCode(200)
    async oneClick(@Query('token') token: string = '') {
        await this.notificationsService.unsubscribe(String(token))
        return {}
    }

}
