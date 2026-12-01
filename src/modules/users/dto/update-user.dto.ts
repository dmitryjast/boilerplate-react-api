import { IsOptional, IsString, MaxLength, MinLength, ValidateIf } from 'class-validator';
import { Transform } from 'class-transformer';
import { Trim } from '../../../common/transforms/trim.transform';

// Trim, then turn an empty string into null (lets the user clear the field)
const TrimToNull = () => Transform(({ value }: { value: unknown }) => {
    if(typeof value !== 'string') return value
    const trimmed = value.trim()
    return trimmed === '' ? null : trimmed
})

// Own profile update (PATCH /users/me). All fields optional, only sent fields are updated.
export class UpdateUserDto {
    // Skip only when absent: null is rejected because users.name is NOT NULL
    @ValidateIf((o: UpdateUserDto) => o.name !== undefined)
    @Trim()
    @IsString()
    @MinLength(2)
    name?: string

    @IsOptional()
    @TrimToNull()
    @IsString()
    @MaxLength(50)
    firstName?: string | null

    @IsOptional()
    @TrimToNull()
    @IsString()
    @MaxLength(50)
    lastName?: string | null
}
