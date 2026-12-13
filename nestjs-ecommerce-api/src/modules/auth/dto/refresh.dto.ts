import { IsNotEmpty, IsString } from 'class-validator';
import { ApiPropertyOptional } from '@nestjs/swagger';

export class RefreshDto {
  @ApiPropertyOptional({
    description: 'Refresh credential read from the HttpOnly refresh cookie',
  })
  @IsString()
  @IsNotEmpty()
  refreshToken?: string;
}
