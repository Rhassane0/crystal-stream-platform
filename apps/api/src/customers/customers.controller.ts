import { Controller, Get, Req, UseGuards } from '@nestjs/common';
import { CustomerAuthGuard } from '../auth/customer-auth.guard';
import type { AuthenticatedRequest } from '../auth/customer-auth.guard';
import { CustomersService } from './customers.service';

@Controller('me')
@UseGuards(CustomerAuthGuard)
export class CustomersController {
  constructor(private readonly customers: CustomersService) {}

  @Get('dashboard')
  async dashboard(@Req() request: AuthenticatedRequest) {
    const data = await this.customers.getDashboard(
      request.authenticatedUser!.id,
    );
    return {
      ...data,
      profile: {
        ...data.profile,
        email: request.authenticatedUser!.email ?? null,
      },
    };
  }
}
