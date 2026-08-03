import { IptvCredential } from './credential';

export const IPTV_PROVIDER = Symbol('IPTV_PROVIDER');

export interface ProvisionSubscriptionRequest {
  orderId: string;
  durationDays: number;
  maxConnections: number;
}

export interface ProvisionedSubscription {
  credential: IptvCredential;
  providerReference: string;
  expiresAt: Date;
}

export interface IptvProvider {
  validateCredential(credential: IptvCredential): Promise<boolean>;
  provisionSubscription(
    request: ProvisionSubscriptionRequest,
  ): Promise<ProvisionedSubscription>;
  suspendSubscription(providerReference: string): Promise<void>;
  getSubscriptionStatus(providerReference: string): Promise<{
    active: boolean;
    expiresAt: Date;
  }>;
}
