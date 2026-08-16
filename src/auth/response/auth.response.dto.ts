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
  refreshToken: string;
}

