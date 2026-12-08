import { Controller, Get } from '@nestjs/common';
import { PolicyNotificationsService } from './policy-notifications.service';

@Controller('policy-notifications')
export class PolicyNotificationsController {
  constructor(private readonly notifications: PolicyNotificationsService) {}

  @Get()
  async list() {
    return { success: true, data: await this.notifications.list() };
  }
}
