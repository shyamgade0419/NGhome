import { IsArray, IsOptional, IsString } from 'class-validator';
import { ApiPropertyOptional } from '@nestjs/swagger';

export class WhatsappRemindDto {
  /** Remind only these bills' flats (one flat's Send button). Leave out to remind every unpaid flat of the period. */
  @ApiPropertyOptional({ type: [String] })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  billIds?: string[];
}
