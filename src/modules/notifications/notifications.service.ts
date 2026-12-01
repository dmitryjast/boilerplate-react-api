import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { createHmac, timingSafeEqual } from 'crypto';
import { readFileSync } from 'fs';
import { join } from 'path';

import { User } from '../users/user.entity';
import { MailService } from '../mail/mail.service';
import { NOTIFICATION_CATEGORIES, NotificationCategory, NotificationPrefs, isNotificationCategory } from './notification-categories';
import { UpdateNotificationsDto } from './dto/update-notifications.dto';

const INVALID_LINK = 'Invalid unsubscribe link.'

@Injectable()
export class NotificationsService {

    constructor(
        @InjectRepository(User)
        private usersRepository: Repository<User>,
        private mailService: MailService,
    ) {}

    // ---- Preferences ----

    async getPrefs(userId: number): Promise<NotificationPrefs> {
        return this.toPrefs((await this.getUser(userId)).notificationPrefs)
    }

    async updatePrefs(userId: number, dto: UpdateNotificationsDto): Promise<NotificationPrefs> {
        const user = await this.getUser(userId)
        const prefs = this.toPrefs(user.notificationPrefs)
        for (const category of NOTIFICATION_CATEGORIES) {
            if(typeof dto[category] === 'boolean') {
                prefs[category] = dto[category]
            }
        }
        await this.usersRepository.update(userId, { notificationPrefs: prefs })
        return prefs
    }

    // ---- Unsubscribe links ----

    // Token = base64url(JSON {u: userId, c: category}) + '.' + HMAC. Stateless and without expiry, so links in old
    // emails keep working (CAN-SPAM). It can only unsubscribe one user from one category, nothing else.
    // Not a JWT on purpose: it can never be confused with an access or refresh token
    createUnsubscribeToken(userId: number, category: NotificationCategory): string {
        const payload = Buffer.from(JSON.stringify({ u: userId, c: category })).toString('base64url')
        return `${payload}.${this.sign(payload)}`
    }

    // Public page: what will be unsubscribed. Email is masked
    async unsubscribeInfo(token: string) {
        const { userId, category } = this.verifyToken(token)
        const user = await this.usersRepository.findOne({ where: { id: userId } })
        if(!user) {
            throw new BadRequestException(INVALID_LINK)
        }
        return { category, email: this.maskEmail(user.email) }
    }

    // Idempotent: unsubscribing twice is fine
    async unsubscribe(token: string) {
        const { userId, category } = this.verifyToken(token)
        const user = await this.usersRepository.findOne({ where: { id: userId } })
        if(!user) {
            throw new BadRequestException(INVALID_LINK)
        }
        const prefs = this.toPrefs(user.notificationPrefs)
        prefs[category] = false
        await this.usersRepository.update(userId, { notificationPrefs: prefs })
        return { category, message: 'You have been unsubscribed.' }
    }

    // ---- Sending optional emails ----

    // The only way to send an optional email: checks the user's preference, adds the unsubscribe link
    // (context.unsubscribeUrl, the template must render it) and the one-click headers (RFC 8058).
    // Returns false if the user hasn't opted in. Transactional emails go through MailService directly
    async sendOptional(userId: number, category: NotificationCategory, mail: { subject: string, template: string, context?: Record<string, unknown> }): Promise<boolean> {
        const user = await this.getUser(userId)
        if(!this.toPrefs(user.notificationPrefs)[category]) {
            return false
        }

        this.assertTemplateHasUnsubscribeLink(mail.template)

        const token = this.createUnsubscribeToken(user.id, category)
        await this.mailService.sendOptionalEmail({
            to: user.email,
            subject: mail.subject,
            template: mail.template,
            context: { name: user.name, ...mail.context },
            unsubscribeUrl: `${process.env.FRONTEND_URL}/unsubscribe?token=${token}`,
            oneClickUrl: `${this.apiUrl()}/notifications/unsubscribe/one-click?token=${token}`,
        })
        return true
    }

    // ---- Helpers ----

    private verifyToken(token: string): { userId: number, category: NotificationCategory } {
        const [payload, signature, extra] = token.split('.')
        if(!payload || !signature || extra !== undefined) {
            throw new BadRequestException(INVALID_LINK)
        }

        const expected = Buffer.from(this.sign(payload))
        const actual = Buffer.from(signature)
        if(expected.length !== actual.length || !timingSafeEqual(expected, actual)) {
            throw new BadRequestException(INVALID_LINK)
        }

        let data: { u?: unknown, c?: unknown }
        try {
            data = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'))
        } catch {
            throw new BadRequestException(INVALID_LINK)
        }
        if(!Number.isInteger(data.u) || !isNotificationCategory(data.c)) {
            throw new BadRequestException(INVALID_LINK)
        }
        return { userId: data.u as number, category: data.c }
    }

    // Separate key derived from JWT_SECRET: unsubscribe signatures can't be reused anywhere else.
    // Changing JWT_SECRET invalidates unsubscribe links in already sent emails
    private sign(payload: string): string {
        const key = createHmac('sha256', process.env.JWT_SECRET!).update('unsubscribe-token-v1').digest()
        return createHmac('sha256', key).update(payload).digest('base64url')
    }

    private toPrefs(stored: Partial<NotificationPrefs> | null | undefined): NotificationPrefs {
        const prefs = {} as NotificationPrefs
        for (const category of NOTIFICATION_CATEGORIES) {
            prefs[category] = stored?.[category] === true // opt-in: anything not explicitly true is off
        }
        return prefs
    }

    private maskEmail(email: string): string {
        const [local, domain] = email.split('@')
        return `${local.slice(0, 1)}***@${domain}`
    }

    private apiUrl(): string {
        return (process.env.PUBLIC_URL || `http://localhost:${process.env.PORT || 3000}`).replace(/\/+$/, '')
    }

    // Guard against an optional email without a visible unsubscribe link (required by law)
    private templateChecked = new Set<string>()
    private assertTemplateHasUnsubscribeLink(template: string) {
        if(this.templateChecked.has(template)) return
        const source = readFileSync(join(process.cwd(), 'src/modules/mail/templates', `${template}.hbs`), 'utf8')
        if(!source.includes('{{unsubscribeUrl}}')) {
            throw new Error(`Optional email template "${template}" must contain {{unsubscribeUrl}}`)
        }
        this.templateChecked.add(template)
    }

    private async getUser(userId: number): Promise<User> {
        const user = await this.usersRepository.findOne({ where: { id: userId } })
        if(!user) {
            throw new NotFoundException('User not found.')
        }
        return user
    }

}
