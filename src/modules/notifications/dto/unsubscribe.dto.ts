import { IsNotEmpty, IsString, MaxLength } from 'class-validator'

// POST /notifications/unsubscribe
export class UnsubscribeDto {
    @IsString()
    @IsNotEmpty()
    @MaxLength(500)
    token!: string
}
