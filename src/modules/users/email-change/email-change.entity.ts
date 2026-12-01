import { Entity, PrimaryGeneratedColumn, Column, CreateDateColumn, ManyToOne, JoinColumn } from "typeorm";
import { User } from "../user.entity";

// Pending email change: the new address is applied only after it is confirmed by link
@Entity('email_changes')
export class EmailChange {

    @PrimaryGeneratedColumn()
    id!: number;

    @Column({ unique: true }) // one pending change per user
    userId!: number;

    @ManyToOne(() => User, { onDelete: 'CASCADE' })
    @JoinColumn({ name: 'userId' })
    user!: User;

    @Column({ type: 'citext' })
    newEmail!: string;

    @Column()
    token!: string; // bcrypt hash, confirm link (sent to the new email)

    @Column()
    cancelToken!: string; // bcrypt hash, "It wasn't me" link (sent to the old email)

    @Column()
    expiresAt!: Date;

    @CreateDateColumn()
    createdAt!: Date;

}
