import { CanActivate, ExecutionContext, ForbiddenException, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';

import type { AuthUser } from '../strategies/jwt.strategy';
import { hasPermissions, Permission, PERMISSIONS_KEY } from './permissions';

// Runs after JwtGuard: request.user.role is the current role from the DB, not a copy from the token
@Injectable()
export class PermissionsGuard implements CanActivate {

    constructor(private reflector: Reflector) {}

    canActivate(context: ExecutionContext): boolean {
        const required = this.reflector.getAllAndOverride<Permission[] | undefined>(PERMISSIONS_KEY, [
            context.getHandler(),
            context.getClass(),
        ])
        if(!required?.length) {
            return true
        }

        const { user } = context.switchToHttp().getRequest<{ user?: AuthUser }>()
        if(!user || !hasPermissions(user.role, required)) {
            throw new ForbiddenException("You don't have permission to do this.")
        }
        return true
    }
}
