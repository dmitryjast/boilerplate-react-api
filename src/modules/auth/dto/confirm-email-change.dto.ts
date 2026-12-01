import { IsBoolean, IsInt, IsNotEmpty, IsOptional, IsString } from 'class-validator'

// POST /auth/confirm-email-change
export class ConfirmEmailChangeDto {
    @IsInt()
    userId!: number

    @IsString()
    @IsNotEmpty()
    token!: string

    // Log out on all other devices after the change. Default true (safe by default)
    @IsOptional()
    @IsBoolean()
    logoutOtherDevices?: boolean
}
