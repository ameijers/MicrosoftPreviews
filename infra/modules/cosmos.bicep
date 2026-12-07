// Copyright (c) 2026 Alexander Meijers. All rights reserved. See LICENSE.
// Cosmos DB for NoSQL, serverless, Entra ID auth only (keys disabled).
param location string
param tags object
param name string
param continuousBackup bool

var databaseName = 'radar'

resource account 'Microsoft.DocumentDB/databaseAccounts@2024-11-15' = {
  name: name
  location: location
  tags: tags
  kind: 'GlobalDocumentDB'
  properties: {
    databaseAccountOfferType: 'Standard'
    capabilities: [{ name: 'EnableServerless' }]
    locations: [{ locationName: location, failoverPriority: 0, isZoneRedundant: false }]
    consistencyPolicy: { defaultConsistencyLevel: 'Session' }
    disableLocalAuth: true
    disableKeyBasedMetadataWriteAccess: true
    minimalTlsVersion: 'Tls12'
    publicNetworkAccess: 'Enabled'
    backupPolicy: continuousBackup
      ? { type: 'Continuous', continuousModeProperties: { tier: 'Continuous7Days' } }
      : { type: 'Periodic', periodicModeProperties: { backupIntervalInMinutes: 1440, backupRetentionIntervalInHours: 48, backupStorageRedundancy: 'Local' } }
  }

  resource db 'sqlDatabases' = {
    name: databaseName
    properties: { resource: { id: databaseName } }

    resource items 'containers' = {
      name: 'items'
      properties: {
        resource: {
          id: 'items'
          partitionKey: { paths: ['/productFamily'], kind: 'Hash' }
          indexingPolicy: {
            indexingMode: 'consistent'
            includedPaths: [{ path: '/source/?' }, { path: '/removedAt/?' }, { path: '/lastModified/?' }]
            excludedPaths: [{ path: '/*' }]
          }
        }
      }
    }

    resource changes 'containers' = {
      name: 'changes'
      properties: {
        resource: {
          id: 'changes'
          partitionKey: { paths: ['/productFamily'], kind: 'Hash' }
          defaultTtl: 34560000 // 400 days
          indexingPolicy: {
            indexingMode: 'consistent'
            includedPaths: [{ path: '/at/?' }, { path: '/type/?' }]
            excludedPaths: [{ path: '/*' }]
          }
        }
      }
    }

    resource state 'containers' = {
      name: 'state'
      properties: {
        resource: {
          id: 'state'
          partitionKey: { paths: ['/id'], kind: 'Hash' }
        }
      }
    }
  }
}

output name string = account.name
output endpoint string = account.properties.documentEndpoint
output databaseName string = databaseName
