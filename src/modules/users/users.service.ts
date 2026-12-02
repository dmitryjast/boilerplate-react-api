import { BadRequestException, ConflictException, ForbiddenException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { EntityManager, IsNull, Not, QueryFailedError, Repository, SelectQueryBuilder } from 'typeorm'; // Class for methods for interrraction with DB find, save, delete
import { User, UserRole } from './user.entity';
import * as bcrypt from 'bcrypt';
import { UpdateUserDto } from './dto/update-user.dto';
import { MailService } from '../mail/mail.service';
import { ListUsersQueryDto, UserSort } from './dto/list-users-query.dto';
import { EmailVerification } from '../auth/email-verification/email-verification.entity';

// Columns an admin sees. Explicit lists, so a new column (or a secret one) never leaks by default
const USER_LIST_COLUMNS: (keyof User)[] = [
    'id', 'name', 'email', 'firstName', 'lastName', 'userPicture', 'userRole', 'verifiedAt', 'createdAt',
]
const USER_DETAIL_COLUMNS: (keyof User)[] = [...USER_LIST_COLUMNS, 'updatedAt']

// SQL pieces for the users list (alias `u`). `concat_ws` skips NULLs: "Ann" + NULL → "Ann", not NULL
const FULL_NAME_SQL = `concat_ws(' ', u."firstName", u."lastName")`
// What the admin table shows as the name: "First Last", or the username when both are empty
const DISPLAY_NAME_SQL = `lower(coalesce(nullif(trim(${FULL_NAME_SQL}), ''), u."name"))`
// Sort rank for `role`; a role missing here would sort last
const ROLE_ORDER: UserRole[] = [UserRole.ADMIN, UserRole.MODERATOR, UserRole.USER]

export interface UsersPage {
    items: User[];
    total: number;
    page: number;
    limit: number;
}

// Data Transfer Object

interface CreateUserDto {
    name: string;
    email: string;
    password: string;
    userRole?: UserRole;
}

@Injectable()
export class UsersService {

    private readonly logger = new Logger(UsersService.name)

    constructor(
        @InjectRepository(User)
        private usersRepository: Repository<User>,
        private mailService: MailService,
    ) {}

    async create(dto: CreateUserDto): Promise<User> {
        const hashedPassword = await bcrypt.hash(dto.password, 10)
        const user = this.usersRepository.create({
            ...dto,
            password: hashedPassword,
        })
        return await this.usersRepository.save(user)
    }

    // Admin users list: optional search, sorting, pages. `total` counts matches
    async list({ page, limit, search, sort }: ListUsersQueryDto): Promise<UsersPage> {
        const query = this.usersRepository
            .createQueryBuilder('u')
            .select(USER_LIST_COLUMNS.map(column => `u.${column}`))
            .offset((page - 1) * limit)
            .limit(limit)

        if(search) {
            // User input is a literal: % _ \ are escaped, then wrapped for "contains"
            const pattern = `%${search.replace(/[\\%_]/g, '\\$&')}%`
            query.where(
                `(u."name" ILIKE :pattern OR u."email" ILIKE :pattern OR u."firstName" ILIKE :pattern
                  OR u."lastName" ILIKE :pattern OR ${FULL_NAME_SQL} ILIKE :pattern)`,
                { pattern },
            )
        }

        this.applySort(query, sort)

        const [items, total] = await query.getManyAndCount()
        return { items, total, page, limit }
    }

    // `id` in the direction of the last key is always the final tie-breaker, so pages don't shift between requests
    private applySort(query: SelectQueryBuilder<User>, sort: UserSort): void {
        const direction = sort.startsWith('-') ? 'DESC' : 'ASC'
        const key = sort.replace(/^-/, '')

        switch(key) {
            case 'name':
                query.addSelect(DISPLAY_NAME_SQL, 'sort_name')
                    .orderBy('sort_name', direction)
                    .addOrderBy('u.id', direction)
                break
            case 'verified':
                // ASC: not verified first, then oldest verification. DESC: newest verification first, not verified last
                query.orderBy('u.verifiedAt', direction, direction === 'ASC' ? 'NULLS FIRST' : 'NULLS LAST')
                    .addOrderBy('u.id', direction)
                break
            case 'role':
                // Within a role: newest first, in both directions
                query.addSelect(`array_position(:roleOrder::text[], u."userRole"::text)`, 'sort_role')
                    .setParameter('roleOrder', ROLE_ORDER)
                    .orderBy('sort_role', direction)
                    .addOrderBy('u.createdAt', 'DESC')
                    .addOrderBy('u.id', 'DESC')
                break
            default: // createdAt
                query.orderBy('u.createdAt', direction)
                    .addOrderBy('u.id', direction)
        }
    }

    // One user for the admin pages
    async getForAdmin(id: number): Promise<User> {
        const user = await this.usersRepository.findOne({ select: USER_DETAIL_COLUMNS, where: { id } })
        if(!user) {
            throw new NotFoundException('User not found.')
        }
        return user
    }

    async findOne(id: number): Promise<User | null> {
        return await this.usersRepository.findOne({where: { id }})
    }

    async findByEmail(email: string): Promise<User | null> {
        return await this.usersRepository.findOne({ where: {email} })
    }

    async findByName(name: string): Promise<User | null> {
        return await this.usersRepository.findOne({ where: {name} })
    }

    async findByRole(role: UserRole): Promise<User | null> {
        return await this.usersRepository.findOne({ where: {userRole: role} })
    }

    async updatePassword(userId: number, newPassword: string): Promise<void> {
        const hashedPassword = await bcrypt.hash(newPassword, 10)
        await this.usersRepository.update(userId, { password: hashedPassword })
    }

    // Own profile update: only fields present in the DTO are changed
    async updateProfile(userId: number, dto: UpdateUserDto): Promise<User> {
        const user = await this.findOne(userId)
        if(!user) {
            throw new NotFoundException('User not found.')
        }

        // Name is a case-insensitive unique username (citext); the user's own name is not a conflict
        if(dto.name !== undefined) {
            const owner = await this.findByName(dto.name)
            if(owner && owner.id !== userId) {
                throw new ConflictException('User with this name already exists.')
            }
        }

        const changes: Partial<Pick<User, 'name' | 'firstName' | 'lastName'>> = {}
        if(dto.name !== undefined) changes.name = dto.name
        if(dto.firstName !== undefined) changes.firstName = dto.firstName as string // column is nullable, null clears it
        if(dto.lastName !== undefined) changes.lastName = dto.lastName as string // column is nullable, null clears it

        if(Object.keys(changes).length > 0) {
            try {
                await this.usersRepository.update(userId, changes)
            } catch (err) {
                // Unique violation — same name taken at the same moment
                if(err instanceof QueryFailedError && (err.driverError as { code?: string }).code === '23505') {
                    throw new ConflictException('User with this name already exists.')
                }
                throw err
            }
        }

        return (await this.findOne(userId))!
    }

    // Delete own account (hard delete). Sessions, tokens and a pending email change go with it (ON DELETE CASCADE)
    // Returns the user picture key, so the caller can delete the file
    async deleteAccount(userId: number, currentPassword: string): Promise<string | null> {
        const user = await this.findOne(userId)
        if(!user) {
            throw new NotFoundException('User not found.')
        }

        // 400, not 401: the frontend treats 401 as an expired session
        if(!(await bcrypt.compare(currentPassword, user.password))) {
            throw new BadRequestException('Current password is incorrect.')
        }

        if(user.userRole === UserRole.ADMIN) {
            throw new ForbiddenException("Admin accounts can't be deleted.")
        }

        await this.usersRepository.delete(userId)

        // Notice without links, sent without waiting for SMTP
        this.mailService.sendAccountDeleted(user.email, user.name).catch(err =>
            console.error('Failed to send account deleted notice:', err)
        )

        return user.userPicture ?? null
    }

    // Role change by an admin (PATCH /users/:id/role)
    async changeRole(actorId: number, targetId: number, role: UserRole): Promise<void> {
        if(actorId === targetId) {
            throw new ForbiddenException("You can't change your own role.")
        }

        const previousRole = await this.usersRepository.manager.transaction(async manager => {
            const target = await manager.findOne(User, { where: { id: targetId } })
            if(!target) {
                throw new NotFoundException('User not found.')
            }
            if(target.userRole === role) {
                return role
            }
            if(target.userRole === UserRole.ADMIN) {
                await this.assertAnotherAdminExists(manager, targetId)
            }
            await manager.update(User, targetId, { userRole: role })
            return target.userRole
        })

        if(previousRole !== role) {
            this.logger.log(`User ${targetId} role ${previousRole} → ${role} by user ${actorId}`)
        }
    }

    // Manual email verification by an admin / support (POST /users/:id/verify). An already verified user keeps
    // the original verifiedAt. Pending verification links / codes are deleted either way, so they can't be used later
    async verifyByAdmin(actorId: number, targetId: number): Promise<void> {
        const verifiedNow = await this.usersRepository.manager.transaction(async manager => {
            const exists = await manager.exists(User, { where: { id: targetId } })
            if(!exists) {
                throw new NotFoundException('User not found.')
            }
            const result = await manager.update(User, { id: targetId, verifiedAt: IsNull() }, { verifiedAt: new Date() })
            await manager.delete(EmailVerification, { userId: targetId })
            return (result.affected ?? 0) > 0
        })

        if(verifiedNow) {
            this.logger.log(`User ${targetId} email verified by user ${actorId}`)
        }
    }

    // Delete another user (DELETE /users/:id). Sessions, tokens and a pending email change go with it (ON DELETE CASCADE).
    // Returns the user picture key, so the caller can delete the file
    async deleteByAdmin(actorId: number, targetId: number): Promise<string | null> {
        if(actorId === targetId) {
            throw new ForbiddenException("You can't delete your own account here.")
        }

        const target = await this.usersRepository.manager.transaction(async manager => {
            const target = await manager.findOne(User, { where: { id: targetId } })
            if(!target) {
                throw new NotFoundException('User not found.')
            }
            if(target.userRole === UserRole.ADMIN) {
                await this.assertAnotherAdminExists(manager, targetId)
            }
            await manager.delete(User, targetId)
            return target
        })

        this.logger.log(`User ${targetId} deleted by user ${actorId}`)

        // After the commit, without waiting for SMTP: a mail failure must not fail the request
        const contactUrl = `${process.env.FRONTEND_URL}/contact`
        this.mailService.sendAccountDeletedByAdmin(target.email, target.name, contactUrl).catch(err =>
            this.logger.error(`Failed to send account deleted notice to user ${targetId}`, err instanceof Error ? err.stack : err)
        )

        return target.userPicture ?? null
    }

    // Call inside a transaction before demoting or deleting an admin. Locks the admin rows, so two such
    // requests running at the same time can't both pass and leave no admin
    private async assertAnotherAdminExists(manager: EntityManager, adminId: number): Promise<void> {
        const admins = await manager.find(User, {
            select: { id: true },
            where: { userRole: UserRole.ADMIN },
            lock: { mode: 'pessimistic_write' },
        })
        if(!admins.some(admin => admin.id !== adminId)) {
            throw new ForbiddenException("The last admin can't be demoted or deleted.")
        }
    }

    // Undo a verification by an admin / support (DELETE /users/:id/verify). Nothing else changes: sessions stay,
    // no email; the user sees the usual "verify your email" banner and can request a new link
    async unverifyByAdmin(actorId: number, targetId: number): Promise<void> {
        const result = await this.usersRepository.update({ id: targetId, verifiedAt: Not(IsNull()) }, { verifiedAt: null })
        if(result.affected) {
            this.logger.log(`User ${targetId} email unverified by user ${actorId}`)
            return
        }
        // Nothing updated: either not verified already (200, no change) or no such user
        if(!(await this.usersRepository.exists({ where: { id: targetId } }))) {
            throw new NotFoundException('User not found.')
        }
    }

    async verify(userId: number): Promise<void> {
        await this.usersRepository.update(userId, { verifiedAt: new Date() })
    }

}