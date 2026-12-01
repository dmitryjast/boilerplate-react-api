import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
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

    // Log out everywhere except the session of this refresh token (if it belongs to the user).
    // Without a matching token all sessions are deleted
    async deleteAllExcept(userId: number, refreshToken?: string): Promise<void> {
        const sessions = await this.findAllByUserId(userId)
        let keepId: number | null = null
        if(refreshToken) {
            for (const session of sessions) {
                if(await bcrypt.compare(refreshToken, session.refreshToken)) {
                    keepId = session.id
                    break
                }
            }
        }
        const toDelete = sessions.filter(s => s.id !== keepId).map(s => s.id)
        if(toDelete.length) {
            await this.sessionsRepository.delete(toDelete)
        }
    }

}
