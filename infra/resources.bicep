// Copyright (c) 2026 Alexander Meijers. All rights reserved. See LICENSE.
// All resources of one environment. No connection strings or keys: every service-to-service call uses the
// Functions app's system-assigned managed identity with RBAC, and local auth is disabled where possible.

param location string
param staticWebAppLocation string
param environmentType string
param tags object
param token string
param principalId string
param principalType string
param enableMessageCenter bool
param enableAiEnrichment bool
param openAiEndpoint string
param openAiDeployment string
param graphTenantId string
param graphClientId string
param enableGithubToken bool

var isProd = environmentType == 'prod'
var abbrs = {
  logs: 'log-'
  appInsights: 'appi-'
  storage: 'st'
  cosmos: 'cosmos-'
  keyVault: 'kv-'
  plan: 'asp-'
  functionApp: 'func-'
  staticWebApp: 'swa-'
}

module monitoring 'modules/monitoring.bicep' = {
  name: 'monitoring'
  params: {
    location: location
    tags: tags
    logAnalyticsName: '${abbrs.logs}radar-${token}'
    appInsightsName: '${abbrs.appInsights}radar-${token}'
    retentionInDays: isProd ? 90 : 30
  }
}

module storage 'modules/storage.bicep' = {
  name: 'storage'
  params: {
    location: location
    tags: tags
    name: take('${abbrs.storage}radar${token}', 24)
    rawRetentionDays: isProd ? 365 : 60
  }
}

module cosmos 'modules/cosmos.bicep' = {
  name: 'cosmos'
  params: {
    location: location
    tags: tags
    name: '${abbrs.cosmos}radar-${token}'
    continuousBackup: isProd
  }
}

module keyVault 'modules/keyvault.bicep' = {
  name: 'keyvault'
  params: {
    location: location
    tags: tags
    name: take('${abbrs.keyVault}radar-${token}', 24)
    purgeProtection: isProd
  }
}

var graphSecretSetting = enableMessageCenter
  ? [
      {
        name: 'GRAPH_CLIENT_SECRET'
        // Resolved by the platform with the app's managed identity; the secret never leaves Key Vault.
        value: '@Microsoft.KeyVault(VaultName=${keyVault.outputs.name};SecretName=graph-client-secret)'
      }
    ]
  : []

var githubTokenSetting = enableGithubToken
  ? [
      {
        name: 'GITHUB_TOKEN'
        // Optional: raises GitHub's search rate limit for "Learn more" links. Also resolved from Key Vault.
        value: '@Microsoft.KeyVault(VaultName=${keyVault.outputs.name};SecretName=github-token)'
      }
    ]
  : []

module functionApp 'modules/functionapp.bicep' = {
  name: 'functionapp'
  params: {
    location: location
    tags: tags
    planName: '${abbrs.plan}radar-${token}'
    name: '${abbrs.functionApp}radar-${token}'
    storageAccountName: storage.outputs.name
    deploymentContainerUrl: '${storage.outputs.blobEndpoint}${storage.outputs.deploymentContainer}'
    appInsightsConnectionString: monitoring.outputs.appInsightsConnectionString
    maximumInstanceCount: isProd ? 40 : 10
    appSettings: concat(
      [
        { name: 'STORAGE_MODE', value: 'cosmos' }
        { name: 'COSMOS_ENDPOINT', value: cosmos.outputs.endpoint }
        { name: 'COSMOS_DATABASE', value: cosmos.outputs.databaseName }
        { name: 'SNAPSHOT_ACCOUNT_URL', value: storage.outputs.blobEndpoint }
        { name: 'SNAPSHOT_CONTAINER', value: storage.outputs.rawContainer }
        { name: 'RELATIONS_CONTAINER', value: storage.outputs.relationsContainer }
        { name: 'RESOURCES_CONTAINER', value: storage.outputs.resourcesContainer }
        { name: 'FEATURE_MESSAGE_CENTER', value: string(enableMessageCenter) }
        { name: 'FEATURE_AI_ENRICHMENT', value: string(enableAiEnrichment) }
        { name: 'AZURE_OPENAI_ENDPOINT', value: openAiEndpoint }
        { name: 'AZURE_OPENAI_DEPLOYMENT', value: openAiDeployment }
        { name: 'GRAPH_TENANT_ID', value: graphTenantId }
        { name: 'GRAPH_CLIENT_ID', value: graphClientId }
      ],
      graphSecretSetting,
      githubTokenSetting
    )
  }
}

module access 'modules/access.bicep' = {
  name: 'access'
  params: {
    functionPrincipalId: functionApp.outputs.principalId
    principalId: principalId
    principalType: principalType
    storageAccountName: storage.outputs.name
    cosmosAccountName: cosmos.outputs.name
    keyVaultName: keyVault.outputs.name
    appInsightsName: monitoring.outputs.appInsightsName
  }
}

module web 'modules/staticwebapp.bicep' = {
  name: 'staticwebapp'
  params: {
    location: staticWebAppLocation
    tags: tags
    name: '${abbrs.staticWebApp}radar-${token}'
    functionAppId: functionApp.outputs.id
    functionAppLocation: location
  }
}

output functionAppName string = functionApp.outputs.name
output staticWebAppName string = web.outputs.name
output webUrl string = web.outputs.url
output cosmosEndpoint string = cosmos.outputs.endpoint
output blobEndpoint string = storage.outputs.blobEndpoint
output keyVaultName string = keyVault.outputs.name
output appInsightsName string = monitoring.outputs.appInsightsName
