// Copyright (c) 2026 Alexander Meijers. All rights reserved. See LICENSE.
// Storage for the Functions runtime, the Flex Consumption deployment package and raw source snapshots.
param location string
param tags object
param name string
param rawRetentionDays int

var deploymentContainer = 'app-package'
var rawContainer = 'raw'
// Item embeddings and the relations graph behind the 3D map (rebuilt by the ingestion job).
var relationsContainer = 'relations'
// "Learn more" links per active item (refreshed by the hourly resources job).
var resourcesContainer = 'resources'

resource account 'Microsoft.Storage/storageAccounts@2024-01-01' = {
  name: name
  location: location
  tags: tags
  kind: 'StorageV2'
  sku: { name: 'Standard_LRS' }
  properties: {
    accessTier: 'Hot'
    allowBlobPublicAccess: false
    allowSharedKeyAccess: false // identity-based access only
    defaultToOAuthAuthentication: true
    minimumTlsVersion: 'TLS1_2'
    supportsHttpsTrafficOnly: true
    publicNetworkAccess: 'Enabled'
  }

  resource blob 'blobServices' = {
    name: 'default'
    properties: {
      deleteRetentionPolicy: { enabled: true, days: 7 }
    }

    resource deployment 'containers' = {
      name: deploymentContainer
    }

    resource raw 'containers' = {
      name: rawContainer
    }

    resource relations 'containers' = {
      name: relationsContainer
    }

    resource resources 'containers' = {
      name: resourcesContainer
    }
  }

  resource lifecycle 'managementPolicies' = {
    name: 'default'
    properties: {
      policy: {
        rules: [
          {
            name: 'raw-snapshots'
            enabled: true
            type: 'Lifecycle'
            definition: {
              filters: { blobTypes: ['blockBlob'], prefixMatch: ['${rawContainer}/'] }
              actions: {
                baseBlob: {
                  tierToCool: { daysAfterModificationGreaterThan: 30 }
                  delete: { daysAfterModificationGreaterThan: rawRetentionDays }
                }
              }
            }
          }
        ]
      }
    }
  }
}

output name string = account.name
output blobEndpoint string = account.properties.primaryEndpoints.blob
output deploymentContainer string = deploymentContainer
output rawContainer string = rawContainer
output relationsContainer string = relationsContainer
output resourcesContainer string = resourcesContainer
