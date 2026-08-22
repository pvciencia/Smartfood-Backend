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
import { ProductsService } from './products.service';
import { CreateProductCategoryDto } from './dto/create-product-category.dto';
import { CreateProductDto } from './dto/create-product.dto';
import { UpdateProductDto } from './dto/update-product.dto';
import { ToggleSpecialDto } from './dto/toggle-special.dto';
import { CreateComboDto } from './dto/create-combo.dto';

@Controller('products')
@UseGuards(JwtAuthGuard)
export class ProductsController {
  constructor(private readonly productsService: ProductsService) {}

  // Combos
  @Get('combos/next-name')
  getNextComboName() {
    return this.productsService.getNextComboName();
  }

  @Post('combos')
  createCombo(@Body() dto: CreateComboDto) {
    return this.productsService.createCombo(dto);
  }

  // Categories
  @Get('categories')
  getCategories() {
    return this.productsService.getCategories();
  }

  @Post('categories')
  createCategory(@Body() dto: CreateProductCategoryDto) {
    return this.productsService.createCategory(dto);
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
    return this.productsService.deleteCategory(
      id,
      isForce,
      isNaN(reassignId as number) ? undefined : reassignId,
    );
  }

  @Patch('categories/:id')
  updateCategory(
    @Param('id', ParseIntPipe) id: number,
    @Body()
    dto: { isDishCategory?: boolean; isBodega?: boolean; name?: string },
  ) {
    return this.productsService.updateCategory(id, dto);
  }

  // Products
  @Get()
  getProducts(
    @Query('categoryId') categoryId?: string,
    @Query('search') search?: string,
  ) {
    const cId = categoryId ? parseInt(categoryId, 10) : undefined;
    return this.productsService.getProducts(cId, search);
  }

  @Post()
  createProduct(@Body() dto: CreateProductDto) {
    return this.productsService.createProduct(dto);
  }

  @Patch(':id')
  updateProduct(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: UpdateProductDto,
  ) {
    return this.productsService.updateProduct(id, dto);
  }

  @Patch(':id/stock')
  patchStock(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: { stock: number },
  ) {
    return this.productsService.patchStock(id, dto.stock);
  }

  @Delete(':id')
  deleteProduct(@Param('id', ParseIntPipe) id: number) {
    return this.productsService.deleteProduct(id);
  }

  @Patch(':id/sold-out')
  toggleSoldOut(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: { isSoldOut: boolean },
  ) {
    return this.productsService.toggleSoldOut(id, dto.isSoldOut);
  }

  @Patch(':id/hidden')
  toggleHidden(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: { isHidden: boolean },
  ) {
    return this.productsService.toggleHidden(id, dto.isHidden);
  }

  @Patch(':id/daily-special')
  toggleDailySpecial(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: ToggleSpecialDto,
  ) {
    return this.productsService.toggleDailySpecial(id, dto);
  }
}
