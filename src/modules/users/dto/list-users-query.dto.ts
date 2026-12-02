import { Type } from 'class-transformer';
import { IsIn, IsInt, IsOptional, IsString, Max, MaxLength, Min } from 'class-validator';

import { Trim } from '../../../common/transforms/trim.transform';

// Leading `-` = descending
export const USER_SORTS = [
    'createdAt', '-createdAt',
    'name', '-name',
    'verified', '-verified',
    'role', '-role',
] as const
export type UserSort = typeof USER_SORTS[number]

// Query of GET /users. Filters come later as `role`, `verified`
export class ListUsersQueryDto {
    @IsOptional()
    @Type(() => Number) // query values are strings
    @IsInt()
    @Min(1)
    @Max(1_000_000) // keeps OFFSET a sane number; far past any real table size
    page: number = 1;

    @IsOptional()
    @Type(() => Number)
    @IsInt()
    @Min(1)
    @Max(100)
    limit: number = 20;

    // Partial, case-insensitive. Empty after trim = no search
    @IsOptional()
    @Trim()
    @IsString()
    @MaxLength(100)
    search?: string;

    @IsOptional()
    @IsIn(USER_SORTS, { message: `sort must be one of: ${USER_SORTS.join(', ')}` })
    sort: UserSort = '-createdAt';
}
