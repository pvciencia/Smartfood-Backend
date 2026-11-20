import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseIntPipe,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { GetUser } from '../auth/decorators/get-user.decorator';
import { TablesService } from './tables.service';
import { CreateFloorDto } from './dto/create-floor.dto';
import { CreateTableDto } from './dto/create-table.dto';
import { CreateRoundDto } from './dto/create-round.dto';
import { CloseTableDto } from './dto/close-table.dto';
import { OpenTableDto } from './dto/open-table.dto';
import { CombineTablesDto } from './dto/combine-tables.dto';

@Controller('tables')
@UseGuards(JwtAuthGuard)
export class TablesController {
  constructor(private readonly tablesService: TablesService) {}

  // Floors
  @Get('floors')
  getFloors() {
    return this.tablesService.getFloors();
  }

  @Post('floors')
  createFloor(@Body() dto: CreateFloorDto) {
    return this.tablesService.createFloor(dto);
  }

  @Delete('floors/:id')
  deleteFloor(@Param('id', ParseIntPipe) id: number) {
    return this.tablesService.deleteFloor(id);
  }

  // Combine & Uncombine Tables
  @Post('combine')
  combineTables(@Body() dto: CombineTablesDto, @GetUser('id') userId: number) {
    return this.tablesService.combineTables(dto, userId);
  }

  @Post(':id/uncombine')
  uncombineTable(@Param('id', ParseIntPipe) id: number) {
    return this.tablesService.uncombineTable(id);
  }

  // Table History
  @Get(':id/history')
  getTableHistory(
    @Param('id', ParseIntPipe) id: number,
    @Query('period') period?: string,
  ) {
    return this.tablesService.getTableHistory(id, period);
  }

  // Tables
  @Get()
  getTables(@Query('floorId') floorId?: string) {
    const fId = floorId ? parseInt(floorId, 10) : undefined;
    return this.tablesService.getTables(fId);
  }

  @Post()
  createTable(@Body() dto: CreateTableDto) {
    return this.tablesService.createTable(dto);
  }

  @Get(':id')
  getTableDetail(@Param('id', ParseIntPipe) id: number) {
    return this.tablesService.getTableDetail(id);
  }

  @Delete(':id')
  deleteTable(@Param('id', ParseIntPipe) id: number) {
    return this.tablesService.deleteTable(id);
  }

  @Post(':id/open')
  openTable(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: OpenTableDto,
    @GetUser('id') userId: number,
  ) {
    return this.tablesService.openTable(id, dto, userId);
  }

  @Patch(':id/customer')
  updateTableCustomer(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: OpenTableDto,
  ) {
    return this.tablesService.updateTableCustomer(id, dto);
  }

  @Post(':id/rounds')
  addRound(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: CreateRoundDto,
    @GetUser('id') userId: number,
  ) {
    return this.tablesService.addRound(id, dto, userId);
  }

  @Post(':id/close')
  closeTable(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: CloseTableDto,
    @GetUser('id') userId: number,
  ) {
    return this.tablesService.closeTable(id, dto, userId);
  }
}
