import { IsEnum } from 'class-validator';

import { UserRole } from '../user.entity';

export class ChangeRoleDto {
    @IsEnum(UserRole, { message: `role must be one of: ${Object.values(UserRole).join(', ')}` })
    role!: UserRole;
}
