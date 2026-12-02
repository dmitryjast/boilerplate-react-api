import { UserRole } from '../../users/user.entity';

// Short `resource.action` names. Code checks permissions, never role names:
// a new role or permission is added here and nowhere else
export type Permission =
    | 'users.read'
    | 'users.update'
    | 'users.role'
    | 'users.delete'
    | 'users.support' // help actions: resend verification, sign the user out everywhere, etc.
    | 'settings.manage' // site settings (dashboard Settings page)

// Metadata key for @RequirePermissions, read by PermissionsGuard
export const PERMISSIONS_KEY = 'permissions'

export const ROLE_PERMISSIONS: Record<UserRole, readonly Permission[]> = {
    [UserRole.ADMIN]: ['users.read', 'users.update', 'users.role', 'users.delete', 'users.support', 'settings.manage'],
    [UserRole.MODERATOR]: [], // gets its own permissions when there is something to moderate; users are admin only
    [UserRole.USER]: [],
}

export function permissionsOf(role: UserRole): readonly Permission[] {
    return ROLE_PERMISSIONS[role] ?? []
}

export function hasPermissions(role: UserRole, required: readonly Permission[]): boolean {
    const granted = permissionsOf(role)
    return required.every(permission => granted.includes(permission))
}
