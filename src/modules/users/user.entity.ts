import { Entity, PrimaryGeneratedColumn, Column, CreateDateColumn, UpdateDateColumn } from "typeorm";
import { Exclude, Transform } from 'class-transformer'
import { fileUrl } from '../storage/file-storage'
import type { NotificationPrefs } from '../notifications/notification-categories'

// Platform roles. What each role may do is in auth/permissions/permissions.ts
export enum UserRole {
    ADMIN = 'admin',
    MODERATOR = 'moderator',
    USER = 'user',
}

@Entity('users')
export class User {
    @PrimaryGeneratedColumn()
    id!: number;

    @Column({ type: 'citext', unique: true }) // citext — case-insensitive comparison and uniqueness
    name!: string;

    @Column({ type: 'citext', unique: true })
    email!: string;

    @Exclude()
    @Column()
    password!: string;

    @Column({ type: 'enum', enum: UserRole, default: UserRole.USER })
    userRole!: UserRole;

    @Column({ nullable: true })
    firstName!: string;

    @Column({ nullable: true })
    lastName!: string;

    // Stored as a storage key ('user-pictures/<uuid>.webp'), sent to the client as a full URL.
    // Full URLs in the DB would break on a domain change or a move to S3 / CDN
    @Transform(({ value }) => value ? (/^https?:\/\//.test(value) ? value : fileUrl(value)) : null, { toPlainOnly: true })
    @Column({ nullable: true })
    userPicture!: string;

    @CreateDateColumn()
    createdAt!: Date;

    @UpdateDateColumn()
    updatedAt!: Date;

    // null = email not verified. Explicit type: TypeORM can't infer a column type from `Date | null`
    @Column({ type: 'timestamp', nullable: true })
    verifiedAt!: Date | null;

    // Optional email categories the user opted in to. Missing key = off. Served by /users/me/notifications, not by /auth/me
    @Exclude()
    @Column({ type: 'jsonb', default: {} })
    notificationPrefs!: Partial<NotificationPrefs>;



}
