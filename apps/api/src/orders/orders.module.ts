import { Module } from '@nestjs/common';
import { IptvModule } from '../iptv/iptv.module';
import { FulfillmentService } from './fulfillment.service';
import { InventoryService } from './inventory.service';

@Module({
  imports: [IptvModule],
  providers: [InventoryService, FulfillmentService],
  exports: [InventoryService, FulfillmentService],
})
export class OrdersModule {}
