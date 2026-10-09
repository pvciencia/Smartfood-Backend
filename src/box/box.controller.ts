import {
  Controller,
  Get,
  Param,
  ParseIntPipe,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { BoxService } from './box.service';

@Controller('box')
@UseGuards(JwtAuthGuard)
export class BoxController {
  constructor(private readonly boxService: BoxService) {}

  @Get('summary')
  getBoxSummary() {
    return this.boxService.getBoxSummary();
  }

  @Get('comandas')
  getClosedComandas(
    @Query('method') method?: string,
    @Query('waiterId') waiterId?: string,
  ) {
    return this.boxService.getClosedComandas(method, waiterId);
  }

  @Get('comandas/:id')
  getComandaDetail(@Param('id', ParseIntPipe) id: number) {
    return this.boxService.getComandaDetail(id);
  }

  @Post('reset')
  resetBox() {
    return this.boxService.archiveAndResetBox('MANUAL');
  }

  @Get('archives')
  getArchives() {
    return this.boxService.getArchives();
  }
}
