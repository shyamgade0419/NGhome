import { IsString, IsNotEmpty, MaxLength } from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';

export class DeleteOwnAccountDto {
  @ApiProperty({ description: 'The signed-in person’s current password, asked again before the account is erased.' })
  @IsString() @IsNotEmpty() @MaxLength(200)
  password: string;
}
