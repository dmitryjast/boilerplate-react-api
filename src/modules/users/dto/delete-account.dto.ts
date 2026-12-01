import { IsNotEmpty, IsString } from 'class-validator';

// DELETE /users/me
export class DeleteAccountDto {
    @IsString()
    @IsNotEmpty()
    currentPassword!: string
}
