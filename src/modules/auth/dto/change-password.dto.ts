import { IsBoolean, IsNotEmpty, IsOptional, IsString, MinLength } from 'class-validator'

// POST /auth/change-password
export class ChangePasswordDto {
    @IsString()
    @IsNotEmpty()
    currentPassword!: string

    @IsString()
    @MinLength(8)
    newPassword!: string

    // End all other sessions. Default true (safe by default)
    @IsOptional()
    @IsBoolean()
    logoutOtherDevices?: boolean
}
