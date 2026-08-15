# Super Easy

PWA local da Capricornio Coffees para registrar embarques de container, conduzir 15 etapas fotograficas obrigatorias e gerar relatorios PDF provisorios ou finais.

## Privacidade

- Embarques e fotos ficam no IndexedDB do aparelho.
- Nenhum dado operacional e enviado para servidor ou nuvem.
- A transferencia entre celular e balanca usa arquivos `.supereasy` exportados manualmente.
- Cada foto confirmada gera uma copia PNG identificada para o aparelho.

## Executar localmente

Requer Node.js 22 ou superior e pnpm.

No PowerShell:

```powershell
pnpm install
pnpm dev
```

Abra `http://localhost:3000`.

## Validacao

```powershell
pnpm build
```

## Publicar na Vercel

O projeto possui `vercel.json` e uma compilacao Vite estatica. Na Vercel, use:

- Framework Preset: `Vite`
- Build Command: `pnpm run build`
- Output Directory: `dist`

O projeto mantem a configuracao do Sites em `.openai/hosting.json`, sem D1 ou R2. A publicacao disponibiliza somente os arquivos do aplicativo; embarques e fotos continuam salvos localmente no navegador.
