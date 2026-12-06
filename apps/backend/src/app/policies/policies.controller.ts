import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import {
  CreatePolicyDto,
  UpdatePolicyDto,
  PolicyHistoryQueryDto,
} from './policy.dto';
import { PoliciesService } from './policies.service';
import { AdministratorOnly } from '../common/http/monitor-access';

@Controller('policies')
export class PoliciesController {
  constructor(private readonly service: PoliciesService) {}
  @Get() async list() {
    return { success: true, data: await this.service.list() };
  }
  @Post() @AdministratorOnly() async create(@Body() dto: CreatePolicyDto) {
    return { success: true, data: await this.service.create(dto) };
  }
  @Post('preview') async preview(@Body() dto: CreatePolicyDto) {
    return { success: true, data: await this.service.preview(dto) };
  }
  @Patch(':id') @AdministratorOnly() async update(
    @Param('id') id: string,
    @Body() dto: UpdatePolicyDto,
  ) {
    return { success: true, data: await this.service.update(id, dto) };
  }
  @Delete(':id') @AdministratorOnly() async remove(@Param('id') id: string) {
    return { success: true, data: await this.service.remove(id) };
  }
  @Get(':id') async detail(
    @Param('id') id: string,
    @Query() query: PolicyHistoryQueryDto,
  ) {
    return {
      success: true,
      data: await this.service.detail(id, query),
    };
  }
  @Post(':id/evaluate') @AdministratorOnly() async evaluate(
    @Param('id') id: string,
  ) {
    return { success: true, data: await this.service.evaluate(id) };
  }
}
