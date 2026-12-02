import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsEnum, IsNotEmpty, IsOptional, IsString, Matches, MaxLength } from 'class-validator';
import { ResidencyType } from '@prisma/client';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);

export class FlatContactDto {
  @ApiProperty({ example: 'Ravi' })
  @Transform(trim)
  @IsString() @IsNotEmpty() @MaxLength(100)
  firstName: string;

  @ApiPropertyOptional({ example: 'Kumar' })
  @IsOptional()
  @Transform(trim)
  @IsString() @MaxLength(100)
  lastName?: string;

  @ApiProperty({ example: '+919876543210' })
  @Transform(({ value }) => (typeof value === 'string' ? value.replace(/[\s()-]/g, '') : value))
  @Matches(/^\+?\d{10,15}$/, { message: 'phone must be a mobile number of 10 to 15 digits' })
  phone: string;

  @ApiPropertyOptional({ enum: ResidencyType })
  @IsOptional()
  @IsEnum(ResidencyType, { message: 'residencyType must be OWNER or TENANT' })
  residencyType?: ResidencyType;
}
