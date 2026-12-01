import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { randomUUID } from 'crypto';
import sharp from 'sharp';

import { User } from '../user.entity';
import { FileStorage } from '../../storage/file-storage';

export const PICTURE_MAX_BYTES = 2 * 1024 * 1024 // 2 MB, checked by multer in the controller
const PICTURE_SIZE = 256
const ALLOWED_FORMATS = ['jpeg', 'png', 'webp']
const MAX_INPUT_PIXELS = 40_000_000 // e.g. 8000×5000; protects from "decompression bombs" (tiny file, huge image)

@Injectable()
export class UserPictureService {

    constructor(
        @InjectRepository(User)
        private usersRepository: Repository<User>,
        private storage: FileStorage,
    ) {}

    async upload(userId: number, file: Express.Multer.File | undefined): Promise<User> {
        if(!file) {
            throw new BadRequestException('No file uploaded. Send the image in the "picture" field.')
        }

        const user = await this.getUser(userId)
        const picture = await this.process(file.buffer)

        // New random name on every upload: not guessable and never cached as the old image
        const key = `user-pictures/${randomUUID()}.webp`
        await this.storage.put(key, picture)

        try {
            await this.usersRepository.update(userId, { userPicture: key })
        } catch (err) {
            await this.storage.delete(key)
            throw err
        }

        await this.deleteFile(user.userPicture)
        return this.getUser(userId)
    }

    async remove(userId: number): Promise<User> {
        const user = await this.getUser(userId)
        if(user.userPicture) {
            await this.usersRepository.update(userId, { userPicture: null as unknown as string }) // column is nullable
            await this.deleteFile(user.userPicture)
        }
        return this.getUser(userId)
    }

    // Best effort: a missing or undeletable file must not fail the request
    async deleteFile(key: string | null | undefined): Promise<void> {
        if(!key) return
        try {
            await this.storage.delete(key)
        } catch (err) {
            console.error('Failed to delete user picture file:', err)
        }
    }

    // Check the real type by content and re-encode. Only the image produced here is stored,
    // never the uploaded bytes: no EXIF (GPS etc.), no hidden payloads
    private async process(input: Buffer): Promise<Buffer> {
        try {
            const image = sharp(input, { limitInputPixels: MAX_INPUT_PIXELS, failOn: 'error' })
            const { format } = await image.metadata() // reads the header only; throws if over limitInputPixels
            if(!format || !ALLOWED_FORMATS.includes(format)) {
                throw new BadRequestException('Unsupported image type. Use JPG, PNG or WebP.')
            }
            return await image
                .rotate() // apply EXIF orientation before metadata is dropped
                .resize(PICTURE_SIZE, PICTURE_SIZE, { fit: 'cover', position: 'centre' })
                .webp({ quality: 85 })
                .toBuffer() // sharp drops all metadata by default
        } catch (err) {
            if(err instanceof BadRequestException) throw err
            if(err instanceof Error && err.message.includes('pixel limit')) {
                throw new BadRequestException('Image resolution is too large. Max 40 megapixels.')
            }
            throw new BadRequestException('The file is not a valid image or is corrupted.')
        }
    }

    private async getUser(userId: number): Promise<User> {
        const user = await this.usersRepository.findOne({ where: { id: userId } })
        if(!user) {
            throw new NotFoundException('User not found.')
        }
        return user
    }

}
