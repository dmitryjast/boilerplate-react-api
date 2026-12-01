import { IsBoolean, IsOptional } from 'class-validator'

// PATCH /users/me/notifications. Only sent fields change. Keep in sync with NOTIFICATION_CATEGORIES
export class UpdateNotificationsDto {
    @IsOptional()
    @IsBoolean()
    productUpdates?: boolean

    @IsOptional()
    @IsBoolean()
    tips?: boolean
}
