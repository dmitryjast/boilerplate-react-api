import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { EntityManager, QueryFailedError, Repository } from 'typeorm'; // Class for methods for interrraction with DB find, save, delete
import { User, UserRole } from './user.entity';
import * as bcrypt from 'bcrypt';
import { UpdateUserDto } from './dto/update-user.dto';
import { MailService } from '../mail/mail.service';

// Data Transfer Object

interface CreateUserDto {
    name: string;
    email: string;
    password: string;
    userRole?: UserRole;
}

@Injectable()
export class UsersService {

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

    async findAll(): Promise<User []> {
        return await this.usersRepository.find()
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

    // Role change by an admin. The endpoint (with its permission check) is added by the admin users task
    async changeRole(actorId: number, targetId: number, role: UserRole): Promise<User> {
        if(actorId === targetId) {
            throw new ForbiddenException("You can't change your own role.")
        }

        return await this.usersRepository.manager.transaction(async manager => {
            const target = await manager.findOne(User, { where: { id: targetId } })
            if(!target) {
                throw new NotFoundException('User not found.')
            }
            if(target.userRole === role) {
                return target
            }
            if(target.userRole === UserRole.ADMIN) {
                await this.assertAnotherAdminExists(manager, targetId)
            }
            await manager.update(User, targetId, { userRole: role })
            return await manager.findOneOrFail(User, { where: { id: targetId } })
        })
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

    async verify(userId: number): Promise<void> {
        await this.usersRepository.update(userId, { verifiedAt: new Date() })
    }

}