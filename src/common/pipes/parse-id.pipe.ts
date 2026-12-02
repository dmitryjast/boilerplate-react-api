import { BadRequestException, PipeTransform } from '@nestjs/common';

const MAX_ID = 2_147_483_647 // Postgres `integer`: a larger id would make the query itself fail (500)

// Route param `:id` → positive integer, otherwise 400.
// The global ValidationPipe (transform: true) usually hands it over already converted by Number() ("1e3" → 1000)
export class ParseIdPipe implements PipeTransform<string | number, number> {
    transform(value: string | number): number {
        const id = Number(value)
        if(!Number.isInteger(id) || id < 1 || id > MAX_ID) {
            throw new BadRequestException('Invalid id.')
        }
        return id
    }
}
