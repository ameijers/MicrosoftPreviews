// Copyright (c) 2026 Alexander Meijers. All rights reserved. See LICENSE.
// Microsoft Preview Radar: everything for one environment (dev or prod) in its own resource group.
// Deployed by `azd up` (main.parameters.json) or `az deployment sub create` with env/<name>.bicepparam.
targetScope = 'subscription'

@minLength(1)
@maxLength(40)
@description('Environment name, e.g. radar-dev. Used for the resource group and resource names.')
param environmentName string

@description('Region for the Functions app, Cosmos DB, Storage and monitoring. Must support Flex Consumption.')
param location string

@allowed(['dev', 'prod'])
@description('Sizing and protection level.')
param environmentType string = 'dev'

@allowed(['westus2', 'centralus', 'eastus2', 'westeurope', 'eastasia'])
@description('Static Web Apps is only available in a few regions.')
param staticWebAppLocation string = 'westeurope'

@description('Object id of the person or pipeline deploying; gets data access for local debugging. Optional.')
param principalId string = ''

@allowed(['User', 'ServicePrincipal'])
param principalType string = 'User'

@description('Optional: ingest Message Center posts of your tenant via Microsoft Graph (off by default).')
param enableMessageCenter bool = false

@description('Optional: Azure OpenAI pass for "how to access" (off by default). Needs the two settings below.')
param enableAiEnrichment bool = false

@description('Optional: read a GitHub token from Key Vault secret "github-token" for faster "Learn more" code searches. The search works without it.')
param enableGithubToken bool = false

@description('Azure OpenAI endpoint, e.g. https://my-aoai.openai.azure.com/ (only with enableAiEnrichment).')
param openAiEndpoint string = ''

@description('Azure OpenAI deployment name (only with enableAiEnrichment).')
param openAiDeployment string = ''

@description('Tenant and app registration for Message Center. The client secret is NOT a parameter: store it in the Key Vault as "graph-client-secret".')
param graphTenantId string = ''
param graphClientId string = ''

var tags = {
  'azd-env-name': environmentName
  app: 'microsoft-preview-radar'
  environment: environmentType
}
var token = toLower(uniqueString(subscription().id, environmentName, location))

resource rg 'Microsoft.Resources/resourceGroups@2024-03-01' = {
  name: 'rg-${environmentName}'
  location: location
  tags: tags
}

module resources 'resources.bicep' = {
  name: 'radar-resources'
  scope: rg
  params: {
    location: location
    staticWebAppLocation: staticWebAppLocation
    environmentType: environmentType
    tags: tags
    token: token
    principalId: principalId
    principalType: principalType
    enableMessageCenter: enableMessageCenter
    enableAiEnrichment: enableAiEnrichment
    openAiEndpoint: openAiEndpoint
    openAiDeployment: openAiDeployment
    graphTenantId: graphTenantId
    graphClientId: graphClientId
    enableGithubToken: enableGithubToken
  }
}

output AZURE_LOCATION string = location
output AZURE_RESOURCE_GROUP string = rg.name
output AZURE_FUNCTION_APP_NAME string = resources.outputs.functionAppName
output AZURE_STATIC_WEB_APP_NAME string = resources.outputs.staticWebAppName
output WEB_URL string = resources.outputs.webUrl
output COSMOS_ENDPOINT string = resources.outputs.cosmosEndpoint
output SNAPSHOT_ACCOUNT_URL string = resources.outputs.blobEndpoint
output AZURE_KEY_VAULT_NAME string = resources.outputs.keyVaultName
output APPLICATIONINSIGHTS_NAME string = resources.outputs.appInsightsName
