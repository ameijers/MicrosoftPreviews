// Copyright (c) 2026 Alexander Meijers. All rights reserved. See LICENSE.
// For deployments without azd:
//   az deployment sub create -l westeurope -f infra/main.bicep -p infra/env/prod.bicepparam
using '../main.bicep'

param environmentName = 'radar-prod'
param location = 'westeurope'
param environmentType = 'prod'
param staticWebAppLocation = 'westeurope'
