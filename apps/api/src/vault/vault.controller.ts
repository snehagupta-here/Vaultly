import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../auth/current-user.decorator';
import type { AuthenticatedUser } from '../auth/auth.types';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { CreateVaultItemDto } from './dto/create-vault-item.dto';
import { ImportVaultItemsDto } from './dto/import-vault-items.dto';
import { InitializeVaultDto } from './dto/initialize-vault.dto';
import { UpdateVaultItemDto } from './dto/update-vault-item.dto';
import { UpdateVaultKeyDto } from './dto/update-vault-key.dto';
import { VaultService } from './vault.service';
@ApiTags('vault') @ApiBearerAuth() @UseGuards(JwtAuthGuard) @Controller('vault')
export class VaultController {
  constructor(private readonly vault: VaultService) {}
  @Post() initialize(@CurrentUser() user: AuthenticatedUser, @Body() dto: InitializeVaultDto) { return this.vault.initialize(user.userId, dto); }
  @Get() getVault(@CurrentUser() user: AuthenticatedUser) { return this.vault.getVault(user.userId); }
  @Patch('key') updateKey(@CurrentUser() user: AuthenticatedUser, @Body() dto: UpdateVaultKeyDto) { return this.vault.updateVaultKey(user.userId, dto); }
  @Get('items') listItems(@CurrentUser() user: AuthenticatedUser, @Query('includeDeleted') includeDeleted?: string) { return this.vault.listItems(user.userId, includeDeleted === 'true'); }
  @Get('items/:id/versions') versions(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string) { return this.vault.listItemVersions(user.userId, id); }
  @Post('items') create(@CurrentUser() user: AuthenticatedUser, @Body() dto: CreateVaultItemDto) { return this.vault.createItem(user.userId, dto); }
  @Post('items/import') importItems(@CurrentUser() user: AuthenticatedUser, @Body() dto: ImportVaultItemsDto) { return this.vault.importItems(user.userId, dto); }
  @Patch('items/:id') update(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string, @Body() dto: UpdateVaultItemDto) { return this.vault.updateItem(user.userId, id, dto); }
  @HttpCode(204) @Delete('items/:id') async remove(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string) { await this.vault.softDeleteItem(user.userId, id); }
  @HttpCode(204) @Post('items/:id/restore') async restore(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string) { await this.vault.restoreItem(user.userId, id); }
  @HttpCode(204) @Delete('items/:id/permanent') async purge(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string) { await this.vault.permanentlyDelete(user.userId, id); }
}
