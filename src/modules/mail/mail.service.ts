import { Injectable } from '@nestjs/common';
import { MailerService } from '@nestjs-modules/mailer';

@Injectable()
export class MailService {

    constructor(private mailerService: MailerService) {}

    async sendPasswordReset(email: string, name: string, resetUrl: string): Promise<void> {
        await this.mailerService.sendMail({
            to: email,
            subject: 'Password Reset Request',
            template: 'reset-password', // template name without .hbs
            context: { // variables for passing to email template
                name, 
                resetUrl,
            }
        })
    }

    async sendVerificationCode(email: string, name: string, code: string): Promise<void> {
        await this.mailerService.sendMail({
            to: email,
            subject: 'Email Verification Code',
            template: 'verification-code',
            context: {
                name,
                code,
                verifyUrl: `${process.env.FRONTEND_URL}/verify-email`,
            }
        })
    }

    async sendVerificationLink(email: string, name: string, verifyUrl: string): Promise<void> {
        await this.mailerService.sendMail({
            to: email,
            subject: 'Verify Your Email',
            template: 'verification-link',
            context: {
                name,
                verifyUrl,
            }
        })
    }

    async sendContactMessage(to: string, name: string, email: string, subject: string, message: string): Promise<void> {
        await this.mailerService.sendMail({
            to,
            replyTo: email, // "Reply" in the mail client answers the sender directly
            subject: `[Contact] ${subject}`,
            template: 'contact',
            context: {
                name,
                email,
                subject,
                message,
            }
        })
    }

    // Email change: link to the NEW address
    async sendEmailChangeConfirmation(email: string, name: string, confirmUrl: string): Promise<void> {
        await this.mailerService.sendMail({
            to: email,
            subject: 'Confirm Your New Email',
            template: 'email-change-confirm',
            context: {
                name,
                confirmUrl,
            }
        })
    }

    // Email change: notice to the OLD address when a change is requested (cancel link only, never the confirm link)
    async sendEmailChangeRequested(email: string, name: string, newEmail: string, cancelUrl: string): Promise<void> {
        await this.mailerService.sendMail({
            to: email,
            subject: 'Email Change Requested',
            template: 'email-change-requested',
            context: {
                name,
                newEmail,
                cancelUrl,
            }
        })
    }

    // Email change: notice to the OLD address after the change is confirmed
    async sendEmailChanged(email: string, name: string, newEmail: string): Promise<void> {
        await this.mailerService.sendMail({
            to: email,
            subject: 'Your Email Was Changed',
            template: 'email-changed',
            context: {
                name,
                newEmail,
            }
        })
    }

    // Notice after the user deleted their own account (no links)
    async sendAccountDeleted(email: string, name: string): Promise<void> {
        await this.mailerService.sendMail({
            to: email,
            subject: 'Your Account Was Deleted',
            template: 'account-deleted',
            context: {
                name,
            }
        })
    }

    // Notice after an admin deleted the account. Only link: the public contact page
    async sendAccountDeletedByAdmin(email: string, name: string, contactUrl: string): Promise<void> {
        await this.mailerService.sendMail({
            to: email,
            subject: 'Your Account Was Deleted',
            template: 'account-deleted-by-admin',
            context: {
                name,
                contactUrl,
            }
        })
    }

    // Notice after the password was changed by the logged-in user. Link to "Forgot password" only, no tokens
    async sendPasswordChanged(email: string, name: string, forgotUrl: string): Promise<void> {
        await this.mailerService.sendMail({
            to: email,
            subject: 'Your Password Was Changed',
            template: 'password-changed',
            context: {
                name,
                forgotUrl,
            }
        })
    }

    // Optional (marketing-like) email. Call it only through NotificationsService.sendOptional(),
    // which checks the user's preference. Adds the unsubscribe link to the context and the one-click headers (RFC 8058)
    async sendOptionalEmail(mail: { to: string, subject: string, template: string, context: Record<string, unknown>, unsubscribeUrl: string, oneClickUrl: string }): Promise<void> {
        await this.mailerService.sendMail({
            to: mail.to,
            subject: mail.subject,
            template: mail.template,
            context: { ...mail.context, unsubscribeUrl: mail.unsubscribeUrl },
            headers: {
                'List-Unsubscribe': `<${mail.oneClickUrl}>`,
                'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click',
            },
        })
    }

}
