import { Module } from '@nestjs/common';
import { IptvModule } from '../iptv/iptv.module';
import { FulfillmentService } from './fulfillment.service';
import { InventoryService } from './inventory.service';
import { PanelProvisioningService } from './panel-provisioning.service';

@Module({
  imports: [IptvModule],
  providers: [InventoryService, FulfillmentService, PanelProvisioningService],
  exports: [InventoryService, FulfillmentService, PanelProvisioningService],
})
export class OrdersModule {}
