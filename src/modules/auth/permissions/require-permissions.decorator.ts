import { applyDecorators, SetMetadata, UseGuards } from '@nestjs/common';

import { JwtGuard } from '../guards/jwt.guard';
import { PermissionsGuard } from './permissions.guard';
import { Permission, PERMISSIONS_KEY } from './permissions';

// Use instead of @UseGuards(JwtGuard): 401 without a valid token, 403 without every listed permission.
// Works on a handler or a whole controller
export function RequirePermissions(...permissions: Permission[]) {
    return applyDecorators(
        SetMetadata(PERMISSIONS_KEY, permissions),
        UseGuards(JwtGuard, PermissionsGuard),
    )
}
