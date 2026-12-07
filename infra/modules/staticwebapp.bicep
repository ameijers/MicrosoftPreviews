// Copyright (c) 2026 Alexander Meijers. All rights reserved. See LICENSE.
// Static Web App for the React front end, with the Functions app linked as its /api backend.
// Linked backends need the Standard plan.
param location string
param tags object
param name string
param functionAppId string
param functionAppLocation string

resource swa 'Microsoft.Web/staticSites@2024-04-01' = {
  name: name
  location: location
  tags: union(tags, { 'azd-service-name': 'web' })
  sku: { name: 'Standard', tier: 'Standard' }
  properties: {
    stagingEnvironmentPolicy: 'Enabled'
    allowConfigFileUpdates: true
    enterpriseGradeCdnStatus: 'Disabled'
  }

  resource backend 'linkedBackends' = {
    name: 'api'
    properties: {
      backendResourceId: functionAppId
      region: functionAppLocation
    }
  }
}

output name string = swa.name
output url string = 'https://${swa.properties.defaultHostname}'
