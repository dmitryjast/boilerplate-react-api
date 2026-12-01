import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { QueryFailedError, Repository } from 'typeorm'; // Class for methods for interrraction with DB find, save, delete
import { User, UserRole } from './user.entity';
import * as bcrypt from 'bcrypt';
import { UpdateUserDto } from './dto/update-user.dto';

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

    async verify(userId: number): Promise<void> {
        await this.usersRepository.update(userId, { verifiedAt: new Date() })
    }

}