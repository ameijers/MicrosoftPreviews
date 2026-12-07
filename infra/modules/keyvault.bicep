// Copyright (c) 2026 Alexander Meijers. All rights reserved. See LICENSE.
// Key Vault for OPTIONAL secrets only (e.g. "graph-client-secret" for Message Center). Nothing is stored by
// default: the app needs no secrets. Add a secret with `az keyvault secret set` if you enable an option.
param location string
param tags object
param name string
param purgeProtection bool

resource vault 'Microsoft.KeyVault/vaults@2023-07-01' = {
  name: name
  location: location
  tags: tags
  properties: {
    tenantId: subscription().tenantId
    sku: { family: 'A', name: 'standard' }
    enableRbacAuthorization: true
    enableSoftDelete: true
    softDeleteRetentionInDays: 30
    enablePurgeProtection: purgeProtection ? true : null
    publicNetworkAccess: 'Enabled'
  }
}

output name string = vault.name
