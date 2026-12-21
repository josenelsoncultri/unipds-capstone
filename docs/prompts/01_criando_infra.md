Seguindo o infra/README.md, crie o projeto GCP josenelson-unipds-capstone, vincule à billing account e habilite as APIs necessárias: Cloud Run, Cloud SQL Admin, Artifact Registry, Secret Manager e IAM Credentials. Rode um comando por vez e espere minha aprovação antes de cada execução

Crie o repositório Docker no Artifact Registry para este projeto, seguindo o infra/README.md

Provisione o Cloud SQL Postgres 16 com pgvector, seguindo o infra/README.md: instância ai-researcher-db, tier db-f1-micro, região us-central-1. Depois crie o banco ai_researcher, habilite a extensão vector e crie o usuário app_user com senha gerada de forma segura

Monte a connection string do app_user no formato de socket Unix que o Cloud Run usa em produção, e save no Secret Manager como database-url - sem escrever em nenhum arquivo local.

Crie a Workload Identity Federation para este repositório do Github, seguindo o infra/README.md: pool, provider restrito por attribute.repository a josenelsoncultri/unipds-capstone, a service account github-actions-deployer com as roles listadas no README, e o binding que autoriza o WIF a se passar por ela

O projeto, a Workload Identity Federation e a service account de deploy existem agora. Configure o que falta para nenhuma dessas informações ficar fixa em código: exporte GOOGLE_CLOUD_PROJECT_ID no meu ~/.zshrc (equivalente no Windows) e crie as variáveis GCP_PROJECT_ID, GCP_WIF_PROVIDER e GCP_DEPLOY_SERVICE_ACCOUNT no repositório do Github, seguindo o infra/README.md 

Inicialize o Firebase Hosting nesse projeto, seguindo o infra/README.md
