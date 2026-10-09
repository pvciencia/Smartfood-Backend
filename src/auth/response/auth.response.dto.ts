import { IsNotEmpty, IsString } from 'class-validator';

export class UserPayloadDto {
  id: number;
  email: string;
  firstName?: string | null;
  lastName?: string | null;
  role: string;
}

export class AuthResponseDto {
  accessToken: string;
  refreshToken: string;
  user: UserPayloadDto;
}

export class RefreshTokenRequestDto {
  @IsString({ message: 'El refreshToken debe ser un texto' })
  @IsNotEmpty({ message: 'El refreshToken es requerido' })
  refreshToken: string;
}
