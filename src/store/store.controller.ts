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
import { StoreService } from './store.service';
import { CreateSupplyCategoryDto } from './dto/create-supply-category.dto';
import { CreateSupplyDto } from './dto/create-supply.dto';
import { UpdateStockDto } from './dto/update-stock.dto';
import { RestockSupplyDto } from './dto/restock.dto';

@Controller('store')
@UseGuards(JwtAuthGuard)
export class StoreController {
  constructor(private readonly storeService: StoreService) {}

  // Categories
  @Get('categories')
  getCategories() {
    return this.storeService.getCategories();
  }

  @Post('categories')
  createCategory(@Body() dto: CreateSupplyCategoryDto) {
    return this.storeService.createCategory(dto);
  }

  @Delete('categories/:id')
  deleteCategory(
    @Param('id', ParseIntPipe) id: number,
    @Query('force') force?: string,
    @Query('reassignToCategoryId') reassignToCategoryId?: string,
  ) {
    const isForce = force === 'true' || force === '1';
    const reassignId = reassignToCategoryId
      ? parseInt(reassignToCategoryId, 10)
      : undefined;
    return this.storeService.deleteCategory(
      id,
      isForce,
      isNaN(reassignId as number) ? undefined : reassignId,
    );
  }

  @Patch('categories/:id')
  updateCategory(
    @Param('id', ParseIntPipe) id: number,
    @Body('name') name: string,
  ) {
    return this.storeService.updateCategory(id, name);
  }

  // Supplies
  @Get('supplies')
  getSupplies(@Query('categoryId') categoryId?: string) {
    const cId = categoryId ? parseInt(categoryId, 10) : undefined;
    return this.storeService.getSupplies(cId);
  }

  @Post('supplies')
  createSupply(@Body() dto: CreateSupplyDto, @GetUser('id') userId: number) {
    return this.storeService.createSupply(dto, userId);
  }

  @Patch('supplies/:id/stock')
  updateStock(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: UpdateStockDto,
    @GetUser('id') userId: number,
  ) {
    return this.storeService.updateStock(id, dto, userId);
  }

  @Post('supplies/:id/restock')
  restockSupply(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: RestockSupplyDto,
    @GetUser('id') userId: number,
  ) {
    return this.storeService.restockSupply(id, dto, userId);
  }

  @Delete('supplies/:id')
  deleteSupply(@Param('id', ParseIntPipe) id: number) {
    return this.storeService.deleteSupply(id);
  }
}
