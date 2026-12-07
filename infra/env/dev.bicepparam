// Copyright (c) 2026 Alexander Meijers. All rights reserved. See LICENSE.
// For deployments without azd:
//   az deployment sub create -l westeurope -f infra/main.bicep -p infra/env/dev.bicepparam
using '../main.bicep'

param environmentName = 'radar-dev'
param location = 'westeurope'
param environmentType = 'dev'
param staticWebAppLocation = 'westeurope'
