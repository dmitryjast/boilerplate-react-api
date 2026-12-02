import { Controller, Post, Get, Delete, Body, Res, Req, HttpCode, UseGuards, Request } from '@nestjs/common';
import { Response, Request as ExpressRequest } from 'express';
import { AuthService } from './auth.service';
import { RegisterDto } from './dto/register.dto';
import { LoginDto } from './dto/login.dto';
import { ForgotPasswordDto } from './dto/forgot-password.dto';
import { ResetPasswordDto } from './dto/reset-password.dto';
import { VerifyEmailDto } from './dto/verify-email.dto';
import { ConfirmEmailChangeDto } from './dto/confirm-email-change.dto';
import { CancelEmailChangeDto } from './dto/cancel-email-change.dto';
import { ChangePasswordDto } from './dto/change-password.dto';
import { EmailChangeService } from '../users/email-change/email-change.service';
import { ConfigService } from '@nestjs/config';
import { JwtGuard } from './guards/jwt.guard';
import { RefreshGuard } from './guards/refresh.guard';
import { Throttle, minutes, hours } from '@nestjs/throttler';
import { permissionsOf } from './permissions/permissions';

@Controller('auth')
export class AuthController {

    constructor(
        private authService: AuthService,
        private emailChangeService: EmailChangeService,
        private configService: ConfigService
    ) {}

    @Post('login')
    @Throttle({ default: { limit: 10, ttl: minutes(15) } })
    @HttpCode(200)
    async login(@Body() dto: LoginDto, @Res({ passthrough: true }) res: Response) {
        const { accessToken, refreshToken } = await this.authService.login(dto)
        this.setRefreshTokenCookie(res, refreshToken)
        return { accessToken }
    }

    @Post('register')
    @Throttle({ default: { limit: 5, ttl: hours(1) } })
    async register(@Body() dto: RegisterDto, @Res({ passthrough: true }) res: Response) {
        const { accessToken, refreshToken } = await this.authService.register(dto)
        this.setRefreshTokenCookie(res, refreshToken)
        return { accessToken }
    }

    @Post('logout')
    @HttpCode(200)
    @UseGuards(JwtGuard)
    async logout(@Request() req, @Res({ passthrough: true }) res: Response) {
        // Only this browser's session; other devices stay logged in
        await this.authService.logout(req.user.userId, req.cookies?.refreshToken)
        res.clearCookie('refreshToken')
        return { message: 'Logged out successfully.' }
    }

    // "Sign out of all other devices" without changing the password (e.g. a lost phone)
    @Delete('sessions')
    @Throttle({ default: { limit: 10, ttl: minutes(15) } })
    @UseGuards(JwtGuard)
    async endOtherSessions(@Request() req, @Res({ passthrough: true }) res: Response) {
        const newRefreshToken = await this.authService.endOtherSessions(req.user.userId, req.cookies?.refreshToken)
        // This browser's session couldn't be identified, so all were ended: continue with a new one
        if(newRefreshToken) {
            this.setRefreshTokenCookie(res, newRefreshToken)
        }
        return { message: 'Other sessions ended.' }
    }

    @Post('forgot-password')
    @Throttle({ default: { limit: 3, ttl: minutes(15) } })
    @HttpCode(200)
    async forgotPassword(@Body() dto: ForgotPasswordDto) {
        return await this.authService.forgotPassword(dto.email)
    }

    @Post('reset-password')
    @Throttle({ default: { limit: 10, ttl: minutes(15) } })
    @HttpCode(200)
    async resetPassword(@Body() dto: ResetPasswordDto) {
        return await this.authService.resetPassword(dto.userId, dto.token, dto.newPassword)
    }

    // Checks the password, so limited like login
    @Post('change-password')
    @Throttle({ default: { limit: 10, ttl: minutes(15) } })
    @HttpCode(200)
    @UseGuards(JwtGuard)
    async changePassword(@Request() req, @Body() dto: ChangePasswordDto, @Res({ passthrough: true }) res: Response) {
        const { refreshToken } = await this.authService.changePassword(
            req.user.userId,
            dto.currentPassword,
            dto.newPassword,
            dto.logoutOtherDevices ?? true,
        )
        // Other devices were logged out: this device continues with a new session
        if(refreshToken) {
            this.setRefreshTokenCookie(res, refreshToken)
        }
        return { message: 'Password changed.' }
    }

    @Post('send-verification')
    @Throttle({ default: { limit: 3, ttl: minutes(15) } })
    @HttpCode(200)
    @UseGuards(JwtGuard)
    async sendVerification(@Request() req) {
        const user = await this.authService.me(req.user.userId)
        await this.authService.sendVerificationEmail(user.id, user.email, user.name)
        return { message: 'Verification email sent.' }
    }

    @Post('verify-email')
    @Throttle({ default: { limit: 10, ttl: minutes(15) } })
    @HttpCode(200)
    async verifyEmail(@Body() dto: VerifyEmailDto) {
        return await this.authService.verifyEmail(dto.userId, dto.tokenOrCode)
    }

    // Public: the link from the email may be opened on another device, logged in or not
    @Post('confirm-email-change')
    @Throttle({ default: { limit: 10, ttl: minutes(15) } })
    @HttpCode(200)
    async confirmEmailChange(@Body() dto: ConfirmEmailChangeDto, @Req() req: ExpressRequest) {
        // Refresh cookie is present when the confirming browser is logged in: that session is kept
        const currentRefreshToken: string | undefined = req.cookies?.refreshToken
        return await this.emailChangeService.confirm(dto.userId, dto.token, dto.logoutOtherDevices ?? true, currentRefreshToken)
    }

    // Public: "It wasn't me" link from the old email. Cancels the change and logs out on all devices
    @Post('cancel-email-change')
    @Throttle({ default: { limit: 10, ttl: minutes(15) } })
    @HttpCode(200)
    async cancelEmailChange(@Body() dto: CancelEmailChangeDto) {
        return await this.emailChangeService.cancelByLink(dto.userId, dto.token)
    }

    @Post('refresh')
    @HttpCode(200)
    @UseGuards(RefreshGuard)
    async refresh(@Request() req, @Res({ passthrough: true }) res: Response) {
        const { accessToken, refreshToken } = await this.authService.refresh(
            req.user.userId,
            req.user.refreshToken
        )
        this.setRefreshTokenCookie(res, refreshToken)
        return { accessToken }
    }

    @Get('me')
    @UseGuards(JwtGuard)
    async me(@Request() req) {
        const user = await this.authService.me(req.user.userId)
        // permissions: what the frontend may show (menu items, buttons). The API checks them again on every request
        return Object.assign(await this.emailChangeService.withPendingEmail(user), {
            permissions: permissionsOf(user.userRole),
        })
    }

    // Other methods
    private setRefreshTokenCookie(res: Response, refreshToken: string) {
        const appMode = this.configService.get('NODE_ENV')
        res.cookie('refreshToken', refreshToken, {
            httpOnly: true,
            secure: appMode === 'prod',
            sameSite: 'lax',
            maxAge: 30 * 24 * 60 * 60 * 1000 // 30 days
        })
    }

}