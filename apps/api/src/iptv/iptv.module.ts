import { Module } from '@nestjs/common';
import { CredentialVaultService } from './credential-vault.service';
import { CredentialCryptoService } from './security/credential-crypto.service';

@Module({
  providers: [CredentialCryptoService, CredentialVaultService],
  exports: [CredentialCryptoService, CredentialVaultService],
})
export class IptvModule {}
