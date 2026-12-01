import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { MoreThan, QueryFailedError, Repository } from 'typeorm';
import * as bcrypt from 'bcrypt';
import * as crypto from 'crypto';

import { EmailChange } from './email-change.entity';
import { User } from '../user.entity';
import { UsersService } from '../users.service';
import { MailService } from '../../mail/mail.service';
import { SessionsService } from '../../sessions/sessions.service';

const TOKEN_TTL_MS = 60 * 60 * 1000 // 1 hour

// Error for an invalid / expired / missing confirmation. 400, not 401: the frontend treats 401 as an expired session
const INVALID_LINK = 'Invalid or expired confirmation link.'

@Injectable()
export class EmailChangeService {

    constructor(
        @InjectRepository(EmailChange)
        private emailChangesRepository: Repository<EmailChange>,
        @InjectRepository(User)
        private usersRepository: Repository<User>,
        private usersService: UsersService,
        private mailService: MailService,
        private sessionsService: SessionsService,
    ) {}

    // Step 1: check the password, save a pending change, email a link to the new address and a notice to the old one
    async request(userId: number, newEmail: string, currentPassword: string) {
        const user = await this.usersService.findOne(userId)
        if(!user) {
            throw new NotFoundException('User not found.')
        }

        if(!(await bcrypt.compare(currentPassword, user.password))) {
            throw new BadRequestException('Current password is incorrect.')
        }

        if(newEmail.toLowerCase() === user.email.toLowerCase()) {
            throw new BadRequestException('New email is the same as the current one.')
        }

        if(await this.usersService.findByEmail(newEmail)) {
            throw new ConflictException('User with this email already exists.')
        }

        const token = crypto.randomBytes(32).toString('hex')
        const cancelToken = crypto.randomBytes(32).toString('hex')

        // One pending change per user: a new request replaces the previous one (and its link)
        await this.emailChangesRepository.delete({ userId })
        await this.emailChangesRepository.save({
            userId,
            newEmail,
            token: await bcrypt.hash(token, 10),
            cancelToken: await bcrypt.hash(cancelToken, 10),
            expiresAt: new Date(Date.now() + TOKEN_TTL_MS),
        })

        const confirmUrl = `${process.env.FRONTEND_URL}/confirm-email-change?token=${token}&userId=${userId}`
        const cancelUrl = `${process.env.FRONTEND_URL}/cancel-email-change?token=${cancelToken}&userId=${userId}`

        // Send without waiting for SMTP (fire and forget); if the link doesn't arrive the user can request again
        this.mailService.sendEmailChangeConfirmation(newEmail, user.name, confirmUrl).catch(err =>
            console.error('Failed to send email change confirmation:', err)
        )
        this.mailService.sendEmailChangeRequested(user.email, user.name, newEmail, cancelUrl).catch(err =>
            console.error('Failed to send email change notice:', err)
        )

        return { message: 'Confirmation link sent to the new email.', pendingEmail: newEmail }
    }

    // Step 2: confirm by link (public). Applies the new email and marks it verified.
    // logoutOtherDevices: delete all sessions except the one of currentRefreshToken (the browser that confirms, if logged in)
    async confirm(userId: number, token: string, logoutOtherDevices: boolean, currentRefreshToken?: string) {
        const change = await this.emailChangesRepository.findOne({ where: { userId } })
        if(!change) {
            throw new BadRequestException(INVALID_LINK)
        }

        if(new Date() > change.expiresAt) {
            await this.emailChangesRepository.delete({ userId })
            throw new BadRequestException(INVALID_LINK)
        }

        if(!(await bcrypt.compare(token, change.token))) {
            throw new BadRequestException(INVALID_LINK)
        }

        const user = await this.usersService.findOne(userId)
        if(!user) {
            throw new BadRequestException(INVALID_LINK)
        }

        // The address may have been taken by someone else after the request. The change can't succeed, so drop it
        const owner = await this.usersService.findByEmail(change.newEmail)
        if(owner && owner.id !== userId) {
            await this.emailChangesRepository.delete({ userId })
            throw new ConflictException('User with this email already exists.')
        }

        const oldEmail = user.email
        try {
            await this.usersRepository.update(userId, { email: change.newEmail, verifiedAt: new Date() })
        } catch (err) {
            // Unique violation — same email registered at the same moment
            if(err instanceof QueryFailedError && (err.driverError as { code?: string }).code === '23505') {
                await this.emailChangesRepository.delete({ userId })
                throw new ConflictException('User with this email already exists.')
            }
            throw err
        }
        await this.emailChangesRepository.delete({ userId })

        if(logoutOtherDevices) {
            await this.sessionsService.deleteAllExcept(userId, currentRefreshToken)
        }

        this.mailService.sendEmailChanged(oldEmail, user.name, change.newEmail).catch(err =>
            console.error('Failed to send email changed notice:', err)
        )

        return { message: 'Email changed.' }
    }

    // "It wasn't me" link from the old email (public): someone who knows the password requested the change.
    // Drop the change and log out on all devices (the other person may have a session); the user should then change the password
    async cancelByLink(userId: number, cancelToken: string) {
        const change = await this.emailChangesRepository.findOne({ where: { userId } })
        if(!change || !(await bcrypt.compare(cancelToken, change.cancelToken))) {
            throw new BadRequestException(INVALID_LINK)
        }

        await this.emailChangesRepository.delete({ userId })
        await this.sessionsService.deleteByUserId(userId)

        return { message: 'Email change cancelled. You have been logged out on all devices. Please reset your password.' }
    }

    // Step 3: cancel. 200 even if nothing was pending. Also used when the password is reset
    async cancel(userId: number) {
        await this.emailChangesRepository.delete({ userId })
        return { message: 'Email change cancelled.' }
    }

    // New email of a not expired pending change, or null
    async getPendingEmail(userId: number): Promise<string | null> {
        const change = await this.emailChangesRepository.findOne({
            where: { userId, expiresAt: MoreThan(new Date()) },
        })
        return change?.newEmail ?? null
    }

    // Adds pendingEmail to a User for /auth/me-shaped responses.
    // Object.assign keeps the User instance, so ClassSerializerInterceptor still hides the password
    async withPendingEmail(user: User): Promise<User & { pendingEmail: string | null }> {
        return Object.assign(user, { pendingEmail: await this.getPendingEmail(user.id) })
    }

}
