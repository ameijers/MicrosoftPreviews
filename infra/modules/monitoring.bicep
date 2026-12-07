// Copyright (c) 2026 Alexander Meijers. All rights reserved. See LICENSE.
param location string
param tags object
param logAnalyticsName string
param appInsightsName string
param retentionInDays int

resource logs 'Microsoft.OperationalInsights/workspaces@2023-09-01' = {
  name: logAnalyticsName
  location: location
  tags: tags
  properties: {
    sku: { name: 'PerGB2018' }
    retentionInDays: retentionInDays
  }
}

resource appInsights 'Microsoft.Insights/components@2020-02-02' = {
  name: appInsightsName
  location: location
  tags: tags
  kind: 'web'
  properties: {
    Application_Type: 'web'
    WorkspaceResourceId: logs.id
    // Telemetry must be sent with Entra ID auth (the Functions app uses its managed identity).
    DisableLocalAuth: true
  }
}

output appInsightsName string = appInsights.name
// The connection string only locates the ingestion endpoint; with local auth disabled it grants nothing.
output appInsightsConnectionString string = appInsights.properties.ConnectionString
