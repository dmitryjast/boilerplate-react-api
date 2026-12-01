import { IsEmail, IsNotEmpty, IsString } from 'class-validator';
import { Trim } from '../../../common/transforms/trim.transform';

// POST /users/me/email
export class ChangeEmailDto {
    @Trim()
    @IsEmail()
    newEmail!: string

    @IsString()
    @IsNotEmpty()
    currentPassword!: string
}
