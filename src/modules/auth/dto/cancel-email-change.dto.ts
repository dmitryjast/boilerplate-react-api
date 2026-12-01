import { IsInt, IsNotEmpty, IsString } from 'class-validator'

// POST /auth/cancel-email-change ("It wasn't me" link from the old email)
export class CancelEmailChangeDto {
    @IsInt()
    userId!: number

    @IsString()
    @IsNotEmpty()
    token!: string
}
