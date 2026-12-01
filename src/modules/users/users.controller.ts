import { Body, Controller, Patch, Request, UseGuards } from '@nestjs/common';
import { JwtGuard } from '../auth/guards/jwt.guard';
import { UsersService } from './users.service';
import { UpdateUserDto } from './dto/update-user.dto';

@Controller('users')
export class UsersController {

    constructor(private usersService: UsersService) {}

    @Patch('me')
    @UseGuards(JwtGuard)
    async updateMe(@Request() req, @Body() dto: UpdateUserDto) {
        return await this.usersService.updateProfile(req.user.userId, dto)
    }

}
