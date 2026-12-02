import { Injectable, UnauthorizedException } from '@nestjs/common';
import { PassportStrategy } from '@nestjs/passport'; // Base strategy passport
import { ExtractJwt, Strategy } from 'passport-jwt'; // To get token from request
import { ConfigService } from '@nestjs/config';

import { UsersService } from '../../users/users.service';
import { UserRole } from '../../users/user.entity';

// request.user on routes behind JwtGuard
export interface AuthUser {
    userId: number;
    email: string;
    role: UserRole;
}

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy) {

    constructor(
        configService: ConfigService,
        private usersService: UsersService,
    ) {
        super({
            jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
            secretOrKey: configService.get<string>('JWT_SECRET')!,
        })
    }

    async validate(payload: { userId: number; type?: string }): Promise<AuthUser> {
        // Same secret signs refresh tokens (30 days); without this check a refresh token works as an access token
        if(payload.type !== 'access') {
            throw new UnauthorizedException('Invalid token type.')
        }

        // Current role and email come from the DB (one primary key lookup): a role change or a deleted
        // account applies on the next request. Role/email inside older tokens are ignored
        const user = await this.usersService.findOne(payload.userId)
        if(!user) {
            throw new UnauthorizedException('User not found.')
        }

        return {
            userId: user.id,
            email: user.email,
            role: user.userRole,
        }
    }
}
