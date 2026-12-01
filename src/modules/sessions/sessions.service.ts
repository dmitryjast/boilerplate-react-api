import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { LessThan, Repository } from 'typeorm';
import * as bcrypt from 'bcrypt';
import { Session } from './session.entity';

interface CreateSessionDto {
    userId: number,
    refreshToken: string,
    device?: string,
    expiresAt: Date,
}

@Injectable()
export class SessionsService {

    constructor(
        @InjectRepository(Session)
        private sessionsRepository: Repository<Session>
    ) {}

    async findAll(): Promise<Session[]> {
        return await this.sessionsRepository.find()
    }

    async create(dto: CreateSessionDto): Promise<Session> {
        const session = this.sessionsRepository.create(dto)
        return await this.sessionsRepository.save(session)
    }

    async findAllByUserId(userId: number): Promise<Session[]> {
        return await this.sessionsRepository.find({ where: { userId } })
    }

    async deleteByUserId(userId: number): Promise<void> { // Delete all user sessions
        await this.sessionsRepository.delete({ userId })
    }

    async deleteById(id: number): Promise<void> { // Delete specific session
        await this.sessionsRepository.delete({ id })
    }

    // Session of this refresh token (the refresh cookie of the current browser), or null
    async findByRefreshToken(userId: number, refreshToken?: string): Promise<Session | null> {
        if(!refreshToken) return null
        for (const session of await this.findAllByUserId(userId)) {
            if(await bcrypt.compare(refreshToken, session.refreshToken)) {
                return session
            }
        }
        return null
    }

    // Log out everywhere except the session of this refresh token (if it belongs to the user).
    // Without a matching token all sessions are deleted. Returns true if a session was kept
    async deleteAllExcept(userId: number, refreshToken?: string): Promise<boolean> {
        const current = await this.findByRefreshToken(userId, refreshToken)
        const toDelete = (await this.findAllByUserId(userId)).filter(s => s.id !== current?.id).map(s => s.id)
        if(toDelete.length) {
            await this.sessionsRepository.delete(toDelete)
        }
        return current !== null
    }

    // Expired sessions are useless (their refresh JWT is expired too); called on every new session
    async deleteExpiredByUserId(userId: number): Promise<void> {
        await this.sessionsRepository.delete({ userId, expiresAt: LessThan(new Date()) })
    }

}
