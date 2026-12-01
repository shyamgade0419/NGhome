import { IsDateString } from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';

export class ChangeDueDateDto {
  @ApiProperty({ example: '2026-12-15' })
  @IsDateString()
  dueDate: string;
}
